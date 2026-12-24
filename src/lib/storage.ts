"use client";
/**
 * Tamamen tarayıcı içi kalıcı depolama katmanı (sunucu / veritabanı gerektirmez).
 * IndexedDB: sanal disk (/home), arşiv dizin önbelleği, ziyaret geçmişi,
 * program çalıştırma geçmişi, galeri tarama dizini ve dosya önbelleği.
 * localStorage: yer imleri, masaüstü kimliği, program parametreleri (pfiles), bağlantı tercihi.
 */
import { useSyncExternalStore } from "react";
import type { Entry, Kind, Listing } from "./archive";
import { classify } from "./archive";

export type DiskFile = { path: string; size: number; mtime: number };
export type Bookmark = { path: string; size: number | null };
export type RunRecord = {
  id: number;
  prog: string;
  args: string[];
  code: number;
  ms: number;
  createdAt: string;
};
export type VisitRecord = { path: string; visitedAt: string };
export type CrawlImage = {
  path: string;
  dir: string;
  size: number;
  mtime: string | null;
  fits: number;
  foundAt: string;
  kind: Kind;
};
export type CachedListing = {
  path: string;
  entries: Entry[];
  fetchedAt: string;
};
export type StorageStats = {
  dirs: number;
  files: number;
  bytes: number;
  kinds: { kind: Kind; n: number }[];
  recent: VisitRecord[];
};

// ---------------------------------------------------------------------------
// IndexedDB (heasarc-disk v2)
// ---------------------------------------------------------------------------
const DB_NAME = "heasarc-disk";
const DB_VER = 2;

const mem = {
  diskMeta: new Map<string, DiskFile>(),
  diskData: new Map<string, Uint8Array>(),
  listings: new Map<string, CachedListing>(),
  visits: new Map<string, VisitRecord>(),
  runs: [] as RunRecord[],
  crawlDirs: new Set<string>(),
  crawlImages: new Map<string, CrawlImage>(),
  filesCache: new Map<string, { bytes: Uint8Array; total: number; savedAt: number }>(),
};

let opening: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  opening ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta", { keyPath: "path" });
        if (!d.objectStoreNames.contains("data")) d.createObjectStore("data");
        if (!d.objectStoreNames.contains("listings")) d.createObjectStore("listings", { keyPath: "path" });
        if (!d.objectStoreNames.contains("visits")) d.createObjectStore("visits", { keyPath: "path" });
        if (!d.objectStoreNames.contains("runs")) d.createObjectStore("runs", { keyPath: "id" });
        if (!d.objectStoreNames.contains("crawlDirs")) d.createObjectStore("crawlDirs");
        if (!d.objectStoreNames.contains("crawlImages")) d.createObjectStore("crawlImages", { keyPath: "path" });
        if (!d.objectStoreNames.contains("filesCache")) d.createObjectStore("filesCache", { keyPath: "path" });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Depolama hatası"));
  });
}

function idbDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Depolama yazma hatası"));
  });
}

// ---------------------------------------------------------------------------
// 1. Masaüstü kimliği (yerel, çerez/sunucu yok)
// ---------------------------------------------------------------------------
let memoryDeskId = "";
export function getDeskId(): string {
  if (memoryDeskId) return memoryDeskId;
  const make = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    memoryDeskId = localStorage.getItem("nasaftpos-desk-id") || localStorage.getItem("desk-id") || "";
    if (!memoryDeskId) {
      memoryDeskId = make();
      localStorage.setItem("nasaftpos-desk-id", memoryDeskId);
    }
  } catch {
    memoryDeskId ||= make();
  }
  return memoryDeskId;
}

export function useDeskId(): string {
  return getDeskId();
}

// ---------------------------------------------------------------------------
// 2. Yer imleri (localStorage + reaktif mağaza)
// ---------------------------------------------------------------------------
const BM_KEY = "nasaftpos-bookmarks";
const EMPTY_BM: Bookmark[] = [];
let bookmarks: Bookmark[] = EMPTY_BM;
let bmLoaded = false;
const bmSubs = new Set<() => void>();

function loadBookmarks(): Bookmark[] {
  if (bmLoaded) return bookmarks;
  try {
    const raw = JSON.parse(localStorage.getItem(BM_KEY) || "[]");
    bookmarks = Array.isArray(raw)
      ? raw.filter((x): x is Bookmark => !!x && typeof x.path === "string")
      : [];
  } catch {
    bookmarks = [];
  }
  bmLoaded = true;
  return bookmarks;
}

function saveBookmarks(next: Bookmark[]) {
  bookmarks = next.slice(0, 300);
  bmLoaded = true;
  try {
    localStorage.setItem(BM_KEY, JSON.stringify(bookmarks));
  } catch {
    /* depolama kapalıysa bellekte tutulur */
  }
  bmSubs.forEach((f) => f());
}

