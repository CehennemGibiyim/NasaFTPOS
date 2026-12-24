import { classify, originalUrl, parseSize, ARCHIVE_URL, type Entry, type Listing } from "@/lib/archive";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * Arşivin README dosyası en fazla 1-2 paralel oturum istiyor.
 * Tüm NASA istekleri bu iki kişilik kuyruktan geçer; dizin istekleri öne alınır.
 */
const MAX_PARALLEL = 2;
const MAX_QUEUE = 80;
const UA = "HEASARC-Masaustu/1.0 (interactive archive browser; user-driven requests only)";

export class UpstreamError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

type Job = () => void;
const g = globalThis as typeof globalThis & { __gate?: { active: number; queue: Job[] } };
const gate = (g.__gate ??= { active: 0, queue: [] });

async function withSlot<T>(fn: () => Promise<T>, opts: { first?: boolean; signal?: AbortSignal }) {
  if (gate.active >= MAX_PARALLEL) {
    if (gate.queue.length >= MAX_QUEUE)
      throw new UpstreamError("Arşiv kuyruğu dolu. Birkaç saniye sonra yeniden deneyin.", 503);
    await new Promise<void>((resolve, reject) => {
      const job: Job = () => {
        opts.signal?.removeEventListener("abort", drop);
        resolve();
      };
      const drop = () => {
        const i = gate.queue.indexOf(job);
        if (i >= 0) {
          gate.queue.splice(i, 1);
          reject(new UpstreamError("İstek iptal edildi.", 499));
        }
      };
      if (opts.signal?.aborted) return reject(new UpstreamError("İstek iptal edildi.", 499));
      opts.signal?.addEventListener("abort", drop, { once: true });
      if (opts.first) gate.queue.unshift(job);
      else gate.queue.push(job);
    });
    // Yer, bırakan iş tarafından devredildi; sayaç değişmez.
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

async function request(url: string, init: RequestInit, timeout: number, signal?: AbortSignal) {
  const limit = AbortSignal.timeout(timeout);
  try {
    const res = await fetch(url, {
      ...init,
      headers: { "User-Agent": UA, ...init.headers },
      signal: signal ? AbortSignal.any([limit, signal]) : limit,
      cache: "no-store",
    });
    if (!res.url.startsWith(ARCHIVE_URL)) {
      await res.body?.cancel();
      throw new UpstreamError("Bu adres arşivin dışına yönlendiriyor.", 400);
    }
    return res;
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    throw new UpstreamError(
      limit.aborted ? "NASA sunucusu zamanında yanıt vermedi." : "NASA sunucusuna ulaşılamadı.",
      limit.aborted ? 504 : 502,
    );
  }
}

const decodeEntities = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

export function parseIndex(html: string): Entry[] {
  const re =
    /alt="\[[^\]]*\]">\s*<a href="([^"]+)">[^<]*<\/a>[ \t]*(\d{4}-\d\d-\d\d \d\d:\d\d)?[ \t]*([\d.]+[KMGTP]?|-)?/g;
  const out: Entry[] = [];
  for (const m of html.matchAll(re)) {
    let name = decodeEntities(m[1]);
    if (/^[/?]/.test(name) || name.startsWith("..")) continue;
    try {
      name = decodeURIComponent(name);
    } catch {
      /* ad zaten çözülmüş */
    }
    const d = name.endsWith("/");
    out.push({
      n: d ? name.slice(0, -1) : name,
      d,
      m: m[2] ?? null,
      b: d || !m[3] || m[3] === "-" ? null : parseSize(m[3]),
    });
  }
  return out;
}

const TTL = 6 * 3600_000;
const REFRESH_FLOOR = 60_000;

