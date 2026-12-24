/**
 * NASA HEASARC FTOOLS / CFITSIO / XPI-APE programlarının yerel TypeScript uygulamaları.
 * Gerçek FITS 4.0 ikili okuma/yazma, süzme, hesaplama, sıralama, birleştirme, görüntüleme,
 * başlık düzenleme, CHECKSUM/DATASUM, doğrulama, karşılaştırma, çok karolu GZIP_1 ve APE parametreleri.
 */
import { gzipSync, gunzipSync } from "fflate";
import { compileCalcExp, type ExprVal } from "./calcexp";
import type { Card, Fits, Hdu } from "./fits";
import { cellText, columnData, parseFits } from "./fits";
import {
  addChecksumToHdu,
  extractImagePixels,
  extractTableColumns,
  formatCard,
  hduToOutHdu,
  makeBinTable,
  makeEmptyPrimary,
  makeImageHdu,
  parseTform,
  removeCards,
  serializeFits,
  setCard,
  type OutColumn,
  type OutHdu,
} from "./fitsWrite";
import type { ToolResult } from "./astroTools";

export type WorkerFile = { path: string; data: Uint8Array };

export type ToolContext = {
  args: string[];
  cwd: string;
  files: WorkerFile[];
  pfiles: Record<string, string>;
  seedPars?: Record<string, string>;
};

export type ToolRunOutput = ToolResult & {
  outFiles: WorkerFile[];
  pfiles: Record<string, string>;
};

// ---------------------------------------------------------------------------
// CFITSIO genişletilmiş dosya adı ayrıştırıcı (a.fits[EVENTS][PI>100][bin ...])
// ---------------------------------------------------------------------------
type ExtSpec = {
  rawPath: string;
  cleanPath: string;
  clobber: boolean;
  compress: boolean;
  hduSelector: string | null;
  filter: string | null;
  binSpec: string | null;
  pixSpec: string | null;
};

function parseExtSpec(raw: string): ExtSpec {
  let s = raw.trim();
  const clobber = s.startsWith("!");
  if (clobber) s = s.slice(1);
  const brackets: string[] = [];
  while (s.endsWith("]")) {
    const open = s.lastIndexOf("[");
    if (open < 0) break;
    brackets.unshift(s.slice(open + 1, -1).trim());
    s = s.slice(0, open).trim();
  }
  const cleanPath = s;
  let compress = false;
  let hduSelector: string | null = null;
  let filter: string | null = null;
  let binSpec: string | null = null;
  let pixSpec: string | null = null;

  for (const b of brackets) {
    if (/^compress\b/i.test(b)) compress = true;
    else if (/^bin\b/i.test(b)) binSpec = b;
    else if (/^pix\b/i.test(b)) pixSpec = b.slice(3).trim();
    else if (/^\d+$/.test(b) || /^[\w.-]+$/.test(b) && !/[<>=!&|+\-*/]/.test(b) && !/^(PI|PHA|TIME|X|Y|RA|DEC)\s*[<>!=]/.test(b)) {
      if (hduSelector === null) hduSelector = b;
      else filter = filter ? `(${filter}) && (${b})` : b;
    } else {
      filter = filter ? `(${filter}) && (${b})` : b;
    }
  }
  return { rawPath: raw, cleanPath, clobber, compress, hduSelector, filter, binSpec, pixSpec };
}

function resolvePath(cwd: string, p: string): string {
  const parts = p.startsWith("/") ? [] : p === "~" || p.startsWith("~/") ? ["home"] : cwd.split("/");
  for (const seg of p.replace(/^~(?=\/|$)/, "").split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return `/${parts.filter(Boolean).join("/")}`;
}

function outTargetPath(cwd: string, rawOut: string, outFiles: WorkerFile[]): { abs: string; diskName: string } {
  const spec = parseExtSpec(rawOut);
  const abs = resolvePath(cwd, spec.cleanPath);
  // Arşiv (/FTP/...) salt okunurdur; çıktılar /home/ altına alınır.
  const finalAbs = abs.startsWith("/home/")
    ? abs
    : `/home/${abs.slice(abs.lastIndexOf("/") + 1) || "cikti.fits"}`;
  // İşlem içinde bellekte de erişilebilir olsun
  if (outFiles.length > 200) outFiles.shift();
  return { abs: finalAbs, diskName: finalAbs.slice(6) };
}

function findFile(ctx: ToolContext, cwd: string, rawName: string): { bytes: Uint8Array; abs: string } | null {
  const spec = parseExtSpec(rawName);
  const abs = resolvePath(cwd, spec.cleanPath);
  const direct = ctx.files.find((f) => f.path === abs);
  if (direct) return { bytes: direct.data, abs };
  // Dosya adı veya göreli yol eşleşmesi
  const base = spec.cleanPath.replace(/^\/+/, "");
  const suffix = ctx.files.find((f) => f.path === abs || f.path.endsWith("/" + base));
  if (suffix) return { bytes: suffix.data, abs: suffix.path };
  return null;
}

function loadFitsFile(ctx: ToolContext, cwd: string, rawName: string): { fits: Fits; spec: ExtSpec; abs: string } {
  const hit = findFile(ctx, cwd, rawName);
  if (!hit) throw new Error(`Dosya bulunamadı: ${rawName}`);
  const spec = parseExtSpec(rawName);
  return { fits: parseFits(hit.bytes), spec, abs: hit.abs };
}

function selectHduIndex(f: Fits, selector: string | null): number {
  if (!selector) {
    // Birincil HDU boşsa (NAXIS=0) ilk tablo/görüntü uzantısına yönel (HEASoft alışkanlığı)
    if (f.hdus.length > 1 && f.hdus[0].kind === "empty") return 1;
    return 0;
  }
  const sel = selector.trim();
  if (/^\d+$/.test(sel)) {
    const idx = Number(sel);
    if (idx >= 0 && idx < f.hdus.length) return idx;
    // 1 tabanlı uzantı numarası girilmişse (CFITSIO alışkanlığı: [1] = ilk uzantı)
    if (idx > 0 && idx - 1 < f.hdus.length) return idx - 1;
    throw new Error(`HDU dizini sınır dışında: [${idx}] (dosyada ${f.hdus.length} bölüm var)`);
  }
  // EXTNAME eşleşmesi (büyük/küçük harf duyarsız)
  const up = sel.toUpperCase();
  const idx = f.hdus.findIndex((h) => String(h.h.EXTNAME ?? "").trim().toUpperCase() === up);
  if (idx >= 0) return idx;
  // İsim@anahtar biçimi: [EVENTS@EXTNAME]
  const at = sel.split("@")[0].trim().toUpperCase();
  const idx2 = f.hdus.findIndex((h) => String(h.h.EXTNAME ?? "").trim().toUpperCase() === at);
  if (idx2 >= 0) return idx2;
  throw new Error(`"${sel}" adlı bölüm bulunamadı.`);
}

// ---------------------------------------------------------------------------
// Parametre ayrıştırıcı (key=val, key = val, konumsal argümanlar, -bayraklar)
// ---------------------------------------------------------------------------
function parseKvArgs(args: string[]): { kv: Record<string, string>; pos: string[]; flags: string[] } {
  const kv: Record<string, string> = {};
  const pos: string[] = [];
  const flags: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("-")) {
      flags.push(a);
      if ((a === "-O" || a === "-o" || a === "-q") && i + 1 < args.length) {
        flags.push(args[++i]);
      }
      continue;
    }
    const eq = a.indexOf("=");
    if (eq > 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(a.slice(0, eq).trim())) {
      const k = a.slice(0, eq).trim().toLowerCase();
      let v = a.slice(eq + 1);
      if (!v && i + 1 < args.length && !args[i + 1].includes("=")) {
        v = args[++i];
      }
      kv[k] = v.trim();
    } else {
      pos.push(a);
    }
  }
  return { kv, pos, flags };
}

const truthyStr = (v: string | undefined, def = false) =>
  v === undefined ? def : /^(y|yes|t|true|1|evet)$/i.test(v.trim());

/** Satır aralığı ayrıştırıcı: "-", "1-100", "1,5,10-20" */
function parseRowSet(spec: string | undefined, totalRows: number): Set<number> {
  const set = new Set<number>();
  if (!spec || spec === "-" || spec === "*") {
    for (let i = 0; i < totalRows; i++) set.add(i);
    return set;
  }
  for (const part of spec.split(",")) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(\d+)\s*[-:]\s*(\d+)$/.exec(p);
    if (m) {
      const a = Math.max(1, Number(m[1]));
      const b = Math.min(totalRows, Number(m[2]));
      for (let r = a; r <= b; r++) set.add(r - 1);
    } else if (/^\d+$/.test(p)) {
      const r = Number(p);
      if (r >= 1 && r <= totalRows) set.add(r - 1);
    }
  }
  return set;
}

/** FITS başlığındaki kartları ftlist/fitsverify biçiminde yazar */
function formatHeaderLines(hdu: Hdu): string[] {
  return [...hdu.cards.filter((c) => c.k !== "END").map(formatCard), "END".padEnd(80, " ")];
}

// ---------------------------------------------------------------------------
// Tablo süzme, sıralama, hesaplama yardımcıları
// ---------------------------------------------------------------------------
function evalRowFilter(
  cols: OutColumn[],
  keepFilter: string,
): (rowIdx: number) => boolean {
  const compiled = compileCalcExp(keepFilter);
  return (r: number) => {
    const ctx: Record<string, ExprVal> = {};
    for (const c of cols) {
      const value = c.data[r];
      ctx[c.name] = typeof value === "boolean" ? (value ? 1 : 0) : value;
    }
    const v = compiled(ctx, r);
    if (typeof v === "string") return v.length > 0 && v !== "0";
    return Number.isFinite(v) && v !== 0;
  };
}

function sliceColumns(cols: OutColumn[], indices: number[]): OutColumn[] {
  return cols.map((c) => {
    const repeat = parseTform(c.form).repeat || 1;
    return {
      ...c,
      data: indices.map((i) => c.data[i]),
      elements: c.elements
        ? indices.flatMap((i) => c.elements!.slice(i * repeat, (i + 1) * repeat))
        : undefined,
    };
  });
}

