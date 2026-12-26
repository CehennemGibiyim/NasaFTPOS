"use client";
/**
 * Sunucusuz (statik / GitHub Pages uyumlu) NASA HEASARC erişim ve yerel arşiv motoru.
 *
 * 3 katmanlı dayanıklı mimari:
 *  1. Canlı NASA HEASARC erişimi (2 oturumluk nazik kuyruk, doğrudan + CORS proxy yedek zinciri)
 *  2. Yerleşik statik HEASARC arşivi (çevrimdışı veya proxy engellendiğinde sıfır hatayla çalışır)
 *  3. Tarayıcı içi IndexedDB önbelleği (6 saatlik dizin önbelleği, dosya önbelleği, tarama dizini)
 */
import { useSyncExternalStore } from "react";
import {
  classify,
  normalizePath,
  originalUrl,
  parseSize,
  type Entry,
  type Kind,
  type Listing,
} from "./archive";
import {
  bundledAssetUrl,
  bundledMime,
  bundledRelPath,
  bundledWebRelPath,
  loadBundledIndex,
} from "./bundled";
import {
  diskRead,
  getCachedFile,
  getCachedListing,
  getCrawlSets,
  getDeskId,
  getRecentVisits,
  hydrateListings,
  recordCrawlBatch,
  recordVisit,
  saveCachedFile,
  saveCachedListing,
  subscribeStats,
  tempGet,
  type CrawlImage,
  type StorageStats,
} from "./storage";

export type FetchMode = "auto" | "local" | "custom";
export type TransportId = "direct" | "cors.dev" | "hexlet" | "allorigins" | "custom" | "local";

export type FetchSettings = {
  mode: FetchMode;
  customProxy: string;
};

export type ArchiveStatus = {
  ok: boolean;
  live: boolean;
  mode: FetchMode;
  transport: TransportId;
  transportLabel: string;
  latency: number;
  server: string | null;
  checkedAt: string;
  active: number;
  queued: number;
  deskId: string;
};

const SETTINGS_KEY = "nasaftpos-fetch-settings";
const DEFAULT_SETTINGS: FetchSettings = { mode: "auto", customProxy: "" };

let settings: FetchSettings = loadSettings();
function loadSettings(): FetchSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") as Partial<FetchSettings>;
    const mode: FetchMode = raw.mode === "local" || raw.mode === "custom" ? raw.mode : "auto";
    const customProxy = typeof raw.customProxy === "string" ? raw.customProxy.trim() : "";
    return { mode, customProxy };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function getFetchSettings(): FetchSettings {
  return settings;
}

export function setFetchSettings(patch: Partial<FetchSettings>) {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* yoksay */
  }
  directCorsKnownBlocked = false;
  lastLiveStatus = null;
  statusListeners.forEach((f) => f());
}

// ---------------------------------------------------------------------------
// 2 oturumluk nazik kuyruk (NASA HEASARC FTP README kuralı)
// ---------------------------------------------------------------------------
const MAX_PARALLEL = 2;
const MAX_QUEUE = 80;

type GateJob = () => void;
const gate = { active: 0, queue: [] as GateJob[] };

async function withSlot<T>(
  fn: () => Promise<T>,
  opts: { first?: boolean; signal?: AbortSignal } = {},
): Promise<T> {
  if (opts.signal?.aborted) throw new Error("İstek iptal edildi.");
  if (gate.active >= MAX_PARALLEL) {
    if (gate.queue.length >= MAX_QUEUE) {
      throw new Error("Arşiv kuyruğu dolu. Birkaç saniye sonra yeniden deneyin.");
    }
    await new Promise<void>((resolve, reject) => {
      const job = () => {
        opts.signal?.removeEventListener("abort", drop);
        resolve();
      };
      const drop = () => {
        const i = gate.queue.indexOf(job);
        if (i >= 0) {
          gate.queue.splice(i, 1);
          reject(new Error("İstek iptal edildi."));
        }
      };
      opts.signal?.addEventListener("abort", drop, { once: true });
      if (opts.first) gate.queue.unshift(job);
      else gate.queue.push(job);
    });
  } else {
    gate.active++;
  }
  try {
    return await fn();
  } finally {
    const next = gate.queue.shift();
    if (next) next();
    else gate.active--;
  }
}