export async function getListing(
  path: string,
  refresh: boolean,
  signal?: AbortSignal,
): Promise<Listing> {
  const [row] = await db.select().from(listings).where(eq(listings.path, path)).limit(1);
  const age = row ? Date.now() - row.fetchedAt.getTime() : Infinity;
  const fromRow = (stale: boolean): Listing => ({
    path,
    entries: row.entries,
    fetchedAt: row.fetchedAt.toISOString(),
    cached: true,
    stale,
  });
  if (row && age < (refresh ? REFRESH_FLOOR : TTL)) return fromRow(false);

  let entries: Entry[];
  try {
    entries = await withSlot(
      async () => {
        const res = await request(originalUrl(path), {}, 25_000, signal);
        if (res.status === 404) throw new UpstreamError("Bu klasör arşivde yok.", 404);
        if (res.status === 403) throw new UpstreamError("NASA bu klasörü herkese açmamış.", 403);
        if (!res.ok) throw new UpstreamError(`NASA sunucusu ${res.status} hatası verdi.`);
        const html = await res.text();
        if (!/<title>\s*Index of/i.test(html))
          throw new UpstreamError(
            "Bu adres dosya listesi yerine bir web sayfası açıyor. NASA'daki özgün adresinden görüntüleyin.",
            422,
          );
        return parseIndex(html);
      },
      { first: true, signal },
    );
  } catch (e) {
    const gone = e instanceof UpstreamError && [403, 404, 422, 499].includes(e.status);
    if (row && !gone) return fromRow(true);
    throw e;
  }

  const kinds: Record<string, number> = {};
  let totalBytes = 0;
  let dirCount = 0;
  for (const e of entries) {
    if (e.d) {
      dirCount++;
      continue;
    }
    const k = classify(e.n);
    kinds[k] = (kinds[k] ?? 0) + 1;
    totalBytes += e.b ?? 0;
  }
  const values = {
    entries,
    kinds,
    dirCount,
    fileCount: entries.length - dirCount,
    totalBytes,
    fetchedAt: new Date(),
  };
  await db
    .insert(listings)
    .values({ path, ...values })
    .onConflictDoUpdate({ target: listings.path, set: values });
  return { path, entries, fetchedAt: values.fetchedAt.toISOString(), cached: false, stale: false };
}

export const MAX_FILE = 40 * 1024 * 1024;

export async function getFile(path: string, bytes: number | null, signal?: AbortSignal) {
  return withSlot(
    async () => {
      const cap = Math.min(bytes ?? MAX_FILE, MAX_FILE);
      const res = await request(
        originalUrl(path),
        // gzip dosyaları aktarım sıkıştırmasıyla karışmasın
        { headers: { "Accept-Encoding": "identity", ...(bytes ? { Range: `bytes=0-${cap - 1}` } : {}) } },
        120_000,
        signal,
      );
      if (res.status === 404) throw new UpstreamError("Bu dosya arşivde yok.", 404);
      if (!res.ok) throw new UpstreamError(`NASA sunucusu ${res.status} hatası verdi.`);
      const range = res.headers.get("content-range")?.split("/")[1];
      const length = Number(range ?? res.headers.get("content-length") ?? 0);
      if (!bytes && length > MAX_FILE) {
        await res.body?.cancel();
        throw new UpstreamError("Dosya önizleme sınırından (40 MB) büyük. NASA'dan indirebilirsiniz.", 413);
      }
      const chunks: Uint8Array[] = [];
      let got = 0;
      const reader = res.body!.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(got + value.length > cap ? value.subarray(0, cap - got) : value);
          got += value.length;
          if (got >= cap) {
            await reader.cancel();
            break;
          }
        }
      } catch {
        throw new UpstreamError("Aktarım yarıda kesildi. Yeniden deneyin.");
      }
      const body = Buffer.concat(chunks);
      return { body, total: length || body.length };
    },
    { signal },
  );
}

type Status = { ok: boolean; latency: number; server: string | null; checkedAt: string };
let lastStatus: Status | null = null;

