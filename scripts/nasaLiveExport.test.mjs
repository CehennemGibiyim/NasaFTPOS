import assert from "node:assert/strict";
import test from "node:test";
import { filterAndSortNasaLiveDatasets } from "../src/lib/nasaLiveResults.ts";
import { createNasaLiveExport, nasaLiveDatasetsToCsv } from "../src/lib/nasaLiveExport.ts";

function dataset(id, title, description = "Description") {
  return {
    id,
    title,
    name: id,
    description,
    maintainer: "Test Maintainer",
    modified: "2026-04-05T00:00:00Z",
    themes: ["Earth", "Astrophysics"],
    resources: [{ name: "Archive, \"quoted\"", url: "https://example.com/archive", format: "CSV" }],
    url: `https://data.nasa.gov/dataset/${id}`,
  };
}

const datasets = [
  dataset("b", "Beta, \"Quoted\"", "first line\nsecond line"),
  dataset("a", "Alpha"),
];

test("CSV export preserves visible order, quoting, newlines and structured arrays", () => {
  const visible = filterAndSortNasaLiveDatasets(datasets, { sort: "title" });
  const file = createNasaLiveExport(visible, "csv");
  assert.equal(file.filename, "nasa-live-results.csv");
  assert.equal(file.mimeType, "text/csv;charset=utf-8");
  assert.ok(file.content.startsWith('"id","title","name","description","maintainer","modified","themes","url","resources"'));
  assert.ok(file.content.indexOf('"Alpha"') < file.content.indexOf('"Beta, ""Quoted"""'));
  assert.ok(file.content.includes('"first line\nsecond line"'));
  assert.ok(file.content.includes('"[""Earth"",""Astrophysics""]"'));
  assert.equal(nasaLiveDatasetsToCsv([]), '"id","title","name","description","maintainer","modified","themes","url","resources"');
});

test("JSON export is the ordered visible dataset array and supports empty results", () => {
  const visible = filterAndSortNasaLiveDatasets(datasets, { query: "alpha", sort: "title" });
  const file = createNasaLiveExport(visible, "json");
  assert.equal(file.filename, "nasa-live-results.json");
  assert.equal(file.mimeType, "application/json;charset=utf-8");
  assert.deepEqual(JSON.parse(file.content), visible);
  assert.deepEqual(JSON.parse(file.content).map(({ id }) => id), ["a"]);
  assert.deepEqual(JSON.parse(createNasaLiveExport([], "json").content), []);
});
