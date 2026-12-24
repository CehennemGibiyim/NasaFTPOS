/**
 * Standartlara uygun FITS 4.0 ikili yazıcısı ve HDU dönüştürücüsü.
 * Görüntü, BINTABLE ve birincil HDU üretir; Seaman/Pence/Rots (2000) CHECKSUM & DATASUM hesaplar.
 */
import type { Card, Column, Fits, Hdu } from "./fits";
import { readImage } from "./fits";

const BLOCK = 2880;

export type OutColumn = {
  name: string;
  unit?: string;
  form: string; // ör. "1D", "1E", "1J", "1I", "1B", "16A", "1L"
  data: (number | string | boolean)[];
  /**
   * Çok öğeli sütunlarda satır-major flattened değerler. `data[r]`, ifade
   * değerlendirmeleri için ilk öğeyi tutar; writer tüm öğeleri `elements`ten yazar.
   */
  elements?: (number | string | boolean)[];
  /** Tek satırlık ham bayt dizisi (geriye dönük ham tablo yazımı için). */
  rawData?: Uint8Array;
  /** P/Q değişken dizi sütunlarında her satırın heap içindeki baytları. */
  variableData?: Uint8Array[];
  tnull?: number;
  tzero?: number;
  tscal?: number;
};

export type OutHdu = {
  cards: Card[];
  data: Uint8Array;
  /** Veri alanının tam (dolgusuz) bayt sayısı */
  dataBytes: number;
};

