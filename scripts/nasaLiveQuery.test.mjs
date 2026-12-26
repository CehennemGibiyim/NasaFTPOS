import assert from "node:assert/strict";
import test from "node:test";
import {
  NasaOpenDataResponseError,
  NasaOpenDataTimeoutError,
  queryNasaOpenData,
} from "../src/lib/nasaCatalog.ts";

const payload = {
  success: true,
  result: {
    count: 1,
    results: [{
      id: "dataset-1",
      title: "Hubble Space Telescope",
      name: "hubble-space-telescope",
      notes: "Deterministic mocked CKAN response",
      maintainer: "Test Archive",
      metadata_modified: "2026-12-24T00:00:00Z",
      extras: [{ key: "theme", value: "{Astrophysics}" }],
      resources: [{ name: "Archive", url: "https://archive.stsci.edu/hst", format: "BIN" }],
    }],
  },
};

function response(body = payload, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("live query is user initiated, sends twelve rows, and parses CKAN results", async () => {
  let calls = 0;
  let requestUrl;
  const result = await queryNasaOpenData("  Hubble Mars  ", undefined, {
    fetchRemote: async (url, opts) => {
      calls += 1;
      requestUrl = url;
      assert.equal(opts.timeout, 12_000);
      assert.equal(opts.headers.Accept, "application/json");
      assert.equal(opts.signal.aborted, false);
      return { res: response() };
    },
  });
  assert.equal(calls, 1);
  assert.equal(new URL(requestUrl).searchParams.get("rows"), "12");
  assert.equal(new URL(requestUrl).searchParams.get("q"), "Hubble Mars");
  assert.equal(result.count, 1);
  assert.deepEqual(result.datasets.map(({ id }) => id), ["dataset-1"]);
});

test("an already aborted query does not call the transport", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(
    queryNasaOpenData("hubble", controller.signal, {
      fetchRemote: async () => {
        calls += 1;
        return { res: response() };
      },
    }),
    (error) => error.name === "AbortError",
  );
  assert.equal(calls, 0);
});

test("external cancellation aborts the transport and is not a timeout", async () => {
  const controller = new AbortController();
  const pending = deferred();
  const query = queryNasaOpenData("hubble", controller.signal, {
    timeoutMs: 1_000,
    fetchRemote: async (_url, { signal }) => {
      assert.equal(signal.aborted, false);
      signal.addEventListener("abort", () => pending.reject(signal.reason), { once: true });
      return pending.promise;
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(query, (error) => error.name === "AbortError");
});

test("external cancellation wins even if transport ignores abort", async () => {
  const controller = new AbortController();
  let transportSignal;
  const query = queryNasaOpenData("hubble", controller.signal, {
    timeoutMs: 1_000,
    fetchRemote: async (_url, { signal }) => {
      transportSignal = signal;
      return new Promise(() => {});
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(query, (error) => error.name === "AbortError");
  assert.equal(transportSignal?.aborted, true);
});

test("whole-operation timeout wins even if transport ignores abort", async () => {
  const query = queryNasaOpenData("hubble", undefined, {
    timeoutMs: 30,
    fetchRemote: async (_url, { signal }) => {
      signal.addEventListener("abort", () => {
        assert.equal(signal.reason instanceof NasaOpenDataTimeoutError, true);
      }, { once: true });
      return new Promise(() => {});
    },
  });
  await assert.rejects(query, NasaOpenDataTimeoutError);
});

test("HTTP errors remain failures rather than successful empty results or automatic retries", async () => {
  let calls = 0;
  await assert.rejects(
    queryNasaOpenData("hubble", undefined, {
      fetchRemote: async () => {
        calls += 1;
        return { res: response({}, 503) };
      },
    }),
    /HTTP 503/,
  );
  assert.equal(calls, 1);
});

test("malformed JSON is an explicit response failure without an automatic retry", async () => {
  let calls = 0;
  await assert.rejects(
    queryNasaOpenData("hubble", undefined, {
      fetchRemote: async () => {
        calls += 1;
        return {
          res: new Response("{not valid JSON", {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        };
      },
    }),
    (error) => {
      assert.ok(error instanceof NasaOpenDataResponseError);
      assert.match(error.message, /JSON/);
      return true;
    },
  );
  assert.equal(calls, 1);
});

test("invalid query and timeout settings are rejected without transport calls", async () => {
  let calls = 0;
  const fetchRemote = async () => {
    calls += 1;
    return { res: response() };
  };
  await assert.rejects(queryNasaOpenData("   ", undefined, { fetchRemote }), /en az bir arama terimi/);
  await assert.rejects(queryNasaOpenData("hubble", undefined, { timeoutMs: 0, fetchRemote }), /pozitif/);
  assert.equal(calls, 0);
});