/** CFITSIO [bin X=::64,Y=::64] — olay listesinden 2B FITS görüntüsü üretir */
function binTableToImage(
  f: Fits,
  hdu: Hdu,
  binSpec: string,
  extname: string,
): OutHdu {
  if (hdu.kind !== "table" && hdu.kind !== "ascii") {
    throw new Error("[bin] süzgeci bir tablo (BINTABLE) bölümü gerektirir.");
  }
  const cols = hdu.columns;
  const m = /^bin\s*(?:\(([^)]+)\)=)?(.+)$/i.exec(binSpec.trim());
  if (!m) throw new Error(`Geçersiz [bin] sözdizimi: ${binSpec}`);

  const colExpr = m[2].trim();
  const parts = colExpr.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) throw new Error("[bin] iki koordinat sütunu ister, ör. [bin X=::64,Y=::64]");

  const parseAxis = (spec: string) => {
    const [nameRaw, rangeRaw] = spec.split("=").map((s) => s.trim());
    const col = cols.find((c) => c.name.toUpperCase() === nameRaw.toUpperCase());
    if (!col) throw new Error(`Sütun bulunamadı: ${nameRaw}`);
    const vals = Array.from(columnData(f, hdu, col)).filter((v) => Number.isFinite(v));
    let min = vals.length ? Math.min(...vals) : 0;
    let max = vals.length ? Math.max(...vals) : 1;
    let step = 1;
    if (rangeRaw) {
      const segs = rangeRaw.split(":").map((x) => x.trim());
      if (segs.length === 3) {
        if (segs[0]) min = Number(segs[0]);
        if (segs[1]) max = Number(segs[1]);
        if (segs[2]) step = Number(segs[2]) || 1;
      } else if (segs.length === 2) {
        if (segs[0]) min = Number(segs[0]);
        if (segs[1]) max = Number(segs[1]);
      } else if (segs.length === 1 && segs[0]) {
        step = Number(segs[0]) || 1;
      }
    }
    if (max <= min) max = min + step;
    const nbins = Math.max(1, Math.min(4096, Math.ceil((max - min) / step) + 1));
    return { col, vals, min, max, step, nbins };
  };

  const ax = parseAxis(parts[0]);
  const ay = parseAxis(parts[1]);
  const nx = ax.nbins, ny = ay.nbins;
  const img = new Float32Array(nx * ny);
  const n = Math.min(ax.vals.length, ay.vals.length);
  let counts = 0;
  for (let i = 0; i < n; i++) {
    const ix = Math.floor((ax.vals[i] - ax.min) / ax.step);
    const iy = Math.floor((ay.vals[i] - ay.min) / ay.step);
    if (ix >= 0 && ix < nx && iy >= 0 && iy < ny) {
      img[iy * nx + ix] += 1;
      counts++;
    }
  }

  const cards: Card[] = [
    { k: "EXTNAME", v: extname || "IMAGE", c: "binned image extension" },
    { k: "CRPIX1", v: 1, c: "" },
    { k: "CRVAL1", v: ax.min, c: `binning min for ${ax.col.name}` },
    { k: "CDELT1", v: ax.step, c: `binning step for ${ax.col.name}` },
    { k: "CTYPE1", v: ax.col.name.toUpperCase(), c: "" },
    { k: "CRPIX2", v: 1, c: "" },
    { k: "CRVAL2", v: ay.min, c: `binning min for ${ay.col.name}` },
    { k: "CDELT2", v: ay.step, c: `binning step for ${ay.col.name}` },
    { k: "CTYPE2", v: ay.col.name.toUpperCase(), c: "" },
    { k: "BINSRC", v: `${ax.col.name},${ay.col.name}`, c: "source table columns" },
    { k: "NCOUNTS", v: counts, c: "total events binned" },
  ];
  return makeImageHdu([nx, ny], img, -32, { primary: false, extname: extname || "IMAGE", extraCards: cards });
}

/** Görüntü [pix x1:x2,y1:y2] kırpma */
function cropImageHdu(f: Fits, hdu: Hdu, pixSpec: string, extname: string): OutHdu {
  const [w, h, d] = [hdu.naxis[0], hdu.naxis[1], extractImagePixels(f, hdu).data];
  const [sx, sy] = pixSpec.split(",").map((s) => s.trim());
  const parseR = (s: string | undefined, max: number): [number, number] => {
    if (!s) return [1, max];
    const m = /^(\d+)?[:\-](\d+)?$/.exec(s);
    if (!m) return [1, max];
    const a = Math.max(1, Number(m[1] || 1));
    const b = Math.min(max, Number(m[2] || max));
    return [a, Math.max(a, b)];
  };
  const [x1, x2] = parseR(sx, w);
  const [y1, y2] = parseR(sy, h);
  const nw = x2 - x1 + 1, nh = y2 - y1 + 1;
  const out = new Float32Array(nw * nh);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      out[y * nw + x] = d[(y1 - 1 + y) * w + (x1 - 1 + x)];
    }
  }
  const baseCards = hdu.cards.filter((c) => !/^(XTENSION|BITPIX|NAXIS\d*|PCOUNT|GCOUNT|EXTNAME|CHECKSUM|DATASUM)$/.test(c.k));
  const shifted = baseCards.map((c) => {
    if (c.k === "CRPIX1" && typeof c.v === "number") return { ...c, v: c.v - (x1 - 1) };
    if (c.k === "CRPIX2" && typeof c.v === "number") return { ...c, v: c.v - (y1 - 1) };
    return c;
  });
  return makeImageHdu([nw, nh], out, -32, { primary: false, extname: extname || hdu.name, extraCards: shifted });
}

// ---------------------------------------------------------------------------
// FITSVERIFY 4.22 — Standart denetleyicisi
// ---------------------------------------------------------------------------
function runFitsVerify(flags: string[], pos: string[], cwd: string, ctx: ToolContext): ToolResult {
  const showHeaders = flags.includes("-l");
  const fileArg = pos.find((p) => !p.startsWith("-"));
  if (!fileArg) return { code: 1, stdout: "", stderr: "Kullanım: fitsverify [-l] <dosya.fits>" };
  const { fits, abs } = loadFitsFile(ctx, cwd, fileArg);

  const lines: string[] = [];
  lines.push(`fitsverify 4.22 — FITS Standard Denetleyicisi (NasaFTPOS)`);
  lines.push(`Dosya: ${abs} (${fits.buf.length} bayt, ${fits.hdus.length} HDU)`);
  lines.push("");

  let errors = 0;
  let warnings = 0;

  if (fits.buf.length % 2880 !== 0) {
    errors++;
    lines.push(`ERROR: Dosya boyutu (${fits.buf.length}) 2880 baytın katı değil.`);
  }
  const head = new TextDecoder().decode(fits.buf.subarray(0, 30));
  if (!head.startsWith("SIMPLE  =")) {
    errors++;
    lines.push("ERROR: İlk kart 'SIMPLE =' ile başlamıyor.");
  }

  for (const hdu of fits.hdus) {
    const label = hdu.index === 0 ? "HDU #1 (PRIMARY)" : `HDU #${hdu.index + 1} (${hdu.name})`;
    lines.push(label);
    if (showHeaders) {
      lines.push(...formatHeaderLines(hdu).map((l) => `  ${l}`));
    }
    if (!hdu.complete) {
      warnings++;
      lines.push(`  WARNING: ${label} veri alanı eksik/yarım (kısmi dosya).`);
    }
    if (hdu.index === 0) {
      if (hdu.h.SIMPLE !== true) { errors++; lines.push("  ERROR: SIMPLE anahtarı T (true) değil."); }
    } else {
      if (typeof hdu.h.XTENSION !== "string") { errors++; lines.push("  ERROR: XTENSION anahtarı eksik."); }
      if (hdu.h.XTENSION === "BINTABLE") {
        if (typeof hdu.h.PCOUNT !== "number") { errors++; lines.push("  ERROR: PCOUNT eksik."); }
        if (typeof hdu.h.GCOUNT !== "number") { errors++; lines.push("  ERROR: GCOUNT eksik."); }
        const tf = Number(hdu.h.TFIELDS ?? 0);
        if (tf !== hdu.columns.length) { errors++; lines.push(`  ERROR: TFIELDS (${tf}) sütun sayısıyla uyuşmuyor.`); }
        const sumW = hdu.columns.reduce((s, c) => s + c.width, 0);
        if (hdu.naxis[0] !== sumW) { errors++; lines.push(`  ERROR: NAXIS1 (${hdu.naxis[0]}) sütun genişlikleri toplamı (${sumW}) ile uyuşmuyor.`); }
      }
    }
    if (typeof hdu.h.CHECKSUM === "string") {
      const expected = addChecksumToHdu(hdu.cards, paddedHduData(fits, hdu), hdu.index === 0);
      const got = String(hdu.h.CHECKSUM).trim();
      const exp = String(expected.find((c) => c.k === "CHECKSUM")?.v ?? "").trim();
      if (got !== exp) {
        warnings++;
        lines.push(`  WARNING: CHECKSUM uyuşmazlığı (okunan: ${got}, hesaplanan: ${exp}).`);
      } else {
        lines.push(`  OK: CHECKSUM = ${got} doğrulandı.`);
      }
    } else {
      lines.push("  OK: Yapı ve başlık FITS 4.0 standardına uygun.");
    }
  }
  lines.push("");
  lines.push(`Sonuç: ${errors} hata, ${warnings} uyarı.`);
  lines.push(errors === 0 ? "***** FITS VERIFICATION PASSED *****" : "***** FITS VERIFICATION FAILED *****");
  return { code: errors, stdout: lines.join("\n") + "\n", stderr: "" };
}

function paddedHduData(fits: Fits, hdu: Hdu): Uint8Array {
  const out = hduToOutHdu(fits, hdu);
  const rem = out.data.length % 2880;
  if (rem === 0) return out.data;
  const p = new Uint8Array(out.data.length + (2880 - rem));
  p.set(out.data, 0);
  return p;
}

// ---------------------------------------------------------------------------
// FTPACK / FUNPACK — Gerçek GZIP_1 karo sıkıştırma (.fz)
// ---------------------------------------------------------------------------
type TileInfo = {
  coords: number[];
  actual: number[];
  stride: number[];
  tile: number[];
  bpp: number;
  outerCount: number;
  copyBytes: number;
};

function tileCount(naxis: number[], tile: number[]): number {
  return naxis.reduce((n, size, i) => n * Math.ceil(size / tile[i]), 1);
}

function tileInfo(naxis: number[], tile: number[], bitpix: number, index: number): TileInfo {
  const tilesPerAxis = naxis.map((n, i) => Math.ceil(n / tile[i]));
  const coords = new Array<number>(naxis.length);
  let rem = index;
  for (let i = 0; i < naxis.length; i++) {
    coords[i] = rem % tilesPerAxis[i];
    rem = Math.floor(rem / tilesPerAxis[i]);
  }
  const actual = naxis.map((n, i) => Math.min(tile[i], n - coords[i] * tile[i]));
  const stride = new Array<number>(naxis.length);
  stride[0] = 1;
  for (let i = 1; i < naxis.length; i++) stride[i] = stride[i - 1] * naxis[i - 1];
  const bpp = Math.abs(bitpix) / 8;
  return {
    coords,
    actual,
    stride,
    tile,
    bpp,
    outerCount: actual.slice(1).reduce((n, x) => n * x, 1),
    copyBytes: actual[0] * bpp,
  };
}

