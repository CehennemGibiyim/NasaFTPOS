import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_NASA_SCIENCE_SESSION_STATE,
  NASA_SCIENCE_SESSION_STORAGE_KEY,
  loadNasaScienceSessionState,
  parseNasaScienceSessionState,
  saveNasaScienceSessionState,
} from "../src/lib/nasaScienceState.ts";

function memoryStorage(raw = null) {
  const values = new Map(raw === null ? [] : [[NASA_SCIENCE_SESSION_STORAGE_KEY, raw]]);
  return {
    values,
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
}

const validState = {
  view: "live",
  query: "hubble",
  domain: "planetary",
  status: "archive",
  mediaQuery: "mars",
  mediaMissionId: "hubble",
  liveQuery: "earth observation",
};

test("NASA Bilim session state round-trips without persisting live results", () => {
  const storage = memoryStorage();
  saveNasaScienceSessionState(validState, storage);
  assert.deepEqual(loadNasaScienceSessionState(storage), validState);
  const saved = JSON.parse(storage.values.get(NASA_SCIENCE_SESSION_STORAGE_KEY));
  assert.deepEqual(Object.keys(saved).sort(), [
    "domain",
    "liveQuery",
    "mediaMissionId",
    "mediaQuery",
    "query",
    "status",
    "view",
  ]);
  assert.equal("phase" in saved, false);
  assert.equal("datasets" in saved, false);
  assert.equal("fallback" in saved, false);
});

test("malformed session JSON falls back to defaults", () => {
  for (const raw of ["{not json", "null", "[]", "\"text\""]) {
    const storage = memoryStorage(raw);
    assert.deepEqual(loadNasaScienceSessionState(storage), DEFAULT_NASA_SCIENCE_SESSION_STATE);
  }
  assert.deepEqual(loadNasaScienceSessionState(memoryStorage()), DEFAULT_NASA_SCIENCE_SESSION_STATE);
});

test("valid session fields survive while malformed fields use safe defaults", () => {
  const parsed = parseNasaScienceSessionState({
    view: "media",
    query: "hubble",
    domain: "planetary",
    status: "not-a-status",
    mediaQuery: 42,
    mediaMissionId: "not-a-mission",
    liveQuery: false,
  });
  assert.equal(parsed.view, "media");
  assert.equal(parsed.query, "hubble");
  assert.equal(parsed.domain, "planetary");
  assert.equal(parsed.status, "all");
  assert.equal(parsed.mediaQuery, "");
  assert.equal(parsed.mediaMissionId, "all");
  assert.equal(parsed.liveQuery, "hubble");
  assert.equal(parseNasaScienceSessionState({ view: "unknown" }).view, "missions");
  assert.equal(parseNasaScienceSessionState({ domain: "unknown" }).domain, "all");
});

test("storage read/write failures never prevent NASA Bilim from opening", () => {
  const readFailure = {
    getItem() { throw new Error("storage unavailable"); },
    setItem() { throw new Error("storage unavailable"); },
  };
  assert.deepEqual(loadNasaScienceSessionState(readFailure), DEFAULT_NASA_SCIENCE_SESSION_STATE);
  assert.doesNotThrow(() => saveNasaScienceSessionState(validState, readFailure));
  const writeFailure = {
    getItem() { return null; },
    setItem() { throw new Error("quota exceeded"); },
  };
  assert.doesNotThrow(() => saveNasaScienceSessionState(validState, writeFailure));
});
