"use client";
import { Box, Layers, Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GalaxyScene } from "@/lib/galaxyScene";
import type { SkyObject } from "@/lib/skyMap";

const CONTROL =
  "grid size-8 place-items-center rounded border border-white/20 bg-white/10 text-white shadow-sm hover:bg-white/20";

export function Galaxy3D({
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
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GalaxyScene | null>(null);
  const objectsRef = useRef(objects);
  const selectedRef = useRef(selected);
  const onSelectRef = useRef(onSelect);
  const [spin, setSpin] = useState(false);
  const [directionsVisible, setDirectionsVisible] = useState(true);
  const [gridVisible, setGridVisible] = useState(true);
  const [error, setError] = useState<string | null>(null);

  objectsRef.current = objects;
  selectedRef.current = selected;
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current) return;
    try {
      sceneRef.current = new GalaxyScene(containerRef.current, {
        onPick: (object) => onSelectRef.current(object),
      });
    } catch {
      setError("WebGL başlatılamadı. Tarayıcınızda donanım hızlandırmayı etkinleştirin veya katalog listesini kullanın.");
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setObjects(objects);
  }, [objects]);

  useEffect(() => {
    sceneRef.current?.setSelected(selected);
  }, [selected]);

  useEffect(() => {
    sceneRef.current?.setSpin(spin);
  }, [spin]);

  useEffect(() => {
    sceneRef.current?.setDirectionsVisible(directionsVisible);
  }, [directionsVisible]);

  useEffect(() => {
    sceneRef.current?.setGridVisible(gridVisible);
  }, [gridVisible]);

  const reset = () => {
    sceneRef.current?.reset();
    setSpin(false);
    onReset();
  };

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#02040c]">
      <div ref={containerRef} className="absolute inset-0" data-testid="galaxy-3d-canvas" />
      {error && (
        <div role="alert" className="absolute inset-0 grid place-items-center bg-[#02040c] p-6 text-center">
          <div className="max-w-md rounded border border-white/15 bg-white/5 p-5 text-sm leading-relaxed text-white/75">
            <Box className="mx-auto mb-3 size-6 text-glow" />
            {error}
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-start justify-between gap-2">
        <div className="rounded border border-white/10 bg-black/45 px-2.5 py-1.5 font-mono text-[10px] tracking-wide text-white/65 backdrop-blur-sm">
          <Box className="mr-1.5 inline size-3.5 text-glow" />WEBGL · HYG + OpenNGC
        </div>
        <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
          <button type="button" className={CONTROL} aria-label="Yakınlaştır" title="Yakınlaştır" onClick={() => sceneRef.current?.zoom(0.82)}>
            <Plus className="size-4" />
          </button>
          <button type="button" className={CONTROL} aria-label="Uzaklaştır" title="Uzaklaştır" onClick={() => sceneRef.current?.zoom(1.22)}>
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
          <button
            type="button"
            className={CONTROL}
            aria-label={directionsVisible ? "Deep-sky katmanını gizle" : "Deep-sky katmanını göster"}
            title={directionsVisible ? "Deep-sky katmanını gizle" : "Deep-sky katmanını göster"}
            aria-pressed={directionsVisible}
            onClick={() => setDirectionsVisible((value) => !value)}
          >
            <Layers className="size-4" />
          </button>
          <button
            type="button"
            className={CONTROL}
            aria-label={gridVisible ? "Düzlem ızgarasını gizle" : "Düzlem ızgarasını göster"}
            title={gridVisible ? "Düzlem ızgarasını gizle" : "Düzlem ızgarasını göster"}
            aria-pressed={gridVisible}
            onClick={() => setGridVisible((value) => !value)}
          >
            <span className="font-mono text-xs">⌗</span>
          </button>
          <button type="button" className={CONTROL} aria-label="Kamerayı sıfırla" title="Kamerayı sıfırla" onClick={reset}>
            <RotateCcw className="size-4" />
          </button>
        </div>
      </div>

      {selected && !error && (
        <div className="pointer-events-none absolute top-16 left-3 max-w-[70%] rounded border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white/85 backdrop-blur-sm">
          <span className="mr-2 text-glow">Seçili</span> {selected.name}
        </div>
      )}

      <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-wrap items-end justify-between gap-2">
        <div className="rounded bg-black/60 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-white/70">
          Sürükle: döndür · Tekerlek: zoom · Nesneye tıkla<br />
          {objects.length.toLocaleString("tr-TR")} katalog kaydı · yıldızlar gerçek mesafe ölçeğinde
        </div>
        <div className="hidden rounded bg-black/50 px-2 py-1.5 text-[10px] text-white/55 sm:block">
          <span className="mr-1 inline-block size-1.5 rounded-full bg-[#fff4c2]" /> Yıldız
          <span className="mx-2 inline-block size-1.5 rounded-full bg-[#8cc8ff]" /> Gökada
          <span className="mx-2 inline-block size-1.5 rounded-full bg-[#ff9a9a]" /> Bulutsu
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-16 left-3 max-w-[75%] rounded bg-black/45 px-2 py-1 text-[10px] text-white/45">
        Bilinen deep-sky mesafeleri log ölçekte sıkıştırılır; bilinmeyenler yön küresindedir.
      </div>
    </div>
  );
}
