/* Derlenmiş NASA programlarını sayfadan ayrı bir iş parçacığında çalıştırır. */
"use strict";
const BASE = "/programs/";
const OUT_LIMIT = 4 * 1024 * 1024;

const read = async (p) => {
  const r = await fetch(BASE + p);
  if (!r.ok) throw new Error(`Program dosyası alınamadı: ${p}`);
  return r;
};

onmessage = async ({ data: job }) => {
  try {
    await run(job);
  } catch (e) {
    postMessage({ t: "end", code: -1, error: String((e && e.message) || e), files: [], pfiles: {} });
  }
};

async function run({ prog, bin, args, cwd, files, stdin, pfiles }) {
  importScripts(`${BASE}${bin}.js`);
  const seed = await (await read("seed.json")).json();
  const lazy = bin === "pimms" ? await (await read("pimms/files.json")).json() : null;
  if (lazy) importScripts(`${BASE}fflate.js`);

  let buf = "";
  let sent = 0;
  let waiting = false;
  const flush = () => {
    if (!buf) return;
    postMessage({ t: "out", s: buf });
    buf = "";
  };
  const put = (c) => {
    if (c === null || waiting) return;
    if (sent++ === OUT_LIMIT) buf += "\n… çıktı 4 MB sınırında kesildi\n";
    if (sent > OUT_LIMIT) return;
    buf += String.fromCharCode(c & 255);
    if (buf.length > 8192) flush();
  };

  // Etkileşimli programlar: satırlar bitince program girdi bekliyor demektir.
  const input = stdin === null ? null : new TextEncoder().encode(stdin);
  let at = 0;
  let pause = false;
  const stdinFn = () => {
    if (!input) return null;
    if (pause) {
      pause = false;
      return null;
    }
    if (at >= input.length) {
      waiting = true;
      return null;
    }
    const c = input[at++];
    if (c === 10) pause = true;
    return c;
  };

  const start = 1000;
  const mod = await createProgram({
    thisProgram: `/bin/${prog}`,
    locateFile: (f) => BASE + f,
    stdin: stdinFn,
    stdout: put,
    stderr: put,
    preRun: [
      (m) => {
        const FS = m.FS;
        Object.assign(m.ENV, {
          PFILES: "/pfiles;/syspfiles",
          HEADASNOQUERY: "1",
          HEADASPROMPT: "/dev/null",
          HOME: "/home",
          USER: "misafir",
        });
        const write = (p, d) => {
          FS.mkdirTree(p.slice(0, p.lastIndexOf("/")) || "/");
          FS.writeFile(p, d);
          FS.utime(p, start, start);
        };
        FS.mkdirTree("/pfiles");
        for (const k in seed) write(k, seed[k]);
        for (const k in pfiles) write(`/pfiles/${k}`, pfiles[k]);
        for (const f of files) write(f.path, f.data);
        if (lazy) {
          // PIMMS yüzlerce tablo taşır; yalnızca açtıkları indirilir.
          const pending = new Set();
          for (const k in lazy) {
            write(`/pimms/${k}`, "");
            pending.add(`/pimms/${k}`);
          }
          const open = FS.open;
          FS.open = function (p, ...rest) {
            const name = typeof p === "string" ? p : null;
            if (name && pending.has(name)) {
              pending.delete(name);
              const x = new XMLHttpRequest();
              x.open("GET", BASE + name.slice(1) + ".gz", false);
              x.responseType = "arraybuffer";
              x.send();
              if (x.status !== 200) throw new FS.ErrnoError(44);
              const raw = new Uint8Array(x.response);
              FS.writeFile(name, raw[0] === 0x1f && raw[1] === 0x8b ? fflate.gunzipSync(raw) : raw);
            }
            return open.call(FS, p, ...rest);
          };
        }
        FS.mkdirTree(cwd);
        FS.chdir(cwd);
      },
    ],
  });
  postMessage({ t: "started" });

  let code;
  let error;
  try {
    code = mod.callMain(args);
  } catch (e) {
    if (e && typeof e.status === "number") code = e.status;
    else {
      code = -1;
      error = `Program beklenmedik biçimde durdu: ${(e && e.message) || e}`;
    }
  }
  flush();
  if (waiting) {
    // Girdi beklerken durdurulan programın kapanış hatası gerçek bir hata değildir.
    code = 0;
    error = undefined;
  }

  // Programın yazdığı dosyalar değişiklik zamanından anlaşılır.
  const FS = mod.FS;
  const made = [];
  const par = {};
  const walk = (dir, found) => {
    for (const n of FS.readdir(dir)) {
      if (n === "." || n === "..") continue;
      const p = `${dir === "/" ? "" : dir}/${n}`;
      const st = FS.stat(p);
      if (FS.isDir(st.mode)) walk(p, found);
      else if (FS.isFile(st.mode) && +st.mtime !== start * 1 && +st.mtime !== start * 1000) found(p);
    }
  };
  for (const root of ["/home", "/FTP"])
    if (FS.analyzePath(root).exists) walk(root, (p) => made.push({ path: p, data: FS.readFile(p) }));
  walk("/pfiles", (p) => (par[p.slice(8)] = FS.readFile(p, { encoding: "utf8" })));
  postMessage(
    { t: "end", code: code === undefined ? 0 : code, error, waiting, files: made, pfiles: par },
    made.map((f) => f.data.buffer),
  );
}
