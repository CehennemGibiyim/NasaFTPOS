import type { NasaLiveDataset } from "./nasaTypes.ts";

export type NasaLiveExportFormat = "csv" | "json";

export type NasaLiveExportFile = {
  content: string;
  mimeType: string;
  filename: string;
};

const CSV_HEADERS = ["id", "title", "name", "description", "maintainer", "modified", "themes", "url", "resources"] as const;

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function csvRow(values: readonly string[]): string {
  return values.map(csvCell).join(",");
}

/** Serialize the supplied order and filtering; this helper performs no I/O. */
export function nasaLiveDatasetsToCsv(datasets: NasaLiveDataset[]): string {
  const rows = datasets.map((dataset) => csvRow([
    dataset.id,
    dataset.title,
    dataset.name,
    dataset.description,
    dataset.maintainer,
    dataset.modified,
    JSON.stringify(dataset.themes),
    dataset.url,
    JSON.stringify(dataset.resources),
  ]));
  return [csvRow(CSV_HEADERS), ...rows].join("\r\n");
}

export function createNasaLiveExport(datasets: NasaLiveDataset[], format: NasaLiveExportFormat): NasaLiveExportFile {
  if (format === "json") {
    return {
      content: JSON.stringify(datasets, null, 2),
      mimeType: "application/json;charset=utf-8",
      filename: "nasa-live-results.json",
    };
  }
  return {
    content: nasaLiveDatasetsToCsv(datasets),
    mimeType: "text/csv;charset=utf-8",
    filename: "nasa-live-results.csv",
  };
}