export function getBookmarks(): Bookmark[] {
  return loadBookmarks();
}

export function toggleBookmark(path: string, size: number | null = null) {
  const cur = loadBookmarks();
  const on = cur.some((b) => b.path === path);
  saveBookmarks(on ? cur.filter((b) => b.path !== path) : [{ path, size }, ...cur]);
}

export function useBookmarks(): Bookmark[] {
  return useSyncExternalStore(
    (f) => {
      bmSubs.add(f);
      loadBookmarks();
      return () => bmSubs.delete(f);
    },
    () => loadBookmarks(),
    () => EMPTY_BM,
  );
}

// ---------------------------------------------------------------------------
// 3. Tarayıcı sanal diski (~/ veya /home/... — IndexedDB)
// ---------------------------------------------------------------------------
const EMPTY_DISK: DiskFile[] = [];
let diskFiles: DiskFile[] = EMPTY_DISK;
let diskLoaded = false;
const diskSubs = new Set<() => void>();

function emitDisk(next: DiskFile[]) {
  diskFiles = [...next].sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }));
  diskLoaded = true;
  diskSubs.forEach((f) => f());
}

export const cleanName = (p: string) =>
  p
    .split("/")
    .filter((s) => s && s !== "." && s !== "..")
    .join("/");

export async function diskList(): Promise<DiskFile[]> {
  if (diskLoaded) return diskFiles;
  const d = await openDb();
  if (!d) {
    emitDisk([...mem.diskMeta.values()]);
    return diskFiles;
  }
  try {
    const all = await idbReq(d.transaction("meta").objectStore("meta").getAll());
    for (const m of all as DiskFile[]) mem.diskMeta.set(m.path, m);
    if (!diskLoaded) emitDisk([...mem.diskMeta.values()]);
  } catch {
    if (!diskLoaded) emitDisk([...mem.diskMeta.values()]);
  }
  return diskFiles;
}

export async function diskRead(path: string): Promise<Uint8Array> {
  const d = await openDb();
  if (d) {
    try {
      const r = await idbReq(d.transaction("data").objectStore("data").get(path));
      if (r instanceof Uint8Array) return r;
      if (r instanceof ArrayBuffer) return new Uint8Array(r);
    } catch {
      /* bellek kopyasına düş */
    }
  }
  const hit = mem.diskData.get(path);
  if (hit) return hit;
  throw new Error("Bu dosya diskinizde yok. Silinmiş olabilir.");
}

export async function diskWrite(items: { path: string; data: Uint8Array }[]) {
  if (!items.length) return;
  await diskList();
  const metas: DiskFile[] = items.map((i) => ({
    path: cleanName(i.path),
    size: i.data.length,
    mtime: Date.now(),
  }));
  items.forEach((i, k) => {
    mem.diskMeta.set(metas[k].path, metas[k]);
    mem.diskData.set(metas[k].path, i.data);
  });
  const d = await openDb();
  if (d) {
    try {
      const tx = d.transaction(["meta", "data"], "readwrite");
      items.forEach((i, k) => {
        tx.objectStore("meta").put(metas[k]);
        tx.objectStore("data").put(i.data, metas[k].path);
      });
      await idbDone(tx);
    } catch (e) {
      if ((e as DOMException)?.name === "QuotaExceededError") throw new Error("Tarayıcı diski doldu.");
    }
  }
  const names = new Set(metas.map((m) => m.path));
  emitDisk([...diskFiles.filter((f) => !names.has(f.path)), ...metas]);
}

export async function diskRemove(paths: string[]) {
  const d = await openDb();
  for (const p of paths) {
    mem.diskMeta.delete(p);
    mem.diskData.delete(p);
  }
  if (d) {
    try {
      const tx = d.transaction(["meta", "data"], "readwrite");
      for (const p of paths) {
        tx.objectStore("meta").delete(p);
        tx.objectStore("data").delete(p);
      }
      await idbDone(tx);
    } catch {
      /* bellekte silindi */
    }
  }
  emitDisk(diskFiles.filter((f) => !paths.includes(f.path)));
}

export async function diskRename(from: string, to: string) {
  const name = cleanName(to);
  if (!name || name === from) return;
  if (diskFiles.some((f) => f.path === name)) throw new Error(`${name} adında bir dosya zaten var.`);
  await diskWrite([{ path: name, data: await diskRead(from) }]);
  await diskRemove([from]);
}

export function useDisk() {
  return useSyncExternalStore(
    (f) => {
      diskSubs.add(f);
      if (!diskLoaded) diskList().catch(() => emitDisk(EMPTY_DISK));
      return () => diskSubs.delete(f);
    },
    () => diskFiles,
    () => EMPTY_DISK,
  );
}

