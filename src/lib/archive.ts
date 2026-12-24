/** Tarayıcının kullandığı HEASARC arşiv kuralları ve yol yardımcıları. */
export const ARCHIVE_URL = "https://heasarc.gsfc.nasa.gov/FTP/";

export type Entry = {
  /** ad (dizinlerde sondaki / olmadan) */
  n: string;
  /** dizin mi */
  d: boolean;
  /** son değişiklik, "YYYY-MM-DD HH:mm" */
  m: string | null;
  /** yaklaşık bayt; sunucu "6.2K" gibi yuvarlanmış değer verir */
  b: number | null;
};

export type Listing = {
  path: string;
  entries: Entry[];
  fetchedAt: string;
  cached: boolean;
  stale: boolean;
  /** "live" = NASA'dan canlı alındı, "local" = yerleşik HEASARC kopyası */
  source?: "live" | "local";
};

export type Kind = "dir" | "image" | "fits" | "text" | "pdf" | "archive" | "other";

export const KIND_LABEL: Record<Kind, string> = {
  dir: "Klasör",
  image: "Görsel",
  fits: "FITS verisi",
  text: "Metin",
  pdf: "PDF",
  archive: "Paket",
  other: "Diğer",
};

const FITS =
  /\.(fits?|fts|ft1|ft2|evt|img|lc|pha|pha2|pi|rmf|rsp|rsp2|arf|hk|att|mkf|orb|gti|cat|expo|sky|fz)$/i;

export function classify(name: string): Kind {
  if (/\.(tar|tgz|zip|z|bz2|xz|rpm|deb|conda|dmg|pkg)$/i.test(name) || /\.tar\.\w+$/i.test(name))
    return "archive";
  const base = name.replace(/\.gz$/i, "");
  if (base === name && /\.(gif|jpe?g|png)$/i.test(name)) return "image";
  if (FITS.test(base)) return "fits";
  if (base === name && /\.pdf$/i.test(name)) return "pdf";
  if (
    /\.(txt|html?|log|dat|tdat|asc|ascii|lis|lst|par|md|csv|json|xml|c|cc|cpp|cxx|h|hh|f|for|f77|f90|inc|py|pl|pm|pro|java|js|css|sh|csh|tcl|awk|xco|xcm|cfg|cnf|conf|sum|md5|sha256|caldb|config|bib|tex|sty|ps|eps|hlp|help|guide|man|doc|mdl|area|special|idx|dict|com|mod|list|template|tpl|cmake|ya?ml|toml|mk|am|ac|in|spec|patch|diff|sys|lin|l|y|i|1|shf)$/i.test(
      base,
    ) ||
    /^(readme|00readme|ftp_|changes|license|copyright|index|release|install|makefile|copying|authors|news|todo|manifest|contents|configure|version)/i.test(base)
  )
    return "text";
  return /\.gz$/i.test(name) ? "archive" : "other";
}

/** Yolu temizler; arşiv kökünün dışına çıkabilecek her şeyi reddeder. */
export function normalizePath(raw: string): string | null {
  const p = raw.replace(/^\/+/, "").replace(/\/{2,}/g, "/");
  if (p.length > 1000 || /[\\?#\u0000-\u001f]/.test(p)) return null;
  if (p.split("/").some((s) => s === ".." || s === ".")) return null;
  return p;
}

export const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
/** ~/ kullanıcının diski, ~tmp/ açılmış paket; ikisi de arşivde değildir. */
export const isLocal = (p: string) => p.startsWith("~");
export const showPath = (p: string) =>
  p.startsWith("~/") ? `/home/${p.slice(2)}` : p.startsWith("~tmp/") ? `paket: ${p.slice(5)}` : `/${p}`;
export const originalUrl = (p: string) => ARCHIVE_URL + encodePath(p);
export const baseName = (p: string) => p.replace(/\/$/, "").split("/").pop() || "/";
export const parentOf = (p: string) => p.replace(/[^/]+\/?$/, "");

export function formatBytes(b: number | null | undefined): string {
  if (b == null) return "–";
  const u = ["B", "KB", "MB", "GB", "TB", "PB"];
  let i = 0;
  let v = b;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString("tr-TR", { maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 })} ${u[i]}`;
}

export function parseSize(s: string): number | null {
  const m = /^([\d.]+)([KMGTP]?)$/.exec(s);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * 1024 ** " KMGTP".indexOf(m[2] || " "));
}

/** Bugüne göre kaç gün önce güncellendiği */
export function relativeDay(m: string | null): string {
  if (!m) return "–";
  const days = Math.floor((Date.now() - Date.parse(m.replace(" ", "T") + "Z")) / 864e5);
  if (!Number.isFinite(days)) return m;
  if (days <= 0) return "bugün";
  if (days === 1) return "dün";
  if (days < 45) return `${days} gün önce`;
  if (days < 700) return `${Math.round(days / 30.4)} ay önce`;
  return `${Math.round(days / 365.25)} yıl önce`;
}
