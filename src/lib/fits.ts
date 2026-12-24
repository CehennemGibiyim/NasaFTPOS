/** Tarayıcıda çalışan, yarım kalmış dosyalara dayanıklı küçük FITS okuyucu. */
export type Card = { k: string; v: string | number | boolean | null; c: string };

export type Column = {
  name: string;
  unit: string;
  form: string;
  type: string;
  repeat: number;
  offset: number;
  width: number;
  scale: number;
  zero: number;
  /** TLMIN/TLMAX: başlıkta bildirilen geçerli aralık */
  legal: [number, number] | null;
};

export type Hdu = {
  index: number;
  kind: "image" | "table" | "ascii" | "empty";
  name: string;
  cards: Card[];
  h: Record<string, Card["v"]>;
  naxis: number[];
  start: number;
  /** okunabilen satır sayısı (dosya yarımsa azalır) */
  rows: number;
  columns: Column[];
  complete: boolean;
};

export type Fits = { buf: Uint8Array; view: DataView; hdus: Hdu[] };

const BLOCK = 2880;
const SIZE: Record<string, number> = {
  L: 1, X: 0, B: 1, I: 2, J: 4, K: 8, A: 1, E: 4, D: 8, C: 8, M: 16, P: 8, Q: 16,
};

export async function gunzip(input: Uint8Array): Promise<Uint8Array> {
  if (input[0] !== 0x1f || input[1] !== 0x8b) return input;
  const LIMIT = 300 * 1024 * 1024;
  const stream = new Blob([input as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      total += value.length;
      if (total > LIMIT) {
        await reader.cancel();
        break;
      }
    }
  } catch {
    // Yalnızca başı indirilen dosyada akış yarım biter; eldeki kısım kullanılabilir.
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function parseCard(line: string): Card {
  const k = line.slice(0, 8).trim();
  if (line.slice(8, 10) !== "= ") return { k, v: null, c: line.slice(8).trim() };
  const rest = line.slice(10);
  const str = /^\s*'((?:[^']|'')*)'\s*(?:\/(.*))?$/.exec(rest);
  if (str) return { k, v: str[1].replace(/''/g, "'").trimEnd(), c: (str[2] ?? "").trim() };
  const slash = rest.indexOf("/");
  const raw = (slash < 0 ? rest : rest.slice(0, slash)).trim();
  const c = slash < 0 ? "" : rest.slice(slash + 1).trim();
  if (raw === "T" || raw === "F") return { k, v: raw === "T", c };
  const num = Number(raw.replace(/D/i, "E"));
  return { k, v: raw !== "" && Number.isFinite(num) ? num : raw || null, c };
}

const num = (v: Card["v"] | undefined, d = 0) => (typeof v === "number" ? v : d);
const str = (v: Card["v"] | undefined) => (v == null ? "" : String(v).trim());