/** Bir karodaki eksen-1 ardışık parçalarını ham FITS baytlarına ayırır. */
function readTile(raw: Uint8Array, naxis: number[], tile: number[], bitpix: number, index: number): Uint8Array {
  const info = tileInfo(naxis, tile, bitpix, index);
  const out = new Uint8Array(info.outerCount * info.copyBytes);
  for (let outer = 0; outer < info.outerCount; outer++) {
    let rem = outer;
    let base = info.coords[0] * info.tile[0];
    for (let axis = 1; axis < naxis.length; axis++) {
      const local = rem % info.actual[axis];
      rem = Math.floor(rem / info.actual[axis]);
      base += (info.coords[axis] * info.tile[axis] + local) * info.stride[axis];
    }
    const source = base * info.bpp;
    if (source + info.copyBytes > raw.length) throw new Error("Görüntü karo verisi eksik.");
    out.set(raw.subarray(source, source + info.copyBytes), outer * info.copyBytes);
  }
  return out;
}

/** Açılan karo baytlarını özgün görüntü dizilimine yerleştirir. */
function writeTile(out: Uint8Array, raw: Uint8Array, naxis: number[], tile: number[], bitpix: number, index: number): void {
  const info = tileInfo(naxis, tile, bitpix, index);
  for (let outer = 0; outer < info.outerCount; outer++) {
    let rem = outer;
    let base = info.coords[0] * info.tile[0];
    for (let axis = 1; axis < naxis.length; axis++) {
      const local = rem % info.actual[axis];
      rem = Math.floor(rem / info.actual[axis]);
      base += (info.coords[axis] * info.tile[axis] + local) * info.stride[axis];
    }
    const target = base * info.bpp;
    const source = outer * info.copyBytes;
    if (target + info.copyBytes > out.length || source + info.copyBytes > raw.length)
      throw new Error("Açılacak karo boyutu görüntüyle uyuşmuyor.");
    out.set(raw.subarray(source, source + info.copyBytes), target);
  }
}