// ---------------------------------------------------------------------------
// FITS 80-bayt başlık kartı biçimlendirici
// ---------------------------------------------------------------------------
export function formatCard(card: Card): string {
  const k = card.k.toUpperCase().padEnd(8, " ").slice(0, 8);
  const c = card.c ? ` / ${card.c}` : "";
  let line: string;
  if (card.v === null && card.k !== "END") {
    // COMMENT, HISTORY, boş kart veya değersiz metin
    line = `${k}${card.c ? ` ${card.c}` : ""}`;
  } else if (card.k === "END") {
    line = "END".padEnd(80, " ");
  } else if (typeof card.v === "boolean") {
    // FITS logical değerleri 11–30. sütun aralığında sağa yaslanır.
    line = `${k}= ${(card.v ? "T" : "F").padStart(20, " ")}${c}`;
  } else if (typeof card.v === "number") {
    const s = Number.isInteger(card.v) && Math.abs(card.v) < 1e14
      ? String(card.v)
      : Number.isFinite(card.v)
        ? card.v.toPrecision(12).replace(/\.?0+$/, "").replace(/\.?0+(?=e)/i, "")
        : "0";
    line = `${k}= ${s.padStart(20, " ")}${c}`;
  } else {
    const escaped = String(card.v ?? "").replace(/'/g, "''");
    // FITS 4.0 kuralı: 8. ve 10. sütun tek tırnakla başlar, en az 8 karakter (veya kapanış tırnağı 20. sütundan sonra)
    let quoted = `'${escaped}'`;
    if (quoted.length < 20) quoted = `'${escaped.padEnd(8, " ")}'`;
    line = `${k}= ${quoted.padEnd(20, " ")}${c}`;
  }
  return line.padEnd(80, " ").slice(0, 80);
}

export function padBlock(bytes: Uint8Array, fill = 0): Uint8Array {
  const rem = bytes.length % BLOCK;
  if (rem === 0) return bytes;
  const out = new Uint8Array(bytes.length + (BLOCK - rem));
  out.fill(fill);
  out.set(bytes, 0);
  return out;
}

export function encodeHeaderBlock(cards: Card[]): Uint8Array {
  const filtered = cards.filter((c) => c.k !== "END");
  const lines = [...filtered.map(formatCard), "END".padEnd(80, " ")];
  const raw = new TextEncoder().encode(lines.join(""));
  return padBlock(raw, 0x20); // FITS başlık bloğu ASCII boşluk (0x20) ile doldurulur
}

export function setCard(cards: Card[], key: string, v: Card["v"], c?: string): Card[] {
  const K = key.toUpperCase();
  const comment = c ?? "";
  const idx = cards.findIndex((x) => x.k === K);
  const next: Card = { k: K, v, c: comment };
  if (idx >= 0) {
    const out = [...cards];
    out[idx] = next;
    return out;
  }
  // KAPI/NAXIS öncesi değil, END öncesi veya sonda
  return [...cards, next];
}

export function removeCards(cards: Card[], keys: string[]): Card[] {
  const drop = new Set(keys.map((k) => k.toUpperCase()));
  return cards.filter((c) => !drop.has(c.k));
}

// ---------------------------------------------------------------------------
// Seaman, Pence & Rots (2000) FITS CHECKSUM / DATASUM algoritması
// ---------------------------------------------------------------------------
/** 32-bit big-endian kelimelerin 1'e tümleyen toplamı (FITS 4.0 standardı) */
export function fitsAccumulate(buf: Uint8Array, start = 0, length = buf.length): number {
  let sum = 0;
  const add = (word: number) => {
    sum += word;
    // Her adımda 33 bitin altında kalacak şekilde end-around carry uygulayın;
    // böylece büyük dosyalarda JavaScript sayı hassasiyeti kaybolmaz.
    while (sum > 0xffffffff) sum = (sum % 0x100000000) + Math.floor(sum / 0x100000000);
  };
  const n = Math.floor(length / 4) * 4;
  for (let i = 0; i < n; i += 4) {
    const at = start + i;
    add(((buf[at] << 24) | (buf[at + 1] << 16) | (buf[at + 2] << 8) | buf[at + 3]) >>> 0);
  }
  // Eksik baytları FITS veri akışında olduğu gibi sıfırla tamamla.
  if (length % 4) {
    let word = 0;
    for (let j = 0; j < 4; j++) word = ((word << 8) | (buf[start + n + j] ?? 0)) >>> 0;
    add(word);
  }
  return sum >>> 0;
}

/** Seaman–Pence–Rots 16 karakterlik FITS CHECKSUM kodlaması. */
export function encodeFitsChecksum(sum: number): string {
  const excluded = new Set([0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f, 0x40, 0x5b, 0x5c, 0x5d, 0x5e, 0x5f, 0x60]);
  const encodeByte = (byte: number): number[] => {
    const quotient = Math.floor(byte / 4) + 0x30;
    const remainder = byte % 4;
    const ch = [quotient + remainder, quotient, quotient, quotient];
    let changed = true;
    while (changed) {
      changed = false;
      for (const x of excluded) {
        for (const j of [0, 2]) {
          if (ch[j] === x || ch[j + 1] === x) {
            ch[j]++;
            ch[j + 1]--;
            changed = true;
          }
        }
      }
    }
    return ch;
  };
  const aligned = new Array<number>(16);
  for (let i = 0; i < 4; i++) {
    const byte = Math.floor((sum >>> 0) / 2 ** ((3 - i) * 8)) % 256;
    const ch = encodeByte(byte);
    for (let j = 0; j < 4; j++) aligned[4 * j + i] = ch[j];
  }
  // Son baytın sözdizimsel hizalaması: bir karakter sağa kaydır.
  const encoded = aligned.map((_, i) => aligned[(i + 15) % 16]);
  return String.fromCharCode(...encoded);
}

/** HDU'nun CHECKSUM ve DATASUM kartlarını ekler */
export function addChecksumToHdu(cards: Card[], dataBlock: Uint8Array, isPrimary: boolean): Card[] {
  const clean = removeCards(cards, ["CHECKSUM", "DATASUM"]);
  const datasumVal = fitsAccumulate(dataBlock, 0, dataBlock.length);
  const datasumStr = String(datasumVal);
  const withDs = setCard(
    clean,
    "DATASUM",
    datasumStr,
    "data unit checksum updated by NasaFTPOS",
  );
  // Yer tutucu CHECKSUM kartı ekle, başlık+veri toplamını al, sonra gerçek değeri yaz
  const placeholder = "0000000000000000";
  const withPh = setCard(withDs, "CHECKSUM", placeholder, "HDU checksum updated by NasaFTPOS");
  const hdrBlock = encodeHeaderBlock(withPh);
  const hdrSum = fitsAccumulate(hdrBlock);
  const dataSum = fitsAccumulate(dataBlock);
  let total = hdrSum + dataSum;
  while (total > 0xffffffff) total = (total % 0x100000000) + Math.floor(total / 0x100000000);
  const comp = (~total) >>> 0;
  const encoded = encodeFitsChecksum(comp);
  void isPrimary;
  return setCard(withDs, "CHECKSUM", encoded, "HDU checksum updated by NasaFTPOS");
}

// ---------------------------------------------------------------------------
// HDU oluşturucular
// ---------------------------------------------------------------------------
export function makeEmptyPrimary(extra: Card[] = []): OutHdu {
  const base: Card[] = [
    { k: "SIMPLE", v: true, c: "conforms to FITS standard" },
    { k: "BITPIX", v: 8, c: "array data type" },
    { k: "NAXIS", v: 0, c: "number of array dimensions" },
    { k: "EXTEND", v: true, c: "FITS dataset may contain extensions" },
  ];
  const merged = extra.reduce((acc, c) => setCard(acc, c.k, c.v, c.c), base);
  return { cards: merged, data: new Uint8Array(0), dataBytes: 0 };
}

export function makeImageHdu(
  naxis: number[],
  pixels: Float32Array | Int16Array | Int32Array | Uint8Array,
  bitpix: number,
  opts: { primary?: boolean; extname?: string; extraCards?: Card[] } = {},
): OutHdu {
  let data: Uint8Array;
  if (bitpix === -32) {
    const src = pixels instanceof Float32Array ? pixels : Float32Array.from(pixels);
    data = new Uint8Array(src.length * 4);
    const dv = new DataView(data.buffer);
    for (let i = 0; i < src.length; i++) dv.setFloat32(i * 4, src[i], false);
  } else if (bitpix === 16) {
    const src = pixels instanceof Int16Array ? pixels : Int16Array.from(pixels);
    data = new Uint8Array(src.length * 2);
    const dv = new DataView(data.buffer);
    for (let i = 0; i < src.length; i++) dv.setInt16(i * 2, src[i], false);
  } else if (bitpix === 32) {
    const src = pixels instanceof Int32Array ? pixels : Int32Array.from(pixels);
    data = new Uint8Array(src.length * 4);
    const dv = new DataView(data.buffer);
    for (let i = 0; i < src.length; i++) dv.setInt32(i * 4, src[i], false);
  } else {
    data = new Uint8Array(pixels.length);
    for (let i = 0; i < pixels.length; i++) data[i] = Math.max(0, Math.min(255, Math.round(pixels[i])));
  }

  let cards: Card[] = [];
  if (opts.primary) {
    cards.push(
      { k: "SIMPLE", v: true, c: "conforms to FITS standard" },
      { k: "BITPIX", v: bitpix, c: "array data type" },
      { k: "NAXIS", v: naxis.length, c: "number of array dimensions" },
    );
    naxis.forEach((n, i) => cards.push({ k: `NAXIS${i + 1}`, v: n, c: "" }));
    cards.push({ k: "EXTEND", v: true, c: "FITS dataset may contain extensions" });
  } else {
    cards.push(
      { k: "XTENSION", v: "IMAGE", c: "IMAGE extension" },
      { k: "BITPIX", v: bitpix, c: "array data type" },
      { k: "NAXIS", v: naxis.length, c: "number of array dimensions" },
    );
    naxis.forEach((n, i) => cards.push({ k: `NAXIS${i + 1}`, v: n, c: "" }));
    cards.push({ k: "PCOUNT", v: 0, c: "number of parameters" }, { k: "GCOUNT", v: 1, c: "number of groups" });
    if (opts.extname) cards.push({ k: "EXTNAME", v: opts.extname, c: "extension name" });
  }

  if (opts.extraCards) {
    const structural = new Set(["SIMPLE", "XTENSION", "BITPIX", "NAXIS", "PCOUNT", "GCOUNT", "CHECKSUM", "DATASUM"]);
    for (const c of opts.extraCards) {
      if (structural.has(c.k)) continue;
      if (/^NAXIS\d+$/.test(c.k)) continue;
      cards = setCard(cards, c.k, c.v, c.c);
    }
  }
  return { cards, data, dataBytes: data.length };
}

const FITS_TYPE_SIZE: Record<string, number> = {
  L: 1, B: 1, I: 2, J: 4, K: 8, A: 1, E: 4, D: 8, P: 8, Q: 16,
};

export function parseTform(form: string): { repeat: number; type: string; width: number } {
  const m = /^(\d*)([LXBIJKAEDXPQ])/.exec(form.trim().toUpperCase());
  const repeat = m?.[1] ? Number(m[1]) : 1;
  const type = m?.[2] ?? "E";
  // P/Q alanları sabit uzunluklu veri değil, heap offset ve uzunluk
  // deskriptörleridir. 1PB => 8 bayt, 1QB => 16 bayt yer kaplar.
  const width = type === "X" ? Math.ceil(repeat / 8) : repeat * (FITS_TYPE_SIZE[type] ?? 4);
  return { repeat, type, width };
}

export function makeBinTable(extname: string, columns: OutColumn[], extraCards: Card[] = []): OutHdu {
  const first = columns[0];
  const nrows = first?.variableData?.length ?? (first?.rawData ? 1 : first?.data.length ?? 0);
  const parsed = columns.map((c) => ({ col: c, ...parseTform(c.form) }));
  const rowBytes = parsed.reduce((s, p) => s + p.width, 0);
  for (const p of parsed) {
    if ((p.type === "P" || p.type === "Q") && p.repeat !== 1)
      throw new Error(`${p.col.name}: çok öğeli P/Q deskriptörleri desteklenmiyor.`);
    if ((p.type === "P" || p.type === "Q") && !p.col.variableData)
      throw new Error(`${p.col.name}: P/Q sütunu için variableData gerekli.`);
  }
  const fixedBytes = nrows * rowBytes;
  const heapBytes = parsed.reduce(
    (sum, p) => sum + (p.col.variableData ?? []).reduce((n, b) => n + b.length, 0),
    0,
  );
  const data = new Uint8Array(fixedBytes + heapBytes);
  const dv = new DataView(data.buffer);
  let heapOffset = 0;

  for (let r = 0; r < nrows; r++) {
    let off = r * rowBytes;
    for (const p of parsed) {
      if (p.col.rawData) {
        data.set(p.col.rawData.subarray(0, p.width), off);
        off += p.width;
        continue;
      }
      if (p.type === "P" || p.type === "Q") {
        const bytes = p.col.variableData![r] ?? new Uint8Array(0);
        // FITS heap deskriptörü: uzunluk + heap'in başlangıcına göre offset.
        // P 32-bit, Q 64-bit uzunluk/offset kullanır; ikisi de big-endian'dır.
        if (p.type === "P") {
          dv.setUint32(off, bytes.length, false);
          dv.setUint32(off + 4, heapOffset, false);
        } else {
          dv.setBigUint64(off, BigInt(bytes.length), false);
          dv.setBigUint64(off + 8, BigInt(heapOffset), false);
        }
        data.set(bytes, fixedBytes + heapOffset);
        heapOffset += bytes.length;
        off += p.width;
        continue;
      }
      // `elements` vektör sütunlarının bütününü korur. Eski/tek değerli
      // girdilerde de satır başındaki değer yazılır; kalan öğeler sıfırdır.
      const valueAt = (j: number): number | string | boolean => {
        const flat = p.col.elements ?? p.col.data;
        if (p.repeat > 1 && flat.length >= nrows * p.repeat) return flat[r * p.repeat + j];
        return p.col.data[r];
      };
      if (p.type === "A") {
        const s = String(p.col.data[r] ?? "");
        for (let i = 0; i < p.width; i++) {
          data[off + i] = i < s.length ? s.charCodeAt(i) & 0x7f : 0x20;
        }
      } else if (p.type === "L") {
        for (let j = 0; j < p.repeat; j++) {
          const val = valueAt(j);
          data[off + j] = val === true || val === "T" || val === 1 ? 84 : 70; // 'T' / 'F'
        }
      } else if (p.type === "X") {
        for (let j = 0; j < p.repeat; j++) {
          const val = Number(valueAt(j)) || 0;
          if (val & 1) data[off + Math.floor(j / 8)] |= 0x80 >> (j % 8);
        }
      } else {
        const size = FITS_TYPE_SIZE[p.type] ?? 4;
        for (let j = 0; j < p.repeat; j++) {
          const at = off + j * size;
          const val = Number(valueAt(j)) || 0;
          if (p.type === "B") data[at] = val & 0xff;
          else if (p.type === "I") dv.setInt16(at, Math.round(val), false);
          else if (p.type === "J") dv.setInt32(at, Math.round(val), false);
          else if (p.type === "K") dv.setBigInt64(at, BigInt(Math.round(val)), false);
          else if (p.type === "E") dv.setFloat32(at, val, false);
          else if (p.type === "D") dv.setFloat64(at, val, false);
          else dv.setFloat32(at, val, false);
        }
      }
      off += p.width;
    }
  }

  let cards: Card[] = [
    { k: "XTENSION", v: "BINTABLE", c: "binary table extension" },
    { k: "BITPIX", v: 8, c: "8-bit bytes" },
    { k: "NAXIS", v: 2, c: "2-dimensional binary table" },
    { k: "NAXIS1", v: rowBytes, c: "width of table in bytes" },
    { k: "NAXIS2", v: nrows, c: "number of rows in table" },
    { k: "PCOUNT", v: heapOffset, c: "size of special data area" },
    { k: "GCOUNT", v: 1, c: "one data group" },
    { k: "TFIELDS", v: columns.length, c: "number of fields in each row" },
  ];
  if (extname) cards.push({ k: "EXTNAME", v: extname, c: "name of this binary table extension" });

  columns.forEach((c, idx) => {
    const i = idx + 1;
    cards.push({ k: `TTYPE${i}`, v: c.name.slice(0, 68), c: "label for field" });
    cards.push({ k: `TFORM${i}`, v: c.form.toUpperCase(), c: "data format of field" });
    if (c.unit) cards.push({ k: `TUNIT${i}`, v: c.unit, c: "physical unit of field" });
    if (c.tzero !== undefined) cards.push({ k: `TZERO${i}`, v: c.tzero, c: "offset for unsigned integers" });
    if (c.tscal !== undefined) cards.push({ k: `TSCAL${i}`, v: c.tscal, c: "data are not scaled" });
    if (c.tnull !== undefined) cards.push({ k: `TNULL${i}`, v: c.tnull, c: "undefined value" });
  });

  const structural = new Set([
    "XTENSION", "BITPIX", "NAXIS", "NAXIS1", "NAXIS2", "PCOUNT", "GCOUNT", "TFIELDS",
    "EXTNAME", "CHECKSUM", "DATASUM",
  ]);
  for (const c of extraCards) {
    if (structural.has(c.k) || /^(TTYPE|TFORM|TUNIT|TNULL|TZERO|TSCAL|TDISP|NULL)\d+$/.test(c.k)) continue;
    cards = setCard(cards, c.k, c.v, c.c);
  }
  return { cards, data, dataBytes: data.length };
}

/** OutHdu listesini geçerli FITS 4.0 bayt dizisine dönüştürür */
export function serializeFits(hdus: OutHdu[], opts: { checksum?: boolean } = {}): Uint8Array {
  const chunks: Uint8Array[] = [];
  let offset = 0;
  hdus.forEach((hdu, i) => {
    const paddedData = padBlock(hdu.data, 0);
    const cards = opts.checksum
      ? addChecksumToHdu(hdu.cards, paddedData, i === 0)
      : removeCards(hdu.cards, ["CHECKSUM", "DATASUM"]);
    const hdrBlock = encodeHeaderBlock(cards);
    chunks.push(hdrBlock);
    offset += hdrBlock.length;
    if (paddedData.length) {
      chunks.push(paddedData);
      offset += paddedData.length;
    }
  });
  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Mevcut bir Fits dosyasından OutHdu çıkarma (düzenleme / kopyalama için)
// ---------------------------------------------------------------------------
export function hduToOutHdu(f: Fits, hdu: Hdu): OutHdu {
  const bpp = Math.abs(Number(hdu.h.BITPIX) || 8) / 8;
  const totalElems = hdu.naxis.length ? hdu.naxis.reduce((a, b) => a * b, 1) : 0;
  // BINTABLE'daki PCOUNT, sabit satır alanından sonra gelen heap baytlarıdır.
  // Görüntü kopyalarken heap'i atlamak değişken dizi verisini silently kaybeder.
  const dataBytes = hdu.kind === "table" || hdu.kind === "ascii"
    ? totalElems * bpp + Math.max(0, Number(hdu.h.PCOUNT) || 0)
    : totalElems * bpp;
  const data =
    dataBytes > 0
      ? f.buf.slice(hdu.start, Math.min(f.buf.length, hdu.start + dataBytes))
      : new Uint8Array(0);
  return { cards: hdu.cards.filter((c) => c.k !== "END"), data, dataBytes };
}

export function extractImagePixels(f: Fits, hdu: Hdu): { w: number; h: number; data: Float32Array } {
  const { w, h, data } = readImage(f, hdu, 0);
  return { w, h, data };
}

/** BINTABLE veya ASCII TABLE'den sütunları ve ham satır verisini okur */
export function extractTableColumns(
  f: Fits,
  hdu: Hdu,
): { columns: OutColumn[]; extraCards: Card[] } {
  const extraCards = hdu.cards.filter((c) => {
    const k = c.k;
    return (
      k !== "END" &&
      !/^(XTENSION|BITPIX|NAXIS\d*|PCOUNT|GCOUNT|TFIELDS|EXTNAME|CHECKSUM|DATASUM)$/.test(k) &&
      !/^(TTYPE|TFORM|TUNIT|TBCOL|NULL|TDISP|TNULL|TZERO|TSCAL|TDIM|THEAP)\d+$/.test(k)
    );
  });

  const ncols = hdu.columns.length;
  const nrows = hdu.rows;
  const rowBytes = hdu.naxis[0];

  if (hdu.kind === "ascii") {
    const cols: OutColumn[] = hdu.columns.map((c) => {
      const isNum = "BIJKEDF".includes(c.type);
      const data: (number | string | boolean)[] = [];
      for (let r = 0; r < nrows; r++) {
        let s = "";
        const o = hdu.start + r * rowBytes + c.offset;
        for (let i = 0; i < c.width; i++) s += String.fromCharCode(f.buf[o + i] || 32);
        s = s.trim();
        if (c.type === "A") data.push(s);
        else if (c.type === "L") data.push(s === "T");
        else data.push(isNum && s ? Number(s.replace(/D/i, "E")) : NaN);
      }
      const form = c.type === "A" ? `${c.width}A` : c.type === "D" ? "1D" : c.type === "I" ? "1J" : "1E";
      return { name: c.name, unit: c.unit || undefined, form, data };
    });
    return { columns: cols, extraCards };
  }

  // BINTABLE
  const cols: OutColumn[] = hdu.columns.map((c: Column) => {
    const form = c.form || (c.repeat > 1 ? `${c.repeat}${c.type}` : `1${c.type}`);
    const { repeat, type } = parseTform(form);
    const rep = repeat || c.repeat || 1;
    const isStr = type === "A";
    const isBool = type === "L";
    const data: (number | string | boolean)[] = [];
    const elements: (number | string | boolean)[] = [];

    for (let r = 0; r < nrows; r++) {
      const o = hdu.start + r * rowBytes + c.offset;
      if (isStr) {
        let s = "";
        for (let i = 0; i < c.width; i++) {
          const ch = f.buf[o + i];
          if (!ch) break;
          s += String.fromCharCode(ch);
        }
        data.push(s.trimEnd());
      } else if (isBool) {
        if (rep > 1) {
          for (let j = 0; j < rep; j++) elements.push(f.buf[o + j] === 84); // 'T'
          data.push(elements[elements.length - rep] === true);
        } else data.push(f.buf[o] === 84); // 'T'
      } else if (rep > 1) {
        if (type === "P" || type === "Q" || type === "X") {
          throw new Error(`${c.name}: bu sütun tipi tablo düzenlemelerinde desteklenmiyor.`);
        }
        // Vektörün bütün öğelerini koru; data[r] yalnızca filtre/hesap ifadeleri
        // için ilk öğeyi temsil eder. Böylece kopyalama/sıralama veri kaybettirmez.
        const sz = FITS_TYPE_SIZE[type] ?? 4;
        const first: number[] = [];
        for (let j = 0; j < rep; j++) {
          const raw = readSingle(f.view, o + j * sz, type);
          const val = raw * c.scale + c.zero;
          elements.push(val);
          if (j === 0) first.push(val);
        }
        data.push(first[0]);
      } else {
        if (type === "P" || type === "Q" || type === "X") {
          throw new Error(`${c.name}: bu sütun tipi tablo düzenlemelerinde desteklenmiyor.`);
        }
        const raw = readSingle(f.view, o, type);
        const val = raw * c.scale + c.zero;
        data.push(val);
      }
    }
    return {
      name: c.name,
      unit: c.unit || undefined,
      form,
      data,
      elements: rep > 1 && !isStr ? elements : undefined,
      tnull: typeof hdu.h[`TNULL${hdu.columns.indexOf(c) + 1}`] === "number"
        ? Number(hdu.h[`TNULL${hdu.columns.indexOf(c) + 1}`])
        : undefined,
    };
  });
  void ncols;
  return { columns: cols, extraCards };
}

function readSingle(v: DataView, o: number, type: string): number {
  switch (type) {
    case "B": return v.getUint8(o);
    case "I": return v.getInt16(o, false);
    case "J": return v.getInt32(o, false);
    case "K": return Number(v.getBigInt64(o, false));
    case "E": return v.getFloat32(o, false);
    case "D": return v.getFloat64(o, false);
    default: return 0;
  }
}
