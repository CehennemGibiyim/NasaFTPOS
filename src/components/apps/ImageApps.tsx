"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { baseName, formatBytes } from "@/lib/archive";
import { loadFile, useLoad } from "@/lib/client";
import {
  cellText,
  columnData,
  makeWcs,
  numericColumns,
  parseFits,
  readImage,
  type Column,
  type Fits,
  type Hdu,
} from "@/lib/fits";
import { binEvents, flipRows, type Raster } from "@/lib/imaging";
import { Busy, FileBar, Problem } from "../ui";
import { ImageLab } from "./ImageLab";

type P = { path: string; size?: number | null };

async function decodeRaster(bytes: Uint8Array): Promise<Raster> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart])).catch(() => {
    throw new Error("Görsel çözülemedi. Dosya bozuk olabilir.");
  });
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  const rgb = g.getImageData(0, 0, c.width, c.height).data;
  const data = new Float32Array(c.width * c.height);
  for (let i = 0; i < data.length; i++)
    data[i] = rgb[i * 4] * 0.299 + rgb[i * 4 + 1] * 0.587 + rgb[i * 4 + 2] * 0.114;
  return { w: c.width, h: c.height, data, rgb };
}

export function ImageApp({ path, size }: P) {
  const { data, error, retry } = useLoad(path, async (s) => decodeRaster((await loadFile(path, undefined, s)).bytes));
  return (
    <>
      <FileBar path={path} size={size} />
      <div className="flex min-h-0 flex-1 flex-col bg-lab">
        {error && <Problem dark text={error} path={path} retry={retry} />}
        {!data && !error && <Busy dark label="Görsel NASA'dan alınıyor" />}
        {data && <ImageLab image={data} name={baseName(path)} />}
      </div>
    </>
  );
}

const FULL_LIMIT = 24 * 1024 * 1024;
const HEAD = 6 * 1024 * 1024;

export function FitsApp({ path, size }: P) {
  const { data, error, retry } = useLoad(path, async (s) => {
    const f = await loadFile(path, (size ?? 0) > FULL_LIMIT ? HEAD : undefined, s);
    return { fits: parseFits(f.bytes), partial: f.partial, total: f.total };
  });
  const [pick, setPick] = useState<number | null>(null);
  const fits = data?.fits;
  const first = fits
    ? (fits.hdus.find((h) => h.kind === "image") ??
      fits.hdus.reduce((a, h) => (h.rows > a.rows ? h : a)))
    : null;
  const hdu = fits && first ? fits.hdus[pick ?? first.index] : null;

  return (
    <>
      <FileBar path={path} size={size ?? data?.total} />
      {error && <Problem text={error} path={path} retry={retry} />}
      {!data && !error && (
        <Busy
          label={
            (size ?? 0) > FULL_LIMIT
              ? `Dosya büyük (${formatBytes(size)}), ilk ${formatBytes(HEAD)} alınıyor`
              : "FITS dosyası NASA'dan alınıyor"
          }
        />
      )}
      {data?.partial && (
        <p className="shrink-0 border-b border-rule bg-glow/25 px-3 py-1.5 text-xs">
          {formatBytes(data.total)} boyutundaki dosyanın yalnızca başı okundu. Görüntüler ve tablolar eksik
          olabilir; tamamı için NASA&apos;dan indirin.
        </p>
      )}
      {fits && hdu && (
        <>
          {fits.hdus.length > 1 && (
            <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-rule bg-bar p-2">
              {fits.hdus.map((h) => (
                <button
                  key={h.index}
                  className="btn shrink-0"
                  aria-pressed={h.index === hdu.index}
                  onClick={() => setPick(h.index)}
                >
                  {h.name}
                  <span className="opacity-75">
                    {h.kind === "image"
                      ? h.naxis.join("×")
                      : h.kind === "empty"
                        ? "başlık"
                        : `${(h.naxis[1] ?? 0).toLocaleString("tr-TR")} satır`}
                  </span>
                </button>
              ))}
            </div>
          )}
          <HduView key={hdu.index} fits={fits} hdu={hdu} name={baseName(path)} />
        </>
      )}
    </>
  );
}

type Tab = "image" | "events" | "plot" | "table" | "header";
const TAB_LABEL: Record<Tab, string> = {
  image: "Görüntü",
  events: "Olay haritası",
  plot: "Grafik",
  table: "Tablo",
  header: "Başlık",
};

