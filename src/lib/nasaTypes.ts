export const NASA_DOMAINS = [
  { id: "astrophysics", label: "Astrofizik", short: "A", color: "#8cc8ff" },
  { id: "heliophysics", label: "Heliophysics", short: "H", color: "#ffd36a" },
  { id: "planetary", label: "Gezegen Bilimi", short: "P", color: "#d5a6ff" },
  { id: "earth", label: "Dünya Bilimi", short: "E", color: "#75d6a0" },
  { id: "biological", label: "Biyoloji ve Fizik", short: "B", color: "#ffad8a" },
] as const;

export type NasaDomain = (typeof NASA_DOMAINS)[number]["id"];
export type NasaStatus = "active" | "past" | "planned" | "archive" | "unknown";
export type NasaCenterKind = "archive" | "operations" | "portal";
export type NasaMediaKind = "image" | "video";

export type NasaMediaSource = {
  src: string;
  type: string;
};

export type NasaMediaProvenanceStatus = "official-page-verified" | "mirror-derived";
export type NasaMediaLicenseStatus = "nasa-guidelines" | "unverified-mirror";

export type NasaMedia = {
  id: string;
  kind: NasaMediaKind;
  title: string;
  /** A path relative to public/. Every catalog media item must have a bundled file. */
  src: string;
  posterSrc?: string;
  thumbnailSrc?: string;
  sources?: NasaMediaSource[];
  sourceUrl: string;
  originalUrl?: string;
  /** Optional mirror used to obtain the source binary when the official asset host is unavailable. */
  mirrorUrl?: string;
  credit: string;
  license: string;
  licenseUrl?: string;
  local: true;
  description?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  bytes?: number;
  sha256?: string;
  /** Checksums of the packaged source binary when it differs from the primary playback file. */
  sourceBytes?: number;
  sourceSha256?: string;
  processing?: string;
  /** How the local source/derivative was obtained and what source-page checks were performed. */
  provenanceStatus: NasaMediaProvenanceStatus;
  /** License review state; this is metadata, not a legal clearance. */
  licenseStatus: NasaMediaLicenseStatus;
  /** Human-readable audit note shown with the media provenance. */
  provenanceNote: string;
};

export type NasaMission = {
  id: string;
  name: string;
  domains: NasaDomain[];
  status: NasaStatus;
  period: string;
  summary: string;
  url: string;
  centerIds: string[];
  agency: string;
  partner?: string;
  destination?: string;
  platform?: string;
  instruments?: string[];
  objectives?: string[];
  aliases?: string[];
  sourceIds: string[];
  statusNote?: string;
  media?: NasaMedia[];
};

export type NasaCenter = {
  id: string;
  name: string;
  acronym: string;
  operator: string;
  location: string;
  domains: NasaDomain[];
  kind: NasaCenterKind;
  description: string;
  dataTypes: string[];
  url: string;
  sourceIds: string[];
};

export type NasaSource = {
  id: string;
  name: string;
  url: string;
  retrievedAt: string;
  note: string;
};

export type NasaCatalog = {
  schemaVersion: 1;
  catalogVersion: string;
  generatedAt: string;
  coverage: {
    kind: "curated-research-snapshot";
    exhaustive: false;
    description: string;
  };
  sources: NasaSource[];
  missions: NasaMission[];
  centers: NasaCenter[];
  mediaPolicy: {
    localProcessingRequired: true;
    note: string;
  };
};

export type NasaLiveDataset = {
  id: string;
  title: string;
  name: string;
  description: string;
  maintainer: string;
  modified: string;
  themes: string[];
  resources: { name: string; url: string; format: string }[];
  url: string;
};

export const NASA_DOMAIN_LABEL = Object.fromEntries(
  NASA_DOMAINS.map((domain) => [domain.id, domain.label]),
) as Record<NasaDomain, string>;

export const NASA_STATUS_LABEL: Record<NasaStatus, string> = {
  active: "Aktif / işletmede",
  past: "Tamamlandı",
  planned: "Planlanan / geliştirme",
  archive: "Arşiv / sona erdi",
  unknown: "Durum doğrulanmadı",
};

export const NASA_CENTER_KIND_LABEL: Record<NasaCenterKind, string> = {
  archive: "Veri arşivi",
  operations: "Görev operasyonu",
  portal: "Keşif portalı",
};

export const NASA_CATALOG_META = {
  fullIndexUrl: "https://www.nasa.gov/a-to-z-of-nasa-missions/",
  scienceMissionsUrl: "https://science.nasa.gov/science-missions/",
  dataBySubjectUrl: "https://www.nasa.gov/nasa-data-by-subject/",
  openDataUrl: "https://data.nasa.gov/",
  liveApiUrl: "https://data.nasa.gov/api/3/action/package_search",
  mediaGuidelinesUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
} as const;
