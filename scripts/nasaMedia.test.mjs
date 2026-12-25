import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { NASA_CATALOG, NASA_MISSIONS } from "../src/lib/nasaCatalog.ts";
import { allNasaMedia, filterNasaMedia, nasaMediaSources, nasaMediaUrl } from "../src/lib/nasaMedia.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const mediaRoot = resolve(root, "public/data/nasa/media");
const manifest = JSON.parse(readFileSync(resolve(mediaRoot, "manifest.json"), "utf8"));
const mediaItems = allNasaMedia(NASA_MISSIONS);

function diskPath(publicPath) {
  return resolve(root, "public", publicPath);
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function walk(directory, prefix = "") {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory()
      ? walk(resolve(directory, entry.name), relative)
      : [`data/nasa/media/${relative}`];
  });
}

test("every catalog media card has a packaged local source and unique id", () => {
  assert.equal(mediaItems.length, 5);
  assert.equal(new Set(mediaItems.map(({ media }) => media.id)).size, mediaItems.length);
  for (const { media } of mediaItems) {
    assert.equal(media.local, true);
    assert.ok(media.src.startsWith("data/nasa/media/"));
    assert.ok(statSync(diskPath(media.src)).size > 0);
    for (const path of [media.posterSrc, media.thumbnailSrc, ...(media.sources ?? []).map((source) => source.src)].filter(Boolean)) {
      assert.ok(path.startsWith("data/nasa/media/"), `${media.id} has a non-local path: ${path}`);
      assert.ok(statSync(diskPath(path)).size > 0);
    }
  }
  assert.ok(mediaItems.some(({ media }) => media.kind === "video" && media.sources?.length === 2));
});

test("manifest is a complete, current inventory with real byte counts and hashes", () => {
  assert.equal(manifest.version, NASA_CATALOG.catalogVersion);
  assert.equal(manifest.catalogVersion, NASA_CATALOG.catalogVersion);
  const manifestPaths = manifest.assets.map((asset) => asset.path).sort();
  const diskPaths = walk(mediaRoot).filter((path) => !path.endsWith("/manifest.json")).sort();
  assert.deepEqual(manifestPaths, diskPaths);
  assert.equal(new Set(manifest.assets.map((asset) => asset.id)).size, manifest.assets.length);
  for (const asset of manifest.assets) {
    const path = diskPath(asset.path);
    assert.equal(asset.bytes, statSync(path).size, asset.path);
    assert.equal(asset.sha256, sha256(path), asset.path);
  }
  for (const { media } of mediaItems) {
    const primary = manifest.assets.find((asset) => asset.catalogMediaId === media.id && asset.role === "primary");
    assert.ok(primary, `missing manifest primary for ${media.id}`);
    assert.equal(primary.path, media.src);
    assert.equal(primary.bytes, media.bytes);
    assert.equal(primary.sha256, media.sha256);
    if (media.sourceSha256) {
      const source = manifest.assets.find((asset) => asset.catalogMediaId === media.id && asset.role === "source");
      assert.ok(source);
      assert.equal(source.bytes, media.sourceBytes);
      assert.equal(source.sha256, media.sourceSha256);
    }
  }
});

test("media provenance and license audit metadata is explicit and synchronized", () => {
  for (const { media } of mediaItems) {
    assert.ok(["official-page-verified", "mirror-derived"].includes(media.provenanceStatus), media.id);
    assert.ok(["nasa-guidelines", "unverified-mirror"].includes(media.licenseStatus), media.id);
    assert.ok(media.provenanceNote?.length > 20, `${media.id} needs an audit note`);
    assert.ok(media.licenseUrl, `${media.id} needs a license URL`);
    const assets = manifest.assets.filter((asset) => asset.catalogMediaId === media.id);
    assert.ok(assets.length > 0, `missing manifest assets for ${media.id}`);
    for (const asset of assets) {
      for (const field of ["license", "provenanceStatus", "licenseStatus", "provenanceNote"]) {
        assert.equal(asset[field], media[field], `${asset.id} ${field}`);
      }
    }
  }

  const mirror = mediaItems.find(({ media }) => media.id === "perseverance-dust-devil-pia26528").media;
  assert.equal(mirror.provenanceStatus, "mirror-derived");
  assert.equal(mirror.licenseStatus, "unverified-mirror");
  assert.ok(mirror.mirrorUrl);
  assert.match(mirror.description, /Commons/);
  assert.match(mirror.description, /25 Ocak 2025/);
  assert.doesNotMatch(mirror.description, /NASA PIA26528 animasyonundan/);
  assert.deepEqual(
    filterNasaMedia(mediaItems, { query: "unverified-mirror" }).map(({ media }) => media.id),
    [mirror.id],
  );
});

test("media search combines Turkish text matching with mission filters", () => {
  const ids = (filter) => filterNasaMedia(mediaItems, filter).map(({ media }) => media.id);
  assert.deepEqual(ids({ query: "PIA25735" }), ["perseverance-selfie"]);
  assert.deepEqual(ids({ query: "TOZ" }), ["perseverance-dust-devil-pia26528"]);
  assert.equal(ids({ query: "PERSEVERANCE" }).length, 2);
  assert.deepEqual(ids({ missionId: "hubble" }), ["hubble-orbit"]);
  assert.deepEqual(ids({ query: "hubble", missionId: "webb" }), []);
  assert.deepEqual(ids({ query: "science.nasa.gov/mission/hubble" }), ["hubble-orbit"]);
});

test("video playback sources are local and remote sources are rejected", () => {
  const video = mediaItems.find(({ media }) => media.kind === "video").media;
  assert.deepEqual(nasaMediaSources(video).map((source) => source.type), ["video/mp4", "video/webm"]);
  assert.throws(() => nasaMediaUrl("https://example.com/video.mp4"), /Yerel medya yolu/);
  assert.throws(() => nasaMediaUrl("data:video/mp4;base64,AA=="), /Yerel medya yolu/);
  assert.throws(
    () => nasaMediaSources({ ...video, sources: [{ src: "https://example.com/video.mp4", type: "video/mp4" }] }),
    /Yerel medya yolu/,
  );
});
