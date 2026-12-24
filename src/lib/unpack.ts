"use client";
import { unzipSync } from "fflate";
import { gunzip } from "./fits";

export type Member = { path: string; data: Uint8Array; size: number };

/** compress(1) ile yapılmış .Z dosyaları (LZW) */
export function uncompress(src: Uint8Array): Uint8Array {
  const maxBits = src[2] & 0x1f;
  const block = (src[2] & 0x80) !== 0;
  if (maxBits < 9 || maxBits > 16) throw new Error("Bu .Z dosyası desteklenmiyor.");
  const prefix = new Uint16Array(1 << maxBits);
  const suffix = new Uint8Array(1 << maxBits);
  const stack = new Uint8Array(1 << maxBits);
  for (let i = 0; i < 256; i++) suffix[i] = i;
  let out = new Uint8Array(Math.max(65536, src.length * 4));
  let n = 0;
  const put = (b: number) => {
    if (n === out.length) {
      const o = new Uint8Array(out.length * 2);
      o.set(out);
      out = o;
    }
    out[n++] = b;
  };
  let bits = 9;
  let free = block ? 257 : 256;
  let old = -1;
  let fin = 0;
  let pos = 24;
  // Kodlar 8'li gruplar halinde yazılır; genişlik değişince grubun kalanı atlanır.
  let group = 24;
  const align = () => {
    const g = bits * 8;
    pos = group + Math.ceil((pos - group) / g) * g;
    group = pos;
  };
  const total = src.length * 8;
  for (;;) {
    if (free > (1 << bits) - 1 && bits < maxBits) {
      align();
      bits++;
    }
    if (pos + bits > total) break;
    const by = pos >> 3;
    const w = src[by] | ((src[by + 1] ?? 0) << 8) | ((src[by + 2] ?? 0) << 16);
    let code = (w >> (pos & 7)) & ((1 << bits) - 1);
    pos += bits;
    if (code === 256 && block) {
      align();
      bits = 9;
      free = 256;
      old = -1;
      // Sıfırlamadan sonraki ilk kod tabloya eklenmez, free 257'ye çıkar
      free = 257;
      continue;
    }
    if (old < 0) {
      if (code > 255) throw new Error("Bozuk .Z dosyası.");
      put((fin = code));
      old = code;
      continue;
    }
    const cur = code;
    let sp = 0;
    if (code >= free) {
      if (code > free) throw new Error("Bozuk .Z dosyası.");
      stack[sp++] = fin;
      code = old;
    }
    while (code >= 256) {
      stack[sp++] = suffix[code];
      code = prefix[code];
    }
    stack[sp++] = fin = suffix[code];
    while (sp) put(stack[--sp]);
    if (free < 1 << maxBits) {
      prefix[free] = old;
      suffix[free++] = fin;
    }
    old = cur;
  }
  return out.slice(0, n);
}

const text = (b: Uint8Array, o: number, n: number) => {
  let s = "";
  for (let i = o; i < o + n && b[i]; i++) s += String.fromCharCode(b[i]);
  return s;
};

function isTar(b: Uint8Array) {
  if (b.length < 512) return false;
  if (text(b, 257, 5) === "ustar") return true;
  let sum = 256;
  for (let i = 0; i < 512; i++) if (i < 148 || i >= 156) sum += b[i];
  return parseInt(text(b, 148, 8).trim(), 8) === sum;
}

function untar(b: Uint8Array): Member[] {
  const out: Member[] = [];
  let o = 0;
  let long = "";
  while (o + 512 <= b.length && b[o]) {
    const size = parseInt(text(b, o + 124, 12).trim() || "0", 8);
    if (!Number.isFinite(size)) break;
    const type = String.fromCharCode(b[o + 156] || 48);
    const pre = text(b, o + 257, 5) === "ustar" ? text(b, o + 345, 155) : "";
    const name = long || (pre ? `${pre}/` : "") + text(b, o, 100);
    long = "";
    const body = o + 512;
    if (type === "L") long = text(b, body, size);
    else if (type === "x") {
      const m = /\d+ path=([^\n]+)\n/.exec(text(b, body, size));
      if (m) long = m[1];
    } else if (type === "0" || type === "7") {
      if (body < b.length || !size)
        out.push({ path: name.replace(/^\.?\/+/, ""), data: b.subarray(body, Math.min(b.length, body + size)), size });
    }
    o = body + Math.ceil(size / 512) * 512;
  }
  return out;
}

export async function unpack(name: string, raw: Uint8Array, partial: boolean): Promise<Member[]> {
  if (raw[0] === 0x50 && raw[1] === 0x4b) {
    if (partial) throw new Error("Bu ZIP dosyası 40 MB sınırından büyük. İçindekiler dosyanın sonunda yazdığı için açılamıyor.");
    return Object.entries(unzipSync(raw))
      .filter(([p]) => !p.endsWith("/"))
      .map(([path, data]) => ({ path, data, size: data.length }));
  }
  let b = raw;
  let inner = name;
  if (raw[0] === 0x1f && raw[1] === 0x8b) {
    b = await gunzip(raw);
    inner = name.replace(/\.t?gz$/i, "");
  } else if (raw[0] === 0x1f && raw[1] === 0x9d) {
    b = uncompress(raw);
    inner = name.replace(/\.Z$/i, "");
  }
  if (isTar(b)) return untar(b);
  if (b !== raw) return [{ path: inner, data: b, size: b.length }];
  throw new Error("Bu paket biçimi tarayıcıda açılamıyor. tar, tar.gz, .Z ve zip destekleniyor.");
}