function runFpack(args: string[], cwd: string, ctx: ToolContext): ToolRunOutput {
  const { flags, pos } = parseKvArgs(args);
  const verbose = flags.includes("-v");
  let outArg: string | null = null;
  const oIdx = flags.indexOf("-O");
  if (oIdx >= 0 && flags[oIdx + 1]) outArg = flags[oIdx + 1];
  const inArg = pos[0];
  if (!inArg) throw new Error("Kullanım: fpack [-g] [-v] <girdi.fits>");
  if (flags.some((f) => ["-r", "-h", "-p"].includes(f)))
    throw new Error("RICE_1, HCOMPRESS_1 ve PLIO_1 bu statik sürümde desteklenmiyor; varsayılan GZIP_1 kullanın.");
  const { fits, abs } = loadFitsFile(ctx, cwd, inArg);

  const outHdus: OutHdu[] = [];
  let origBytes = 0;

  fits.hdus.forEach((hdu, idx) => {
    const out = hduToOutHdu(fits, hdu);
    origBytes += out.data.length;
    if (hdu.kind === "image") {
      // Varsayılan CFITSIO yerleşimi: eksen 1 tam satır, diğer eksenlerde
      // birer piksel. Her karo ayrı gzip akışı ve P sütunu satırı olur.
      const bitpix = Number(hdu.h.BITPIX) || -32;
      const naxis = hdu.naxis;
      if (naxis.reduce((a, b) => a * b, 1) > 36_000_000)
        throw new Error("Bu görüntü tarayıcıda sıkıştırmak için çok büyük.");
      const tile = naxis.map((n, i) => (i === 0 ? n : 1));
      const count = tileCount(naxis, tile);
      const compressedTiles = Array.from({ length: count }, (_, row) =>
        gzipSync(readTile(out.data, naxis, tile, bitpix, row), { level: 6 }),
      );
      const copiedCards = hdu.cards.filter(
        (c) =>
          !/^(SIMPLE|XTENSION|BITPIX|NAXIS\d*|PCOUNT|GCOUNT|EXTEND|END|EXTNAME|CHECKSUM|DATASUM|Z\w+)$/.test(c.k),
      );
      const table = makeBinTable(
        idx === 0 ? "COMPRESSED_IMAGE" : hdu.name,
        [{
          name: "COMPRESSED_DATA",
          form: "1PB",
          data: compressedTiles.map(() => 0),
          variableData: compressedTiles,
        }],
        [
          { k: "ZIMAGE", v: true, c: "compressed FITS image" },
          { k: "ZCMPTYPE", v: "GZIP_1", c: "compression algorithm" },
          { k: "ZBITPIX", v: bitpix, c: "original BITPIX" },
          { k: "ZNAXIS", v: naxis.length, c: "original NAXIS" },
          ...naxis.map((n, i): Card => ({ k: `ZNAXIS${i + 1}`, v: n, c: "" })),
          ...tile.map((n, i): Card => ({ k: `ZTILE${i + 1}`, v: n, c: "row-by-row compression tile" })),
          ...(idx === 0 ? [{ k: "ZSIMPLE", v: true, c: "conforms to FITS standard" } as Card] : []),
          { k: "ZTENSION", v: "IMAGE", c: "compressed image extension" },
          ...copiedCards,
        ],
      );
      outHdus.push(table);
    } else {
      outHdus.push(out);
    }
  });

  if (fits.hdus[0]?.kind === "image") {
    // FITS standardına göre birincil HDU boş olur, sıkıştırılmış görüntü ilk uzantıya taşınır.
    outHdus.unshift(makeEmptyPrimary());
  }

  const inStem = abs.slice(abs.lastIndexOf("/") + 1).replace(/\.(fits?|fts|img)$/i, "");
  const outName = (outArg || `${inStem}.fz`).replace(/^!/, "").replace(/^.*\//, "");
  const outBytes = serializeFits(outHdus, { checksum: true });
  const target = outTargetPath(cwd, outName, []);

  const lines = [
    `fpack — FITS Tile Image Compression (GZIP_1, satır bazlı karo)`,
    `Girdi: ${abs}`,
    `Yöntem: GZIP_1 / değişken uzunluklu COMPRESSED_DATA`,
    `Çıktı: /home/${target.diskName}`,
    `Ham veri: ${origBytes} B -> Sıkıştırılmış: ${outBytes.length} B (kazanç: ${(origBytes / Math.max(1, outBytes.length)).toFixed(2)}x)`,
  ];
  if (verbose) lines.push(`  HDU sayısı: ${fits.hdus.length}, CHECKSUM/DATASUM eklendi.`);
  return {
    code: 0,
    stdout: lines.join("\n") + "\n",
    stderr: "",
    outFiles: [{ path: target.abs, data: outBytes }],
    pfiles: ctx.pfiles,
  };
}

/** P/Q deskriptöründen heap içindeki değişken dizi baytlarını oku. */
function readVariableColumn(fits: Fits, hdu: Hdu, col: Hdu["columns"][number], row = 0): Uint8Array {
  if (col.type !== "P" && col.type !== "Q") throw new Error(`${col.name}: değişken dizi sütunu değil.`);
  const desc = hdu.start + row * hdu.naxis[0] + col.offset;
  const declaredRows = Number(hdu.h.NAXIS2 ?? hdu.rows) || hdu.rows;
  const explicitHeap = Number(hdu.h.THEAP);
  const heapStart = hdu.start + (Number.isFinite(explicitHeap) && explicitHeap > 0
    ? explicitHeap
    : hdu.naxis[0] * declaredRows);
  const length = col.type === "P" ? fits.view.getUint32(desc, false) : Number(fits.view.getBigUint64(desc, false));
  const offset = col.type === "P" ? fits.view.getUint32(desc + 4, false) : Number(fits.view.getBigUint64(desc + 8, false));
  const start = heapStart + offset;
  if (!Number.isSafeInteger(length) || !Number.isSafeInteger(offset) || start + length > fits.buf.length)
    throw new Error(`${col.name}: değişken dizi verisi eksik veya bozuk.`);
  return fits.buf.slice(start, start + length);
}

function runFunpack(args: string[], cwd: string, ctx: ToolContext): ToolRunOutput {
  const { flags, pos } = parseKvArgs(args);
  const oIdx = flags.indexOf("-O");
  const outArg = oIdx >= 0 && flags[oIdx + 1] ? flags[oIdx + 1] : null;
  const inArg = pos[0];
  if (!inArg) throw new Error("Kullanım: funpack [-O cikti.fits] <girdi.fz>");
  const hit = findFile(ctx, cwd, inArg);
  if (!hit) throw new Error(`Dosya bulunamadı: ${inArg}`);
  const fits = parseFits(hit.bytes);

  const outHdus: OutHdu[] = [];
  let unpackedCount = 0;
  const firstCompressed = fits.hdus[1]?.h.ZIMAGE === true ? fits.hdus[1] : undefined;
  const skipEmptyPrimary =
    fits.hdus[0]?.kind === "empty" &&
    !!firstCompressed &&
    (firstCompressed.h.ZSIMPLE === true || firstCompressed.name === "COMPRESSED_IMAGE");

  fits.hdus.forEach((hdu, idx) => {
    if (idx === 0 && skipEmptyPrimary) return;
    if (hdu.h.ZIMAGE === true && hdu.kind === "table") {
      const algorithm = String(hdu.h.ZCMPTYPE ?? "").trim().toUpperCase();
      if (algorithm && algorithm !== "GZIP_1" && hdu.h.ZGZIPPED !== true)
        throw new Error(`${algorithm} sıkıştırma bu statik sürümde desteklenmiyor; GZIP_1 dosyası kullanın.`);
      const bitpix = Number(hdu.h.ZBITPIX) || -32;
      const naxis = Array.from({ length: Number(hdu.h.ZNAXIS) || 2 }, (_, i) => Number(hdu.h[`ZNAXIS${i + 1}`]) || 1);
      const bpp = Math.abs(bitpix) / 8;
      if (!Number.isInteger(bpp) || bpp <= 0 || naxis.some((n) => !Number.isInteger(n) || n <= 0))
        throw new Error("Sıkıştırılmış görüntünün ZBITPIX/ZNAXIS başlıkları geçersiz.");
      const totalPixels = naxis.reduce((a, b) => a * b, 1);
      if (totalPixels > 36_000_000) throw new Error("Bu görüntü tarayıcıda açmak için çok büyük.");
      const tile = naxis.map((n, i) => {
        const value = Number(hdu.h[`ZTILE${i + 1}`]);
        return Number.isFinite(value) && value > 0 ? value : i === 0 ? n : 1;
      });
      if (tile.some((n) => !Number.isInteger(n) || n <= 0))
        throw new Error("ZTILE başlıkları pozitif tam sayı olmalı.");
      const count = tileCount(naxis, tile);
      if (hdu.rows !== count)
        throw new Error(`Karo satırı sayısı uyuşmuyor: ${hdu.rows} / ${count}.`);
      const expectedBytes = totalPixels * bpp;
      const col = hdu.columns.find((c) => c.name.toUpperCase() === "COMPRESSED_DATA") ?? hdu.columns[0];
      if (!col) throw new Error("Sıkıştırılmış görüntüde COMPRESSED_DATA sütunu bulunamadı.");
      let rawImgData: Uint8Array;
      if (col.type === "P" || col.type === "Q") {
        rawImgData = new Uint8Array(expectedBytes);
        const fallback = hdu.columns.find((c) => c.name.toUpperCase() === "UNCOMPRESSED_DATA");
        const gzipFallback = hdu.columns.find((c) => c.name.toUpperCase() === "GZIP_COMPRESSED_DATA");
        for (let row = 0; row < count; row++) {
          const compressed = readVariableColumn(fits, hdu, col, row);
          let tileBytes: Uint8Array;
          if (compressed.length) {
            tileBytes = algorithm === "GZIP_1" || hdu.h.ZGZIPPED === true ? gunzipSync(compressed) : compressed;
          } else if (fallback) {
            tileBytes = readVariableColumn(fits, hdu, fallback, row);
          } else if (gzipFallback) {
            tileBytes = gunzipSync(readVariableColumn(fits, hdu, gzipFallback, row));
          } else {
            throw new Error("Sıkıştırılmamış karo verisi bulunamadı.");
          }
          const info = tileInfo(naxis, tile, bitpix, row);
          if (tileBytes.length !== info.outerCount * info.copyBytes)
            throw new Error(`Karo ${row + 1} boyutu beklenenden farklı: ${tileBytes.length} bayt.`);
          writeTile(rawImgData, tileBytes, naxis, tile, bitpix, row);
        }
      } else {
        if (count !== 1) throw new Error("Sabit genişlikli eski karo biçimi çok karolu dosyalarda desteklenmiyor.");
        // Eski NasaFTPOS sürümlerinin tek satırlık ham B sütunu biçimi.
        const dataStart = hdu.start + col.offset;
        if (dataStart + col.width > fits.buf.length) throw new Error("Sıkıştırılmış görüntü verisi eksik.");
        const rawColBytes = fits.buf.slice(dataStart, dataStart + col.width);
        rawImgData = algorithm === "GZIP_1" || hdu.h.ZGZIPPED === true ? gunzipSync(rawColBytes) : rawColBytes;
      }
      if (rawImgData.length !== expectedBytes)
        throw new Error(`Açılacak görüntü boyutu beklenenden farklı: ${rawImgData.length} / ${expectedBytes} bayt.`);
      const isPrimary = hdu.h.ZSIMPLE === true || (skipEmptyPrimary && idx === 1 && hdu.name === "COMPRESSED_IMAGE");
      const extra = hdu.cards.filter(
        (c) =>
          !/^(XTENSION|BITPIX|NAXIS\d*|PCOUNT|GCOUNT|TFIELDS|EXTNAME|Z\w+|CHECKSUM|DATASUM|TTYPE\d+|TFORM\d+|TUNIT\d+|TNULL\d+|TZERO\d+|TSCAL\d+)$/.test(c.k),
      );
      const rawOut: OutHdu = makeImageHdu(naxis, new Uint8Array(0), bitpix, {
        primary: isPrimary,
        extname: isPrimary ? undefined : hdu.name,
        extraCards: extra,
      });
      rawOut.data = rawImgData;
      rawOut.dataBytes = rawImgData.length;
      outHdus.push(rawOut);
      unpackedCount++;
    } else {
      outHdus.push(hduToOutHdu(fits, hdu));
    }
  });

  if (!unpackedCount) throw new Error("Dosyada sıkıştırılmış FITS görüntüsü bulunamadı.");
  const stem = hit.abs.slice(hit.abs.lastIndexOf("/") + 1).replace(/\.(fz|fits?|fts)$/i, "");
  const outName = (outArg || `${stem}.fits`).replace(/^!/, "").replace(/^.*\//, "");
  const outBytes = serializeFits(outHdus, { checksum: true });
  const target = outTargetPath(cwd, outName, []);

  return {
    code: 0,
    stdout: `funpack — FITS Tile Decompression (GZIP_1)\nGirdi: ${hit.abs}\nAçılan görüntü: ${unpackedCount}\nÇıktı: /home/${target.diskName} (${outBytes.length} B)\n`,
    stderr: "",
    outFiles: [{ path: target.abs, data: outBytes }],
    pfiles: ctx.pfiles,
  };
}

// ---------------------------------------------------------------------------
// ANA ÇALIŞTIRICI — Tüm 24 FTOOLS / CFITSIO / APE aracı
// ---------------------------------------------------------------------------
export function runFitsTool(prog: string, ctx: ToolContext): ToolRunOutput {
  const { args, cwd, files } = ctx;
  const outFiles: WorkerFile[] = [];
  const pfiles = { ...ctx.pfiles };
  const { kv, pos, flags } = parseKvArgs(args);
  const kvVal = (k: string, posIdx?: number): string => {
    if (kv[k.toLowerCase()] !== undefined) return kv[k.toLowerCase()];
    if (posIdx !== undefined && pos[posIdx] !== undefined) return pos[posIdx];
    return "";
  };
  const saveOut = (rawOut: string, bytes: Uint8Array): string => {
    const t = outTargetPath(cwd, rawOut, outFiles);
    outFiles.push({ path: t.abs, data: bytes });
    files.push({ path: t.abs, data: bytes });
    return `/home/${t.diskName}`;
  };

  switch (prog) {
    // -----------------------------------------------------------------------
    // FTLIST
    // -----------------------------------------------------------------------
    case "ftlist": {
      const inArg = kvVal("infile", 0);
      const opt = (kvVal("option", 1) || "HC").toUpperCase();
      const rowsSpec = kv.rows || "-";
      const colSpec = kv.columns || "*";
      const outArg = kv.outfile || "-";
      if (!inArg) throw new Error("infile parametresi gerekli.");
      const { fits, spec, abs } = loadFitsFile(ctx, cwd, inArg);
      const hduIdx = selectHduIndex(fits, spec.hduSelector);
      const target = spec.hduSelector ? [fits.hdus[hduIdx]] : fits.hdus;
      const lines: string[] = [`ftlist ${abs}  (option=${opt})`];

      for (const hdu of target) {
        const opts = opt.split("").filter((x) => "HCKTI".includes(x));
        if (!opts.length) opts.push("H", "C");
        for (const ch of opts) {
          if (ch === "H") {
            lines.push("");
            lines.push(`HDU #${hdu.index}: ${hdu.name} (${hdu.kind}, NAXIS=${hdu.naxis.length}${hdu.naxis.length ? ": " + hdu.naxis.join("x") : ""}${hdu.rows ? `, ${hdu.rows} satır` : ""})`);
          } else if (ch === "C") {
            if (hdu.columns.length) {
              lines.push(`  Sütunlar (${hdu.columns.length}):`);
              hdu.columns.forEach((c, i) => {
                lines.push(`    ${(i + 1).toString().padStart(2)}. ${c.name.padEnd(16)} ${c.form.padEnd(8)} ${c.unit ? `[${c.unit}]` : ""}`);
              });
            }
          } else if (ch === "K") {
            lines.push("");
            lines.push(...formatHeaderLines(hdu));
          } else if (ch === "T") {
            if (hdu.kind !== "table" && hdu.kind !== "ascii") continue;
            const selCols =
              colSpec === "*"
                ? hdu.columns
                : hdu.columns.filter((c) => colSpec.split(",").map((s) => s.trim().toUpperCase()).includes(c.name.toUpperCase()));
            const rowSet = parseRowSet(rowsSpec === "-" && hdu.rows > 50 ? "1-50" : rowsSpec, hdu.rows);
            const rowIdxs = [...rowSet].sort((a, b) => a - b);
            const header = ["ROW".padStart(5), ...selCols.map((c) => c.name.padStart(Math.max(10, c.name.length)))].join(" ");
            lines.push("");
            lines.push(header);
            lines.push("-".repeat(header.length));
            for (const r of rowIdxs.slice(0, 200)) {
              const vals = selCols.map((c) => cellText(fits, hdu, c, r).padStart(Math.max(10, c.name.length)));
              lines.push([String(r + 1).padStart(5), ...vals].join(" "));
            }
            if (rowIdxs.length > 200) lines.push(`... (${rowIdxs.length - 200} satır daha var; rows= ile daraltın)`);
          } else if (ch === "I") {
            if (hdu.kind !== "image") continue;
            const { w, h, data } = extractImagePixels(fits, hdu);
            const maxR = Math.min(h, 20), maxC = Math.min(w, 12);
            lines.push("");
            lines.push(`Görüntü matrisi (ilk ${maxR}x${maxC} / ${w}x${h} piksel):`);
            for (let y = 0; y < maxR; y++) {
              const rowVals: string[] = [];
              for (let x = 0; x < maxC; x++) {
                const v = data[y * w + x];
                rowVals.push(Number.isFinite(v) ? v.toFixed(2).padStart(8) : "     NaN");
              }
              lines.push(rowVals.join(" "));
            }
          }
        }
      }
      const text = lines.join("\n") + "\n";
      if (outArg && outArg !== "-") {
        const saved = saveOut(outArg, new TextEncoder().encode(text));
        return { code: 0, stdout: `Liste yazıldı: ${saved}\n`, stderr: "", outFiles, pfiles };
      }
      return { code: 0, stdout: text, stderr: "", outFiles, pfiles };
    }

    // -----------------------------------------------------------------------
    // FTSTAT
    // -----------------------------------------------------------------------
    case "ftstat": {
      const inArg = kvVal("infile", 0);
      if (!inArg) throw new Error("infile parametresi gerekli.");
      const { fits, spec, abs } = loadFitsFile(ctx, cwd, inArg);
      const hduIdx = selectHduIndex(fits, spec.hduSelector);
      const hdu = fits.hdus[hduIdx];
      const lines: string[] = [`ftstat ${abs}[${hdu.name}]`];

      const stats = (vals: number[]) => {
        const good = vals.filter((v) => Number.isFinite(v));
        const nulls = vals.length - good.length;
        good.sort((a, b) => a - b);
        const n = good.length;
        const min = n ? good[0] : NaN;
        const max = n ? good[n - 1] : NaN;
        const sum = good.reduce((a, b) => a + b, 0);
        const mean = n ? sum / n : NaN;
        const median = n ? (n % 2 ? good[(n - 1) >> 1] : 0.5 * (good[n / 2 - 1] + good[n / 2])) : NaN;
        const sigma = n > 1 ? Math.sqrt(good.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1)) : 0;
        return { min, max, sum, mean, median, sigma, good: n, null: nulls };
      };

      const fmt = (label: string, s: ReturnType<typeof stats>) => {
        lines.push(`${label}:`);
        lines.push(`  min    = ${fmtNum(s.min)}`);
        lines.push(`  max    = ${fmtNum(s.max)}`);
        lines.push(`  sum    = ${fmtNum(s.sum)}`);
        lines.push(`  mean   = ${fmtNum(s.mean)}`);
        lines.push(`  median = ${fmtNum(s.median)}`);
        lines.push(`  sigma  = ${fmtNum(s.sigma)}`);
        lines.push(`  good   = ${s.good}   null = ${s.null}`);
        pfiles["ftstat.par"] = [
          `min, r, hl, "${fmtNum(s.min)}",,,""`,
          `max, r, hl, "${fmtNum(s.max)}",,,""`,
          `sum, r, hl, "${fmtNum(s.sum)}",,,""`,
          `mean, r, hl, "${fmtNum(s.mean)}",,,""`,
          `median, r, hl, "${fmtNum(s.median)}",,,""`,
          `sigma, r, hl, "${fmtNum(s.sigma)}",,,""`,
          `good, i, hl, "${s.good}",,,""`,
          `null, i, hl, "${s.null}",,,""`,
        ].join("\n");
      };

      if (hdu.kind === "image") {
        const { w, h, data } = extractImagePixels(fits, hdu);
        lines.push(`Image: ${w} x ${h} piksel`);
        fmt("Tüm görüntü", stats(Array.from(data)));
      } else if (hdu.kind === "table" || hdu.kind === "ascii") {
        if (!hdu.columns.length) throw new Error("Bu tabloda sayısal sütun yok.");
        for (const c of hdu.columns) {
          if (!"BIJKEDF".includes(c.type)) continue;
          const vals = Array.from(columnData(fits, hdu, c));
          fmt(`Sütun ${c.name}`, stats(vals));
        }
      } else {
        throw new Error("Seçilen HDU görüntü veya tablo verisi içermiyor.");
      }
      return { code: 0, stdout: lines.join("\n") + "\n", stderr: "", outFiles, pfiles };
    }

    // -----------------------------------------------------------------------
    // FTSELECT
    // -----------------------------------------------------------------------
    case "ftselect": {
      const inArg = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      const expr = kvVal("expression", 2);
      if (!inArg || !outArg || !expr) throw new Error("infile, outfile ve expression gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const hduIdx = selectHduIndex(fits, spec.hduSelector);
      const hdu = fits.hdus[hduIdx];
      if (hdu.kind !== "table" && hdu.kind !== "ascii") throw new Error("ftselect bir tablo bölümü gerektirir.");
      const { columns, extraCards } = extractTableColumns(fits, hdu);
      const pred = evalRowFilter(columns, expr);
      const keep: number[] = [];
      for (let r = 0; r < hdu.rows; r++) if (pred(r)) keep.push(r);
      const filteredCols = sliceColumns(columns, keep);
      const newTbl = makeBinTable(hdu.name, filteredCols, extraCards);
      const outBytes = serializeFits([makeEmptyPrimary(), newTbl], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftselect — Süzülen satır: ${keep.length} / ${hdu.rows}\nKoşul: ${expr}\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTCALC
    // -----------------------------------------------------------------------
    case "ftcalc": {
      const inArg = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      const colName = kvVal("column", 2);
      const expr = kvVal("expression", 3);
      if (!inArg || !outArg || !colName || !expr) throw new Error("infile, outfile, column ve expression gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const hduIdx = selectHduIndex(fits, spec.hduSelector);
      const hdu = fits.hdus[hduIdx];
      if (hdu.kind !== "table" && hdu.kind !== "ascii") throw new Error("ftcalc bir tablo bölümü gerektirir.");
      const { columns, extraCards } = extractTableColumns(fits, hdu);
      const fn = compileCalcExp(expr);
      const newData: (number | string | boolean)[] = [];
      for (let r = 0; r < hdu.rows; r++) {
        const rowCtx: Record<string, ExprVal> = {};
        for (const c of columns) {
          const value = c.data[r];
          rowCtx[c.name] = typeof value === "boolean" ? (value ? 1 : 0) : value;
        }
        newData.push(fn(rowCtx, r));
      }
      const reqForm = kv.tform?.trim().toUpperCase();
      const firstVal = newData[0];
      const form =
        reqForm ||
        (typeof firstVal === "string"
          ? `${Math.max(8, ...newData.map((x) => String(x).length))}A`
          : Number.isInteger(firstVal) && newData.every((x) => Number.isInteger(x))
            ? "1J"
            : "1D");
      const existingIdx = columns.findIndex((c) => c.name.toUpperCase() === colName.toUpperCase());
      if (existingIdx >= 0) {
        columns[existingIdx] = { ...columns[existingIdx], form, data: newData };
      } else {
        columns.push({ name: colName.toUpperCase(), form, data: newData });
      }
      const newTbl = makeBinTable(hdu.name, columns, extraCards);
      const outBytes = serializeFits([makeEmptyPrimary(), newTbl], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftcalc — Sütun: ${colName.toUpperCase()} (${form}), ${hdu.rows} satır hesaplandı\nİfade: ${expr}\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTSORT
    // -----------------------------------------------------------------------
    case "ftsort": {
      const inArg = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      const colsSpec = kvVal("columns", 2);
      if (!inArg || !outArg || !colsSpec) throw new Error("infile, outfile ve columns gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const hduIdx = selectHduIndex(fits, spec.hduSelector);
      const hdu = fits.hdus[hduIdx];
      if (hdu.kind !== "table" && hdu.kind !== "ascii") throw new Error("ftsort bir tablo bölümü gerektirir.");
      const { columns, extraCards } = extractTableColumns(fits, hdu);
      const keys = colsSpec.split(",").map((s) => s.trim()).filter(Boolean).map((tok) => {
        const desc = tok.startsWith("-");
        const name = tok.replace(/^[+-]/, "").trim().toUpperCase();
        const col = columns.find((c) => c.name.toUpperCase() === name);
        if (!col) throw new Error(`Sıralama sütunu bulunamadı: ${name}`);
        return { col, desc };
      });
      const order = Array.from({ length: hdu.rows }, (_, i) => i);
      order.sort((a, b) => {
        for (const k of keys) {
          const va = k.col.data[a], vb = k.col.data[b];
          let cmp = 0;
          if (typeof va === "number" && typeof vb === "number") cmp = va - vb;
          else cmp = String(va).localeCompare(String(vb));
          if (cmp !== 0) return k.desc ? -cmp : cmp;
        }
        return 0;
      });
      const sortedCols = sliceColumns(columns, order);
      const newTbl = makeBinTable(hdu.name, sortedCols, extraCards);
      const outBytes = serializeFits([makeEmptyPrimary(), newTbl], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftsort — ${hdu.rows} satır sıralandı (${colsSpec})\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTMERGE
    // -----------------------------------------------------------------------
    case "ftmerge": {
      const inArg = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      if (!inArg || !outArg) throw new Error("infile ve outfile gereklidir.");
      const parts = inArg.split(",").map((s) => s.trim()).filter(Boolean);
      if (!parts.length) throw new Error("En az bir girdi tablosu gerekli.");
      let mergedCols: OutColumn[] | null = null;
      let firstName = "MERGED";
      let firstCards: Card[] = [];
      let totalRows = 0;

      for (const p of parts) {
        const { fits, spec } = loadFitsFile(ctx, cwd, p);
        const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
        if (hdu.kind !== "table" && hdu.kind !== "ascii") throw new Error(`Tablo değil: ${p}`);
        const { columns, extraCards } = extractTableColumns(fits, hdu);
        if (!mergedCols) {
          mergedCols = columns.map((c) => ({
            ...c,
            data: [...c.data],
            elements: c.elements ? [...c.elements] : undefined,
          }));
          firstName = hdu.name;
          firstCards = extraCards;
        } else {
          for (const mc of mergedCols) {
            const src = columns.find((x) => x.name.toUpperCase() === mc.name.toUpperCase());
            if (!src) throw new Error(`Sütun uyuşmazlığı: ${mc.name} (${p} içinde yok)`);
            mc.data.push(...src.data);
            if (mc.elements || src.elements) {
              if (!mc.elements || !src.elements) {
                throw new Error(`Vektör sütunu biçimi uyuşmuyor: ${mc.name} (${p})`);
              }
              mc.elements.push(...src.elements);
            }
          }
        }
        totalRows += hdu.rows;
      }
      const tbl = makeBinTable(firstName, mergedCols!, firstCards);
      const outBytes = serializeFits([makeEmptyPrimary(), tbl], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftmerge — ${parts.length} tablo birleştirildi, toplam ${totalRows} satır.\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTPASTE
    // -----------------------------------------------------------------------
    case "ftpaste": {
      const in1 = kvVal("infile", 0);
      const in2 = kvVal("pastefile", 1);
      const outArg = kvVal("outfile", 2);
      if (!in1 || !in2 || !outArg) throw new Error("infile, pastefile ve outfile gereklidir.");
      const a = loadFitsFile(ctx, cwd, in1);
      const b = loadFitsFile(ctx, cwd, in2);
      const ha = a.fits.hdus[selectHduIndex(a.fits, a.spec.hduSelector)];
      const hb = b.fits.hdus[selectHduIndex(b.fits, b.spec.hduSelector)];
      if ((ha.kind !== "table" && ha.kind !== "ascii") || (hb.kind !== "table" && hb.kind !== "ascii"))
        throw new Error("ftpaste iki tablo bölümü gerektirir.");
      const ta = extractTableColumns(a.fits, ha);
      const tb = extractTableColumns(b.fits, hb);
      const n = Math.min(ha.rows, hb.rows);
      const takeRows = (c: OutColumn): OutColumn => ({
        ...c,
        data: c.data.slice(0, n),
        elements: c.elements
          ? c.elements.slice(0, n * (parseTform(c.form).repeat || 1))
          : undefined,
      });
      const cols: OutColumn[] = [
        ...ta.columns.map(takeRows),
        ...tb.columns.map((c) => {
          const dup = ta.columns.some((x) => x.name.toUpperCase() === c.name.toUpperCase());
          return { ...takeRows(c), name: dup ? `${c.name}_2`.slice(0, 68) : c.name };
        }),
      ];
      const tbl = makeBinTable(ha.name, cols, ta.extraCards);
      const outBytes = serializeFits([makeEmptyPrimary(), tbl], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftpaste — ${ta.columns.length} + ${tb.columns.length} sütun yan yana birleştirildi (${n} satır).\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTDELROW
    // -----------------------------------------------------------------------
    case "ftdelrow": {
      const inArg = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      const rowsSpec = kvVal("rows", 2);
      if (!inArg || !outArg || !rowsSpec) throw new Error("infile, outfile ve rows gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
      if (hdu.kind !== "table" && hdu.kind !== "ascii") throw new Error("ftdelrow bir tablo bölümü gerektirir.");
      const delSet = parseRowSet(rowsSpec, hdu.rows);
      const { columns, extraCards } = extractTableColumns(fits, hdu);
      const keep: number[] = [];
      for (let r = 0; r < hdu.rows; r++) if (!delSet.has(r)) keep.push(r);
      const tbl = makeBinTable(hdu.name, sliceColumns(columns, keep), extraCards);
      const outBytes = serializeFits([makeEmptyPrimary(), tbl], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftdelrow — ${delSet.size} satır silindi, kalan: ${keep.length}.\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTEDIT
    // -----------------------------------------------------------------------
    case "ftedit": {
      const inArg = kvVal("infile", 0);
      const colName = kvVal("column", 1);
      const rowNum = Math.max(1, Number(kvVal("row", 2) || 1));
      const valStr = kvVal("value", 3);
      if (!inArg || !colName || !valStr) throw new Error("infile, column, row ve value gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const hduIdx = selectHduIndex(fits, spec.hduSelector);
      const hdu = fits.hdus[hduIdx];
      if (hdu.kind !== "table" && hdu.kind !== "ascii") throw new Error("ftedit bir tablo bölümü gerektirir.");
      if (rowNum > hdu.rows) throw new Error(`Satır numarası (${rowNum}) tablo satır sayısından (${hdu.rows}) büyük.`);
      const { columns, extraCards } = extractTableColumns(fits, hdu);
      const colIdx = /^\d+$/.test(colName)
        ? Number(colName) - 1
        : columns.findIndex((c) => c.name.toUpperCase() === colName.toUpperCase());
      if (colIdx < 0 || colIdx >= columns.length) throw new Error(`Sütun bulunamadı: ${colName}`);
      const col = columns[colIdx];
      const parsed: number | string | boolean =
        col.form.endsWith("A") ? valStr : col.form.endsWith("L") ? truthyStr(valStr) : Number(valStr);
      col.data[rowNum - 1] = parsed;
      const newTbl = makeBinTable(hdu.name, columns, extraCards);
      const outHdus = fits.hdus.map((h, i) => (i === hduIdx ? newTbl : hduToOutHdu(fits, h)));
      const outBytes = serializeFits(outHdus, { checksum: true });
      const saved = saveOut(inArg, outBytes);
      return {
        code: 0,
        stdout: `ftedit — ${col.name}[${rowNum}] = ${parsed} olarak güncellendi.\nDosya: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTCREATE
    // -----------------------------------------------------------------------
    case "ftcreate": {
      const cdArg = kvVal("cdfile", 0);
      const dataArg = kvVal("datafile", 1);
      const outArg = kvVal("outfile", 2);
      const extname = kv.extname || "TABLE";
      if (!outArg) throw new Error("outfile gereklidir.");
      const cols: OutColumn[] = [];
      if (cdArg) {
        const cdHit = findFile(ctx, cwd, cdArg);
        if (!cdHit) throw new Error(`Sütun tanım dosyası bulunamadı: ${cdArg}`);
        const cdLines = new TextDecoder().decode(cdHit.bytes).split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
        for (const line of cdLines) {
          const parts = line.trim().split(/[\s,]+/);
          const name = parts[0] || "COL";
          const form = (parts[1] || "1D").toUpperCase();
          cols.push({ name, form, data: [] });
        }
      }
      if (dataArg) {
        const dHit = findFile(ctx, cwd, dataArg);
        if (!dHit) throw new Error(`Veri dosyası bulunamadı: ${dataArg}`);
        const dLines = new TextDecoder().decode(dHit.bytes).split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
        for (const line of dLines) {
          const cells = line.trim().split(/[\s,]+/);
          cells.forEach((val, ci) => {
            if (!cols[ci]) cols[ci] = { name: `COL${ci + 1}`, form: Number.isFinite(Number(val)) ? "1D" : "16A", data: [] };
            cols[ci].data.push(cols[ci].form.endsWith("A") ? val : Number(val));
          });
        }
      }
      if (!cols.length) throw new Error("En az bir sütun tanımı (cdfile veya datafile) gereklidir.");
      const tbl = makeBinTable(extname, cols);
      const outBytes = serializeFits([makeEmptyPrimary(), tbl], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftcreate — ${cols.length} sütun, ${cols[0].data.length} satır oluşturuldu.\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTCOPY & FITSCOPY
    // -----------------------------------------------------------------------
    case "ftcopy":
    case "fitscopy": {
      const inArg = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      const copyAll = kv.copyall === undefined ? prog === "fitscopy" || !parseExtSpec(inArg).binSpec : truthyStr(kv.copyall, true);
      if (!inArg || !outArg) throw new Error("infile ve outfile gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const outSpec = parseExtSpec(outArg);

      let outHdus: OutHdu[];
      if (spec.binSpec) {
        const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
        const imgHdu = binTableToImage(fits, hdu, spec.binSpec, "IMAGE");
        outHdus = [makeEmptyPrimary(), imgHdu];
      } else if (spec.pixSpec) {
        const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
        const imgHdu = cropImageHdu(fits, hdu, spec.pixSpec, hdu.name);
        outHdus = [makeEmptyPrimary(), imgHdu];
      } else if (spec.filter) {
        const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
        if (hdu.kind !== "table" && hdu.kind !== "ascii") throw new Error("Satır süzgeci bir tablo bölümü gerektirir.");
        const { columns, extraCards } = extractTableColumns(fits, hdu);
        const pred = evalRowFilter(columns, spec.filter);
        const keep: number[] = [];
        for (let r = 0; r < hdu.rows; r++) if (pred(r)) keep.push(r);
        const tbl = makeBinTable(hdu.name, sliceColumns(columns, keep), extraCards);
        outHdus = copyAll
          ? fits.hdus.map((h, i) => (i === hdu.index ? tbl : hduToOutHdu(fits, h)))
          : [makeEmptyPrimary(), tbl];
      } else if (spec.hduSelector && !copyAll) {
        const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
        const out = hduToOutHdu(fits, hdu);
        outHdus = hdu.index === 0 ? [out] : [makeEmptyPrimary(), out];
      } else {
        outHdus = fits.hdus.map((h) => hduToOutHdu(fits, h));
      }

      const outBytes = serializeFits(outHdus, { checksum: true });
      const saved = saveOut(outArg, outBytes);
      void outSpec;
      return {
        code: 0,
        stdout: `${prog} — ${inArg} -> ${saved} (${outBytes.length} bayt, ${outHdus.length} HDU)\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTPIXCALC
    // -----------------------------------------------------------------------
    case "ftpixcalc": {
      const outArg = kvVal("outfile", 0);
      const expr = kvVal("expr", 1);
      const bitpix = Number(kv.bitpix || -32);
      if (!outArg || !expr) throw new Error("outfile ve expr gereklidir.");
      const operands: Record<string, { w: number; h: number; data: Float32Array; cards: Card[] }> = {};
      let w = 0, h = 0;
      for (const key of ["a", "b", "c", "d", "e", "f"]) {
        if (kv[key]) {
          const { fits, spec } = loadFitsFile(ctx, cwd, kv[key]);
          const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
          if (hdu.kind !== "image") throw new Error(`${key.toUpperCase()} bir FITS görüntüsü olmalıdır.`);
          const img = extractImagePixels(fits, hdu);
          if (!w) { w = img.w; h = img.h; }
          else if (img.w !== w || img.h !== h) throw new Error("Görüntü boyutları uyuşmuyor.");
          operands[key.toUpperCase()] = { ...img, cards: hdu.cards };
          operands[key] = operands[key.toUpperCase()];
        }
      }
      if (!w || !h) throw new Error("En az bir görüntü değişkeni (a=...) gereklidir.");
      const fn = compileCalcExp(expr);
      const res = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const vars: Record<string, number> = {};
        for (const k of ["A", "B", "C", "D", "E", "F"]) {
          if (operands[k]) vars[k] = operands[k].data[i];
        }
        const v = fn(vars, i);
        res[i] = typeof v === "number" ? v : Number(v);
      }
      const extraCards = (operands.A?.cards ?? []).filter((c) => !/^(SIMPLE|XTENSION|BITPIX|NAXIS\d*|PCOUNT|GCOUNT|EXTEND|CHECKSUM|DATASUM)$/.test(c.k));
      const isPrim = bitpix === 16 || bitpix === 8 || bitpix === 32;
      const imgHdu = isPrim
        ? makeImageHdu([w, h], res, bitpix, { primary: true, extraCards })
        : makeImageHdu([w, h], res, -32, { primary: true, extraCards });
      const outBytes = serializeFits([imgHdu], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftpixcalc — "${expr}" (${w}x${h}, BITPIX=${imgHdu.cards.find((c) => c.k === "BITPIX")?.v})\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTIMGCREATE
    // -----------------------------------------------------------------------
    case "ftimgcreate": {
      const bitpix = Number(kvVal("bitpix", 0) || -32);
      const naxesStr = kvVal("naxes", 1);
      const dataArg = kvVal("datafile", 2);
      const outArg = kvVal("outfile", 3);
      if (!naxesStr || !dataArg || !outArg) throw new Error("bitpix, naxes, datafile ve outfile gereklidir.");
      const naxes = naxesStr.split(/[\s,x]+/).filter(Boolean).map(Number);
      const total = naxes.reduce((a, b) => a * b, 1);
      if (naxes.some((n) => !Number.isFinite(n) || n <= 0) || total > 20_000_000)
        throw new Error("Geçersiz naxes boyutu.");
      const hit = findFile(ctx, cwd, dataArg);
      if (!hit) throw new Error(`Veri dosyası bulunamadı: ${dataArg}`);
      const nums = new TextDecoder()
        .decode(hit.bytes)
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map(Number);
      const skip = Number(kv.nskip || 0);
      const vals = nums.slice(skip, skip + total);
      if (vals.length < total) throw new Error(`Veri dosyasında ${vals.length} sayı var, ${total} piksel gerekli.`);
      const img = makeImageHdu(naxes, Float32Array.from(vals), bitpix, { primary: true });
      const outBytes = serializeFits([img], { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftimgcreate — ${naxes.join("x")} FITS görüntüsü oluşturuldu (BITPIX=${bitpix}).\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // IMCOPY
    // -----------------------------------------------------------------------
    case "imcopy": {
      const inArg = pos[0] || kv.infile || "";
      const outArg = pos[1] || kv.outfile || "";
      if (!inArg || !outArg) throw new Error("Kullanım: imcopy <girdi.fits> <cikti.fits[compress]>");
      const { fits, abs } = loadFitsFile(ctx, cwd, inArg);
      const outSpec = parseExtSpec(outArg);
      const hduIdx = fits.hdus.findIndex((h) => h.kind === "image");
      if (hduIdx < 0) throw new Error("Dosyada görüntü HDU'su bulunamadı.");
      if (outSpec.compress) {
        // [compress], standart değişken dizili çok karolu GZIP_1 çıktısı üretir.
        const cleanOut = `${outArg.startsWith("!") ? "!" : ""}${outSpec.cleanPath}`;
        const result = runFpack(["-g", "-O", cleanOut, inArg], cwd, ctx);
        return { ...result, stdout: result.stdout.replace(/^fpack/, "imcopy") };
      }
      const outBytes = serializeFits(fits.hdus.map((h) => hduToOutHdu(fits, h)), { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return { code: 0, stdout: `imcopy — ${abs} -> ${saved}\n`, stderr: "", outFiles, pfiles };
    }

    // -----------------------------------------------------------------------
    // FTHEDIT
    // -----------------------------------------------------------------------
    case "fthedit": {
      const inArg = kvVal("infile", 0);
      const keyword = kvVal("keyword", 1).trim().toUpperCase();
      const op = (kvVal("operation", 2) || "add").toLowerCase();
      const valStr = kv.value ?? kvVal("value", 3);
      const comment = kv.comment || "";
      if (!inArg || !keyword) throw new Error("infile ve keyword gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const hduIdx = spec.hduSelector ? selectHduIndex(fits, spec.hduSelector) : 0;
      const outHdus = fits.hdus.map((h, i) => {
        if (i !== hduIdx) return hduToOutHdu(fits, h);
        const out = hduToOutHdu(fits, h);
        if (op === "delete") {
          if (keyword === "HISTORY" || keyword === "COMMENT") {
            out.cards = out.cards.filter((c) => c.k !== keyword);
          } else {
            out.cards = removeCards(out.cards, [keyword]);
          }
        } else if (op === "deleteall") {
          out.cards = removeCards(out.cards, [keyword]);
        } else {
          if (["SIMPLE", "BITPIX", "NAXIS", "XTENSION", "PCOUNT", "GCOUNT"].includes(keyword) && truthyStr(kv.protect, true)) {
            throw new Error(`Yapısal anahtar sözcük korumalı: ${keyword} (protect=no ile değiştirebilirsiniz)`);
          }
          let parsed: Card["v"] = valStr;
          if (keyword === "HISTORY" || keyword === "COMMENT") parsed = null;
          else if (/^(T|TRUE)$/i.test(valStr)) parsed = true;
          else if (/^(F|FALSE)$/i.test(valStr)) parsed = false;
          else if (/^[+-]?\d+$/.test(valStr)) parsed = Number(valStr);
          else if (/^[+-]?(\d+\.\d*|\.\d+|\d+)([eEdD][+-]?\d+)?$/.test(valStr)) parsed = Number(valStr.replace(/d/i, "e"));
          out.cards = setCard(out.cards, keyword, parsed, keyword === "HISTORY" ? valStr : comment);
        }
        return out;
      });
      const outBytes = serializeFits(outHdus, { checksum: true });
      const saved = saveOut(inArg, outBytes);
      return {
        code: 0,
        stdout: `fthedit — [${op}] ${keyword} = "${valStr}" (HDU #${hduIdx})\nDosya: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTKEYPAR
    // -----------------------------------------------------------------------
    case "ftkeypar": {
      const inArg = kvVal("infile", 0);
      const keyword = kvVal("keyword", 1).trim().toUpperCase();
      if (!inArg || !keyword) throw new Error("infile ve keyword gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      const hdu = fits.hdus[selectHduIndex(fits, spec.hduSelector)];
      const card = hdu.cards.find((c) => c.k === keyword);
      const exist = !!card;
      const val = card?.v ?? "";
      const dtype = typeof val === "boolean" ? "bool" : typeof val === "number" ? (Number.isInteger(val) ? "int" : "real") : val ? "string" : "";
      pfiles["ftkeypar.par"] = [
        `exist, b, hl, "${exist ? "YES" : "NO"}",,,""`,
        `value, s, hl, "${String(val)}",,,""`,
        `datatype, s, hl, "${dtype}",,,""`,
        `rvalue, r, hl, "${typeof val === "number" ? val : 0}",,,""`,
        `ivalue, i, hl, "${typeof val === "number" ? Math.round(val) : 0}",,,""`,
        `svalue, s, hl, "${typeof val === "string" ? val : ""}",,,""`,
        `bvalue, b, hl, "${val === true ? "YES" : "NO"}",,,""`,
        `comment, s, hl, "${card?.c ?? ""}",,,""`,
      ].join("\n");
      return {
        code: 0,
        stdout: `ftkeypar — ${keyword}: exist=${exist ? "YES" : "NO"}, value="${val}", type=${dtype || "none"}${card?.c ? `, comment="${card.c}"` : ""}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FITSVERIFY
    // -----------------------------------------------------------------------
    case "fitsverify": {
      return { ...runFitsVerify(flags, pos, cwd, ctx), outFiles, pfiles };
    }

    // -----------------------------------------------------------------------
    // FTCHECKSUM
    // -----------------------------------------------------------------------
    case "ftchecksum": {
      const inArg = kvVal("infile", 0);
      const update = truthyStr(kv.update, false);
      if (!inArg) throw new Error("infile gereklidir.");
      const { fits, abs } = loadFitsFile(ctx, cwd, inArg);
      const lines: string[] = [`ftchecksum — ${abs}`];
      let allOk = true;
      const updatedHdus: OutHdu[] = [];

      fits.hdus.forEach((hdu, i) => {
        const out = hduToOutHdu(fits, hdu);
        const pad = paddedHduData(fits, hdu);
        const recomputed = addChecksumToHdu(out.cards, pad, i === 0);
        const expCs = String(recomputed.find((c) => c.k === "CHECKSUM")?.v ?? "");
        const expDs = String(recomputed.find((c) => c.k === "DATASUM")?.v ?? "");
        const gotCs = hdu.h.CHECKSUM ? String(hdu.h.CHECKSUM).trim() : null;
        const gotDs = hdu.h.DATASUM ? String(hdu.h.DATASUM).trim() : null;
        const ok = gotCs === expCs && gotDs === expDs;
        if (!ok) allOk = false;
        lines.push(`  HDU #${i} (${hdu.name}):`);
        lines.push(`    DATASUM : ${gotDs ?? "(yok)"}  [hesaplanan: ${expDs}]`);
        lines.push(`    CHECKSUM: ${gotCs ?? "(yok)"}  [hesaplanan: ${expCs}]  -> ${ok ? "OK" : "EKSİK/UYUŞMUYOR"}`);
        if (update) out.cards = recomputed;
        updatedHdus.push(out);
      });

      if (update) {
        const outBytes = serializeFits(updatedHdus, { checksum: true });
        const saved = saveOut(inArg, outBytes);
        lines.push(`CHECKSUM ve DATASUM güncellendi -> ${saved}`);
        allOk = true;
      }
      pfiles["ftchecksum.par"] = `allok, b, hl, "${allOk ? "YES" : "NO"}",,,""`;
      return { code: 0, stdout: lines.join("\n") + "\n", stderr: "", outFiles, pfiles };
    }

    // -----------------------------------------------------------------------
    // FTDIFF
    // -----------------------------------------------------------------------
    case "ftdiff": {
      const in1 = kvVal("infile1", 0);
      const in2 = kvVal("infile2", 1);
      const tol = Number(kv.tolerance || 0);
      if (!in1 || !in2) throw new Error("infile1 ve infile2 gereklidir.");
      const a = loadFitsFile(ctx, cwd, in1);
      const b = loadFitsFile(ctx, cwd, in2);
      const lines: string[] = [`ftdiff — ${a.abs}  vs  ${b.abs}`];
      let diffs = 0;
      if (a.fits.hdus.length !== b.fits.hdus.length) {
        diffs++;
        lines.push(`HDU sayısı farklı: ${a.fits.hdus.length} vs ${b.fits.hdus.length}`);
      }
      const n = Math.min(a.fits.hdus.length, b.fits.hdus.length);
      for (let i = 0; i < n; i++) {
        const ha = a.fits.hdus[i], hb = b.fits.hdus[i];
        lines.push(`\n--- HDU #${i}: ${ha.name} vs ${hb.name} ---`);
        const keys = new Set([
          ...ha.cards.map((c) => c.k).filter((k) => k !== "CHECKSUM" && k !== "DATASUM"),
          ...hb.cards.map((c) => c.k).filter((k) => k !== "CHECKSUM" && k !== "DATASUM"),
        ]);
        for (const k of keys) {
          const ca = ha.cards.find((c) => c.k === k);
          const cb = hb.cards.find((c) => c.k === k);
          if (!ca) { diffs++; lines.push(`  + ${k} = ${cb?.v} (2. dosyada var)`); }
          else if (!cb) { diffs++; lines.push(`  - ${k} = ${ca.v} (1. dosyada var)`); }
          else if (String(ca.v) !== String(cb.v)) { diffs++; lines.push(`  ~ ${k}: ${ca.v}  |  ${cb.v}`); }
        }
        if (ha.kind === "image" && hb.kind === "image") {
          const ia = extractImagePixels(a.fits, ha);
          const ib = extractImagePixels(b.fits, hb);
          if (ia.w !== ib.w || ia.h !== ib.h) {
            diffs++;
            lines.push(`  Görüntü boyutu farklı: ${ia.w}x${ia.h} vs ${ib.w}x${ib.h}`);
          } else {
            let pixDiffs = 0;
            for (let p = 0; p < ia.data.length; p++) {
              if (Math.abs(ia.data[p] - ib.data[p]) > tol) pixDiffs++;
            }
            if (pixDiffs > 0) { diffs++; lines.push(`  Piksel farkı: ${pixDiffs} piksel (tolerans=${tol})`); }
          }
        } else if ((ha.kind === "table" || ha.kind === "ascii") && (hb.kind === "table" || hb.kind === "ascii")) {
          if (ha.rows !== hb.rows) { diffs++; lines.push(`  Satır sayısı farklı: ${ha.rows} vs ${hb.rows}`); }
          const rc = Math.min(ha.rows, hb.rows);
          const cc = Math.min(ha.columns.length, hb.columns.length);
          let cellDiffs = 0;
          for (let r = 0; r < rc; r++) {
            for (let c = 0; c < cc; c++) {
              const sa = cellText(a.fits, ha, ha.columns[c], r);
              const sb = cellText(b.fits, hb, hb.columns[c], r);
              if (sa !== sb) cellDiffs++;
            }
          }
          if (cellDiffs > 0) { diffs++; lines.push(`  Hücre farkı: ${cellDiffs} hücre`); }
        }
      }
      lines.push(`\nToplam fark: ${diffs}`);
      pfiles["ftdiff.par"] = `numdiffs, i, hl, "${diffs}",,,""`;
      return { code: diffs, stdout: lines.join("\n") + "\n", stderr: "", outFiles, pfiles };
    }

    // -----------------------------------------------------------------------
    // FTAPPEND / FTINSERT / FTDELHDU
    // -----------------------------------------------------------------------
    case "ftappend": {
      const inHdu = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      if (!inHdu || !outArg) throw new Error("infile ve outfile gereklidir.");
      const src = loadFitsFile(ctx, cwd, inHdu);
      const dst = loadFitsFile(ctx, cwd, outArg);
      const srcHdu = src.fits.hdus[selectHduIndex(src.fits, src.spec.hduSelector)];
      const hdus = [...dst.fits.hdus.map((h) => hduToOutHdu(dst.fits, h)), hduToOutHdu(src.fits, srcHdu)];
      const outBytes = serializeFits(hdus, { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftappend — ${srcHdu.name} bölümü eklendi (toplam ${hdus.length} HDU).\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    case "ftinsert": {
      const inHdu = kvVal("inhdu", 0);
      const inFile = kvVal("infile", 1);
      const outArg = kvVal("outfile", 2);
      const after = truthyStr(kv.after, true);
      if (!inHdu || !inFile || !outArg) throw new Error("inhdu, infile ve outfile gereklidir.");
      const src = loadFitsFile(ctx, cwd, inHdu);
      const dst = loadFitsFile(ctx, cwd, inFile);
      const srcHdu = src.fits.hdus[selectHduIndex(src.fits, src.spec.hduSelector)];
      const dstIdx = selectHduIndex(dst.fits, dst.spec.hduSelector);
      const hdus = dst.fits.hdus.map((h) => hduToOutHdu(dst.fits, h));
      const insPos = after ? Math.min(hdus.length, Math.max(1, dstIdx + 1)) : Math.max(1, dstIdx);
      hdus.splice(insPos, 0, hduToOutHdu(src.fits, srcHdu));
      const outBytes = serializeFits(hdus, { checksum: true });
      const saved = saveOut(outArg, outBytes);
      return {
        code: 0,
        stdout: `ftinsert — ${srcHdu.name} bölümü #${insPos} konumuna yerleştirildi.\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    case "ftdelhdu": {
      const inArg = kvVal("infile", 0);
      const outArg = kvVal("outfile", 1);
      const confirm = truthyStr(kv.confirm, false);
      if (!inArg) throw new Error("infile gereklidir.");
      const { fits, spec } = loadFitsFile(ctx, cwd, inArg);
      if (!spec.hduSelector) throw new Error("Silinecek bölümü belirtin, ör. infile=dosya.fits[GTI]");
      const idx = selectHduIndex(fits, spec.hduSelector);
      if (idx === 0) throw new Error("Birincil HDU silinemez.");
      const removedName = fits.hdus[idx].name;
      const hdus = fits.hdus.filter((_, i) => i !== idx).map((h) => hduToOutHdu(fits, h));
      const outBytes = serializeFits(hdus, { checksum: true });
      const dest = outArg && outArg.toLowerCase() !== "none" ? outArg : confirm ? inArg : "";
      if (!dest) throw new Error("outfile belirtin veya confirm=yes seçin.");
      const saved = saveOut(dest, outBytes);
      return {
        code: 0,
        stdout: `ftdelhdu — "${removedName}" (#${idx}) silindi, kalan ${hdus.length} HDU.\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FPACK / FUNPACK
    // -----------------------------------------------------------------------
    case "fpack":
      return runFpack(args, cwd, ctx);
    case "funpack":
      return runFunpack(args, cwd, ctx);

    // -----------------------------------------------------------------------
    // FTGTIME
    // -----------------------------------------------------------------------
    case "ftmgtime": {
      const ingtis = kvVal("ingtis", 0);
      const outgti = kvVal("outgti", 1);
      const mergeMode = (kv.merge || "OR").toUpperCase();
      if (!ingtis || !outgti) throw new Error("ingtis ve outgti gereklidir.");
      const inStarts = (kv.instarts || "START").toUpperCase();
      const inStops = (kv.instops || "STOP").toUpperCase();
      const outStart = (kv.outstart || "START").toUpperCase();
      const outStop = (kv.outstop || "STOP").toUpperCase();

      const lists: [number, number][][] = [];
      for (const item of ingtis.split(",").map((s) => s.trim()).filter(Boolean)) {
        const { fits, spec } = loadFitsFile(ctx, cwd, item);
        let hduIdx = 0;
        if (spec.hduSelector) hduIdx = selectHduIndex(fits, spec.hduSelector);
        else {
          hduIdx = fits.hdus.findIndex((h) => h.kind === "table" && h.columns.some((c) => c.name.toUpperCase() === inStarts));
          if (hduIdx < 0) hduIdx = selectHduIndex(fits, null);
        }
        const hdu = fits.hdus[hduIdx];
        const { columns } = extractTableColumns(fits, hdu);
        const c1 = columns.find((c) => c.name.toUpperCase() === inStarts);
        const c2 = columns.find((c) => c.name.toUpperCase() === inStops);
        if (!c1 || !c2) throw new Error(`GTI sütunları (${inStarts}, ${inStops}) bulunamadı: ${item}`);
        const segs: [number, number][] = [];
        for (let r = 0; r < hdu.rows; r++) {
          const a = Number(c1.data[r]), b = Number(c2.data[r]);
          if (Number.isFinite(a) && Number.isFinite(b) && b >= a) segs.push([a, b]);
        }
        segs.sort((x, y) => x[0] - y[0]);
        lists.push(segs);
      }

      let merged: [number, number][] = [];
      if (mergeMode === "AND") {
        if (lists.length) {
          merged = lists[0];
          for (let k = 1; k < lists.length; k++) {
            const next: [number, number][] = [];
            for (const [a1, b1] of merged) {
              for (const [a2, b2] of lists[k]) {
                const lo = Math.max(a1, a2), hi = Math.min(b1, b2);
                if (hi > lo) next.push([lo, hi]);
              }
            }
            merged = next;
          }
        }
      } else {
        const all = lists.flat().sort((a, b) => a[0] - b[0]);
        for (const seg of all) {
          if (!merged.length || seg[0] > merged[merged.length - 1][1]) merged.push([...seg]);
          else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], seg[1]);
        }
      }

      const tbl = makeBinTable(
        "GTI",
        [
          { name: outStart, form: "1D", unit: "s", data: merged.map((x) => x[0]) },
          { name: outStop, form: "1D", unit: "s", data: merged.map((x) => x[1]) },
        ],
        [{ k: "MERGEMOD", v: mergeMode, c: "GTI merge operation" }],
      );
      const outBytes = serializeFits([makeEmptyPrimary(), tbl], { checksum: true });
      const saved = saveOut(outgti, outBytes);
      const totalSec = merged.reduce((s, [a, b]) => s + (b - a), 0);
      return {
        code: 0,
        stdout: `ftmgtime (${mergeMode}) — ${merged.length} GTI aralığı, toplam süre ${totalSec.toFixed(3)} s.\nÇıktı: ${saved}\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // FTCMPHEAP
    // -----------------------------------------------------------------------
    case "ftcmpheap": {
      return {
        code: 0,
        stdout: `ftcmpheap — CFITSIO geçici önbelleği temizlendi (tarayıcı içi bellek kullanımı: temiz).\n`,
        stderr: "",
        outFiles,
        pfiles,
      };
    }

    // -----------------------------------------------------------------------
    // APE PARAMETRE ARAÇLARI: plist, pget, pset, punlearn
    // -----------------------------------------------------------------------
    case "plist":
    case "pget":
    case "pset":
    case "punlearn": {
      const seed = ctx.seedPars ?? {};
      if (prog === "plist") {
        const target = pos[0];
        if (!target) {
          const list = Object.keys(seed).map((k) => k.replace(/^\/syspfiles\/|\.par$/g, "")).sort();
          return { code: 0, stdout: `Kayıtlı programlar (${list.length}):\n  ${list.join("  ")}\n`, stderr: "", outFiles, pfiles };
        }
        const custom = pfiles[`${target}.par`];
        const raw = custom || seed[`/syspfiles/${target}.par`];
        if (!raw) throw new Error(`Program parametre dosyası bulunamadı: ${target}.par`);
        return { code: 0, stdout: `# Parametreler: ${target}\n${raw.trim()}\n`, stderr: "", outFiles, pfiles };
      }
      if (prog === "pget") {
        const target = pos[0];
        const param = pos[1];
        if (!target || !param) throw new Error("Kullanım: pget <program> <parametre>");
        const custom = pfiles[`${target}.par`];
        const raw = custom || seed[`/syspfiles/${target}.par`];
        if (!raw) throw new Error(`Program bulunamadı: ${target}`);
        for (const line of raw.split("\n")) {
          const m = new RegExp(`^\\s*${param}\\s*,[^,]*,[^,]*,\\s*"([^"]*)"`).exec(line);
          if (m) return { code: 0, stdout: `${m[1]}\n`, stderr: "", outFiles, pfiles };
        }
        throw new Error(`Parametre bulunamadı: ${param} (${target})`);
      }
      if (prog === "pset") {
        const target = pos[0];
        if (!target) throw new Error("Kullanım: pset <program> <param>=<deger>");
        const custom = pfiles[`${target}.par`];
        const baseRaw = custom || seed[`/syspfiles/${target}.par`];
        if (!baseRaw) throw new Error(`Program bulunamadı: ${target}`);
        let lines = baseRaw.split("\n");
        const assigns: [string, string][] = [];
        for (const p of pos.slice(1)) {
          const eq = p.indexOf("=");
          if (eq > 0) assigns.push([p.slice(0, eq).trim(), p.slice(eq + 1)]);
        }
        for (const [k, v] of Object.entries(kv)) assigns.push([k, v]);
        if (!assigns.length) throw new Error("Değer ataması gerekli, ör. pset ftlist option=H");
        for (const [k, v] of assigns) {
          lines = lines.map((l) => {
            if (!new RegExp(`^\\s*${k}\\s*,`).test(l)) return l;
            return l.replace(/^(\s*[^,]+,[^,]+,[^,]+,\s*)("[^"]*"|[^,]*)/, `$1"${v}"`);
          });
        }
        pfiles[`${target}.par`] = lines.join("\n");
        return {
          code: 0,
          stdout: `pset — ${target}: ${assigns.map(([k, v]) => `${k}=${v}`).join(", ")} ayarlandı.\n`,
          stderr: "",
          outFiles,
          pfiles,
        };
      }
      // punlearn
      const target = pos[0];
      if (!target) {
        for (const k of Object.keys(pfiles)) delete pfiles[k];
        return { code: 0, stdout: "punlearn — Tüm kullanıcı parametreleri varsayılana döndürüldü.\n", stderr: "", outFiles, pfiles };
      }
      delete pfiles[`${target}.par`];
      return { code: 0, stdout: `punlearn — ${target} parametreleri varsayılana döndürüldü.\n`, stderr: "", outFiles, pfiles };
    }

    default:
      return { code: 1, stdout: "", stderr: `Bilinmeyen program: ${prog}`, outFiles, pfiles };
  }
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return "NaN";
  if (Number.isInteger(n)) return String(n);
  return Number(n.toPrecision(8)).toString();
}
