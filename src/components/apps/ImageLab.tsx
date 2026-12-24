"use client";
import { Maximize, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import {
  gaussian,
  limits,
  paint,
  PALETTES,
  sobel,
  sortedSample,
  STRETCH_LABEL,
  type Look,
  type Raster,
  type Stretch,
} from "@/lib/imaging";

type Props = {
  image: Raster;
  /** indirilecek PNG'nin adı */
  name: string;
  unit?: string;
  /** FITS: 1 tabanlı pikselden gökyüzü koordinatına */
  wcs?: ((x: number, y: number) => [number, number]) | null;
};

const hms = (ra: number) => {
  const s = Math.round(ra * 240 * 10) / 10;
  const p = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${p((s / 3600) % 24)}s ${p((s % 3600) / 60)}d ${(s % 60).toFixed(1).padStart(4, "0")}sn`;
};
const dms = (d: number) => {
  const a = Math.round(Math.abs(d) * 3600);
  const p = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${d < 0 ? "−" : "+"}${p(a / 3600)}° ${p((a % 3600) / 60)}′ ${p(a % 60)}″`;
};

export function ImageLab({ image, name, unit, wcs }: Props) {
  const raster = !!image.rgb;
  const initial = useMemo<Look>(
    () => ({
      stretch: raster ? "linear" : "sqrt",
      palette: raster ? "original" : "heat",
      lo: raster ? 0 : 1,
      hi: raster ? 100 : 99.7,
      smooth: 0,
      filter: "none",
      invert: false,
    }),
    [raster],
  );
  const [look, setLook] = useState(initial);
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [probe, setProbe] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hist = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const touched = useRef(false);
  const set = (p: Partial<Look>) => setLook((l) => ({ ...l, ...p }));

  // Süzgeç yalnızca kendi ayarı değişince hesaplanır; renk kaydırıcıları akıcı kalır.
  const filtered = useMemo(() => {
    const s = gaussian(image, look.smooth);
    return look.filter === "edge" ? sobel(s, image.w, image.h) : s;
  }, [image, look.smooth, look.filter]);
  const original = look.palette === "original";
  const processed = look.smooth > 0 || look.filter !== "none";
  const sorted = useMemo(() => sortedSample(filtered), [filtered]);
  const range = useMemo<[number, number]>(() => {
    if (raster && look.filter === "none")
      return [(look.lo / 100) * 255, Math.max((look.hi / 100) * 255, (look.lo / 100) * 255 + 1)];
    return limits(sorted, look.lo, look.hi);
  }, [raster, sorted, look.lo, look.hi, look.filter]);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const frame = requestAnimationFrame(() => {
      const bins = new Uint32Array(256);
      const out = paint(image, filtered, range, look, bins);
      c.width = image.w;
      c.height = image.h;
      c.getContext("2d")!.putImageData(out, 0, 0);
      const g = hist.current?.getContext("2d");
      if (!g) return;
      const { width: W, height: H } = g.canvas;
      const max = Math.log1p(Math.max(...bins));
      g.clearRect(0, 0, W, H);
      g.fillStyle = "#ff9a3c";
      for (let i = 0; i < 256; i++) {
        const h = max ? (Math.log1p(bins[i]) / max) * H : 0;
        g.fillRect((i / 256) * W, H - h, W / 256, h);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [image, filtered, range, look]);

  const fit = useCallback(() => {
    const r = box.current?.getBoundingClientRect();
    if (!r?.width) return;
    const z = Math.min(r.width / image.w, r.height / image.h) * 0.98;
    setView({ z, x: (r.width - image.w * z) / 2, y: (r.height - image.h * z) / 2 });
  }, [image]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    touched.current = false;
    const ro = new ResizeObserver(() => !touched.current && fit());
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  const zoomAt = useCallback((f: number, cx: number, cy: number) => {
    touched.current = true;
    setView((v) => {
      const z = Math.min(40, Math.max(0.05, v.z * f));
      const k = z / v.z;
      return { z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  }, []);
  const zoomMid = (f: number) => {
    const r = box.current!.getBoundingClientRect();
    zoomAt(f, r.width / 2, r.height / 2);
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt]);

  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (d) {
      touched.current = true;
      setView((v) => ({ ...v, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }));
    }
    const r = box.current!.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left - view.x) / view.z);
    const y = Math.floor((e.clientY - r.top - view.y) / view.z);
    setProbe(x >= 0 && y >= 0 && x < image.w && y < image.h ? { x, y } : null);
  };

  let readout = "Piksel değerini okumak için imleci görüntünün üzerine getirin.";
  if (probe) {
    const i = probe.y * image.w + probe.x;
    const parts = [`x ${probe.x + 1}, y ${image.h - probe.y}`];
    if (image.rgb) parts.push(`RGB ${image.rgb[i * 4]}, ${image.rgb[i * 4 + 1]}, ${image.rgb[i * 4 + 2]}`);
    else {
      const v = image.data[i];
      parts.push(`değer ${Number.isNaN(v) ? "yok" : Number(v.toPrecision(6))}${unit ? ` ${unit}` : ""}`);
    }
    if (wcs) {
      const [ra, dec] = wcs(probe.x + 1, image.h - probe.y);
      parts.push(`RA ${hms(ra)}, Dec ${dms(dec)}`);
    }
    readout = parts.join("   ");
  }

  const save = () =>
    canvas.current?.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = `${name.replace(/\.(fits?|gif|png|jpe?g|gz|img)/gi, "")}_islenmis.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

  const slider = (label: string, key: "lo" | "hi" | "smooth", min: number, max: number, step: number, suffix: string) => (
    <label className="block">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="font-mono text-white/80 tabular-nums">
          {look[key].toLocaleString("tr-TR")}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={look[key]}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (key === "lo") set({ lo: Math.min(v, look.hi - step) });
          else if (key === "hi") set({ hi: Math.max(v, look.lo + step) });
          else set({ smooth: v, ...(original && v > 0 ? { palette: "gray" } : {}) });
        }}
      />
    </label>
  );
  const strip = (id: string) =>
    id === "original"
      ? "linear-gradient(90deg,#e33,#fc3,#3c6,#39f,#a4f)"
      : `linear-gradient(90deg, ${PALETTES[id].stops.join(",")})`;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-lab text-white @2xl:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          ref={box}
          className="relative min-h-0 flex-1 cursor-crosshair touch-none overflow-hidden"
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as Element).closest("button")) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
            move(e);
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onPointerLeave={() => !drag.current && setProbe(null)}
        >
          <canvas
            ref={canvas}
            role="img"
            aria-label={name}
            className="absolute top-0 left-0 max-w-none origin-top-left"
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
              imageRendering: view.z > 1.5 ? "pixelated" : "auto",
            }}
          />
          <div className="absolute top-2 right-2 flex gap-1">
            <button className="btn !px-2" aria-label="Uzaklaştır" onClick={() => zoomMid(1 / 1.4)}>
              <Minus className="size-4" />
            </button>
            <button className="btn !px-2" aria-label="Yakınlaştır" onClick={() => zoomMid(1.4)}>
              <Plus className="size-4" />
            </button>
            <button
              className="btn !px-2"
              aria-label="Pencereye sığdır"
              onClick={() => {
                touched.current = false;
                fit();
              }}
            >
              <Maximize className="size-4" />
            </button>
          </div>
        </div>
        <p className="shrink-0 truncate border-t border-white/15 px-3 py-1.5 font-mono whitespace-pre text-xs text-white/85">
          {readout}
        </p>
      </div>

      <div className="max-h-[42%] shrink-0 space-y-4 overflow-y-auto border-t border-white/15 p-3 text-xs @2xl:max-h-none @2xl:w-60 @2xl:border-t-0 @2xl:border-l">
        <div>
          <p className="mb-1">Parlaklık dağılımı</p>
          <canvas ref={hist} width={256} height={56} className="h-14 w-full bg-black/50" aria-hidden />
        </div>
        <fieldset>
          <legend className="mb-1.5">Renk paleti</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {[...(raster ? ["original"] : []), ...Object.keys(PALETTES)].map((id) => (
              <button
                key={id}
                aria-pressed={look.palette === id}
                onClick={() => set({ palette: id, ...(id === "original" ? { smooth: 0, filter: "none" } : {}) })}
                className={`rounded-[3px] border p-1 text-left ${
                  look.palette === id ? "border-glow bg-white/10" : "border-white/20 hover:border-white/50"
                }`}
              >
                <span className="block h-3 rounded-[1px]" style={{ background: strip(id) }} />
                <span className="mt-1 block">{id === "original" ? "Özgün" : PALETTES[id].label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="mb-1 block">Germe</span>
          <select
            className="field w-full"
            value={look.stretch}
            onChange={(e) => set({ stretch: e.target.value as Stretch })}
          >
            {Object.entries(STRETCH_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {slider("Siyah noktası", "lo", 0, 99, raster ? 1 : 0.5, "%")}
        {slider("Beyaz noktası", "hi", 1, 100, raster ? 1 : 0.1, "%")}
        {slider("Yumuşatma", "smooth", 0, 6, 0.5, " px")}
        <div className="flex flex-wrap gap-1.5">
          <button
            className="btn"
            aria-pressed={look.filter === "edge"}
            onClick={() =>
              set({
                filter: look.filter === "edge" ? "none" : "edge",
                ...(original ? { palette: "gray" } : {}),
              })
            }
          >
            Kenarlar
          </button>
          <button className="btn" aria-pressed={look.invert} onClick={() => set({ invert: !look.invert })}>
            Negatif
          </button>
          <button className="btn" onClick={() => setLook(initial)}>
            Sıfırla
          </button>
          <button className="btn" onClick={save}>
            PNG indir
          </button>
        </div>
        <p className="text-white/70">
          {image.w} × {image.h} piksel{processed ? ". Süzgeç yalnızca görünümü değiştirir, veri aynı kalır." : ""}
        </p>
      </div>
    </div>
  );
}