export function parseFits(buf: Uint8Array): Fits {
  const ascii = (o: number, n: number) => {
    let s = "";
    for (let i = o; i < o + n; i++) s += String.fromCharCode(buf[i]);
    return s;
  };
  if (ascii(0, 6) !== "SIMPLE")
    throw new Error("Bu dosya FITS biçiminde değil. NASA'dan indirip özgün programıyla açabilirsiniz.");

  const hdus: Hdu[] = [];
  let pos = 0;
  while (pos + BLOCK <= buf.length && hdus.length < 200) {
    const cards: Card[] = [];
    const h: Hdu["h"] = {};
    let end = false;
    let p = pos;
    for (; p + 80 <= buf.length; p += 80) {
      const card = parseCard(ascii(p, 80));
      if (card.k === "END") {
        end = true;
        break;
      }
      if (!card.k && !card.c) continue;
      cards.push(card);
      if (card.k && !(card.k in h)) h[card.k] = card.v;
    }
    if (!end || !("BITPIX" in h)) break;
    const start = pos + Math.ceil((p + 80 - pos) / BLOCK) * BLOCK;
    const naxis = Array.from({ length: num(h.NAXIS) }, (_, i) => num(h[`NAXIS${i + 1}`]));
    const bpp = Math.abs(num(h.BITPIX)) / 8;
    const size = naxis.length
      ? bpp * num(h.GCOUNT, 1) * (num(h.PCOUNT) + naxis.reduce((a, b) => a * b, 1))
      : 0;
    const ext = str(h.XTENSION);
    const isTable = ext === "BINTABLE" || ext === "A3DTABLE";
    const kind: Hdu["kind"] = isTable
      ? "table"
      : ext === "TABLE"
        ? "ascii"
        : naxis.length >= 2 && naxis.every((n) => n > 0)
          ? "image"
          : "empty";

    const columns: Column[] = [];
    let rows = 0;
    if (kind === "table" || kind === "ascii") {
      let offset = 0;
      for (let i = 1; i <= num(h.TFIELDS); i++) {
        const form = str(h[`TFORM${i}`]);
        const m =
          kind === "table" ? /^(\d*)([LXBIJKAEDCMPQ])/.exec(form) : /^()([AIFED])(\d+)/.exec(form);
        const type = m?.[2] ?? "A";
        const repeat = kind === "table" ? (m?.[1] ? Number(m[1]) : 1) : 1;
        const width =
          kind === "ascii"
            ? Number(m?.[3] ?? 1)
            : type === "X"
              ? Math.ceil(repeat / 8)
              : repeat * SIZE[type];
        columns.push({
          name: str(h[`TTYPE${i}`]) || `SÜTUN${i}`,
          unit: str(h[`TUNIT${i}`]),
          form,
          type,
          repeat,
          offset: kind === "ascii" ? num(h[`TBCOL${i}`], 1) - 1 : offset,
          width,
          scale: num(h[`TSCAL${i}`], 1),
          zero: num(h[`TZERO${i}`], 0),
          legal:
            typeof h[`TLMIN${i}`] === "number" && typeof h[`TLMAX${i}`] === "number"
              ? [num(h[`TLMIN${i}`]), num(h[`TLMAX${i}`])]
              : null,
        });
        offset += width;
      }
      rows = naxis[0] ? Math.min(naxis[1] ?? 0, Math.floor(Math.max(0, buf.length - start) / naxis[0])) : 0;
    }
    hdus.push({
      index: hdus.length,
      kind,
      name: str(h.EXTNAME) || (hdus.length === 0 ? "Birincil" : `Bölüm ${hdus.length}`),
      cards,
      h,
      naxis,
      start,
      rows,
      columns,
      complete: start + size <= buf.length,
    });
    pos = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  if (!hdus.length) throw new Error("FITS başlığı okunamadı.");
  return { buf, view: new DataView(buf.buffer, buf.byteOffset, buf.byteLength), hdus };
}

export function readImage(f: Fits, hdu: Hdu, plane = 0) {
  const [w, h] = hdu.naxis;
  const bitpix = num(hdu.h.BITPIX);
  const bpp = Math.abs(bitpix) / 8;
  if (w * h > 36_000_000) throw new Error("Görüntü tarayıcıda açmak için çok büyük.");
  const scale = num(hdu.h.BSCALE, 1);
  const zero = num(hdu.h.BZERO, 0);
  const blank = typeof hdu.h.BLANK === "number" && bitpix > 0 ? hdu.h.BLANK : null;
  const data = new Float32Array(w * h).fill(NaN);
  const base = hdu.start + plane * w * h * bpp;
  const n = Math.min(w * h, Math.max(0, Math.floor((f.buf.length - base) / bpp)));
  const v = f.view;
  const read: (o: number) => number =
    bitpix === 8
      ? (o) => v.getUint8(o)
      : bitpix === 16
        ? (o) => v.getInt16(o)
        : bitpix === 32
          ? (o) => v.getInt32(o)
          : bitpix === 64
            ? (o) => Number(v.getBigInt64(o))
            : bitpix === -32
              ? (o) => v.getFloat32(o)
              : (o) => v.getFloat64(o);
  for (let i = 0; i < n; i++) {
    const raw = read(base + i * bpp);
    data[i] = raw === blank ? NaN : raw * scale + zero;
  }
  return { w, h, data };
}

const isNumeric = (c: Column) => "BIJKEDF".includes(c.type) && c.repeat > 0;
export const numericColumns = (h: Hdu) => h.columns.filter(isNumeric);

function readNumber(f: Fits, h: Hdu, c: Column, o: number): number {
  const v = f.view;
  let r: number;
  if (h.kind === "ascii") {
    const s = asciiCell(f, o, c.width);
    return s ? Number(s.replace(/D/i, "E")) : NaN;
  }
  switch (c.type) {
    case "B": r = v.getUint8(o); break;
    case "I": r = v.getInt16(o); break;
    case "J": r = v.getInt32(o); break;
    case "K": r = Number(v.getBigInt64(o)); break;
    case "E": r = v.getFloat32(o); break;
    case "D": r = v.getFloat64(o); break;
    default: return NaN;
  }
  return r * c.scale + c.zero;
}

function asciiCell(f: Fits, o: number, n: number) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const ch = f.buf[o + i];
    if (!ch) break;
    s += String.fromCharCode(ch);
  }
  return s.trim();
}

