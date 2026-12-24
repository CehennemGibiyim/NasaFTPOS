/** Görüntü Laboratuvarı'nın hesap çekirdeği. */
export type Raster = {
  w: number;
  h: number;
  /** ilk satır görüntünün üstü */
  data: Float32Array;
  /** GIF/PNG/JPG için özgün renkler (RGBA) */
  rgb?: Uint8ClampedArray;
};

export type Stretch = "linear" | "sqrt" | "log" | "asinh";
export type Filter = "none" | "edge";
export type Look = {
  stretch: Stretch;
  palette: string;
  /** 0-100: FITS'te yüzdelik dilim, resimlerde parlaklık aralığı */
  lo: number;
  hi: number;
  smooth: number;
  filter: Filter;
  invert: boolean;
};

export const STRETCH_LABEL: Record<Stretch, string> = {
  linear: "Doğrusal",
  sqrt: "Karekök",
  log: "Logaritmik",
  asinh: "Asinh",
};

export const PALETTES: Record<string, { label: string; stops: string[] }> = {
  heat: { label: "Kor", stops: ["#080000", "#6b0000", "#d21a00", "#ff8a00", "#ffe066", "#ffffff"] },
  gray: { label: "Gri", stops: ["#000000", "#ffffff"] },
  viridis: { label: "Viridis", stops: ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"] },
  ice: { label: "Buz", stops: ["#00040d", "#0a2e5c", "#1f7fa8", "#8fd6df", "#ffffff"] },
  bands: {
    label: "Bantlı",
    stops: ["#101018", "#3a2fa0", "#1f6fe0", "#1cc08a", "#a8e000", "#ffd000", "#e03010", "#ffffff"],
  },
};

const lutCache = new Map<string, Uint8Array>();
export function lut(id: string): Uint8Array {
  const hit = lutCache.get(id);
  if (hit) return hit;
  const stops = (PALETTES[id] ?? PALETTES.gray).stops.map((s) => [
    parseInt(s.slice(1, 3), 16),
    parseInt(s.slice(3, 5), 16),
    parseInt(s.slice(5, 7), 16),
  ]);
  const out = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * (stops.length - 1);
    const j = Math.min(stops.length - 2, Math.floor(t));
    for (let c = 0; c < 3; c++)
      out[i * 3 + c] = Math.round(stops[j][c] + (stops[j + 1][c] - stops[j][c]) * (t - j));
  }
  lutCache.set(id, out);
  return out;
}

export function gaussian(r: { w: number; h: number; data: Float32Array }, sigma: number) {
  if (sigma <= 0) return r.data;
  const rad = Math.ceil(sigma * 2.5);
  const k = Array.from({ length: rad * 2 + 1 }, (_, i) => Math.exp(-((i - rad) ** 2) / (2 * sigma ** 2)));
  const { w, h } = r;
  const pass = (src: Float32Array, step: number, len: number, lines: number, lineStep: number) => {
    const out = new Float32Array(src.length);
    for (let l = 0; l < lines; l++)
      for (let i = 0; i < len; i++) {
        let s = 0;
        let t = 0;
        for (let j = Math.max(-rad, -i); j <= Math.min(rad, len - 1 - i); j++) {
          const v = src[l * lineStep + (i + j) * step];
          if (v === v) {
            s += v * k[j + rad];
            t += k[j + rad];
          }
        }
        out[l * lineStep + i * step] = t ? s / t : NaN;
      }
    return out;
  };
  return pass(pass(r.data, 1, w, h, w), w, h, w, 1);
}

export function sobel(src: Float32Array, w: number, h: number) {
  const out = new Float32Array(src.length);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const a = src[i - w - 1], b = src[i - w], c = src[i - w + 1];
      const d = src[i - 1], f = src[i + 1];
      const g = src[i + w - 1], e = src[i + w], j = src[i + w + 1];
      const v = Math.hypot(c + 2 * f + j - a - 2 * d - g, g + 2 * e + j - a - 2 * b - c);
      out[i] = v === v ? v : 0;
    }
  return out;
}

/** Sıralı örneklem; yüzdelik sınırlar buradan okunur. */
export function sortedSample(data: Float32Array) {
  const step = Math.max(1, Math.floor(data.length / 200_000));
  const s: number[] = [];
  for (let i = 0; i < data.length; i += step) if (Number.isFinite(data[i])) s.push(data[i]);
  return Float32Array.from(s).sort();
}

