import assert from "node:assert/strict";
import test from "node:test";
import {
  filterAndSortNasaLiveDatasets,
  getNasaLiveThemes,
} from "../src/lib/nasaLiveResults.ts";

function dataset(id, title, maintainer, modified, themes = [], description = "") {
  return {
    id,
    title,
    name: id,
    description,
    maintainer,
    modified,
    themes,
    resources: [],
    url: `https://data.nasa.gov/dataset/${id}`,
  };
}

const filterDatasets = [
  dataset("b", "Beta", "Zeta", "2026-01-01", ["Earth"], "Gezegen verisi"),
  dataset("a", "Alpha", "Alpha Org", "2026-03-01", ["Astrophysics"], "Uzay teleskobu"),
  dataset("c", "Çığır", "Beta Org", "", ["Earth", "Astrophysics"]),
  dataset("d", "alpha", "Alpha Org", "not-a-date", ["Other"]),
];

const sortDatasets = [
  dataset("b", "Beta", "Zeta", "2026-01-01"),
  dataset("a", "Alpha", "Alpha Org", "2026-03-01"),
  dataset("c", "Gamma", "Beta Org", "2026-02-01"),
  dataset("d", "Delta", "Alpha Org", ""),
];

const ids = (items) => items.map(({ id }) => id);

test("default live result filtering preserves API order and does not mutate input", () => {
  const input = [...filterDatasets];
  const result = filterAndSortNasaLiveDatasets(input);
  assert.deepEqual(ids(result), ids(input));
  assert.notEqual(result, input);
  assert.deepEqual(ids(input), ["b", "a", "c", "d"]);
});

test("live result text and theme filters are Turkish/accent insensitive and composable", () => {
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(filterDatasets, { query: "CIGIR" })), ["c"]);
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(filterDatasets, { query: "zeta" })), ["b"]);
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(filterDatasets, { query: "ALPHA" })), ["a", "d"]);
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(filterDatasets, { theme: "Astrophysics" })), ["a", "c"]);
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(filterDatasets, { query: "uzay", theme: "Astrophysics" })), ["a"]);
  assert.deepEqual(filterAndSortNasaLiveDatasets(filterDatasets, { query: "no-such-dataset" }), []);
});

test("live result title, maintainer and modified sorts are deterministic", () => {
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(sortDatasets, { sort: "title" })), ["a", "b", "d", "c"]);
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(sortDatasets, { sort: "maintainer" })), ["a", "d", "c", "b"]);
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(sortDatasets, { sort: "modified-desc" })), ["a", "c", "b", "d"]);
  assert.deepEqual(ids(filterAndSortNasaLiveDatasets(sortDatasets, { sort: "modified-asc" })), ["b", "c", "a", "d"]);
  assert.deepEqual(ids(sortDatasets), ["b", "a", "c", "d"]);
});

test("live result themes are unique and sorted", () => {
  assert.deepEqual(getNasaLiveThemes(filterDatasets), ["Astrophysics", "Earth", "Other"]);
});