// Açılan paketlerdeki geçici dosyalar (~tmp/)
const temp = new Map<string, Uint8Array>();
export const tempPut = (path: string, data: Uint8Array) => {
  temp.set(path, data);
  return `~tmp/${path}`;
};
export const tempGet = (path: string) => temp.get(path);

export function saveToComputer(name: string, data: Uint8Array, mime = "application/octet-stream") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------------------------------------------------------------------
// 4. Dizin önbelleği, ziyaret geçmişi ve dosya önbelleği (IndexedDB)
// ---------------------------------------------------------------------------
let listingsHydrated = false;
let listingsHydrating: Promise<void> | null = null;

export async function hydrateListings(): Promise<Map<string, CachedListing>> {
  if (listingsHydrated) return mem.listings;
  listingsHydrating ??= (async () => {
    const d = await openDb();
    if (d) {
      try {
        const rows = (await idbReq(d.transaction("listings").objectStore("listings").getAll())) as CachedListing[];
        for (const r of rows) mem.listings.set(r.path, r);
        const vis = (await idbReq(d.transaction("visits").objectStore("visits").getAll())) as VisitRecord[];
        for (const v of vis) mem.visits.set(v.path, v);
      } catch {
        /* boş önbellekle devam */
      }
    }
    listingsHydrated = true;
  })();
  await listingsHydrating;
  return mem.listings;
}

export async function getCachedListing(path: string): Promise<CachedListing | null> {
  await hydrateListings();
  return mem.listings.get(path) ?? null;
}

export async function saveCachedListing(listing: Listing): Promise<void> {
  const rec: CachedListing = { path: listing.path, entries: listing.entries, fetchedAt: listing.fetchedAt };
  mem.listings.set(listing.path, rec);
  statsSubs.forEach((f) => f());
  const d = await openDb();
  if (!d) return;
  try {
    const tx = d.transaction("listings", "readwrite");
    tx.objectStore("listings").put(rec);
    await idbDone(tx);
  } catch {
    /* bellek önbellekte durur */
  }
}

export async function recordVisit(path: string): Promise<void> {
  if (!path) return;
  const rec: VisitRecord = { path, visitedAt: new Date().toISOString() };
  mem.visits.set(path, rec);
  statsSubs.forEach((f) => f());
  const d = await openDb();
  if (!d) return;
  try {
    const tx = d.transaction("visits", "readwrite");
    tx.objectStore("visits").put(rec);
    await idbDone(tx);
  } catch {
    /* yoksay */
  }
}

export async function getRecentVisits(limit = 8): Promise<VisitRecord[]> {
  await hydrateListings();
  return [...mem.visits.values()]
    .sort((a, b) => b.visitedAt.localeCompare(a.visitedAt))
    .slice(0, limit);
}

const FILE_CACHE_TTL = 24 * 3600_000;
export async function getCachedFile(path: string): Promise<{ bytes: Uint8Array; total: number } | null> {
  const hit = mem.filesCache.get(path);
  if (hit && Date.now() - hit.savedAt < FILE_CACHE_TTL) return { bytes: hit.bytes, total: hit.total };
  const d = await openDb();
  if (!d) return null;
  try {
    const r = (await idbReq(d.transaction("filesCache").objectStore("filesCache").get(path))) as
      | { path: string; bytes: Uint8Array; total: number; savedAt: number }
      | undefined;
    if (r && r.bytes && Date.now() - r.savedAt < FILE_CACHE_TTL) {
      const bytes = r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes);
      mem.filesCache.set(path, { bytes, total: r.total, savedAt: r.savedAt });
      return { bytes, total: r.total };
    }
  } catch {
    /* yoksay */
  }
  return null;
}

export async function saveCachedFile(path: string, bytes: Uint8Array, total: number): Promise<void> {
  if (bytes.length > 15 * 1024 * 1024) return;
  const rec = { bytes, total, savedAt: Date.now() };
  mem.filesCache.set(path, rec);
  const d = await openDb();
  if (!d) return;
  try {
    const tx = d.transaction("filesCache", "readwrite");
    tx.objectStore("filesCache").put({ path, ...rec });
    await idbDone(tx);
  } catch {
    /* kota dolabilir */
  }
}

// ---------------------------------------------------------------------------
// 5. Program çalıştırma geçmişi (IndexedDB)
// ---------------------------------------------------------------------------
const EMPTY_RUNS: RunRecord[] = [];
let runsList: RunRecord[] = EMPTY_RUNS;
let runsHydrated = false;
let nextRunId = 1;
const runsSubs = new Set<() => void>();

function emitRuns(next: RunRecord[]) {
  runsList = next.slice(0, 50);
  mem.runs = runsList;
  runsSubs.forEach((f) => f());
}

