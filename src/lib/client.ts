"use client";
import { useCallback, useEffect, useState } from "react";
import { fileUrl, isLocal } from "./archive";
import { diskRead, tempGet } from "./disk";
import { gunzip } from "./fits";

let memoryId = "";
// Depolama kapalıysa (gizli sekme vb.) kimlik sunucunun çerezinden gelir.
if (typeof localStorage === "undefined" || (() => { try { localStorage.getItem("x"); return false } catch { return true } })())
  fetch("/api/whoami").catch(() => {});
/** Yer imlerini bu tarayıcıya bağlayan rastgele kimlik. */
function deskId() {
  if (memoryId) return memoryId;
  const make = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    memoryId = localStorage.getItem("desk-id") ?? "";
    if (!memoryId) {
      memoryId = make();
      localStorage.setItem("desk-id", memoryId);
    }
  } catch {
    memoryId ||= make();
  }
  return memoryId;
}

export async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { "x-desk-id": deskId(), ...init.headers } });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `İstek başarısız oldu (${res.status}).`);
  return body as T;
}

export const listUrl = (path: string, opts = "") => `/api/ls?path=${encodeURIComponent(path)}${opts}`;

type State<T> = { key: string; data?: T; error?: string };

/** url null ise bekler. reload(ek) aynı adresi ek parametreyle yeniden ister. */
export function useApi<T>(url: string | null) {
  const [state, setState] = useState<State<T>>({ key: "" });
  const [turn, setTurn] = useState({ n: 0, extra: "", url: "" });
  const extra = turn.url === url ? turn.extra : "";
  const key = `${url}|${turn.n}`;

  useEffect(() => {
    if (!url) return;
    const ctl = new AbortController();
    api<T>(url + extra, { signal: ctl.signal })
      .then((data) => setState({ key, data }))
      .catch((e: Error) => {
        if (!ctl.signal.aborted) setState({ key, error: e.message });
      });
    return () => ctl.abort();
  }, [url, key, extra]);

  const reload = useCallback(
    (more = "") => setTurn((t) => ({ n: t.n + 1, extra: more, url: url ?? "" })),
    [url],
  );
  const sameUrl = state.key.startsWith(`${url}|`);
  return {
    data: sameUrl ? state.data : undefined,
    error: state.key === key ? state.error : undefined,
    loading: !!url && state.key !== key,
    reload,
  };
}

export type Loaded = { bytes: Uint8Array; total: number; partial: boolean };

/** Dosyayı olduğu gibi okur: arşivden, diskten veya açılmış paketten. */
export async function loadRaw(path: string, limit?: number, signal?: AbortSignal): Promise<Loaded> {
  if (isLocal(path)) {
    const all = path.startsWith("~/") ? await diskRead(path.slice(2)) : tempGet(path.slice(5));
    if (!all) throw new Error("Bu paket kapatılmış. Paketi yeniden açın.");
    return { bytes: limit ? all.subarray(0, limit) : all, total: all.length, partial: !!limit && all.length > limit };
  }
  const res = await fetch(fileUrl(path, limit), { signal }).catch((e: Error) => {
    if (e.name === "AbortError") throw e;
    throw new Error("Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin.");
  });
  if (!res.ok) {
    const b = await res.json().catch(() => null);
    throw new Error(b?.error ?? `Dosya alınamadı (${res.status}).`);
  }
  const raw = new Uint8Array(await res.arrayBuffer());
  const total = Number(res.headers.get("x-total-size")) || raw.length;
  return { bytes: raw, total, partial: raw.length < total };
}

/** loadRaw + gzip açma */
export async function loadFile(path: string, limit?: number, signal?: AbortSignal): Promise<Loaded> {
  const f = await loadRaw(path, limit, signal);
  return { ...f, bytes: await gunzip(f.bytes) };
}

/** Yükleme işini bileşene bağlar; key değişince yeniden çalışır. */
export function useLoad<T>(key: string, fn: (signal: AbortSignal) => Promise<T>) {
  const [turn, setTurn] = useState(0);
  const [state, setState] = useState<State<T>>({ key: "" });
  const full = `${key}|${turn}`;
  useEffect(() => {
    const ctl = new AbortController();
    fn(ctl.signal)
      .then((data) => !ctl.signal.aborted && setState({ key: full, data }))
      .catch((e: Error) => !ctl.signal.aborted && setState({ key: full, error: e.message }));
    return () => ctl.abort();
    // fn her çizimde yenilenir; işi belirleyen anahtardır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  const ready = state.key === full;
  return {
    data: ready ? state.data : undefined,
    error: ready ? state.error : undefined,
    loading: !ready,
    retry: () => setTurn((t) => t + 1),
  };
}
