import catalogJson from "../data/nasa/catalog.json" with { type: "json" };
import type {
  NasaCenter,
  NasaCatalog,
  NasaDomain,
  NasaLiveDataset,
  NasaMission,
  NasaSource,
  NasaStatus,
} from "./nasaTypes.ts";
import { NASA_CATALOG_META } from "./nasaTypes.ts";

/** The JSON is bundled at build time: opening the app never fetches this catalog. */
export const NASA_CATALOG = catalogJson as NasaCatalog;
export const NASA_MISSIONS = NASA_CATALOG.missions;
export const NASA_CENTERS = NASA_CATALOG.centers;
export const NASA_SOURCES = NASA_CATALOG.sources;
export const NASA_LIVE_API_URL = NASA_CATALOG_META.liveApiUrl;

export type NasaCatalogFilter = {
  query?: string;
  domain?: NasaDomain | "all";
  status?: NasaStatus | "all";
};

/** Accent-insensitive search that also works with Turkish dotted/dotless letters. */
export function normalizeNasaText(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function missionSearchText(mission: NasaMission): string {
  const centers = mission.centerIds
    .map((id) => NASA_CENTERS.find((center) => center.id === id))
    .filter((center): center is NasaCenter => !!center)
    .flatMap((center) => [center.name, center.acronym]);
  return normalizeNasaText(
    [
      mission.name,
      ...(mission.aliases ?? []),
      mission.summary,
      mission.destination ?? "",
      mission.partner ?? "",
      mission.agency,
      ...(mission.instruments ?? []),
      ...centers,
    ].join(" "),
  );
}

function centerSearchText(center: NasaCenter): string {
  return normalizeNasaText(
    [center.name, center.acronym, center.operator, center.location, center.description, ...center.dataTypes].join(" "),
  );
}

export function filterNasaMissions(filter: NasaCatalogFilter = {}): NasaMission[] {
  const query = normalizeNasaText(filter.query ?? "");
  const domain = filter.domain ?? "all";
  const status = filter.status ?? "all";
  return NASA_MISSIONS.filter((mission) => {
    if (domain !== "all" && !mission.domains.includes(domain)) return false;
    if (status !== "all" && mission.status !== status) return false;
    return !query || missionSearchText(mission).includes(query);
  });
}

export function filterNasaCenters(filter: Pick<NasaCatalogFilter, "query" | "domain"> = {}): NasaCenter[] {
  const query = normalizeNasaText(filter.query ?? "");
  const domain = filter.domain ?? "all";
  return NASA_CENTERS.filter((center) => {
    if (domain !== "all" && !center.domains.includes(domain)) return false;
    return !query || centerSearchText(center).includes(query);
  });
}

export function findNasaMission(id: string | null): NasaMission | undefined {
  return id ? NASA_MISSIONS.find((mission) => mission.id === id) : undefined;
}

export function findNasaCenter(id: string | null): NasaCenter | undefined {
  return id ? NASA_CENTERS.find((center) => center.id === id) : undefined;
}

export function findNasaSource(id: string): NasaSource | undefined {
  return NASA_SOURCES.find((source) => source.id === id);
}

/** Offline fallback used by the explicit live-search panel. */
export function searchNasaOffline(query: string): { missions: NasaMission[]; centers: NasaCenter[] } {
  return {
    missions: filterNasaMissions({ query }),
    centers: filterNasaCenters({ query }),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export class NasaOpenDataResponseError extends Error {
  constructor(message = "NASA Open Data beklenmeyen bir yanıt döndürdü.") {
    super(message);
    this.name = "NasaOpenDataResponseError";
  }
}

function normalizedResultCount(value: unknown, fallback: number): number {
  const candidate = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof candidate === "number" && Number.isSafeInteger(candidate) && candidate >= 0
    ? candidate
    : fallback;
}

/**
 * Convert CKAN's intentionally large package records into a small, safe view
 * model. Invalid records are skipped instead of breaking the whole result set.
 */
export function parseNasaPackageSearch(input: unknown): { count: number; datasets: NasaLiveDataset[] } {
  if (!isRecord(input) || input.success !== true || !isRecord(input.result)) {
    throw new NasaOpenDataResponseError();
  }
  const result = input.result;
  if (!Array.isArray(result.results)) {
    throw new NasaOpenDataResponseError("NASA Open Data yanıtında dataset listesi bulunamadı.");
  }
  const rawResults = result.results;
  const datasets = rawResults.flatMap((raw, index): NasaLiveDataset[] => {
    if (!isRecord(raw)) return [];
    const title = text(raw.title).trim() || text(raw.name).trim();
    if (!title) return [];
    const name = text(raw.name).trim() || `dataset-${index + 1}`;
    const extras = Array.isArray(raw.extras) ? raw.extras : [];
    const themes = extras.flatMap((extra) => {
      if (!isRecord(extra) || extra.key !== "theme") return [];
      const values = typeof extra.value === "string" ? [extra.value] : stringArray(extra.value);
      return values
        .flatMap((value) => value.split(","))
        .map((value) => value.replace(/[{}]/g, "").trim())
        .filter(Boolean);
    });
    const resources = Array.isArray(raw.resources)
      ? raw.resources.flatMap((resource, resourceIndex): NasaLiveDataset["resources"] => {
          if (!isRecord(resource)) return [];
          const url = text(resource.url).trim();
          if (!url) return [];
          return [
            {
              name: text(resource.name).trim() || `Kaynak ${resourceIndex + 1}`,
              url,
              format: text(resource.format).trim() || "Bilinmiyor",
            },
          ];
        })
      : [];
    const organization = isRecord(raw.organization) ? raw.organization : undefined;
    return [
      {
        id: text(raw.id).trim() || name,
        title,
        name,
        description: text(raw.notes).trim() || "Bu dataset için açıklama sağlanmamış.",
        maintainer: text(raw.maintainer).trim() || text(organization?.title).trim() || "NASA",
        modified: text(raw.metadata_modified).trim() || text(raw.metadata_created).trim(),
        themes: [...new Set(themes)],
        resources: resources.slice(0, 6),
        url: `https://data.nasa.gov/dataset/${encodeURIComponent(name)}`,
      },
    ];
  });
  const count = normalizedResultCount(result.count, datasets.length);
  return { count, datasets };
}

export const NASA_OPEN_DATA_TIMEOUT_MS = 12_000;

export class NasaOpenDataTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`NASA Open Data sorgusu ${Math.max(1, Math.round(timeoutMs / 1000))} saniyede zaman aşımına uğradı.`);
    this.name = "NasaOpenDataTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export type NasaOpenDataFetch = (
  url: string,
  opts: { timeout: number; signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ res: Response }>;

export type NasaOpenDataQueryOptions = {
  timeoutMs?: number;
  /** Optional transport for tests or an alternate NASA access layer. */
  fetchRemote?: NasaOpenDataFetch;
};

function abortError(signal: AbortSignal): Error {
  if (signal.reason instanceof Error) return signal.reason;
  const error = new Error("İstek iptal edildi.");
  error.name = "AbortError";
  return error;
}

/**
 * Explicitly invoked live query. There is no module-level fetch, effect, or
 * automatic retry: the caller must click the live-search button. The timeout
 * covers the complete operation, including transport fallback and JSON parsing.
 */
export async function queryNasaOpenData(
  query: string,
  signal?: AbortSignal,
  options: NasaOpenDataQueryOptions = {},
): Promise<{ count: number; datasets: NasaLiveDataset[] }> {
  const q = query.trim();
  if (!q) throw new Error("Canlı sorgu için en az bir arama terimi girin.");
  const timeoutMs = options.timeoutMs ?? NASA_OPEN_DATA_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("Zaman aşımı süresi pozitif olmalıdır.");
  if (signal?.aborted) throw abortError(signal);

  const url = `${NASA_LIVE_API_URL}?q=${encodeURIComponent(q)}&rows=12`;
  const controller = new AbortController();
  let timedOut = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let rejectOnAbort: ((reason?: unknown) => void) | undefined;
  let settled = false;
  const abortPromise = new Promise<never>((_, reject) => {
    rejectOnAbort = reject;
  });
  const onAbort = () => {
    if (!signal || settled) return;
    const reason = abortError(signal);
    controller.abort(reason);
    rejectOnAbort?.(reason);
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      const error = new NasaOpenDataTimeoutError(timeoutMs);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });

  const operation = (async () => {
    if (controller.signal.aborted) throw controller.signal.reason;
    // Keep the transport dynamic so the offline catalog remains usable in
    // non-browser test runners unless a transport is explicitly injected.
    const fetchRemote = options.fetchRemote ?? (await import("./nasa.ts")).fetchRemote;
    if (controller.signal.aborted) throw controller.signal.reason;
    const { res } = await fetchRemote(url, {
      timeout: timeoutMs,
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`NASA Open Data HTTP ${res.status} döndürdü.`);
    let body: unknown;
    try {
      body = await res.json();
    } catch (error) {
      if (error instanceof SyntaxError || (error instanceof Error && error.name === "SyntaxError")) {
        throw new NasaOpenDataResponseError("NASA Open Data geçerli JSON döndürmedi.");
      }
      throw error;
    }
    return parseNasaPackageSearch(body);
  })();

  try {
    const result = await Promise.race([operation, timeoutPromise, abortPromise]);
    settled = true;
    return result;
  } catch (error) {
    settled = true;
    if (error instanceof NasaOpenDataTimeoutError) throw error;
    if (timedOut) throw new NasaOpenDataTimeoutError(timeoutMs);
    if (signal?.aborted) throw abortError(signal);
    throw error;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onAbort);
  }
}
