"use client";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { KIND_COLOR, skyPosition, type SkyObject } from "@/lib/skyMap";

const WORLD_WIDTH = 1000;
const WORLD_HEIGHT = 500;
const MIN_VIEW_WIDTH = 80;
const FULL_VIEW: View = { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT };
const RA_GRID = Array.from({ length: 13 }, (_, index) => index * 30);
const DEC_GRID = [-60, -30, 0, 30, 60];

type View = { x: number; y: number; w: number; h: number };

function clampView(view: View): View {
  const w = Math.min(WORLD_WIDTH, Math.max(MIN_VIEW_WIDTH, view.w));
  const h = w / 2;
  return {
    x: Math.min(WORLD_WIDTH - w, Math.max(0, view.x)),
    y: Math.min(WORLD_HEIGHT - h, Math.max(0, view.y)),
    w,
    h,
  };
}

function noise(value: number): number {
  const x = Math.sin(value * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const BACKGROUND_STARS = Array.from({ length: 240 }, (_, index) => ({
  x: noise(index * 3 + 1) * WORLD_WIDTH,
  y: noise(index * 3 + 2) * WORLD_HEIGHT,
  r: 0.55 + noise(index * 3 + 3) * 1.25,
  opacity: 0.25 + noise(index * 3 + 4) * 0.65,
}));

const CONTROL =
  "grid size-8 place-items-center rounded border border-white/20 bg-white/10 text-white shadow-sm hover:bg-white/20";

export function SkyAtlas({
  objects,
  selected,
  onSelect,
  onReset,
}: {
  objects: SkyObject[];
  selected: SkyObject | null;
  onSelect: (object: SkyObject) => void;
  onReset: () => void;
}) {
  const [view, setView] = useState<View>(FULL_VIEW);
  const drag = useRef<{ pointerId: number; x: number; y: number; view: View } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const point = skyPosition(selected.ra, selected.dec);
    setView(clampView({ x: point.x - 110, y: point.y - 55, w: 220, h: 110 }));
  }, [selected]);

  const zoom = (factor: number) => {
    setView((current) => {
      const w = Math.min(WORLD_WIDTH, Math.max(MIN_VIEW_WIDTH, current.w * factor));
      const h = w / 2;
      const centerX = current.x + current.w / 2;
      const centerY = current.y + current.h / 2;
      return clampView({ x: centerX - w / 2, y: centerY - h / 2, w, h });
    });
  };

  const reset = () => {
    setView(FULL_VIEW);
    drag.current = null;
    onReset();
  };

  const beginDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, view };
  };

  const moveDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = ((event.clientX - start.x) / Math.max(1, bounds.width)) * start.view.w;
    const dy = ((event.clientY - start.y) / Math.max(1, bounds.height)) * start.view.h;
    setView(clampView({ ...start.view, x: start.view.x - dx, y: start.view.y - dy }));
  };

  const endDrag = () => {
    drag.current = null;
  };

  const labelSize = Math.max(6, view.w / 110);
  const markerRadius = Math.max(1.25, view.w / 400);
  const showLabels = view.w < 260;
  const candidates = objects.filter((object) => {
    if (object.id === selected?.id || view.w < 300 || object.kind !== "star") return true;
    return (object.magnitude ?? 99) <= 3.5;
  });
  const visibleObjects = candidates.slice(0, view.w < 300 ? 5000 : 2000);
  if (selected && !visibleObjects.some((object) => object.id === selected.id)) visibleObjects.unshift(selected);

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#050914]">
      <svg
        aria-label="2B gökyüzü atlası; sürükleyerek kaydırın"
        className="size-full cursor-grab touch-none active:cursor-grabbing"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(event) => {
          event.preventDefault();
          zoom(event.deltaY > 0 ? 1.18 : 0.85);
        }}
      >
        <title>2B gökyüzü atlası</title>
        <defs>
          <linearGradient id="milky-way-band" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#27416b" stopOpacity="0" />
            <stop offset="0.45" stopColor="#7186b5" stopOpacity="0.42" />
            <stop offset="0.7" stopColor="#b39ac7" stopOpacity="0.28" />
            <stop offset="1" stopColor="#27416b" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="atlas-vignette">
            <stop offset="0" stopColor="#16233d" stopOpacity="0.25" />
            <stop offset="1" stopColor="#02050c" stopOpacity="0.7" />
          </radialGradient>
        </defs>
        <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="#050914" />
        <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#atlas-vignette)" />
        <path
          d="M -80 350 C 180 180 330 330 520 230 S 820 100 1080 180"
          fill="none"
          stroke="url(#milky-way-band)"
          strokeWidth="70"
          strokeLinecap="round"
          opacity="0.65"
        />
        <g fill="#d8e6ff">
          {BACKGROUND_STARS.map((star, index) => (
            <circle key={index} cx={star.x} cy={star.y} r={star.r} opacity={star.opacity} />
          ))}
        </g>
        <g stroke="#45617e" strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke">
          {RA_GRID.map((ra) => {
            const x = (ra / 360) * WORLD_WIDTH;
            return <line key={`ra-${ra}`} x1={x} y1="0" x2={x} y2={WORLD_HEIGHT} />;
          })}
          {DEC_GRID.map((dec) => {
            const y = ((90 - dec) / 180) * WORLD_HEIGHT;
            return <line key={`dec-${dec}`} x1="0" y1={y} x2={WORLD_WIDTH} y2={y} />;
          })}
        </g>
        <g fill="#91a8c2" fontFamily="monospace" fontSize={labelSize}>
          {RA_GRID.map((ra) => (
            <text key={`ra-label-${ra}`} x={(ra / 360) * WORLD_WIDTH + labelSize * 0.35} y={view.y + labelSize * 1.5}>
              {ra / 15}h
            </text>
          ))}
          {DEC_GRID.map((dec) => (
            <text key={`dec-label-${dec}`} x={view.x + labelSize * 0.35} y={((90 - dec) / 180) * WORLD_HEIGHT - labelSize * 0.35}>
              {dec > 0 ? `+${dec}°` : `${dec}°`}
            </text>
          ))}
        </g>
        <g>
          {visibleObjects.map((object) => {
            const point = skyPosition(object.ra, object.dec);
            const active = selected?.id === object.id;
            const color = KIND_COLOR[object.kind];
            return (
              <g
                key={object.id}
                role="button"
                tabIndex={0}
                aria-label={`${object.name}${object.alias ? ` (${object.alias})` : ""}`}
                className="cursor-pointer outline-none"
                onClick={() => onSelect(object)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(object);
                  }
                }}
              >
                {active && <circle cx={point.x} cy={point.y} r={markerRadius * 2.2} fill="none" stroke="#ff9a3c" strokeWidth="1.5" />}
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={active ? markerRadius * 1.35 : markerRadius}
                  fill={color}
                  stroke={active ? "#ffffff" : "#07111f"}
                  strokeWidth="1"
                />
                {(active || (showLabels && (object.kind !== "star" || (object.magnitude ?? 99) <= 2))) && (
                  <text
                    x={point.x + markerRadius * 1.8}
                    y={point.y - markerRadius * 1.5}
                    fill={active ? "#ffffff" : "#d5e2f2"}
                    fontFamily="sans-serif"
                    fontSize={labelSize}
                    paintOrder="stroke"
                    stroke="#050914"
                    strokeWidth={labelSize * 0.22}
                  >
                    {object.alias ?? object.name}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="absolute top-3 right-3 flex gap-1.5">
        <button type="button" className={CONTROL} aria-label="Yakınlaştır" title="Yakınlaştır" onClick={() => zoom(0.8)}>
          <Plus className="size-4" />
        </button>
        <button type="button" className={CONTROL} aria-label="Uzaklaştır" title="Uzaklaştır" onClick={() => zoom(1.25)}>
          <Minus className="size-4" />
        </button>
        <button type="button" className={CONTROL} aria-label="Haritayı sıfırla" title="Haritayı sıfırla" onClick={reset}>
          <RotateCcw className="size-4" />
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded bg-black/55 px-2 py-1 font-mono text-[11px] text-white/75">
        Sürükle: kaydır · Tekerlek: yakınlaştır · {Math.round((WORLD_WIDTH / view.w) * 100)}%
      </div>
    </div>
  );
}
