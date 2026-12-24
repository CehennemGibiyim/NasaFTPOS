"use client";
/** Tarayıcıdaki kalıcı disk (IndexedDB). Uygulamada bu dosyaların yolu "~/" ile başlar. */
import { useSyncExternalStore } from "react";

export type DiskFile = { path: string; size: number; mtime: number };

let opening: Promise<IDBDatabase> | null = null;
function db() {
  opening ??= new Promise<IDBDatabase>((ok, bad) => {
    const r = indexedDB.open("heasarc-disk", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("meta", { keyPath: "path" });
      r.result.createObjectStore("data");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(new Error("Tarayıcı diski açılamadı. Gizli pencerede depolama kapalı olabilir."));
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((ok, bad) => {
    tx.oncomplete = () => ok();
    tx.onerror = tx.onabort = () =>
      bad(
        new Error(
          tx.error?.name === "QuotaExceededError" ? "Tarayıcı diski doldu." : "Dosya diske yazılamadı.",
        ),
      );
  });

const EMPTY: DiskFile[] = [];
let files: DiskFile[] = EMPTY;
let loaded = false;
const subs = new Set<() => void>();
const emit = (next: DiskFile[]) => {
  files = [...next].sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }));
  loaded = true;
  subs.forEach((f) => f());
};

export async function diskList(): Promise<DiskFile[]> {
  if (loaded) return files;
  const d = await db();
  const all = await new Promise<DiskFile[]>((ok, bad) => {
    const r = d.transaction("meta").objectStore("meta").getAll();
    r.onsuccess = () => ok(r.result as DiskFile[]);
    r.onerror = () => bad(new Error("Disk okunamadı."));
  });
  if (!loaded) emit(all);
  return files;
}

export async function diskRead(path: string): Promise<Uint8Array> {
  const d = await db();
  return new Promise((ok, bad) => {
    const r = d.transaction("data").objectStore("data").get(path);
    r.onsuccess = () =>
      r.result ? ok(r.result as Uint8Array) : bad(new Error("Bu dosya diskinizde yok. Silinmiş olabilir."));
    r.onerror = () => bad(new Error("Dosya okunamadı."));
  });
}

export const cleanName = (p: string) =>
  p
    .split("/")
    .filter((s) => s && s !== "." && s !== "..")
    .join("/");

export async function diskWrite(items: { path: string; data: Uint8Array }[]) {
  if (!items.length) return;
  await diskList();
  const d = await db();
  const tx = d.transaction(["meta", "data"], "readwrite");
  const metas = items.map((i) => ({ path: cleanName(i.path), size: i.data.length, mtime: Date.now() }));
  items.forEach((i, k) => {
    tx.objectStore("meta").put(metas[k]);
    tx.objectStore("data").put(i.data, metas[k].path);
  });
  await done(tx);
  const names = new Set(metas.map((m) => m.path));
  emit([...files.filter((f) => !names.has(f.path)), ...metas]);
}

export async function diskRemove(paths: string[]) {
  const d = await db();
  const tx = d.transaction(["meta", "data"], "readwrite");
  for (const p of paths) {
    tx.objectStore("meta").delete(p);
    tx.objectStore("data").delete(p);
  }
  await done(tx);
  emit(files.filter((f) => !paths.includes(f.path)));
}

export async function diskRename(from: string, to: string) {
  const name = cleanName(to);
  if (!name || name === from) return;
  if (files.some((f) => f.path === name)) throw new Error(`${name} adında bir dosya zaten var.`);
  await diskWrite([{ path: name, data: await diskRead(from) }]);
  await diskRemove([from]);
}

export function useDisk() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      if (!loaded) diskList().catch(() => emit(EMPTY));
      return () => subs.delete(f);
    },
    () => files,
    () => EMPTY,
  );
}

/** Açılan paketlerdeki dosyalar; sayfa kapanınca silinir. Yol "~tmp/" ile başlar. */
const temp = new Map<string, Uint8Array>();
export const tempPut = (path: string, data: Uint8Array) => {
  temp.set(path, data);
  return `~tmp/${path}`;
};
export const tempGet = (path: string) => temp.get(path);

export function saveToComputer(name: string, data: Uint8Array) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data as BlobPart]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