export async function getStatus(): Promise<Status & { active: number; queued: number }> {
  if (!lastStatus || Date.now() - Date.parse(lastStatus.checkedAt) > 60_000) {
    lastStatus = await withSlot(
      async () => {
        const t = performance.now();
        const checkedAt = new Date().toISOString();
        try {
          const r = await request(originalUrl("README"), { method: "HEAD" }, 10_000);
          return {
            ok: r.ok,
            latency: Math.round(performance.now() - t),
            server: r.headers.get("server"),
            checkedAt,
          };
        } catch {
          return { ok: false, latency: Math.round(performance.now() - t), server: null, checkedAt };
        }
      },
      { first: true },
    );
  }
  return { ...lastStatus, active: gate.active, queued: gate.queue.length };
}

const ID_RE = /^[0-9a-f-]{20,40}$/i;

/** Masaüstü kimliği: önce başlık, sonra çerez. İkisi de yoksa yeni kimlik üretir. */
export function deskOf(req: Request): string | null {
  const h = req.headers.get("x-desk-id") ?? "";
  if (ID_RE.test(h)) return h;
  const m = /(?:^|;\s*)desk_id=([0-9a-f-]{20,40})/i.exec(req.headers.get("cookie") ?? "");
  return m ? m[1] : null;
}

export function newDeskId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Kimlik yoksa yenisini üretip Set-Cookie ile.bindings koyar. */
export function ensureDesk(req: Request, res: Response): string {
  let id = deskOf(req);
  if (!id) {
    id = newDeskId();
    res.headers.append(
      "Set-Cookie",
      `desk_id=${id}; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
  }
  return id;
}

export function fail(e: unknown) {
  if (e instanceof UpstreamError)
    return Response.json({ error: e.message }, { status: e.status === 499 ? 400 : e.status });
  console.error(e);
  return Response.json({ error: "Sunucuda beklenmeyen bir hata oluştu." }, { status: 500 });
}

/** W3Browse gibi herkese açık heasarc sayfalarını okur (robots.txt'e saygılı). */
const WEB_HOSTS = new Set(["heasarc.gsfc.nasa.gov", "legacy.gsfc.nasa.gov"]);
const WEB_BLOCKED = /^\/(FTP|cgi-bin|cgi-perl|db-perl|xamin|vo|uadb|srvlogin|Tools\/xraybg)(\/|$)/i;

export async function proxyPage(raw: string): Promise<{ url: string; type: string; text: string; total: number }> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new UpstreamError("Geçersiz adres.", 400);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new UpstreamError("Yalnızca http/https adresleri açılır.", 400);
  if (!WEB_HOSTS.has(u.hostname)) throw new UpstreamError("Yalnızca heasarc.gsfc.nasa.gov adresleri bu uygulamada açılır.", 400);
  if (WEB_BLOCKED.test(u.pathname)) throw new UpstreamError("Bu bölüm robots.txt ile kapalı; tarayıcıdan açın.", 403);
  // W3Browse sorgu eki: ...html|2020-07-23 20:03:40|... gerçek sayfayı bulamaz, uzantıyı bırak
  if (u.pathname.includes("|")) u = new URL(u.origin + u.pathname.split("|")[0] + u.search);
  const res = await withSlot(async () => {
    const r = await fetch(u, {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(30_000),
      redirect: "follow",
      cache: "no-store",
    });
    if (!r.ok) throw new UpstreamError(`${u.hostname} ${r.status} yanıt verdi.`);
    return r;
  }, { first: true });
  const type = res.headers.get("content-type") ?? "text/plain";
  if (!/^(text\/|application\/(json|xml|xhtml))/i.test(type))
    throw new UpstreamError("Bu adres bir web sayfası değil; dosya olarak indirin.", 415);
  const buf = Buffer.from(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
  const total = Number(res.headers.get("content-length")) || buf.length;
  const text = buf.subarray(0, 2_000_000).toString("latin1");
  return { url: u.toString(), type, text, total };
}