export function limits(sorted: Float32Array, lo: number, hi: number): [number, number] {
  if (!sorted.length) return [0, 1];
  const at = (p: number) => sorted[Math.round((Math.min(100, Math.max(0, p)) / 100) * (sorted.length - 1))];
  const a = at(lo);
  let b = at(hi);
  if (b <= a) b = sorted[sorted.length - 1];
  return b > a ? [a, b] : [a, a + 1];
}

const FN: Record<Stretch, (t: number) => number> = {
  linear: (t) => t,
  sqrt: Math.sqrt,
  log: (t) => Math.log10(1 + 999 * t) / 3,
  asinh: (t) => Math.asinh(10 * t) / Math.asinh(10),
};

export function paint(
  r: Raster,
  data: Float32Array,
  range: [number, number],
  look: Look,
  bins?: Uint32Array,
): ImageData {
  const img = new ImageData(r.w, r.h);
  const px = img.data;
  const f = FN[look.stretch];
  const [a, b] = range;
  const span = b - a;
  const norm = (v: number) => {
    const t = (v - a) / span;
    const c = t <= 0 ? 0 : t >= 1 ? 1 : f(t);
    return look.invert ? 1 - c : c;
  };
  const useRgb = r.rgb && look.palette === "original";
  const table = lut(look.palette);
  for (let i = 0; i < data.length; i++) {
    const o = i * 4;
    px[o + 3] = 255;
    if (useRgb) {
      const s = r.rgb!;
      px[o] = norm(s[o]) * 255;
      px[o + 1] = norm(s[o + 1]) * 255;
      px[o + 2] = norm(s[o + 2]) * 255;
      if (bins) bins[(px[o] * 0.299 + px[o + 1] * 0.587 + px[o + 2] * 0.114) | 0]++;
      continue;
    }
    const v = data[i];
    if (v !== v) {
      px[o] = 12;
      px[o + 1] = 19;
      px[o + 2] = 19;
      continue;
    }
    const q = (norm(v) * 255) | 0;
    if (bins) bins[q]++;
    px[o] = table[q * 3];
    px[o + 1] = table[q * 3 + 1];
    px[o + 2] = table[q * 3 + 2];
  }
  return img;
}

/** FITS görüntülerinde ilk satır alttadır; ekrana göre çevirir. */
export function flipRows(data: Float32Array, w: number, h: number) {
  const out = new Float32Array(data.length);
  for (let y = 0; y < h; y++) out.set(data.subarray(y * w, (y + 1) * w), (h - 1 - y) * w);
  return out;
}

/**
 * Olay listesini (X, Y) görüntüye dönüştürür. Başlık geçerli aralığı bildiriyorsa o kullanılır;
 * yoksa aralık %2-%98 diliminden bulunup genişletilir. Dışarıda kalanlar `outside` ile bildirilir.
 */
export function binEvents(
  xs: Float64Array,
  ys: Float64Array,
  size: number,
  legalX: [number, number] | null,
  legalY: [number, number] | null,
) {
  const range = (a: Float64Array, legal: [number, number] | null) => {
    if (legal && legal[1] > legal[0]) return legal;
    const step = Math.max(1, Math.floor(a.length / 100_000));
    const s = Float64Array.from({ length: Math.floor(a.length / step) }, (_, i) => a[i * step])
      .filter(Number.isFinite)
      .sort();
    const lo = s[Math.floor(s.length * 0.02)];
    const hi = s[Math.ceil(s.length * 0.98) - 1];
    const pad = (hi - lo) * 0.35;
    return [Math.max(s[0], lo - pad), Math.min(s[s.length - 1], hi + pad)] as const;
  };
  const [x0, x1] = range(xs, legalX);
  const [y0, y1] = range(ys, legalY);
  if (!(x1 > x0) || !(y1 > y0)) return null;
  const data = new Float32Array(size * size);
  let outside = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = Math.floor(((xs[i] - x0) / (x1 - x0)) * (size - 1));
    const y = Math.floor(((ys[i] - y0) / (y1 - y0)) * (size - 1));
    if (x >= 0 && y >= 0 && x < size && y < size) data[(size - 1 - y) * size + x]++;
    else outside++;
  }
  return { w: size, h: size, data, outside };
}
