import { normalizeNasaText } from "./nasaCatalog.ts";
import type { NasaLiveDataset } from "./nasaTypes.ts";

export type NasaLiveSort = "default" | "title" | "maintainer" | "modified-desc" | "modified-asc";

export type NasaLiveResultFilter = {
  query?: string;
  theme?: string;
  sort?: NasaLiveSort;
};

function compareText(a: string, b: string): number {
  return a.localeCompare(b, "tr", { sensitivity: "base" }) || a.localeCompare(b, "tr");
}

function compareIdentity(a: NasaLiveDataset, b: NasaLiveDataset): number {
  return compareText(a.title, b.title) || compareText(a.id, b.id);
}

function modifiedTime(value: string): number | null {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function compareModified(a: NasaLiveDataset, b: NasaLiveDataset, direction: "asc" | "desc"): number {
  const aTime = modifiedTime(a.modified);
  const bTime = modifiedTime(b.modified);
  if (aTime === null && bTime !== null) return 1;
  if (aTime !== null && bTime === null) return -1;
  if (aTime !== null && bTime !== null && aTime !== bTime) {
    return direction === "asc" ? aTime - bTime : bTime - aTime;
  }
  return compareIdentity(a, b);
}

function searchableText(dataset: NasaLiveDataset): string {
  return normalizeNasaText([
    dataset.title,
    dataset.name,
    dataset.description,
    dataset.maintainer,
    dataset.modified,
    ...dataset.themes,
    ...dataset.resources.flatMap(({ name, url }) => [name, url]),
  ].join(" "));
}

export function getNasaLiveThemes(datasets: NasaLiveDataset[]): string[] {
  return [...new Set(datasets.flatMap((dataset) => dataset.themes))]
    .sort((a, b) => compareText(a, b));
}

/** Filter and sort a copy of the current live results without performing I/O. */
export function filterAndSortNasaLiveDatasets(
  datasets: NasaLiveDataset[],
  filter: NasaLiveResultFilter = {},
): NasaLiveDataset[] {
  const query = normalizeNasaText(filter.query ?? "");
  const theme = filter.theme ?? "all";
  const sort = filter.sort ?? "default";
  const filtered = datasets.filter((dataset) => {
    if (theme !== "all" && !dataset.themes.includes(theme)) return false;
    return !query || searchableText(dataset).includes(query);
  });
  if (sort === "default") return filtered;
  return [...filtered].sort((a, b) => {
    if (sort === "title") return compareText(a.title, b.title) || compareText(a.id, b.id);
    if (sort === "maintainer") return compareText(a.maintainer, b.maintainer) || compareIdentity(a, b);
    return compareModified(a, b, sort === "modified-asc" ? "asc" : "desc");
  });
}
