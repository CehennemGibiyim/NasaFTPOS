"use client";
import {
  Box,
  ExternalLink,
  Info,
  Layers,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sun,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { assetUrl } from "@/lib/paths";
import { SolarSystemScene } from "@/lib/solarSystemScene";
import {
  SOLAR_KIND_LABEL,
  SOLAR_OBJECTS,
  SOLAR_PLANETS,
  filterSolarObjects,
  solarObjectById,
  type SolarObject,
} from "@/lib/solarData";

const CONTROL = "grid size-8 place-items-center rounded border border-white/20 bg-white/10 text-white shadow-sm hover:bg-white/20";

function StructureDiagram({ object }: { object: SolarObject }) {
  const layers = object.layers;
  return (
    <div className="mt-3 rounded-[3px] border border-white/10 bg-black/20 p-2.5" aria-label="Şematik iç yapı">
      <div className="flex items-start gap-3">
        <svg viewBox="0 0 160 160" className="size-24 shrink-0" role="img" aria-label={`${object.name} şematik iç yapı diyagramı`}>
          <circle cx="80" cy="80" r="70" fill={layers[0]?.color ?? object.accent} stroke="rgba(255,255,255,.25)" />
          {layers.slice(1).map((layer, index) => {
            const layerIndex = index + 1;
            const radius = (70 * (layers.length - layerIndex)) / layers.length;
            return <circle key={layer.name} cx="80" cy="80" r={Math.max(8, radius)} fill={layer.color} stroke="rgba(0,0,0,.25)" />;
          })}
          <path d="M80 80L145 145" stroke="rgba(255,255,255,.45)" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx="80" cy="80" r="3" fill="rgba(255,255,255,.8)" />
        </svg>
        <ul className="min-w-0 flex-1 space-y-1.5">
          {layers.map((layer) => (
            <li key={layer.name} className="text-[10px] leading-snug">
              <span className="mr-1.5 inline-block size-2 rounded-full align-middle" style={{ background: layer.color }} />
              <span className="font-medium text-white/80">{layer.name}</span>
              <span className="mt-0.5 block pl-3.5 text-white/45">{layer.composition}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-2 text-[9px] leading-relaxed text-white/35">Şematik gösterim; katman kalınlıkları ölçekli değildir.</p>
    </div>
  );
}

export function SolarSystem({ onOpenGlobe }: { onOpenGlobe: (id: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SolarSystemScene | null>(null);
  const [selectedId, setSelectedId] = useState("earth");
  const [query, setQuery] = useState("");
  const [playing, setPlaying] = useState(false);
  const [timeScale, setTimeScale] = useState(5);
  const [gridVisible, setGridVisible] = useState(true);
  const [labelsVisible, setLabelsVisible] = useState(true);
  const [elapsedDays, setElapsedDays] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const selected = solarObjectById(selectedId) ?? SOLAR_PLANETS[0]!;
  const objects = useMemo(() => filterSolarObjects(query), [query]);

  useEffect(() => {
    if (!containerRef.current) return;
    try {
      sceneRef.current = new SolarSystemScene(containerRef.current, {
        onSelect: (id) => {
          setSelectedId(id);
          setError(null);
        },
        onError: (message) => setError(message),
        onTime: (days) => setElapsedDays(days),
      });
    } catch (cause) {
      const detail = cause instanceof Error ? ` ${cause.message}` : "";
      setError(`WebGL başlatılamadı.${detail} Tarayıcınızda donanım hızlandırmayı etkinleştirin veya cisim listesini kullanın.`);
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => sceneRef.current?.setSelected(selectedId), [selectedId]);
  useEffect(() => sceneRef.current?.setPlaying(playing), [playing]);
  useEffect(() => sceneRef.current?.setTimeScale(timeScale), [timeScale]);
  useEffect(() => sceneRef.current?.setGridVisible(gridVisible), [gridVisible]);
  useEffect(() => sceneRef.current?.setLabelsVisible(labelsVisible), [labelsVisible]);

  const select = (id: string) => {
    setSelectedId(id);
    setError(null);
  };

  const openGlobe = () => {
    if (selected.kind !== "star") onOpenGlobe(selected.id);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col @lg:flex-row">
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#01030a]">
        <div ref={containerRef} className="absolute inset-0" data-testid="solar-system-view" />
        {error && (
          <div role="alert" className="absolute inset-0 grid place-items-center bg-[#01030a]/90 p-6 text-center">
            <div className="max-w-md rounded border border-white/15 bg-white/5 p-5 text-sm leading-relaxed text-white/75">
              <Box className="mx-auto mb-3 size-6 text-glow" />{error}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-start justify-between gap-2">
          <div className="rounded border border-white/10 bg-black/45 px-2.5 py-1.5 font-mono text-[10px] tracking-wide text-white/65 backdrop-blur-sm">
            <Sun className="mr-1.5 inline size-3.5 text-amber-200" />SOLAR SYSTEM · OFFLINE MODEL
          </div>
          <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
            <button type="button" className={CONTROL} aria-label="Güneş sistemi yakınlaştır" title="Yakınlaştır" onClick={() => sceneRef.current?.zoom(0.82)}><Plus className="size-4" /></button>
            <button type="button" className={CONTROL} aria-label="Güneş sistemi uzaklaştır" title="Uzaklaştır" onClick={() => sceneRef.current?.zoom(1.22)}><Minus className="size-4" /></button>
            <button type="button" className={CONTROL} aria-label={playing ? "Simülasyonu durdur" : "Simülasyonu başlat"} title={playing ? "Durdur" : "Oynat"} aria-pressed={playing} onClick={() => setPlaying((value) => !value)}>
              {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
            </button>
            <button type="button" className={CONTROL} aria-label={gridVisible ? "Yörünge ızgarasını gizle" : "Yörünge ızgarasını göster"} title="Yörünge ızgarası" aria-pressed={gridVisible} onClick={() => setGridVisible((value) => !value)}><Layers className="size-4" /></button>
            <button type="button" className={CONTROL} aria-label={labelsVisible ? "Etiketleri gizle" : "Etiketleri göster"} title="Cisim etiketleri" aria-pressed={labelsVisible} onClick={() => setLabelsVisible((value) => !value)}><span className="font-mono text-xs">Aa</span></button>
            <button type="button" className={CONTROL} aria-label="Güneş sistemi kamerasını sıfırla" title="Kamerayı sıfırla" onClick={() => { sceneRef.current?.reset(); setPlaying(false); }}><RotateCcw className="size-4" /></button>
          </div>
        </div>

        <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-wrap items-end justify-between gap-2">
          <div className="max-w-xl rounded bg-black/60 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-white/70">
            Sürükle: döndür · Tekerlek: zoom · Cisme tıkla: bilgi<br />
            Yörünge ve boyutlar görsel olarak sıkıştırılmıştır; gerçek değerler bilgi panelindedir.
          </div>
          <div className="flex items-center gap-2 rounded bg-black/60 px-2 py-1.5 font-mono text-[10px] text-white/65">
            <span>+{elapsedDays.toFixed(1)} gün</span>
            <select aria-label="Simülasyon hızı" className="rounded border border-white/15 bg-[#101a2b] px-1 py-0.5 text-white/80" value={timeScale} onChange={(event) => setTimeScale(Number(event.target.value))}>
              <option value={1}>1 gün/sn</option>
              <option value={5}>5 gün/sn</option>
              <option value={20}>20 gün/sn</option>
              <option value={50}>50 gün/sn</option>
            </select>
          </div>
        </div>
      </div>

      <aside className="flex max-h-96 shrink-0 flex-col overflow-hidden border-t border-white/15 bg-[#0d1624] @lg:max-h-none @lg:w-80 @lg:overflow-visible @lg:border-t-0 @lg:border-l">
        <div className="max-h-56 shrink-0 overflow-y-auto border-b border-white/10 p-3 @lg:max-h-80">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-cond text-sm font-semibold">Güneş Sistemi</h3>
            <span className="font-mono text-[11px] text-white/55" aria-live="polite">{objects.length} / {SOLAR_OBJECTS.length}</span>
          </div>
          <label className="relative mt-2 block">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-soft" />
            <input type="search" className="field w-full bg-white pl-8 text-ink" style={{ paddingLeft: "2rem" }} aria-label="Güneş sisteminde ara" placeholder="Güneş veya gezegen ara" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>

          <section className="mt-3 rounded-[3px] border border-white/10 bg-white/5 p-2.5" aria-label="Seçili gök cismi bilgileri">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-cond text-lg font-semibold">{selected.name}</h4>
                <p className="break-words font-mono text-[11px] text-glow">{selected.englishName} · {SOLAR_KIND_LABEL[selected.kind]}</p>
              </div>
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: selected.accent }} />
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-white/65">{selected.description}</p>
            <div className="mt-3 border-t border-white/10 pt-2">
              <h5 className="text-[11px] font-semibold text-white/80">Atmosfer ve gazlar</h5>
              <p className="mt-1 text-[10px] leading-relaxed text-white/60">{selected.atmosphere}</p>
              <p className="mt-1 text-[10px] leading-relaxed text-white/50"><span className="text-white/70">Bileşenler:</span> {selected.gases}</p>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[10px]">
              <dt className="text-white/45">Yarıçap</dt><dd className="font-mono">{selected.radiusKm}</dd>
              <dt className="text-white/45">Kütle</dt><dd>{selected.mass}</dd>
              <dt className="text-white/45">Güneş’e uzaklık</dt><dd>{selected.distance}</dd>
              <dt className="text-white/45">Yörünge</dt><dd>{selected.orbitalPeriod}</dd>
              <dt className="text-white/45">Dönüş</dt><dd>{selected.rotation}</dd>
              <dt className="text-white/45">Eksen eğikliği</dt><dd>{selected.axialTilt}</dd>
              <dt className="text-white/45">Sıcaklık</dt><dd>{selected.temperature}</dd>
              <dt className="text-white/45">Gravite</dt><dd>{selected.gravity}</dd>
              <dt className="text-white/45">Uydular</dt><dd>{selected.moons}</dd>
            </dl>
            <StructureDiagram object={selected} />
            <p className="mt-2 text-[10px] leading-relaxed text-amber-100/65">{selected.fact}</p>
            <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
              {selected.kind !== "star" && <button type="button" className="rounded border border-white/15 px-2 py-1 text-white/75 hover:bg-white/10" onClick={openGlobe}>Kürede incele</button>}
              <button type="button" className="rounded border border-white/15 px-2 py-1 text-white/75 hover:bg-white/10" onClick={() => sceneRef.current?.focus(selected.id)}>Yörüngede yakından incele</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-white/45">
              <a href={selected.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline hover:text-white">Model notu <ExternalLink className="size-3" /></a>
              <a href={selected.factUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline hover:text-white">NASA verisi <ExternalLink className="size-3" /></a>
            </div>
          </section>
        </div>

        <ul className="h-24 shrink-0 overflow-y-auto p-2 @lg:h-auto @lg:min-h-0 @lg:flex-1" aria-label="Güneş Sistemi cisimleri">
          {objects.map((object) => (
            <li key={object.id}>
              <button type="button" aria-pressed={selectedId === object.id} className={`w-full rounded-[3px] px-2 py-1.5 text-left ${selectedId === object.id ? "bg-petrol text-white" : "hover:bg-white/10"}`} onClick={() => select(object.id)}>
                <span className="flex items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: object.accent }} />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium">{object.name}</span>
                  <span className="text-[10px] text-white/45">{SOLAR_KIND_LABEL[object.kind]}</span>
                </span>
                <span className="mt-0.5 block truncate pl-4 text-[10px] text-white/45">{object.kind === "star" ? "Sistem merkezi" : object.distance}</span>
              </button>
            </li>
          ))}
          {!objects.length && <li className="p-3 text-xs text-white/55">Eşleşen cisim yok. Farklı bir ad deneyin.</li>}
        </ul>

        <div className="flex shrink-0 items-start gap-2 border-t border-white/15 p-3 text-[10px] leading-relaxed text-white/45">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <p>Animasyon efemeris değildir. Dokular Solar System Scope (CC BY 4.0), sayısal referanslar NASA fact sheet’tir. <a className="underline hover:text-white" href={assetUrl("DATA_SOURCES.md")} target="_blank" rel="noreferrer">Kaynaklar</a></p>
        </div>
      </aside>
    </div>
  );
}
