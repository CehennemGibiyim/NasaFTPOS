import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  NASA_CATALOG,
  NASA_CENTERS,
  NASA_MISSIONS,
  NasaOpenDataResponseError,
  filterNasaCenters,
  filterNasaMissions,
  normalizeNasaText,
  parseNasaPackageSearch,
  searchNasaOffline,
} from "../src/lib/nasaCatalog.ts";

const domainIds = ["astrophysics", "heliophysics", "planetary", "earth", "biological"];

test("offline snapshot is versioned, non-exhaustive and internally consistent", () => {
  assert.equal(NASA_CATALOG.schemaVersion, 1);
  assert.match(NASA_CATALOG.catalogVersion, /^\d{4}-\d{2}-\d{2}/);
  assert.equal(NASA_CATALOG.coverage.exhaustive, false);
  assert.equal(NASA_CATALOG.coverage.kind, "curated-research-snapshot");
  assert.equal(new Set(NASA_MISSIONS.map((mission) => mission.id)).size, NASA_MISSIONS.length);
  assert.equal(new Set(NASA_CENTERS.map((center) => center.id)).size, NASA_CENTERS.length);
  assert.equal(new Set(NASA_CATALOG.sources.map((source) => source.id)).size, NASA_CATALOG.sources.length);
  assert.deepEqual([...new Set(NASA_MISSIONS.flatMap((mission) => mission.domains))].sort(), [...domainIds].sort());

  const centerIds = new Set(NASA_CENTERS.map((center) => center.id));
  const sourceIds = new Set(NASA_CATALOG.sources.map((source) => source.id));
  for (const mission of NASA_MISSIONS) {
    assert.ok(mission.name && mission.summary && mission.period && mission.agency);
    assert.ok(mission.url.startsWith("https://"));
    assert.ok(mission.sourceIds.every((id) => sourceIds.has(id)));
    assert.ok(mission.centerIds.every((id) => centerIds.has(id)));
  }
  for (const center of NASA_CENTERS) {
    assert.ok(center.name && center.description && center.url.startsWith("https://"));
    assert.ok(center.sourceIds.every((id) => sourceIds.has(id)));
  }
});

test("Terra status distinguishes ended observations from planned decommissioning", () => {
  const terra = NASA_MISSIONS.find((mission) => mission.id === "terra");
  assert.ok(terra);
  assert.equal(terra.status, "archive");
  assert.match(terra.statusNote, /1 Aralık 2026/);
  assert.match(terra.statusNote, /Ocak 2027/);
  for (const sourceId of ["terra-mission-end", "terra-data-alert"]) {
    assert.ok(terra.sourceIds.includes(sourceId));
    assert.ok(NASA_CATALOG.sources.some((source) => source.id === sourceId));
  }
});

test("the public offline artifact is an exact copy of the bundled snapshot", () => {
  const bundled = readFileSync(new URL("../src/data/nasa/catalog.json", import.meta.url), "utf8");
  const published = readFileSync(new URL("../public/data/nasa/catalog.json", import.meta.url), "utf8");
  assert.equal(published, bundled);
});

test("search is Turkish and accent insensitive and filters combine", () => {
  assert.equal(normalizeNasaText("  GÖZLEM   Işık "), "gozlem isik");
  assert.ok(filterNasaMissions({ query: "HUBBLE" }).some((mission) => mission.id === "hubble"));
  assert.ok(filterNasaMissions({ query: "gozlem" }).length > 0);
  assert.ok(filterNasaMissions({ domain: "planetary", query: "mars" }).every((mission) => mission.domains.includes("planetary")));
  assert.ok(filterNasaMissions({ status: "past" }).every((mission) => mission.status === "past"));
  assert.ok(filterNasaCenters({ domain: "earth", query: "buz" }).every((center) => center.domains.includes("earth")));
});

test("offline fallback returns both mission and center matches", () => {
  const result = searchNasaOffline("hubble");
  assert.ok(result.missions.some((mission) => mission.id === "hubble"));
  assert.ok(result.centers.some((center) => center.id === "mast"));
});