const show = (n: number) =>
  Number.isNaN(n) ? "–" : Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(9)));

export function cellText(f: Fits, h: Hdu, c: Column, row: number): string {
  const o = h.start + row * h.naxis[0] + c.offset;
  if (h.kind === "ascii" || c.type === "A") return asciiCell(f, o, c.width);
  if (c.type === "L") return c.repeat ? String.fromCharCode(f.buf[o] || 45) : "";
  if (c.type === "X")
    return Array.from(f.buf.subarray(o, o + Math.min(c.width, 4)), (b) =>
      b.toString(2).padStart(8, "0"),
    )
      .join("")
      .slice(0, c.repeat);
  if (c.type === "P" || c.type === "Q") return "değişken dizi";
  if (!isNumeric(c)) return "…";
  const k = Math.min(c.repeat, 4);
  const w = SIZE[c.type];
  const vals = Array.from({ length: k }, (_, i) => show(readNumber(f, h, c, o + i * w)));
  return vals.join(", ") + (c.repeat > k ? ` … (${c.repeat})` : "");
}

export function columnData(f: Fits, h: Hdu, c: Column, max = 3_000_000): Float64Array {
  const n = Math.min(h.rows, max);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = readNumber(f, h, c, h.start + i * h.naxis[0] + c.offset);
  return out;
}

/** TAN izdüşümlü görüntülerde piksel → sağ açıklık / dik açıklık (derece). */
export function makeWcs(h: Hdu["h"]): ((x: number, y: number) => [number, number]) | null {
  if (!/^RA---TAN$/.test(str(h.CTYPE1)) || !/^DEC--TAN$/.test(str(h.CTYPE2))) return null;
  const D = Math.PI / 180;
  let a: number, b: number, c: number, d: number;
  if (typeof h.CD1_1 === "number") {
    [a, b, c, d] = [num(h.CD1_1), num(h.CD1_2), num(h.CD2_1), num(h.CD2_2)];
  } else {
    const [s1, s2] = [num(h.CDELT1, 1), num(h.CDELT2, 1)];
    if (typeof h.PC1_1 === "number") {
      [a, b, c, d] = [s1 * num(h.PC1_1, 1), s1 * num(h.PC1_2), s2 * num(h.PC2_1), s2 * num(h.PC2_2, 1)];
    } else {
      const r = num(h.CROTA2) * D;
      [a, b, c, d] = [s1 * Math.cos(r), -s2 * Math.sin(r), s1 * Math.sin(r), s2 * Math.cos(r)];
    }
  }
  const [px, py, ra0, de0] = [num(h.CRPIX1), num(h.CRPIX2), num(h.CRVAL1), num(h.CRVAL2) * D];
  return (x, y) => {
    const dx = x - px;
    const dy = y - py;
    const xi = (a * dx + b * dy) * D;
    const eta = (c * dx + d * dy) * D;
    const den = Math.cos(de0) - eta * Math.sin(de0);
    const ra = ra0 + Math.atan2(xi, den) / D;
    const dec = Math.atan2(Math.sin(de0) + eta * Math.cos(de0), Math.hypot(xi, den)) / D;
    return [((ra % 360) + 360) % 360, dec];
  };
}