const byName = (cols: Column[], names: string[]) =>
  names.map((n) => cols.find((c) => c.name.toUpperCase() === n)).find(Boolean);

function HduView({ fits, hdu, name }: { fits: Fits; hdu: Hdu; name: string }) {
  const nums = useMemo(() => numericColumns(hdu), [hdu]);
  const evX = byName(nums, ["X", "RAWX", "DETX"]);
  const evY = byName(nums, ["Y", "RAWY", "DETY"]);
  const tabs: Tab[] =
    hdu.kind === "image"
      ? ["image", "header"]
      : hdu.kind === "empty"
        ? ["header"]
        : [
            ...(evX && evY && hdu.rows > 1 ? (["events"] as const) : []),
            "table",
            ...(nums.length && hdu.rows > 1 ? (["plot"] as const) : []),
            "header",
          ];
  const [tab, setTab] = useState<Tab>(tabs[0]);
  return (
    <>
      <div role="tablist" className="flex shrink-0 gap-4 border-b border-rule px-3">
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={t === tab}
            onClick={() => setTab(t)}
            className={`border-b-2 py-2 text-sm ${
              t === tab ? "border-ember font-medium" : "border-transparent text-soft hover:text-ink"
            }`}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>
      {tab === "image" && <FitsImage fits={fits} hdu={hdu} name={name} />}
      {tab === "events" && <Events fits={fits} hdu={hdu} name={name} x={evX!} y={evY!} />}
      {tab === "table" && <Table fits={fits} hdu={hdu} />}
      {tab === "plot" && <Plot fits={fits} hdu={hdu} cols={nums} />}
      {tab === "header" && <Header hdu={hdu} />}
    </>
  );
}