// ---------------------------------------------------------------------------
// CORS yedekli istemci fetch katmanı
// ---------------------------------------------------------------------------
const CORS_PROXIES: { id: TransportId; label: string; build: (u: string) => string }[] = [
  {
    id: "cors.dev",
    label: "proxy.cors.dev",
    build: (u) => `https://proxy.cors.dev/raw?url=${encodeURIComponent(u)}`,
  },
  {
    id: "hexlet",
    label: "allorigins.hexlet.app",
    build: (u) => `https://allorigins.hexlet.app/raw?url=${encodeURIComponent(u)}`,
  },
  {
    id: "allorigins",
    label: "api.allorigins.win",
    build: (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  },
];

const TRANSPORT_LABEL: Record<TransportId, string> = {
  direct: "NASA doğrudan",
  "cors.dev": "Canlı (proxy.cors.dev)",
  hexlet: "Canlı (hexlet proxy)",
  allorigins: "Canlı (allOrigins)",
  custom: "Canlı (özel proxy)",
  local: "Yerleşik HEASARC arşivi",
};

let directCorsKnownBlocked = false;
let preferredProxyIndex = 0;
let lastLiveTransport: TransportId = "local";
let lastLiveStatus: { ok: boolean; latency: number; server: string | null; checkedAt: string } | null = null;
const statusListeners = new Set<() => void>();
let liveProbePromise: Promise<ArchiveStatus> | null = null;

export function subscribeArchiveStatus(fn: () => void) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

function combineSignal(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const t = AbortSignal.timeout(timeoutMs);
  if (!signal) return t;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([t, signal]);
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  t.addEventListener("abort", onAbort, { once: true });
  return ctl.signal;
}

/** Hedef URL'yi doğrudan veya çalışan ilk CORS proxy üzerinden getirir. */
export async function fetchRemote(
  targetUrl: string,
  opts: { timeout?: number; signal?: AbortSignal; headers?: Record<string, string> } = {},
): Promise<{ res: Response; transport: TransportId }> {
  const timeout = opts.timeout ?? 9000;
  const mode = settings.mode;

  if (mode === "local") {
    throw new Error("Yerel arşiv kipi seçili.");
  }

  // Özel proxy seçiliyse önce onu dene
  if (mode === "custom" && settings.customProxy) {
    const customUrl = settings.customProxy.includes("{url}")
      ? settings.customProxy.replace("{url}", encodeURIComponent(targetUrl))
      : settings.customProxy.endsWith("=") || settings.customProxy.endsWith("/")
        ? settings.customProxy + (settings.customProxy.endsWith("=") ? encodeURIComponent(targetUrl) : targetUrl)
        : `${settings.customProxy}${encodeURIComponent(targetUrl)}`;
    try {
      const res = await fetch(customUrl, {
        signal: combineSignal(timeout, opts.signal),
        headers: opts.headers,
      });
      if (res.ok || res.status === 404 || res.status === 403) {
        lastLiveTransport = "custom";
        return { res, transport: "custom" };
      }
    } catch (e) {
      // The catalog uses a typed timeout reason as well as the browser's
      // AbortError. An externally aborted signal must stop the fallback chain
      // regardless of which error object fetch used to reject.
      if (opts.signal?.aborted) throw e;
    }
  }

  // 1. Doğrudan istek (yalnızca daha önce CORS engeline takılmadıysa)
  if (!directCorsKnownBlocked) {
    try {
      const res = await fetch(targetUrl, {
        signal: combineSignal(3200, opts.signal),
        headers: opts.headers,
      });
      lastLiveTransport = "direct";
      return { res, transport: "direct" };
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      // CORS veya ağ engeli — bundan sonra doğrudan denemeyip konsolu kirletme
      directCorsKnownBlocked = true;
    }
  }

  // 2. Sırayla CORS proxy zinciri (en son çalışan proxy öncelikli)
  const order = [
    ...CORS_PROXIES.slice(preferredProxyIndex),
    ...CORS_PROXIES.slice(0, preferredProxyIndex),
  ];
  let lastErr: unknown = null;
  for (const px of order) {
    if (opts.signal?.aborted) throw new Error("İstek iptal edildi.");
    try {
      const res = await fetch(px.build(targetUrl), {
        signal: combineSignal(timeout, opts.signal),
      });
      if (res.ok || res.status === 404 || res.status === 403) {
        preferredProxyIndex = CORS_PROXIES.indexOf(px);
        lastLiveTransport = px.id;
        return { res, transport: px.id };
      }
      lastErr = new Error(`${px.label} ${res.status}`);
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("NASA sunucusuna ulaşılamadı.");
}

// ---------------------------------------------------------------------------
// Durum sorgulama (Görev çubuğu, Hakkında, Sistem İzleyici)
// ---------------------------------------------------------------------------
const LOCAL_STATUS: ArchiveStatus = {
  ok: true,
  live: false,
  mode: "auto",
  transport: "local",
  transportLabel: TRANSPORT_LABEL.local,
  latency: 0,
  server: "Yerleşik statik arşiv",
  checkedAt: new Date().toISOString(),
  active: 0,
  queued: 0,
  deskId: "",
};

export function getCachedStatus(): ArchiveStatus {
  const deskId = getDeskId();
  if (settings.mode === "local") {
    return {
      ...LOCAL_STATUS,
      mode: "local",
      checkedAt: lastLiveStatus?.checkedAt ?? LOCAL_STATUS.checkedAt,
      active: gate.active,
      queued: gate.queue.length,
      deskId,
    };
  }
  if (lastLiveStatus?.ok) {
    return {
      ok: true,
      live: true,
      mode: settings.mode,
      transport: lastLiveTransport,
      transportLabel: TRANSPORT_LABEL[lastLiveTransport],
      latency: lastLiveStatus.latency,
      server: lastLiveStatus.server,
      checkedAt: lastLiveStatus.checkedAt,
      active: gate.active,
      queued: gate.queue.length,
      deskId,
    };
  }
  return {
    ...LOCAL_STATUS,
    mode: settings.mode,
    latency: lastLiveStatus?.latency ?? 0,
    checkedAt: lastLiveStatus?.checkedAt ?? LOCAL_STATUS.checkedAt,
    active: gate.active,
    queued: gate.queue.length,
    deskId,
  };
}

export async function getArchiveStatus(force = false): Promise<ArchiveStatus> {
  const deskId = getDeskId();
  if (settings.mode === "local") {
    return { ...getCachedStatus(), deskId };
  }
  // İlk açılışta yerleşik arşiv her zaman kullanılabilir; ağ yoklamasını
  // otomatik olarak yapmayız. Kullanıcı açıkça yeniden yokladığında force=true
  // ile canlı bağlantı denetlenir.
  if (!force && !lastLiveStatus) return getCachedStatus();
  if (!force && lastLiveStatus && Date.now() - Date.parse(lastLiveStatus.checkedAt) < 60_000) {
    return getCachedStatus();
  }
  if (!force && liveProbePromise) return liveProbePromise;

  liveProbePromise = (async () => {
    const t0 = performance.now();
    const checkedAt = new Date().toISOString();
    try {
      const { res, transport } = await withSlot(
        async () => fetchRemote(originalUrl("README"), { timeout: 4500 }),
        { first: true },
      );
      const latency = Math.max(1, Math.round(performance.now() - t0));
      const server = res.headers.get("x-cors-upstream-server") || res.headers.get("server");
      if (res.ok) {
        lastLiveTransport = transport;
        lastLiveStatus = { ok: true, latency, server, checkedAt };
      } else {
        lastLiveStatus = { ok: false, latency, server: null, checkedAt };
      }
    } catch {
      lastLiveStatus = {
        ok: false,
        latency: Math.max(1, Math.round(performance.now() - t0)),
        server: null,
        checkedAt,
      };
    }
    statusListeners.forEach((f) => f());
    return { ...getCachedStatus(), deskId };
  })().finally(() => {
    liveProbePromise = null;
  });

  return liveProbePromise;
}

export function useArchiveStatus() {
  return useSyncExternalStore(subscribeArchiveStatus, getCachedStatus, () => ({ ...LOCAL_STATUS, deskId: "" }));
}

// ---------------------------------------------------------------------------
// Apache "Index of /FTP/..." HTML ayrıştırıcı
// ---------------------------------------------------------------------------
const decodeEntities = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

export function parseIndex(html: string): Entry[] {
  // Hem klasik Apache <pre><img ... alt="[DIR]"> <a href="..."> hem modern <table> dizinlerini destekler
  const out: Entry[] = [];
  const seen = new Set<string>();

  // Biçim 1: Klasik pre / img alt
  const re1 =
    /alt="\[[^\]]*\]">\s*<a href="([^"]+)">[^<]*<\/a>[ \t]*(\d{4}-\d\d-\d\d \d\d:\d\d)?[ \t]*([\d.]+[KMGTP]?|-)?/g;
  for (const m of html.matchAll(re1)) {
    let name = decodeEntities(m[1]);
    if (/^[/?]/.test(name) || name.startsWith("..")) continue;
    try {
      name = decodeURIComponent(name);
    } catch {
      /* zaten çözülmüş */
    }
    const d = name.endsWith("/");
    const clean = d ? name.slice(0, -1) : name;
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push({
      n: clean,
      d,
      m: m[2] ?? null,
      b: d || !m[3] || m[3] === "-" ? null : parseSize(m[3]),
    });
  }

  // Biçim 2: Tablo / genel Apache autoindex bağlantıları
  if (!out.length) {
    const re2 = /<a\s+href="([^"]+)"[^>]*>([^<]+)<\/a>([^<\n]*)/gi;
    for (const m of html.matchAll(re2)) {
      let name = decodeEntities(m[1]);
      if (/^[/?#]/.test(name) || name.startsWith("..") || name.startsWith("http")) continue;
      try {
        name = decodeURIComponent(name);
      } catch {
        /* zaten çözülmüş */
      }
      const d = name.endsWith("/");
      const clean = (d ? name.slice(0, -1) : name).trim();
      if (!clean || clean === "Parent Directory" || clean === "Name" || seen.has(clean)) continue;
      seen.add(clean);
      const tail = m[3] || "";
      const dm = /(\d{4}-\d\d-\d\d \d\d:\d\d)/.exec(tail);
      const sm = /(\d+(?:\.\d+)?[KMGTP]?)\s*(?:<|$)/i.exec(tail);
      out.push({
        n: clean,
        d,
        m: dm ? dm[1] : null,
        b: d || !sm ? null : parseSize(sm[1].toUpperCase()),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dizin listeleme (Canlı NASA + Yerleşik arşiv + IndexedDB önbelleği)
// ---------------------------------------------------------------------------
const TTL = 6 * 3600_000;
const REFRESH_FLOOR = 60_000;

export async function listDirectory(
  rawPath: string,
  opts: { refresh?: boolean; visit?: boolean; signal?: AbortSignal } = {},
): Promise<Listing> {
  let path = normalizePath(rawPath);
  if (path === null) throw new Error("Geçersiz klasör yolu.");
  if (path && !path.endsWith("/")) path += "/";

  if (opts.visit && path) {
    recordVisit(path).catch(() => {});
  }

  // Yerel kip seçiliyse doğrudan yerleşik arşiv dizinini kullan
  if (settings.mode === "local") {
    const bundled = await loadBundledIndex();
    const entries = bundled.dirs[path];
    if (entries) {
      const listing: Listing = {
        path,
        entries,
        fetchedAt: bundled.generatedAt,
        cached: true,
        stale: false,
        source: "local",
      };
      saveCachedListing(listing).catch(() => {});
      return listing;
    }
    const cached = await getCachedListing(path);
    if (cached) {
      return { path, entries: cached.entries, fetchedAt: cached.fetchedAt, cached: true, stale: false, source: "local" };
    }
    throw new Error("Bu alt klasör yerleşik arşiv dizininde yok. Canlı kip ile NASA'dan açmayı deneyin.");
  }

  // Bilinen yerleşik dizinleri önce yerel statik kopyadan açın. Böylece
  // çevrimdışı çalışma sırasında gereksiz NASA/proxy istekleri oluşmaz.
  // "NASA'dan yeniden oku" ise canlı kaynağı zorla dener; başarısız olursa
  // aşağıdaki yerleşik kopyaya yine döner.
  if (!opts.refresh) {
    const bundled = await loadBundledIndex().catch(() => null);
    const entries = bundled?.dirs[path];
    if (entries) {
      const listing: Listing = {
        path,
        entries,
        fetchedAt: bundled!.generatedAt,
        cached: true,
        stale: false,
        source: "local",
      };
      saveCachedListing(listing).catch(() => {});
      return listing;
    }
  }

  const cached = await getCachedListing(path);
  const age = cached ? Date.now() - Date.parse(cached.fetchedAt) : Infinity;
  if (cached && age < (opts.refresh ? REFRESH_FLOOR : TTL) && cached.entries.length) {
    return {
      path,
      entries: cached.entries,
      fetchedAt: cached.fetchedAt,
      cached: true,
      stale: false,
      source: "local",
    };
  }

  let liveErr: Error | null = null;
  try {
    const listing = await withSlot(
      async () => {
        const { res, transport } = await fetchRemote(originalUrl(path), { timeout: 9000, signal: opts.signal });
        if (res.status === 404) throw new Error("Bu klasör NASA arşivinde bulunamadı (404).");
        if (res.status === 403) throw new Error("NASA bu klasörü herkese açmamış (403).");
        if (!res.ok) throw new Error(`NASA sunucusu ${res.status} hatası verdi.`);
        const html = await res.text();
        if (!/<title>\s*Index of/i.test(html) && !/Parent Directory/i.test(html)) {
          throw new Error("Bu adres dosya listesi yerine bir web sayfası açıyor.");
        }
        const entries = parseIndex(html);
        const fetchedAt = new Date().toISOString();
        lastLiveTransport = transport;
        lastLiveStatus = { ok: true, latency: 100, server: res.headers.get("server"), checkedAt: fetchedAt };
        statusListeners.forEach((f) => f());
        return { path, entries, fetchedAt, cached: false, stale: false, source: "live" as const };
      },
      { first: true, signal: opts.signal },
    );
    saveCachedListing(listing).catch(() => {});
    return listing;
  } catch (e) {
    if ((e as Error).name === "AbortError" && opts.signal?.aborted) throw e;
    liveErr = e as Error;
  }

  // Canlı erişim başarısız → yerleşik arşiv kopyasına kesintisiz geç!
  try {
    const bundled = await loadBundledIndex();
    const entries = bundled.dirs[path];
    if (entries) {
      const listing: Listing = {
        path,
        entries,
        fetchedAt: bundled.generatedAt,
        cached: true,
        stale: false,
        source: "local",
      };
      saveCachedListing(listing).catch(() => {});
      return listing;
    }
  } catch {
    /* yerleşik dizin yüklenemedi */
  }

  // Önceden açılıp önbelleğe alınmış kopya varsa onu göster
  if (cached) {
    return {
      path,
      entries: cached.entries,
      fetchedAt: cached.fetchedAt,
      cached: true,
      stale: true,
      source: "local",
    };
  }

  throw new Error(
    liveErr?.message && liveErr.message.includes("404")
      ? "Bu klasör NASA arşivinde yok veya yerleşik dizinde bulunmuyor."
      : "NASA canlı bağlantısı kurulamadı ve bu klasör yerleşik arşiv kopyasında henüz yok. Bağlantı ayarlarından özel proxy ekleyebilir veya klasörü NASA'da açabilirsiniz.",
  );
}

// ---------------------------------------------------------------------------
// Dosya yükleme (Diskim ~/, Paket ~tmp/, Yerleşik örnekler, Canlı NASA)
// ---------------------------------------------------------------------------
export const MAX_FILE = 40 * 1024 * 1024;

export type LoadedFile = {
  bytes: Uint8Array;
  total: number;
  partial: boolean;
  source: "disk" | "package" | "live" | "local";
};

export async function loadArchiveFile(
  path: string,
  limit?: number,
  signal?: AbortSignal,
): Promise<LoadedFile> {
  if (path.startsWith("~/")) {
    const all = await diskRead(path.slice(2));
    return {
      bytes: limit ? all.subarray(0, limit) : all,
      total: all.length,
      partial: !!limit && all.length > limit,
      source: "disk",
    };
  }
  if (path.startsWith("~tmp/")) {
    const all = tempGet(path.slice(5));
    if (!all) throw new Error("Bu paket kapatılmış. Paketi yeniden açın.");
    return {
      bytes: limit ? all.subarray(0, limit) : all,
      total: all.length,
      partial: !!limit && all.length > limit,
      source: "package",
    };
  }

  const clean = normalizePath(path);
  if (clean === null || !clean || clean.endsWith("/")) throw new Error("Geçersiz dosya yolu.");

  const cap = Math.min(limit ?? MAX_FILE, MAX_FILE);
  const tryBundled = async (): Promise<LoadedFile | null> => {
    const rel = bundledRelPath(clean);
    if (!rel) return null;
    const url = bundledAssetUrl(clean)!;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    const sliced = limit && buf.length > cap ? buf.subarray(0, cap) : buf;
    return { bytes: sliced, total: buf.length, partial: sliced.length < buf.length, source: "local" };
  };

  if (settings.mode === "local") {
    const b = await tryBundled();
    if (b) return b;
    const cached = !limit ? await getCachedFile(clean) : null;
    if (cached) return { ...cached, partial: false, source: "local" };
    throw new Error("Bu dosya yerleşik örnek arşivde yok. Canlı kip ile NASA'dan almayı deneyin.");
  }

  // Auto kipinde bilinen statik dosyayı canlı sunucudan önce yerelden açın.
  // Özellikle görsel küçük resimleri ve örnek FITS dosyaları tamamen çevrimdışı
  // kullanılabilir; bilinmeyen dosyalarda canlı deneme devam eder.
  if (settings.mode === "auto") {
    const b = await tryBundled();
    if (b) return b;
  }

  // Önbellek (tam dosya isteniyorsa)
  if (!limit) {
    const cached = await getCachedFile(clean);
    if (cached) return { ...cached, partial: false, source: "local" };
  }

  // Canlı NASA denemesi
  let liveErr: Error | null = null;
  try {
    const got = await withSlot(
      async (): Promise<{ bytes: Uint8Array; total: number }> => {
        const headers: Record<string, string> = {};
        if (limit) headers.Range = `bytes=0-${cap - 1}`;
        const { res } = await fetchRemote(originalUrl(clean), { timeout: 15_000, signal, headers });
        if (res.status === 404) throw new Error("Bu dosya NASA arşivinde yok (404).");
        if (!res.ok && res.status !== 206) throw new Error(`NASA sunucusu ${res.status} hatası verdi.`);

        const range = res.headers.get("content-range")?.split("/")[1];
        const len = Number(range ?? res.headers.get("content-length") ?? 0);
        if (!limit && len > MAX_FILE) {
          throw new Error("Dosya önizleme sınırından (40 MB) büyük. NASA'dan doğrudan indirebilirsiniz.");
        }
        const raw = new Uint8Array(await res.arrayBuffer());
        const bytes = raw.length > cap ? raw.subarray(0, cap) : raw;
        return { bytes, total: len || raw.length };
      },
      { signal },
    );
    if (!limit && got.bytes.length <= 15 * 1024 * 1024) {
      saveCachedFile(clean, got.bytes, got.total).catch(() => {});
    }
    return { ...got, partial: got.bytes.length < got.total, source: "live" };
  } catch (e) {
    if ((e as Error).name === "AbortError" && signal?.aborted) throw e;
    liveErr = e as Error;
  }

  // Canlı erişim başarısız → yerleşik örneğe geç!
  const b = await tryBundled();
  if (b) return b;

  // Önbellekte kopyası varsa onu kullan
  if (limit) {
    const cached = await getCachedFile(clean);
    if (cached) {
      const sliced = cached.bytes.subarray(0, cap);
      return { bytes: sliced, total: cached.total, partial: sliced.length < cached.total, source: "local" };
    }
  }

  throw new Error(
    liveErr?.message && (liveErr.message.includes("404") || liveErr.message.includes("40 MB"))
      ? liveErr.message
      : "Dosya alınamadı. NASA canlı bağlantısı kurulamadı ve bu dosya yerleşik örneklerde yer almıyor.",
  );
}

// ---------------------------------------------------------------------------
// Görsel URL çözümleyici (<img> ve küçük resimler için)
// ---------------------------------------------------------------------------
const localBlobUrls = new Map<string, string>();

export async function resolveDisplayImageUrl(path: string): Promise<string> {
  if (path.startsWith("~/") || path.startsWith("~tmp/")) {
    const hit = localBlobUrls.get(path);
    if (hit) return hit;
    const { bytes } = await loadArchiveFile(path);
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    const mime =
      ext === "png"
        ? "image/png"
        : ext === "jpg" || ext === "jpeg"
          ? "image/jpeg"
          : ext === "gif"
            ? "image/gif"
            : "application/octet-stream";
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    localBlobUrls.set(path, url);
    return url;
  }

  const clean = normalizePath(path) ?? path;
  // Yerleşik statik görseller her zaman anında ve CORS'suz yüklenir
  const bundled = bundledAssetUrl(clean);
  if (bundled) return bundled;

  // Önbellekte blob varsa kullan
  const cachedBlob = localBlobUrls.get(clean);
  if (cachedBlob) return cachedBlob;

  // Canlı görsel: çalışan proxy veya doğrudan NASA URL'si
  const target = originalUrl(clean);
  if (settings.mode === "local") {
    return generateFallbackAstronomyDataUrl(clean);
  }
  if (lastLiveTransport === "direct" && !directCorsKnownBlocked) return target;
  if (settings.mode === "custom" && settings.customProxy) {
    return settings.customProxy.includes("{url}")
      ? settings.customProxy.replace("{url}", encodeURIComponent(target))
      : `${settings.customProxy}${encodeURIComponent(target)}`;
  }
  const px = CORS_PROXIES[preferredProxyIndex] ?? CORS_PROXIES[0];
  return px.build(target);
}

/** Canlı görsel yüklenemezse bozuk ikon yerine temiz astronomik önizleme üretir. */
export function generateFallbackAstronomyDataUrl(seedStr: string): string {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  const cx = 80 + ((h >>> 0) % 80);
  const cy = 55 + (((h >>> 8) >>> 0) % 50);
  const r1 = 16 + (((h >>> 16) >>> 0) % 28);
  const r2 = 8 + (((h >>> 20) >>> 0) % 16);
  const dots = Array.from({ length: 14 }, (_, i) => {
    const x = ((h >>> (i % 12)) * (i + 7) * 19) % 200;
    const y = ((h >>> ((i + 4) % 12)) * (i + 3) * 13) % 130;
    const r = 1.2 + (i % 3) * 0.9;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#ff9a3c" opacity="${0.25 + (i % 4) * 0.16}"/>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160">
    <rect width="240" height="160" fill="#090405"/>
    <circle cx="${cx}" cy="${cy}" r="${r1}" fill="#b93413" opacity="0.35"/>
    <circle cx="${cx}" cy="${cy}" r="${r2}" fill="#ff9a3c" opacity="0.72"/>
    <circle cx="${cx}" cy="${cy}" r="4" fill="#fff2cc"/>
    ${dots}
    <rect x="4" y="4" width="232" height="152" fill="none" stroke="#175054" stroke-width="1" opacity="0.6"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function getFileMime(path: string): string {
  return bundledMime(path);
}

// ---------------------------------------------------------------------------
// HEASARC W3Browse web sayfası okuyucu (WebApp — sunucusuz)
// ---------------------------------------------------------------------------
const WEB_HOSTS = new Set(["heasarc.gsfc.nasa.gov", "legacy.gsfc.nasa.gov"]);
const WEB_BLOCKED = /^\/(FTP|cgi-bin|cgi-perl|db-perl|xamin|vo|uadb|srvlogin|Tools\/xraybg)(\/|$)/i;

export type WebPageResult = {
  url: string;
  type: string;
  text: string;
  total: number;
  source: "live" | "local";
};

export async function fetchWebPage(raw: string): Promise<WebPageResult> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("Geçersiz adres. Örnek: https://heasarc.gsfc.nasa.gov/W3Browse/einstein/sssraw.html");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:")
    throw new Error("Yalnızca http/https adresleri açılır.");
  if (!WEB_HOSTS.has(u.hostname))
    throw new Error("Yalnızca heasarc.gsfc.nasa.gov ve legacy.gsfc.nasa.gov adresleri açılır.");
  if (WEB_BLOCKED.test(u.pathname))
    throw new Error("Bu bölüm robots.txt ile kapalı; doğrudan tarayıcıdan açmanız gerekir.");
  if (u.pathname.includes("|")) u = new URL(u.origin + u.pathname.split("|")[0] + u.search);

  const tryLocalWeb = async (): Promise<WebPageResult | null> => {
    const rel = bundledWebRelPath(u.toString());
    if (!rel) return null;
    const { assetUrl } = await import("./paths");
    const res = await fetch(assetUrl(rel));
    if (!res.ok) return null;
    const text = await res.text();
    return { url: u.toString(), type: "text/html; charset=utf-8", text, total: text.length, source: "local" };
  };

  if (settings.mode === "local") {
    const local = await tryLocalWeb();
    if (local) return local;
    throw new Error("Bu sayfa yerleşik W3Browse kopyasında yok. Canlı kip ile deneyin.");
  }

  // Yerleşik katalog sayfalarını auto kipinde de önce statik kopyadan verin.
  if (settings.mode === "auto") {
    const local = await tryLocalWeb();
    if (local) return local;
  }

  let liveErr: Error | null = null;
  try {
    const res = await withSlot(
      async () => {
        const { res: r } = await fetchRemote(u.toString(), { timeout: 10_000 });
        if (!r.ok) throw new Error(`${u.hostname} ${r.status} yanıt verdi.`);
        return r;
      },
      { first: true },
    );
    const type = res.headers.get("content-type") ?? "text/plain";
    if (!/^(text\/|application\/(json|xml|xhtml))/i.test(type))
      throw new Error("Bu adres bir web sayfası değil; dosya olarak indirin.");
    const buf = new Uint8Array(await res.arrayBuffer());
    const total = Number(res.headers.get("content-length")) || buf.length;
    const slice = buf.subarray(0, 2_000_000);
    const text = new TextDecoder("utf-8", { fatal: false }).decode(slice);
    return { url: u.toString(), type, text, total, source: "live" };
  } catch (e) {
    liveErr = e as Error;
  }

  const local = await tryLocalWeb();
  if (local) return local;
  throw new Error(
    liveErr?.message
      ? `${liveErr.message} (Yerleşik W3Browse kataloglarından birini seçebilir veya NASA'da yeni sekmede açabilirsiniz.)`
      : "Sayfa alınamadı.",
  );
}

// ---------------------------------------------------------------------------
// Yerel dizin istatistikleri ve arama (Kontrol Paneli + Ara + Terminal)
// ---------------------------------------------------------------------------
export async function getLocalStats(): Promise<StorageStats> {
  await hydrateListings();
  const bundled = await loadBundledIndex().catch(() => ({ generatedAt: "", dirs: {} as Record<string, Entry[]> }));
  const merged = new Map<string, Entry[]>();
  for (const [p, es] of Object.entries(bundled.dirs)) merged.set(p, es);
  for (const [p, rec] of await hydrateListings()) merged.set(p, rec.entries);

  const kindCounts = new Map<Kind, number>();
  let dirs = 0;
  let files = 0;
  let bytes = 0;
  for (const [, entries] of merged) {
    dirs++;
    for (const e of entries) {
      if (e.d) continue;
      files++;
      bytes += e.b ?? 0;
      const k = classify(e.n);
      kindCounts.set(k, (kindCounts.get(k) ?? 0) + 1);
    }
  }
  const recent = await getRecentVisits(8);
  return {
    dirs,
    files,
    bytes,
    kinds: [...kindCounts.entries()]
      .map(([kind, n]) => ({ kind, n }))
      .sort((a, b) => b.n - a.n),
    recent,
  };
}

export async function searchLocalArchive(
  rawQ: string,
): Promise<{ results: { path: string; e: Entry }[]; more: boolean }> {
  const q = rawQ.trim().toLowerCase();
  if (q.length < 2) return { results: [], more: false };
  await hydrateListings();
  const bundled = await loadBundledIndex().catch(() => ({ generatedAt: "", dirs: {} as Record<string, Entry[]> }));
  const merged = new Map<string, Entry[]>();
  for (const [p, es] of Object.entries(bundled.dirs)) merged.set(p, es);
  for (const [p, rec] of await memListings()) merged.set(p, rec.entries);

  const hits: { path: string; e: Entry }[] = [];
  for (const [p, entries] of merged) {
    for (const e of entries) {
      if (e.n.toLowerCase().includes(q) || `${p}${e.n}`.toLowerCase().includes(q)) {
        hits.push({ path: p, e });
      }
    }
  }
  hits.sort((a, b) => {
    if (a.e.d !== b.e.d) return a.e.d ? -1 : 1;
    if (a.path.length !== b.path.length) return a.path.length - b.path.length;
    return a.path.localeCompare(b.path) || a.e.n.localeCompare(b.e.n);
  });
  return { results: hits.slice(0, 200), more: hits.length > 200 };
}

async function memListings() {
  return hydrateListings();
}

export function subscribeLocalStats(fn: () => void) {
  return subscribeStats(fn);
}

// ---------------------------------------------------------------------------
// Galeri tarama motoru (Galeri → Tüm arşiv — 100% tarayıcı içi IndexedDB)
// ---------------------------------------------------------------------------
const SKIP_CRAWL = /^(temp|dev|develop|lost\+found|\.snapshot|checksum|previous|current|quicklook)$/i;
const crawlState = { running: false, queue: [] as string[], seeded: false };

async function ensureCrawlSeeded() {
  if (crawlState.seeded) return;
  const bundled = await loadBundledIndex();
  const { dirs } = await getCrawlSets();
  for (const [dirPath, entries] of Object.entries(bundled.dirs)) {
    if (dirs.has(dirPath)) continue;
    const imgs = entries
      .filter((e) => !e.d && (classify(e.n) === "image" || (classify(e.n) === "fits" && (e.b ?? 0) <= 30 * 1024 * 1024)))
      .map((e) => ({ path: dirPath + e.n, dir: dirPath, size: e.b ?? 0, mtime: e.m, fits: classify(e.n) === "fits" ? 1 : 0 }));
    await recordCrawlBatch(dirPath, imgs);
  }
  if (!crawlState.queue.length) {
    const rootEntries = bundled.dirs[""] ?? [];
    crawlState.queue = rootEntries
      .filter((e) => e.d && !SKIP_CRAWL.test(e.n))
      .map((e) => `${e.n}/`)
      .filter((p) => !dirs.has(p));
  }
  crawlState.seeded = true;
}

export type GalleryQueryResult = {
  items: CrawlImage[];
  total: number;
  dirs: { dir: string; n: number; fits: number }[];
};

export async function queryGalleryImages(opts: {
  q?: string;
  dir?: string;
  offset?: number;
}): Promise<GalleryQueryResult> {
  await ensureCrawlSeeded();
  const { images } = await getCrawlSets();
  const q = (opts.q ?? "").trim().toLowerCase();
  const dir = (opts.dir ?? "").trim();
  const offset = Math.max(0, opts.offset ?? 0);

  const dirCounts = new Map<string, { n: number; fits: number }>();
  const filtered: CrawlImage[] = [];
  for (const im of images.values()) {
    const dc = dirCounts.get(im.dir) ?? { n: 0, fits: 0 };
    dc.n++;
    dc.fits += im.fits;
    dirCounts.set(im.dir, dc);
    if (dir && im.dir !== dir) continue;
    if (q && !im.path.toLowerCase().includes(q)) continue;
    filtered.push(im);
  }
  filtered.sort((a, b) => b.foundAt.localeCompare(a.foundAt) || a.path.localeCompare(b.path));
  return {
    items: filtered.slice(offset, offset + 60),
    total: filtered.length,
    dirs: [...dirCounts.entries()]
      .map(([d, s]) => ({ dir: d, n: s.n, fits: s.fits }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 40),
  };
}

export async function crawlGalleryBudget(budget = 40): Promise<{
  busy: boolean;
  dirsRead: number;
  filesSeen: number;
  found: number;
  totalImages: number;
  totalDirs: number;
  more: boolean;
  source: "live" | "local";
}> {
  if (crawlState.running) {
    return { busy: true, dirsRead: 0, filesSeen: 0, found: 0, totalImages: 0, totalDirs: 0, more: true, source: "local" };
  }
  crawlState.running = true;
  try {
    await ensureCrawlSeeded();
    const { dirs } = await getCrawlSets();
    const bundled = await loadBundledIndex().catch(() => ({ generatedAt: "", dirs: {} as Record<string, Entry[]> }));
    let dirsRead = 0;
    let filesSeen = 0;
    let found = 0;
    let usedLive = false;
    const maxBudget = Math.min(120, Math.max(5, budget));

    // Eğer yerel dizinde tüm yerleşik klasörler tarandıysa ve canlı kipteysek kökten taze klasörler ekle
    if (!crawlState.queue.length && settings.mode !== "local") {
      try {
        const root = await listDirectory("", { refresh: true });
        for (const e of root.entries) {
          if (e.d && !SKIP_CRAWL.test(e.n) && !dirs.has(`${e.n}/`)) crawlState.queue.push(`${e.n}/`);
        }
        usedLive = root.source === "live";
      } catch {
        /* yerel kalır */
      }
    }

    // Kuyruk hâlâ boşsa yerleşik dizindeki taranmamış alt klasörleri ekle
    if (!crawlState.queue.length) {
      for (const [p, entries] of Object.entries(bundled.dirs)) {
        for (const e of entries) {
          if (e.d && !SKIP_CRAWL.test(e.n)) {
            const sub = `${p}${e.n}/`;
            if (!dirs.has(sub) && bundled.dirs[sub]) crawlState.queue.push(sub);
          }
        }
      }
    }

    let iter = 0;
    while (dirsRead < maxBudget && crawlState.queue.length && iter < maxBudget * 2) {
      iter++;
      const dir = crawlState.queue.shift()!;
      if (dirs.has(dir)) continue;
      let listing: Listing | null = null;
      try {
        listing = await listDirectory(dir);
        if (listing.source === "live") usedLive = true;
      } catch {
        await recordCrawlBatch(dir, []);
        continue;
      }
      dirsRead++;
      const depth = dir.split("/").filter(Boolean).length;
      const newImgs: Omit<CrawlImage, "kind" | "foundAt">[] = [];
      for (const e of listing.entries) {
        if (e.d) {
          if (depth < 6 && !SKIP_CRAWL.test(e.n) && !dirs.has(`${dir}${e.n}/`)) {
            crawlState.queue.push(`${dir}${e.n}/`);
          }
          continue;
        }
        filesSeen++;
        const k = classify(e.n);
        if (k === "image" || (k === "fits" && (e.b ?? 0) <= 30 * 1024 * 1024)) {
          newImgs.push({ path: dir + e.n, dir, size: e.b ?? 0, mtime: e.m, fits: k === "fits" ? 1 : 0 });
        }
      }
      found += newImgs.length;
      await recordCrawlBatch(dir, newImgs);
    }

    const after = await getCrawlSets();
    return {
      busy: false,
      dirsRead,
      filesSeen,
      found,
      totalImages: after.images.size,
      totalDirs: after.dirs.size,
      more: crawlState.queue.length > 0,
      source: usedLive ? "live" : "local",
    };
  } finally {
    crawlState.running = false;
  }
}
