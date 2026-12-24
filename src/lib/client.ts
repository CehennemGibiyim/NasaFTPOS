"use client";
/**
 * Bileşenlerin veri ve dosya yükleme kancaları (tamamen tarayıcı içi, sunucusuz).
 */
import { useCallback, useEffect, useState } from "react";
import { isLocal } from "./archive";
import { gunzip } from "./fits";
import {
  crawlGalleryBudget,
  fetchWebPage,
  getArchiveStatus,
  getCachedStatus,
  getLocalStats,
  listDirectory,
  loadArchiveFile,
  queryGalleryImages,
  searchLocalArchive,
  type GalleryQueryResult,
  type LoadedFile,
  type WebPageResult,
} from "./nasa";
import type { StorageStats } from "./storage";

type State<T> = { key: string; data?: T; error?: string };

/** Asenkron işi React bileşenine bağlar; key değişince veya retry() çağrılınca yeniden çalışır. */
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

export type Loaded = { bytes: Uint8Array; total: number; partial: boolean; source: LoadedFile["source"] };

/** Dosyayı olduğu gibi okur: diskten, paketten, yerleşik arşivden veya canlı NASA'dan. */
export async function loadRaw(path: string, limit?: number, signal?: AbortSignal): Promise<Loaded> {
  try {
    return await loadArchiveFile(path, limit, signal);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw e instanceof Error ? e : new Error("Dosya alınamadı.");
  }
}

/** loadRaw + gzip açma. Sıkıştırılmış dosyalarda sınır, açılmış veriye uygulanır. */
export async function loadFile(path: string, limit?: number, signal?: AbortSignal): Promise<Loaded> {
  // Gzip akışı yarım indirilirse FITS başlığı/tabloları bozulur; yalnızca gzip
  // dosyalarında tam ham dosyayı alıp sonra açarız. Düz dosyalarda Range/limit
  // korunur, böylece büyük FITS dosyalarının başlığı da verimli açılır.
  const compressed = /\.(gz|gzip)$/i.test(path);
  const f = await loadRaw(path, compressed ? undefined : limit, signal);
  const decoded = compressed ? await gunzip(f.bytes) : f.bytes;
  const bytes = limit && decoded.length > limit ? decoded.subarray(0, limit) : decoded;
  const total = compressed ? decoded.length : f.total;
  return { ...f, bytes, total, partial: f.partial || bytes.length < total };
}

/** Dizin listesini yükleyen kancı (Explorer, Catalogs, Missions, ControlPanel, Gallery, ScanApp) */
export function useListing(
  path: string | null,
  opts: { visit?: boolean } = {},
) {
  const [turn, setTurn] = useState({ n: 0, refresh: false, path: "" });
  const refresh = turn.path === path ? turn.refresh : false;
  const key = path === null ? "" : `ls:${path}:${turn.n}:${refresh ? 1 : 0}`;
  const [state, setState] = useState<State<Awaited<ReturnType<typeof listDirectory>>>>({ key: "" });

  useEffect(() => {
    if (path === null) return;
    const ctl = new AbortController();
    listDirectory(path, { refresh, visit: opts.visit, signal: ctl.signal })
      .then((data) => !ctl.signal.aborted && setState({ key, data }))
      .catch((e: Error) => !ctl.signal.aborted && setState({ key, error: e.message }));
    return () => ctl.abort();
  }, [path, key, refresh, opts.visit]);

  const reload = useCallback(
    (forceRemote = false) => setTurn((t) => ({ n: t.n + 1, refresh: forceRemote, path: path ?? "" })),
    [path],
  );

  const samePath = path !== null && state.key.startsWith(`ls:${path}:`);
  return {
    data: samePath ? state.data : undefined,
    error: state.key === key ? state.error : undefined,
    loading: path !== null && state.key !== key,
    reload,
  };
}

/** Yerel dizin istatistiklerini yükler */
export function useLocalStats() {
  const [turn, setTurn] = useState(0);
  const [state, setState] = useState<State<StorageStats>>({ key: "" });
  const key = `stats:${turn}`;
  useEffect(() => {
    let active = true;
    getLocalStats()
      .then((data) => active && setState({ key, data }))
      .catch((e: Error) => active && setState({ key, error: e.message }));
    return () => {
      active = false;
    };
  }, [key]);
  const reload = useCallback(() => setTurn((t) => t + 1), []);
  return {
    data: state.data,
    error: state.error,
    loading: state.key !== key,
    reload,
  };
}

/** Yerel arama kancı */
export function useLocalSearch(q: string) {
  const [turn, setTurn] = useState(0);
  const [state, setState] = useState<State<{ results: { path: string; e: import("./archive").Entry }[]; more: boolean }>>({
    key: "",
  });
  const key = `${q}|${turn}`;
  useEffect(() => {
    if (q.length < 2) {
      setState({ key, data: { results: [], more: false } });
      return;
    }
    let active = true;
    searchLocalArchive(q)
      .then((data) => active && setState({ key, data }))
      .catch((e: Error) => active && setState({ key, error: e.message }));
    return () => {
      active = false;
    };
  }, [q, key]);
  const ready = state.key === key || q.length < 2;
  return {
    data: ready ? state.data : undefined,
    error: ready ? state.error : undefined,
    loading: q.length >= 2 && !ready,
    reload: () => setTurn((t) => t + 1),
  };
}

/** Galeri tarama dizini kancı */
export function useGalleryImages(q: string, dir: string, offset: number) {
  const [turn, setTurn] = useState(0);
  const [state, setState] = useState<State<GalleryQueryResult>>({ key: "" });
  const key = `img:${q}|${dir}|${offset}|${turn}`;
  useEffect(() => {
    let active = true;
    queryGalleryImages({ q, dir, offset })
      .then((data) => active && setState({ key, data }))
      .catch((e: Error) => active && setState({ key, error: e.message }));
    return () => {
      active = false;
    };
  }, [q, dir, offset, key]);
  const reload = useCallback(() => setTurn((t) => t + 1), []);
  return {
    data: state.data,
    error: state.key === key ? state.error : undefined,
    loading: state.key !== key,
    reload,
    crawl: crawlGalleryBudget,
  };
}

/** HEASARC web sayfası yükleyici (WebApp) */
export function useWebPage(url: string | null) {
  const [turn, setTurn] = useState(0);
  const [state, setState] = useState<State<WebPageResult>>({ key: "" });
  const key = url ? `web:${url}|${turn}` : "";
  useEffect(() => {
    if (!url) return;
    let active = true;
    fetchWebPage(url)
      .then((data) => active && setState({ key, data }))
      .catch((e: Error) => active && setState({ key, error: e.message }));
    return () => {
      active = false;
    };
  }, [url, key]);
  const reload = useCallback(() => setTurn((t) => t + 1), []);
  return {
    data: url && state.key.startsWith(`web:${url}|`) ? state.data : undefined,
    error: state.key === key ? state.error : undefined,
    loading: !!url && state.key !== key,
    reload,
  };
}

/**
 * NASA bağlantı durumunu gösterir. İlk çizimde ağ yoklaması yapmaz; yerleşik
 * arşivi gösterir. `reload`, kullanıcıdan gelen explicit bir yeniden yoklamadır.
 */
export function useStatus() {
  const [turn, setTurn] = useState(0);
  const state = useLoad(`archive-status:${turn}`, () =>
    turn === 0 ? Promise.resolve(getCachedStatus()) : getArchiveStatus(true),
  );
  return { ...state, reload: () => setTurn((t) => t + 1) };
}

export { getArchiveStatus, isLocal };