function FitsImage({ fits, hdu, name }: { fits: Fits; hdu: Hdu; name: string }) {
  const planes = hdu.naxis.slice(2).reduce((a, b) => a * b, 1);
  const [plane, setPlane] = useState(0);
  const result = useMemo(() => {
    try {
      const { w, h, data } = readImage(fits, hdu, plane);
      return { image: { w, h, data: flipRows(data, w, h) } as Raster };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [fits, hdu, plane]);
  const wcs = useMemo(() => makeWcs(hdu.h), [hdu]);
  if (!result.image) return <Problem text={result.error!} />;
  return (
    <>
      {planes > 1 && (
        <label className="flex shrink-0 items-center gap-3 border-b border-rule px-3 py-1.5 text-xs">
          <span className="shrink-0 tabular-nums">
            Katman {plane + 1} / {planes}
          </span>
          <input type="range" min={0} max={planes - 1} value={plane} onChange={(e) => setPlane(+e.target.value)} />
        </label>
      )}
      <ImageLab image={result.image} name={name} unit={String(hdu.h.BUNIT ?? "").trim()} wcs={wcs} />
    </>
  );
}

function Events({ fits, hdu, name, x, y }: { fits: Fits; hdu: Hdu; name: string; x: Column; y: Column }) {
  const [size, setSize] = useState(256);
  const image = useMemo(
    () => binEvents(columnData(fits, hdu, x), columnData(fits, hdu, y), size, x.legal, y.legal),
    [fits, hdu, x, y, size],
  );
  if (!image) return <Problem text="Olayların konumu tek noktada toplandığı için harita çizilemiyor." />;
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-rule px-3 py-1.5 text-xs">
        <span className="min-w-0 flex-1 basis-48">
          {hdu.rows.toLocaleString("tr-TR")} olay, {x.name} ve {y.name} sütunlarına göre sayıldı.
          {image.outside > 0 &&
            ` ${image.outside.toLocaleString("tr-TR")} olayın konumu yok veya alanın dışında.`}
        </span>
        {[128, 256, 512].map((n) => (
          <button key={n} className="btn" aria-pressed={size === n} onClick={() => setSize(n)}>
            {n}²
          </button>
        ))}
      </div>
      <ImageLab image={image} name={`${name}_olaylar`} unit="olay" />
    </>
  );
}

function Table({ fits, hdu }: { fits: Fits; hdu: Hdu }) {
  const PAGE = 100;
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(hdu.rows / PAGE));
  const from = page * PAGE;
  const count = Math.max(0, Math.min(PAGE, hdu.rows - from));
  const cols = hdu.columns.slice(0, 60);
  if (!hdu.rows)
    return (
      <p className="p-4 text-sm">
        {hdu.complete ? "Bu tabloda satır yok." : "Tablonun satırları dosyanın indirilmeyen bölümünde kalıyor."}
      </p>
    );
  return (
    <>
      <div className="min-h-0 flex-1 overflow-auto bg-white">
        <table className="border-collapse font-mono text-xs">
          <thead>
            <tr>
              <th className="sticky top-0 bg-pane px-2 py-1.5 text-right font-normal text-soft">#</th>
              {cols.map((c, i) => (
                <th key={i} className="sticky top-0 bg-pane px-3 py-1.5 text-left font-medium whitespace-nowrap">
                  {c.name}
                  {c.unit && <span className="font-normal text-soft"> {c.unit}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: count }, (_, i) => (
              <tr key={from + i} className="border-b border-rule/35 hover:bg-well">
                <td className="px-2 py-1 text-right text-soft">{from + i + 1}</td>
                {cols.map((c, j) => (
                  <td key={j} className="max-w-80 truncate px-3 py-1 whitespace-nowrap">
                    {cellText(fits, hdu, c, from + i)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-rule bg-bar px-2 py-1.5 text-xs">
        <button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>
          Önceki
        </button>
        <span className="tabular-nums">
          {(from + 1).toLocaleString("tr-TR")}-{(from + count).toLocaleString("tr-TR")} /{" "}
          {hdu.rows.toLocaleString("tr-TR")} satır, {hdu.columns.length} sütun
        </span>
        <button className="btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
          Sonraki
        </button>
      </div>
    </>
  );
}

function ticks(lo: number, hi: number, n: number) {
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6 && out.length < 20; v += step)
    out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

function Plot({ fits, hdu, cols }: { fits: Fits; hdu: Hdu; cols: Column[] }) {
  const defX = byName(cols, ["TIME", "BARYTIME", "TSTART", "CHANNEL", "ENERGY"]);
  const defY =
    byName(cols, ["RATE", "COUNTS", "FLUX", "RATE1", "PHA", "PI"]) ??
    cols.find((c) => c !== defX) ??
    cols[0];
  const [xi, setXi] = useState(defX ? cols.indexOf(defX) : -1);
  const [yi, setYi] = useState(cols.indexOf(defY));
  const [dots, setDots] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const pts = useMemo(() => {
    const y = columnData(fits, hdu, cols[yi], 1_000_000);
    const x = xi < 0 ? Float64Array.from(y, (_, i) => i + 1) : columnData(fits, hdu, cols[xi], 1_000_000);
    return { x, y };
  }, [fits, hdu, cols, xi, yi]);

  useEffect(() => {
    const el = wrap.current!;
    const draw = () => {
      const c = ref.current;
      const g = c?.getContext("2d");
      if (!c || !g) return;
      const W = el.clientWidth;
      const H = el.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      c.width = W * dpr;
      c.height = H * dpr;
      g.scale(dpr, dpr);
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < pts.x.length; i++) {
        const [x, y] = [pts.x[i], pts.y[i]];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      g.font = "11px 'IBM Plex Mono', monospace";
      g.fillStyle = "#465957";
      if (!(x1 >= x0)) {
        g.fillText("Bu sütunlarda çizilebilir sayı yok.", 16, 24);
        return;
      }
      if (x1 === x0) x1 = x0 + 1;
      if (y1 === y0) y1 = y0 + 1;
      // Uydu saatleri çok büyük sayılardır; eksen ilk ana göre yazılır.
      const off = Math.abs(x0) > 1e5 && x1 - x0 < Math.abs(x0) * 0.1 ? x0 : 0;
      const L = 74, R = 16, T = 16, B = 42;
      const px = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
      const py = (y: number) => H - B - ((y - y0) / (y1 - y0)) * (H - T - B);
      const fmt = (v: number) => (Math.abs(v) >= 1e6 || (v && Math.abs(v) < 1e-3) ? v.toExponential(1) : String(+v.toPrecision(5)));
      g.strokeStyle = "#dbe2e0";
      g.textAlign = "center";
      for (const t of ticks(x0 - off, x1 - off, Math.max(2, W / 120))) {
        const x = px(t + off);
        g.beginPath();
        g.moveTo(x, T);
        g.lineTo(x, H - B);
        g.stroke();
        g.fillText(fmt(t), x, H - B + 16);
      }
      g.textAlign = "right";
      for (const t of ticks(y0, y1, Math.max(2, H / 60))) {
        const y = py(t);
        g.beginPath();
        g.moveTo(L, y);
        g.lineTo(W - R, y);
        g.stroke();
        g.fillText(fmt(t), L - 8, y + 4);
      }
      g.textAlign = "center";
      const xc = xi < 0 ? null : cols[xi];
      g.fillText(
        xc ? `${xc.name}${xc.unit ? ` (${xc.unit})` : ""}${off ? `, başlangıç ${off.toPrecision(12)}` : ""}` : "Satır numarası",
        (L + W - R) / 2,
        H - 8,
      );
      g.save();
      g.beginPath();
      g.rect(L, T, W - L - R, H - T - B);
      g.clip();
      g.strokeStyle = g.fillStyle = "#b93413";
      g.lineWidth = 1.2;
      if (dots) {
        const step = Math.max(1, Math.floor(pts.x.length / 60_000));
        for (let i = 0; i < pts.x.length; i += step) g.fillRect(px(pts.x[i]) - 1, py(pts.y[i]) - 1, 2, 2);
      } else {
        g.beginPath();
        let pen = false;
        const step = Math.max(1, Math.floor(pts.x.length / 60_000));
        for (let i = 0; i < pts.x.length; i += step) {
          const [x, y] = [px(pts.x[i]), py(pts.y[i])];
          if (!Number.isFinite(x) || !Number.isFinite(y)) pen = false;
          else if (pen) g.lineTo(x, y);
          else {
            g.moveTo(x, y);
            pen = true;
          }
        }
        g.stroke();
      }
      g.restore();
    };
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pts, dots, cols, xi]);

  const options = cols.map((c, i) => (
    <option key={i} value={i}>
      {c.name}
      {c.repeat > 1 ? " (ilk eleman)" : ""}
    </option>
  ));
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-rule px-3 py-1.5 text-xs">
        <label className="flex items-center gap-2">
          Yatay
          <select className="field max-w-40" value={xi} onChange={(e) => setXi(+e.target.value)}>
            <option value={-1}>Satır numarası</option>
            {options}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Dikey
          <select className="field max-w-40" value={yi} onChange={(e) => setYi(+e.target.value)}>
            {options}
          </select>
        </label>
        <button className="btn" aria-pressed={dots} onClick={() => setDots(!dots)}>
          Noktalar
        </button>
      </div>
      <div ref={wrap} className="relative min-h-0 flex-1 overflow-hidden bg-white">
        <canvas
          ref={ref}
          role="img"
          aria-label={`${cols[yi].name} grafiği`}
          className="absolute inset-0 size-full"
        />
      </div>
    </>
  );
}

function Header({ hdu }: { hdu: Hdu }) {
  const [q, setQ] = useState("");
  const low = q.toLowerCase();
  const cards = hdu.cards.filter((c) => !q || `${c.k} ${c.v ?? ""} ${c.c}`.toLowerCase().includes(low));
  return (
    <>
      <div className="shrink-0 border-b border-rule px-2 py-1.5">
        <input
          type="search"
          className="field w-full"
          placeholder="Başlıkta ara: TELESCOP, EXPOSURE…"
          aria-label="Başlıkta ara"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-white">
        <table className="w-full font-mono text-xs">
          <tbody>
            {cards.map((c, i) => (
              <tr key={i} className="border-b border-rule/35 align-top">
                <th scope="row" className="px-3 py-1 text-left font-medium text-petrol">
                  {c.k}
                </th>
                {c.v === null ? (
                  <td colSpan={2} className="px-2 py-1 text-soft">
                    {c.c}
                  </td>
                ) : (
                  <>
                    <td className="px-2 py-1 break-all">{typeof c.v === "boolean" ? (c.v ? "T" : "F") : String(c.v)}</td>
                    <td className="px-2 py-1 text-soft">{c.c}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!cards.length && <p className="p-4 text-sm">Eşleşen başlık satırı yok.</p>}
      </div>
    </>
  );
}
