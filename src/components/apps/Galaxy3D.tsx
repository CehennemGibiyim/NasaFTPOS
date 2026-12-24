"use client";
import { Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

type Point3D = { x: number; y: number; z: number };
type GalaxyPoint = Point3D & { r: number; color: string; opacity: number };
type Camera = { rx: number; ry: number; zoom: number };

const DEFAULT_CAMERA: Camera = { rx: 0.9, ry: 0.25, zoom: 2.8 };
const ARM_COLORS = ["#8cc8ff", "#ffd18a", "#b7a4ff", "#9be7d8"];

function noise(value: number): number {
  const x = Math.sin(value * 17.131 + 41.7) * 24634.6345;
  return x - Math.floor(x);
}

function makeGalaxyPoints(): GalaxyPoint[] {
  const points: GalaxyPoint[] = [];
  // Dört sarmal kol; her noktada küçük rastgele-like sapmalar var.
  for (let arm = 0; arm < 4; arm++) {
    for (let index = 0; index < 95; index++) {
      const t = index / 94;
      const radius = 12 + t * 112;
      const angle = arm * (Math.PI / 2) + t * 5.4;
      const spread = (noise(arm * 1000 + index * 3 + 1) - 0.5) * (4 + t * 11);
      const tangent = angle + Math.PI / 2;
      points.push({
        x: Math.cos(angle) * radius + Math.cos(tangent) * spread,
        y: Math.sin(angle) * radius + Math.sin(tangent) * spread,
        z: (noise(arm * 1000 + index * 3 + 2) - 0.5) * (3 + t * 8),
        r: 0.65 + noise(arm * 1000 + index * 3 + 3) * 1.65,
        color: ARM_COLORS[arm],
        opacity: 0.45 + noise(arm * 1000 + index * 3 + 4) * 0.5,
      });
    }
  }
  // Merkezi şişkinlik.
  for (let index = 0; index < 150; index++) {
    const angle = noise(index * 5 + 101) * Math.PI * 2;
    const radius = Math.pow(noise(index * 5 + 102), 1.7) * 29;
    points.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      z: (noise(index * 5 + 103) - 0.5) * 20 * (1 - radius / 38),
      r: 0.8 + noise(index * 5 + 104) * 2.1,
      color: index % 4 === 0 ? "#fff0c2" : "#ffc77d",
      opacity: 0.55 + noise(index * 5 + 105) * 0.4,
    });
  }
  // Kollar arasındaki seyrek disk yıldızları.
  for (let index = 0; index < 110; index++) {
    const angle = noise(index * 7 + 301) * Math.PI * 2;
    const radius = 20 + noise(index * 7 + 302) * 105;
    points.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      z: (noise(index * 7 + 303) - 0.5) * 6,
      r: 0.45 + noise(index * 7 + 304) * 0.9,
      color: "#a9b9d4",
      opacity: 0.18 + noise(index * 7 + 305) * 0.3,
    });
  }
  return points;
}

const GALAXY_POINTS = makeGalaxyPoints();
const BACKGROUND_STARS = Array.from({ length: 130 }, (_, index) => ({
  x: noise(index * 3 + 501) * 1000,
  y: noise(index * 3 + 502) * 600,
  r: 0.45 + noise(index * 3 + 503) * 1.1,
  opacity: 0.2 + noise(index * 3 + 504) * 0.55,
}));

function project(point: Point3D, camera: Camera) {
  const cosY = Math.cos(camera.ry);
  const sinY = Math.sin(camera.ry);
  const x1 = point.x * cosY + point.z * sinY;
  const z1 = -point.x * sinY + point.z * cosY;
  const cosX = Math.cos(camera.rx);
  const sinX = Math.sin(camera.rx);
  const y2 = point.y * cosX - z1 * sinX;
  const z2 = point.y * sinX + z1 * cosX;
  const scale = 420 / (420 + z2 + 160) * camera.zoom;
  return { x: 500 + x1 * scale, y: 300 + y2 * scale, depth: z2, scale };
}

const CONTROL =
  "grid size-8 place-items-center rounded border border-white/20 bg-white/10 text-white shadow-sm hover:bg-white/20";

