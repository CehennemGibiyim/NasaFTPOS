import assert from "node:assert/strict";
import test, { after, afterEach, beforeEach } from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

// Render the real TSX component in a DOM without adding a browser or network
// dependency to the unit-test job. Vite's SSR loader handles TSX and @ aliases.
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const domGlobals = [
  "window",
  "document",
  "navigator",
  "localStorage",
  "sessionStorage",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLSelectElement",
  "HTMLButtonElement",
  "Node",
  "Event",
  "MouseEvent",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
];
for (const key of domGlobals) {
  const value = key === "window" ? dom.window
    : key === "getComputedStyle" ? dom.window.getComputedStyle.bind(dom.window)
      : key === "requestAnimationFrame" ? dom.window.requestAnimationFrame.bind(dom.window)
        : key === "cancelAnimationFrame" ? dom.window.cancelAnimationFrame.bind(dom.window)
          : dom.window[key];
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
globalThis.self = dom.window;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { act } = React;
const server = await createServer({
  configFile: "vite.config.ts",
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const { NasaScience } = await server.ssrLoadModule("/components/apps/NasaScience.tsx");
const { NASA_SCIENCE_SESSION_STORAGE_KEY } = await server.ssrLoadModule("/lib/nasaScienceState.ts");

let root;
let container;
let fetchCalls;
let fetchImpl;
let downloadCalls = [];
const objectUrlCalls = new Map();
let objectUrlSequence = 0;

// jsdom has no object URL implementation. These process-local mocks also keep
// downloadBlob's delayed revoke harmless after each individual test.
Object.defineProperty(URL, "createObjectURL", {
  configurable: true,
  value: (blob) => {
    const url = `blob:mock-${++objectUrlSequence}`;
    const call = { blob, url, filename: "", href: "" };
    downloadCalls.push(call);
    objectUrlCalls.set(url, call);
    return url;
  },
});
Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
dom.window.HTMLAnchorElement.prototype.click = function () {
  const call = objectUrlCalls.get(this.href) ?? downloadCalls.at(-1);
  if (call) {
    call.filename = this.download;
    call.href = this.href;
  }
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = () => document.body.textContent ?? "";
const normalizedText = (value) => value.replace(/\s+/g, " ").trim();
const tab = (label) => [...document.querySelectorAll('[role="tab"]')]
  .find((element) => normalizedText(element.textContent).includes(label));
const button = (label) => [...document.querySelectorAll("button")]
  .find((element) => normalizedText(element.textContent) === label)
  ?? [...document.querySelectorAll("button")]
    .find((element) => normalizedText(element.textContent).includes(label));
const control = (label) => document.querySelector(`[aria-label="${label}"]`);
const datasetTitles = () => [...document.querySelectorAll("article h4")]
  .map((element) => normalizedText(element.textContent));

async function waitFor(check, label = "UI condition") {
  let lastError;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    try {
      check();
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Timed out waiting for ${label}: ${lastError?.message ?? "condition not met"}`);
}

async function click(element, label = "button") {
  assert.ok(element, `Missing ${label}`);
  await act(async () => {
    element.click();
    await flush();
  });
}

async function setControl(element, value) {
  assert.ok(element, "Missing form control");
  const prototype = element.tagName === "SELECT"
    ? dom.window.HTMLSelectElement.prototype
    : dom.window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  assert.ok(setter, "Missing native value setter");
  await act(async () => {
    setter.call(element, value);
    element.dispatchEvent(new dom.window.Event(element.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    await flush();
  });
}

async function keyDown(element, key, init = {}) {
  assert.ok(element, `Missing keyboard target for ${key}`);
  await act(async () => {
    element.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key, bubbles: true, ...init }));
    await flush();
  });
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function dataset(id, title, maintainer, modified, themes) {
  return {
    id,
    title,
    name: id,
    notes: `${title} mocked description`,
    maintainer,
    metadata_modified: modified,
    extras: themes.map((theme) => ({ key: "theme", value: `{${theme}}` })),
    resources: [],
  };
}

const livePayload = {
  success: true,
  result: {
    count: 3,
    results: [
      dataset("beta", "Beta", "Zeta", "2026-01-01T00:00:00Z", ["Earth"]),
      dataset("alpha", "Alpha", "Beta Org", "2026-03-01T00:00:00Z", ["Astrophysics"]),
      dataset("gamma", "Gamma", "Alpha Org", "2026-02-01T00:00:00Z", ["Earth"]),
    ],
  },
};

beforeEach(async () => {
  localStorage.clear();
  downloadCalls = [];
  objectUrlCalls.clear();
  objectUrlSequence = 0;
  fetchCalls = [];
  fetchImpl = async () => {
    throw new Error("Unexpected network request");
  };
  globalThis.fetch = async (url, options) => {
    fetchCalls.push({ url: String(url), options });
    return fetchImpl(url, options);
  };
  dom.window.fetch = globalThis.fetch;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(NasaScience));
    await flush();
  });
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root.unmount();
      await flush();
    });
  }
  container?.remove();
  root = null;
  container = null;
});

after(async () => {
  await server.close();
  dom.window.close();
});

test("live query is explicit and result controls never add requests", async () => {
  fetchImpl = async () => jsonResponse(livePayload);
  await click(tab("Canlı açık veri"), "live tab");
  assert.equal(fetchCalls.length, 0);
  assert.match(text(), /Offline katalog hazır/);

  await setControl(control("Canlı NASA dataset araması"), "  hubble  ");
  await click(button("Canlı dataset ara"), "live search");
  await waitFor(() => assert.match(text(), /Canlı sonuçlar/), "live results");
  assert.equal(fetchCalls.length, 1);
  const requestUrl = new URL(fetchCalls[0].url);
  assert.equal(requestUrl.searchParams.get("q"), "hubble");
  assert.equal(requestUrl.searchParams.get("rows"), "12");
  assert.deepEqual(datasetTitles(), ["Beta", "Alpha", "Gamma"]);

  await setControl(control("Canlı sonuçlarda ara"), "gamma");
  assert.deepEqual(datasetTitles(), ["Gamma"]);
  await setControl(control("Canlı sonuçlarda ara"), "");
  await setControl(control("Canlı sonuç tema filtresi"), "Earth");
  assert.deepEqual(datasetTitles(), ["Beta", "Gamma"]);
  await setControl(control("Canlı sonuç tema filtresi"), "all");
  await setControl(control("Canlı sonuç sıralaması"), "title");
  assert.deepEqual(datasetTitles(), ["Alpha", "Beta", "Gamma"]);
  await setControl(control("Canlı sonuç sıralaması"), "maintainer");
  assert.deepEqual(datasetTitles(), ["Gamma", "Alpha", "Beta"]);
  await setControl(control("Canlı sonuç sıralaması"), "modified-desc");
  assert.deepEqual(datasetTitles(), ["Alpha", "Gamma", "Beta"]);
  assert.equal(fetchCalls.length, 1, "filtering and sorting must stay client-side");

  await setControl(control("Canlı NASA dataset araması"), "mars");
  await click(button("Canlı dataset ara"), "new live search");
  await waitFor(() => assert.equal(fetchCalls.length, 2), "second explicit query");
  await waitFor(() => assert.match(text(), /Canlı sonuçlar · “mars”/), "new query results");
  assert.equal(control("Canlı sonuçlarda ara").value, "");
  assert.equal(control("Canlı sonuç tema filtresi").value, "all");
  assert.equal(control("Canlı sonuç sıralaması").value, "default");
});

test("HTTP failure renders offline fallback and retry can recover", async () => {
  let fail = true;
  fetchImpl = async () => jsonResponse(fail ? {} : livePayload, fail ? 503 : 200);
  await click(tab("Canlı açık veri"), "live tab");
  await setControl(control("Canlı NASA dataset araması"), "hubble");
  await click(button("Canlı dataset ara"), "live search");
  await waitFor(() => assert.match(text(), /Canlı sorgu tamamlanamadı/), "live error");
  assert.match(text(), /offline eşleşmeler/);
  assert.match(text(), /Hubble Uzay Teleskobu/);
  assert.equal(document.querySelectorAll("article").length, 0);

  await click(button("Offline görev kataloğunu aç"), "offline catalog link");
  assert.equal(tab("Görev kataloğu").getAttribute("aria-selected"), "true");
  assert.equal(control("Offline NASA görevlerinde ara").value, "hubble");
  await click(tab("Canlı açık veri"), "return to live tab");
  fail = false;
  await click(button("Tekrar dene"), "retry");
  await waitFor(() => assert.match(text(), /Canlı sonuçlar/), "successful retry");
  assert.doesNotMatch(text(), /Canlı sorgu tamamlanamadı/);
  assert.equal(fetchCalls.length, 2);
});

test("empty and malformed live responses remain explicit failures", async () => {
  await click(tab("Canlı açık veri"), "live tab");
  await setControl(control("Canlı NASA dataset araması"), "   ");
  await click(button("Canlı dataset ara"), "empty live search");
  await waitFor(() => assert.match(text(), /en az bir arama terimi/), "empty query error");
  assert.equal(fetchCalls.length, 0);
  assert.doesNotMatch(text(), /offline eşleşmeler/);

  fetchImpl = async () => new Response("{not valid JSON", {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
  await setControl(control("Canlı NASA dataset araması"), "hubble");
  await click(button("Canlı dataset ara"), "malformed live search");
  await waitFor(() => assert.match(text(), /geçerli JSON/), "malformed response error");
  assert.equal(fetchCalls.length, 1);
  assert.equal(document.querySelectorAll("article").length, 0);
  assert.match(text(), /offline eşleşmeler/);
});

test("cancel aborts the active request and ignores a late response", async () => {
  let resolveFetch;
  let requestSignal;
  fetchImpl = async (_url, options) => {
    requestSignal = options.signal;
    return new Promise((resolve) => {
      resolveFetch = () => resolve(jsonResponse(livePayload));
    });
  };
  await click(tab("Canlı açık veri"), "live tab");
  await setControl(control("Canlı NASA dataset araması"), "hubble");
  await click(button("Canlı dataset ara"), "live search");
  await waitFor(() => assert.equal(fetchCalls.length, 1), "pending request");
  assert.match(text(), /Sorgulanıyor/);
  await click(button("Sorguyu iptal et"), "cancel query");
  await waitFor(() => assert.match(text(), /Sorgu iptal edildi/), "cancelled state");
  assert.equal(requestSignal.aborted, true);
  assert.equal(typeof resolveFetch, "function");
  resolveFetch();
  await act(async () => {
    await flush();
    await flush();
  });
  assert.doesNotMatch(text(), /Canlı sonuçlar/);
});

test("pagehide cancels a stale query and retry starts cleanly", async () => {
  let mode = "pending";
  let resolveFirst;
  let requestSignal;
  fetchImpl = async (_url, options) => {
    requestSignal = options.signal;
    if (mode === "pending") {
      return new Promise((resolve) => {
        resolveFirst = () => resolve(jsonResponse(livePayload));
      });
    }
    return jsonResponse(livePayload);
  };
  await click(tab("Canlı açık veri"), "live tab");
  await setControl(control("Canlı NASA dataset araması"), "hubble");
  await click(button("Canlı dataset ara"), "live search");
  await waitFor(() => assert.equal(fetchCalls.length, 1), "pagehide request");
  const pagehide = new dom.window.Event("pagehide");
  Object.defineProperty(pagehide, "persisted", { value: true });
  await act(async () => {
    dom.window.dispatchEvent(pagehide);
    await flush();
  });
  await waitFor(() => assert.match(text(), /Sorgu iptal edildi/), "pagehide cancellation");
  assert.doesNotMatch(text(), /Sorgulanıyor/);
  assert.equal(requestSignal.aborted, true);

  mode = "success";
  await click(button("Tekrar dene"), "retry after pagehide");
  await waitFor(() => assert.match(text(), /Canlı sonuçlar/), "retry results");
  assert.equal(fetchCalls.length, 2);
  assert.equal(typeof resolveFirst, "function");
  resolveFirst();
  await act(async () => {
    await flush();
    await flush();
  });
  assert.match(text(), /Canlı sonuçlar/);
});

test("offline, media and session controls stay synchronized without fetching", async () => {
  await setControl(control("Offline NASA görevlerinde ara"), "hubble");
  await setControl(control("Bilim alanı filtresi"), "astrophysics");
  await setControl(control("Görev durumu filtresi"), "active");
  assert.match(text(), /Hubble Uzay Teleskobu/);

  await click(tab("Yerel medya"), "media tab");
  await setControl(control("Yerel medyada ara"), "hubble");
  await setControl(control("Medya görevi filtresi"), "hubble");
  assert.equal(document.querySelectorAll('button[aria-label$="yerel medyasını aç"]').length, 1);

  await click(tab("Canlı açık veri"), "live tab");
  await setControl(control("Canlı NASA dataset araması"), "earth observation");
  await waitFor(() => {
    const saved = JSON.parse(localStorage.getItem(NASA_SCIENCE_SESSION_STORAGE_KEY));
    assert.equal(saved.view, "live");
    assert.equal(saved.query, "hubble");
    assert.equal(saved.domain, "astrophysics");
    assert.equal(saved.status, "active");
    assert.equal(saved.mediaQuery, "hubble");
    assert.equal(saved.mediaMissionId, "hubble");
    assert.equal(saved.liveQuery, "earth observation");
  }, "session state write");
  assert.equal(fetchCalls.length, 0);

  await click(tab("Görev kataloğu"), "mission tab");
  assert.equal(control("Offline NASA görevlerinde ara").value, "hubble");
  assert.equal(control("Bilim alanı filtresi").value, "astrophysics");
  assert.equal(control("Görev durumu filtresi").value, "active");
  await click(tab("Yerel medya"), "media tab");
  assert.equal(control("Yerel medyada ara").value, "hubble");
  assert.equal(control("Medya görevi filtresi").value, "hubble");
  assert.equal(fetchCalls.length, 0);
});

test("NASA Bilim tabs support roving keyboard focus and labelled panels", async () => {
  const tabs = () => [...document.querySelectorAll('[role="tab"]')];
  assert.equal(tabs().filter((element) => element.tabIndex === 0).length, 1);
  const missionsTab = tab("Görev kataloğu");
  const panel = document.getElementById(missionsTab.getAttribute("aria-controls"));
  assert.ok(panel);
  assert.equal(panel.getAttribute("role"), "tabpanel");
  assert.equal(panel.getAttribute("aria-labelledby"), missionsTab.id);
  for (const element of tabs()) {
    const controlledId = element.getAttribute("aria-controls");
    if (controlledId) assert.ok(document.getElementById(controlledId), "aria-controls must reference a mounted panel");
  }

  missionsTab.focus();
  await keyDown(missionsTab, "ArrowRight");
  assert.equal(tab("Veri merkezleri").getAttribute("aria-selected"), "true");
  assert.equal(document.activeElement, tab("Veri merkezleri"));
  assert.equal(tab("Görev kataloğu").tabIndex, -1);
  assert.equal(tab("Veri merkezleri").tabIndex, 0);

  await keyDown(tab("Veri merkezleri"), "End");
  assert.equal(tab("Canlı açık veri").getAttribute("aria-selected"), "true");
  assert.equal(document.activeElement, tab("Canlı açık veri"));
  await keyDown(tab("Canlı açık veri"), "ArrowRight");
  assert.equal(tab("Görev kataloğu").getAttribute("aria-selected"), "true");
  await keyDown(tab("Görev kataloğu"), "ArrowLeft");
  assert.equal(tab("Canlı açık veri").getAttribute("aria-selected"), "true");
  await keyDown(tab("Canlı açık veri"), "Home");
  assert.equal(tab("Görev kataloğu").getAttribute("aria-selected"), "true");

  const activeTab = tab("Görev kataloğu");
  const activePanel = document.getElementById(activeTab.getAttribute("aria-controls"));
  assert.equal(activePanel.getAttribute("aria-labelledby"), activeTab.id);
});

test("NASA Bilim form controls keep accessible names in every view", async () => {
  for (const label of ["Görev kataloğu", "Veri merkezleri", "Yerel medya", "Canlı açık veri"]) {
    await click(tab(label), `${label} tab`);
    const unnamed = [...document.querySelectorAll("input, select")].filter((element) =>
      !element.getAttribute("aria-label") && !(element.labels?.length),
    );
    assert.deepEqual(unnamed, [], `${label} contains an unnamed form control`);
  }
});

test("media grid and dialog support keyboard focus and mobile video semantics", async () => {
  await click(tab("Yerel medya"), "media tab");
  const cards = () => [...document.querySelectorAll('button[aria-label$="yerel medyasını aç"]')];
  assert.equal(cards().length, 5);
  cards()[0].focus();
  await keyDown(cards()[0], "ArrowRight");
  assert.equal(document.activeElement, cards()[1]);

  const videoCard = cards().find((element) => element.getAttribute("aria-label").includes("toz şeytanları"));
  assert.ok(videoCard);
  assert.equal(videoCard.getAttribute("aria-haspopup"), "dialog");
  await click(videoCard, "video media card");
  const dialog = document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.equal(dialog.getAttribute("aria-modal"), "true");
  const titleId = dialog.getAttribute("aria-labelledby");
  assert.ok(titleId && document.getElementById(titleId));
  await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), "Medya penceresini kapat"), "dialog initial focus");

  const video = dialog.querySelector("video");
  assert.ok(video);
  assert.equal(video.controls, true);
  assert.equal(video.hasAttribute("playsinline"), true);
  assert.equal(video.getAttribute("aria-label"), videoCard.getAttribute("aria-label").replace(" yerel medyasını aç", ""));

  const originalGetClientRects = dom.window.HTMLElement.prototype.getClientRects;
  dom.window.HTMLElement.prototype.getClientRects = function () { return [{}]; };
  try {
    const focusableSelector = [
      "a[href]",
      "button:not([disabled])",
      "input:not([disabled])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      "video[controls]",
      '[tabindex]:not([tabindex="-1"])',
    ].join(",");
    const focusable = () => [...dialog.querySelectorAll(focusableSelector)]
      .filter((element) => element.getClientRects().length > 0);
    const first = focusable()[0];
    const last = focusable().at(-1);
    assert.ok(first && last);
    last.focus();
    await keyDown(last, "Tab");
    assert.equal(document.activeElement, first);
    first.focus();
    await keyDown(first, "Tab", { shiftKey: true });
    assert.equal(document.activeElement, last);
  } finally {
    dom.window.HTMLElement.prototype.getClientRects = originalGetClientRects;
  }

  await keyDown(document, "Escape");
  await waitFor(() => assert.equal(document.querySelector('[role="dialog"]'), null), "dialog close");
  assert.equal(document.activeElement, videoCard);
});

test("live dataset details expand to full metadata and every resource without fetching", async () => {
  const detailed = {
    ...dataset("detailed", "Detailed Dataset", "Maintainer", "2026-04-05T00:00:00Z", ["Earth"]),
    notes: "Tam açıklama metni; kart genişletildiğinde kesilmeden gösterilmelidir.",
    resources: [
      { name: "Archive", url: "https://archive.example.test/data.csv", format: "CSV" },
      { name: "Mirror", url: "https://mirror.example.test/data.zip", format: "ZIP" },
      { name: "API", url: "https://api.example.test/data.json", format: "JSON" },
      { name: "Local note", url: "/notes/readme.txt", format: "TXT" },
    ],
  };
  fetchImpl = async () => jsonResponse({ success: true, result: { count: 1, results: [detailed] } });
  await click(tab("Canlı açık veri"), "live tab");
  await setControl(control("Canlı NASA dataset araması"), "detailed");
  await click(button("Canlı dataset ara"), "live search");
  await waitFor(() => assert.match(text(), /Detailed Dataset/), "detailed dataset");

  const card = document.querySelector("article");
  assert.ok(card);
  const toggle = () => [...card.querySelectorAll("button")]
    .find((element) => normalizedText(element.textContent).includes("Detayları"));
  assert.equal(toggle().getAttribute("aria-expanded"), "false");
  const detailsId = toggle().getAttribute("aria-controls");
  assert.ok(detailsId && card.contains(document.getElementById(detailsId)));
  assert.ok(card.querySelector("p.line-clamp-3"));
  assert.equal(card.textContent.includes("Local note"), false);
  for (const name of ["Archive", "Mirror", "API"]) assert.ok(card.textContent.includes(name));

  await click(toggle(), "expand dataset details");
  assert.equal(toggle().getAttribute("aria-expanded"), "true");
  assert.equal(card.querySelector("p.line-clamp-3"), null);
  assert.match(card.textContent, /Tam açıklama metni/);
  for (const label of ["Dataset ID", "Kayıt adı", "Sağlayıcı", "Son değişiklik", "Temalar", "Kaynak sayısı", "Dataset URL", "Tüm kaynaklar"]) {
    assert.ok(card.textContent.includes(label), `Missing expanded metadata: ${label}`);
  }
  for (const name of ["Archive", "Mirror", "API", "Local note"]) assert.ok(card.textContent.includes(name));
  assert.ok(card.textContent.includes("/notes/readme.txt"));
  assert.equal(fetchCalls.length, 1);

  await click(toggle(), "collapse dataset details");
  assert.equal(toggle().getAttribute("aria-expanded"), "false");
  assert.ok(card.querySelector("p.line-clamp-3"));
  assert.equal(card.textContent.includes("Local note"), false);
  assert.equal(fetchCalls.length, 1);
});

test("live export downloads only visible filtered and sorted datasets", async () => {
  fetchImpl = async () => jsonResponse(livePayload);
  await click(tab("Canlı açık veri"), "live tab");
  await setControl(control("Canlı NASA dataset araması"), "hubble");
  await click(button("Canlı dataset ara"), "live search");
  await waitFor(() => assert.match(text(), /Canlı sonuçlar/), "export source results");

  const csvButton = button("CSV indir");
  const jsonButton = button("JSON indir");
  assert.ok(csvButton && jsonButton);
  await setControl(control("Canlı sonuçlarda ara"), "gamma");
  await setControl(control("Canlı sonuç sıralaması"), "title");
  await click(csvButton, "CSV export");
  assert.equal(downloadCalls.length, 1);
  assert.equal(downloadCalls[0].filename, "nasa-live-results.csv");
  assert.equal(downloadCalls[0].blob.type, "text/csv;charset=utf-8");
  const csv = await downloadCalls[0].blob.text();
  assert.ok(csv.includes('"Gamma"'));
  assert.ok(!csv.includes('"Beta"'));
  assert.ok(!csv.includes('"Alpha"'));

  await setControl(control("Canlı sonuçlarda ara"), "");
  await setControl(control("Canlı sonuç sıralaması"), "maintainer");
  await click(jsonButton, "JSON export");
  assert.equal(downloadCalls.length, 2);
  assert.equal(downloadCalls[1].filename, "nasa-live-results.json");
  assert.equal(downloadCalls[1].blob.type, "application/json;charset=utf-8");
  const exported = JSON.parse(await downloadCalls[1].blob.text());
  assert.deepEqual(exported.map(({ id }) => id), ["gamma", "alpha", "beta"]);
  assert.equal(fetchCalls.length, 1, "exports must not trigger another NASA request");

  await setControl(control("Canlı sonuçlarda ara"), "no-such-result");
  assert.equal(button("CSV indir").disabled, true);
  assert.equal(button("JSON indir").disabled, true);
  assert.equal(downloadCalls.length, 2);
});

test("NASA Bilim instances keep tab and panel ids unique", async () => {
  const secondContainer = document.createElement("div");
  document.body.append(secondContainer);
  const secondRoot = createRoot(secondContainer);
  try {
    await act(async () => {
      secondRoot.render(React.createElement(NasaScience));
      await flush();
    });
    const ids = (scope) => [...scope.querySelectorAll('[role="tab"], [role="tabpanel"]')].map((element) => element.id);
    const firstIds = ids(container);
    const secondIds = ids(secondContainer);
    assert.equal(firstIds.length, 5);
    assert.equal(secondIds.length, 5);
    assert.deepEqual(firstIds.filter((id) => secondIds.includes(id)), []);
  } finally {
    await act(async () => {
      secondRoot.unmount();
      await flush();
    });
    secondContainer.remove();
  }
});