export async function getRuns(): Promise<RunRecord[]> {
  if (runsHydrated) return runsList;
  const d = await openDb();
  if (d) {
    try {
      const all = (await idbReq(d.transaction("runs").objectStore("runs").getAll())) as RunRecord[];
      all.sort((a, b) => b.id - a.id);
      if (all.length) nextRunId = Math.max(nextRunId, ...all.map((x) => x.id + 1));
      if (!runsHydrated) {
        runsHydrated = true;
        emitRuns(all);
        return runsList;
      }
    } catch {
      /* bellek */
    }
  }
  runsHydrated = true;
  return runsList;
}

export async function addRunRecord(rec: Omit<RunRecord, "id" | "createdAt">): Promise<void> {
  await getRuns();
  const item: RunRecord = { ...rec, id: nextRunId++, createdAt: new Date().toISOString() };
  emitRuns([item, ...runsList]);
  const d = await openDb();
  if (!d) return;
  try {
    const tx = d.transaction("runs", "readwrite");
    tx.objectStore("runs").put(item);
    await idbDone(tx);
  } catch {
    /* bellek */
  }
}

export function useRuns(): RunRecord[] {
  return useSyncExternalStore(
    (f) => {
      runsSubs.add(f);
      if (!runsHydrated) getRuns().catch(() => {});
      return () => runsSubs.delete(f);
    },
    () => runsList,
    () => EMPTY_RUNS,
  );
}

// ---------------------------------------------------------------------------
// 6. Yerel dizin istatistikleri aboneliği
// ---------------------------------------------------------------------------
const statsSubs = new Set<() => void>();
export function subscribeStats(fn: () => void) {
  statsSubs.add(fn);
  return () => statsSubs.delete(fn);
}

// ---------------------------------------------------------------------------
// 7. Galeri tarama dizini (crawlDirs + crawlImages — IndexedDB)
// ---------------------------------------------------------------------------
let crawlHydrated = false;
let crawlHydrating: Promise<void> | null = null;

export async function hydrateCrawl(): Promise<void> {
  if (crawlHydrated) return;
  crawlHydrating ??= (async () => {
    const d = await openDb();
    if (d) {
      try {
        const dirs = (await idbReq(d.transaction("crawlDirs").objectStore("crawlDirs").getAllKeys())) as string[];
        for (const p of dirs) mem.crawlDirs.add(p);
        const imgs = (await idbReq(d.transaction("crawlImages").objectStore("crawlImages").getAll())) as CrawlImage[];
        for (const im of imgs) mem.crawlImages.set(im.path, im);
      } catch {
        /* yoksay */
      }
    }
    crawlHydrated = true;
  })();
  await crawlHydrating;
}

export async function getCrawlSets() {
  await hydrateCrawl();
  return { dirs: mem.crawlDirs, images: mem.crawlImages };
}

export async function recordCrawlBatch(dirPath: string, imgs: Omit<CrawlImage, "kind" | "foundAt">[]) {
  await hydrateCrawl();
  const now = new Date().toISOString();
  mem.crawlDirs.add(dirPath);
  const fullImgs: CrawlImage[] = imgs.map((im) => ({
    ...im,
    kind: classify(im.path.split("/").pop() || ""),
    foundAt: now,
  }));
  for (const im of fullImgs) mem.crawlImages.set(im.path, im);
  const d = await openDb();
  if (!d) return;
  try {
    const stores = fullImgs.length ? ["crawlDirs", "crawlImages"] : ["crawlDirs"];
    const tx = d.transaction(stores, "readwrite");
    tx.objectStore("crawlDirs").put(dirPath);
    if (fullImgs.length) {
      for (const im of fullImgs) tx.objectStore("crawlImages").put(im);
    }
    await idbDone(tx);
  } catch {
    /* bellek */
  }
}

// ---------------------------------------------------------------------------
// 8. Program parametreleri (pfiles — localStorage)
// ---------------------------------------------------------------------------
const PAR_KEY = "nasaftpos-pfiles";
export function readPfiles(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(PAR_KEY) || "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
export function writePfiles(patch: Record<string, string>) {
  try {
    localStorage.setItem(PAR_KEY, JSON.stringify({ ...readPfiles(), ...patch }));
  } catch {
    /* yoksay */
  }
}
export function removePfile(name: string) {
  try {
    const cur = readPfiles();
    delete cur[name];
    localStorage.setItem(PAR_KEY, JSON.stringify(cur));
  } catch {
    /* yoksay */
  }
}
export function clearPfiles(prog?: string) {
  try {
    if (!prog) localStorage.removeItem(PAR_KEY);
    else removePfile(`${prog}.par`);
  } catch {
    /* yoksay */
  }
}