export function Galaxy3D() {
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const [spin, setSpin] = useState(false);
  const drag = useRef<{ pointerId: number; x: number; y: number; camera: Camera } | null>(null);

  useEffect(() => {
    if (!spin) return;
    const timer = window.setInterval(() => {
      setCamera((current) => ({ ...current, ry: current.ry + 0.008 }));
    }, 80);
    return () => window.clearInterval(timer);
  }, [spin]);

  const projected = useMemo(
    () =>
      GALAXY_POINTS.map((point) => ({ ...point, ...project(point, camera) })).sort((a, b) => a.depth - b.depth),
    [camera],
  );

  const zoom = (factor: number) => {
    setCamera((current) => ({ ...current, zoom: Math.min(4.5, Math.max(0.65, current.zoom * factor)) }));
  };

  const reset = () => {
    setCamera(DEFAULT_CAMERA);
    setSpin(false);
    drag.current = null;
  };

  const beginDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, camera };
  };

  const moveDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    setCamera({
      ...start.camera,
      ry: start.camera.ry + dx * 0.008,
      rx: Math.min(1.35, Math.max(-1.35, start.camera.rx + dy * 0.008)),
    });
  };

  const endDrag = () => {
    drag.current = null;
  };

  const sun = project({ x: 76, y: 0, z: 0 }, camera);
  const center = project({ x: 0, y: 0, z: 0 }, camera);

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#030711]">
      <svg
        aria-label="3B Samanyolu haritası; sürükleyerek döndürün"
        className="size-full cursor-grab touch-none active:cursor-grabbing"
        viewBox="0 0 1000 600"
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(event) => {
          event.preventDefault();
          zoom(event.deltaY > 0 ? 1.15 : 0.87);
        }}
      >
        <title>3B Samanyolu haritası</title>
        <defs>
          <radialGradient id="galaxy-core-glow">
            <stop offset="0" stopColor="#fff4c2" stopOpacity="0.95" />
            <stop offset="0.25" stopColor="#ffc77d" stopOpacity="0.55" />
            <stop offset="1" stopColor="#7c5ca8" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="galaxy-background">
            <stop offset="0" stopColor="#1b2145" stopOpacity="0.5" />
            <stop offset="1" stopColor="#030711" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1000" height="600" fill="#030711" />
        <ellipse cx="500" cy="300" rx="430" ry="260" fill="url(#galaxy-background)" />
        <g fill="#d8e6ff">
          {BACKGROUND_STARS.map((star, index) => (
            <circle key={index} cx={star.x} cy={star.y} r={star.r} opacity={star.opacity} />
          ))}
        </g>
        <ellipse cx="500" cy="300" rx={105 * camera.zoom} ry={58 * camera.zoom} fill="url(#galaxy-core-glow)" opacity="0.8" />
        <g>
          {projected.map((point, index) => (
            <circle
              key={index}
              cx={point.x}
              cy={point.y}
              r={Math.max(0.35, point.r * point.scale)}
              fill={point.color}
              opacity={point.opacity}
            />
          ))}
        </g>
        <g aria-label="Galaksi merkezi">
          <circle cx={center.x} cy={center.y} r={5 * center.scale} fill="#fff4c2" stroke="#ff9a3c" strokeWidth="1.5" />
          <text x={center.x + 10 * center.scale} y={center.y - 10 * center.scale} fill="#fff4c2" fontSize="13" fontFamily="sans-serif">
            Merkez
          </text>
        </g>
        <g aria-label="Güneş konumunun temsili işareti">
          <circle cx={sun.x} cy={sun.y} r={5 * sun.scale} fill="#ff9a3c" stroke="#ffffff" strokeWidth="1.5" />
          <text x={sun.x + 10 * sun.scale} y={sun.y + 18 * sun.scale} fill="#ffffff" fontSize="13" fontFamily="sans-serif" paintOrder="stroke" stroke="#030711" strokeWidth="3">
            Güneş (temsili)
          </text>
        </g>
      </svg>
      <div className="absolute top-3 right-3 flex gap-1.5">
        <button type="button" className={CONTROL} aria-label="Yakınlaştır" title="Yakınlaştır" onClick={() => zoom(0.82)}>
          <Plus className="size-4" />
        </button>
        <button type="button" className={CONTROL} aria-label="Uzaklaştır" title="Uzaklaştır" onClick={() => zoom(1.22)}>
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          className={CONTROL}
          aria-label={spin ? "Dönmeyi durdur" : "Galaksi döndür"}
          title={spin ? "Dönmeyi durdur" : "Galaksi döndür"}
          aria-pressed={spin}
          onClick={() => setSpin((value) => !value)}
        >
          {spin ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <button type="button" className={CONTROL} aria-label="Kamerayı sıfırla" title="Kamerayı sıfırla" onClick={reset}>
          <RotateCcw className="size-4" />
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded bg-black/55 px-2 py-1 font-mono text-[11px] text-white/75">
        Sürükle: döndür · Tekerlek: zoom · Temsili 3B model, gerçek ölçek değil
      </div>
    </div>
  );
}