test("CKAN package search is reduced to safe dataset view models", () => {
  const parsed = parseNasaPackageSearch({
    success: true,
    result: {
      count: 2,
      results: [
        {
          id: "package-1",
          title: "Hubble Space Telescope",
          name: "hubble-space-telescope",
          notes: "Archive metadata",
          maintainer: "MAST Archive",
          metadata_modified: "2026-12-22T21:50:37Z",
          extras: [{ key: "theme", value: "{Astrophysics}" }],
          resources: [{ name: "Archive", url: "https://archive.stsci.edu/hst", format: "BIN" }],
        },
        null,
        { notes: "no title or name is skipped" },
      ],
    },
  });
  assert.equal(parsed.count, 2);
  assert.equal(parsed.datasets.length, 1);
  assert.equal(parsed.datasets[0].title, "Hubble Space Telescope");
  assert.deepEqual(parsed.datasets[0].themes, ["Astrophysics"]);
  assert.equal(parsed.datasets[0].resources[0].url, "https://archive.stsci.edu/hst");
  assert.equal(parsed.datasets[0].url, "https://data.nasa.gov/dataset/hubble-space-telescope");
});

test("invalid live responses fail explicitly instead of fabricating results", () => {
  const invalidResponses = [
    null,
    { success: false },
    { success: "true", result: { results: [] } },
    { success: true, result: null },
    { success: true, result: { count: 0 } },
    { success: true, result: { results: {} } },
  ];
  for (const input of invalidResponses) {
    assert.throws(() => parseNasaPackageSearch(input), NasaOpenDataResponseError);
  }
});

test("CKAN records tolerate missing optional fields and skip malformed entries", () => {
  const parsed = parseNasaPackageSearch({
    success: true,
    result: {
      results: [
        { name: "minimal-dataset" },
        {
          title: "Partial record",
          organization: { title: "Test Organization" },
          extras: [null, { key: "theme", value: ["{Astrophysics}", "Earth", 42] }],
          resources: [
            null,
            { name: "Missing URL" },
            { name: "Archive", url: "https://example.com/archive", format: 42 },
          ],
        },
        null,
        { title: 42 },
      ],
    },
  });
  assert.equal(parsed.count, 2);
  assert.equal(parsed.datasets.length, 2);
  assert.equal(parsed.datasets[0].title, "minimal-dataset");
  assert.equal(parsed.datasets[0].description, "Bu dataset için açıklama sağlanmamış.");
  assert.equal(parsed.datasets[0].maintainer, "NASA");
  assert.equal(parsed.datasets[1].name, "dataset-2");
  assert.equal(parsed.datasets[1].maintainer, "Test Organization");
  assert.deepEqual(parsed.datasets[1].themes, ["Astrophysics", "Earth"]);
  assert.equal(parsed.datasets[1].resources[0].format, "Bilinmiyor");
});

test("CKAN parser retains every valid resource for expandable dataset details", () => {
  const resources = Array.from({ length: 7 }, (_, index) => ({
    name: `Resource ${index + 1}`,
    url: `https://example.com/resource-${index + 1}`,
    format: "TXT",
  }));
  const parsed = parseNasaPackageSearch({
    success: true,
    result: { results: [{ name: "many-resources", resources }] },
  });
  assert.equal(parsed.datasets[0].resources.length, 7);
  assert.deepEqual(parsed.datasets[0].resources.map(({ name }) => name), resources.map(({ name }) => name));
});

test("CKAN count normalization handles numeric strings and invalid values", () => {
  const countFor = (count) => parseNasaPackageSearch({
    success: true,
    result: { count, results: [] },
  }).count;
  assert.equal(countFor("12"), 12);
  assert.equal(countFor(-1), 0);
  assert.equal(countFor(1.5), 0);
  assert.equal(countFor(Number.POSITIVE_INFINITY), 0);
});
