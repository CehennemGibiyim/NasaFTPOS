"use client";
import {
  Box,
  ExternalLink,
  Globe,
  Info,
  Layers,
  MapPin,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sun,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { GalaxySurfaceScene } from "@/lib/galaxySurfaceScene";
import { assetUrl } from "@/lib/paths";
import { SpaceGlobeScene, type SurfacePoint } from "@/lib/spaceGlobeScene";
import { SolarSystem } from "./SolarSystem";
import {
  EARTH_LOCATIONS,
  filterEarthLocations,
  filterGalaxyViews,
  filterSpaceBodies,
  formatLatLon,
  galaxyViewById,
  spaceBodyById,
  type EarthLocation,
  type GalaxyView,
  type SpaceBody,
} from "@/lib/spaceData";

const CONTROL = "grid size-8 place-items-center rounded border border-white/20 bg-white/10 text-white shadow-sm hover:bg-white/20";

export type SpaceMode = "solar" | "planets" | "galaxies";

type SpaceAtlasProps = {
  /** Harita sekmesiyle eşzamanlı kullanılabilmesi için kontrollü mod. */
  mode?: SpaceMode;
  onModeChange?: (mode: SpaceMode) => void;
  /** Arama alanı Harita başlığında tutulduğunda aynı state'i paylaşır. */
  query?: string;
  onQueryChange?: (query: string) => void;
  /** Tek pencerede yinelenen sekme başlıklarını önlemek için. */
  showHeader?: boolean;
};

function GlobeViewer({
  body,
  location,
  spin,
  gridVisible,
  onSurfacePick,
  onReset,
  onError,
  onSpinChange,
  onGridChange,
}: {
  body: SpaceBody;
  location: EarthLocation | null;
  spin: boolean;
  gridVisible: boolean;
  onSurfacePick: (point: SurfacePoint) => void;
  onReset: () => void;
  onError: (message: string) => void;
  onSpinChange: (spin: boolean) => void;
  onGridChange: (visible: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SpaceGlobeScene | null>(null);
  const pickRef = useRef(onSurfacePick);
  const errorRef = useRef(onError);
  const resetRef = useRef(onReset);
  const [error, setError] = useState<string | null>(null);
  pickRef.current = onSurfacePick;
  errorRef.current = onError;
  resetRef.current = onReset;

  useEffect(() => {
    if (!containerRef.current) return;
    try {
      sceneRef.current = new SpaceGlobeScene(containerRef.current, {
        onSurfacePick: (point) => pickRef.current(point),
        onError: (message) => {
          errorRef.current(message);
          setError(message);
        },
      });
    } catch {
      setError("WebGL başlatılamadı. Tarayıcınızda donanım hızlandırmayı etkinleştirin veya gezegen listesini kullanın.");
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setBody(body);
  }, [body]);

  useEffect(() => {
    if (location) sceneRef.current?.flyToLocation(location.lat, location.lon);
  }, [location, body.id]);

  useEffect(() => sceneRef.current?.setSpin(spin), [spin]);
  useEffect(() => sceneRef.current?.setGridVisible(gridVisible), [gridVisible]);

  const reset = () => {
    sceneRef.current?.reset();
    resetRef.current();
  };

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#01030a]">
      <div ref={containerRef} className="absolute inset-0" data-testid="space-globe" />
      {error && (
        <div role="alert" className="absolute inset-0 grid place-items-center bg-[#01030a]/90 p-6 text-center">
          <div className="max-w-md rounded border border-white/15 bg-white/5 p-5 text-sm leading-relaxed text-white/75">
            <Box className="mx-auto mb-3 size-6 text-glow" />{error}
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-start justify-between gap-2">
        <div className="rounded border border-white/10 bg-black/45 px-2.5 py-1.5 font-mono text-[10px] tracking-wide text-white/65 backdrop-blur-sm">
          <Globe className="mr-1.5 inline size-3.5 text-glow" />WEBGL · OFFLINE DOKULAR
        </div>
        <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
          <button type="button" className={CONTROL} aria-label="Küreyi yakınlaştır" title="Yakınlaştır" onClick={() => sceneRef.current?.zoom(0.82)}><Plus className="size-4" /></button>
          <button type="button" className={CONTROL} aria-label="Küreyi uzaklaştır" title="Uzaklaştır" onClick={() => sceneRef.current?.zoom(1.22)}><Minus className="size-4" /></button>
          <button type="button" className={CONTROL} aria-label={spin ? "Dönmeyi durdur" : "Dönmeyi başlat"} title={spin ? "Dönmeyi durdur" : "Dönmeyi başlat"} aria-pressed={spin} onClick={() => onSpinChange(!spin)}>
            {spin ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <button type="button" className={CONTROL} aria-label={gridVisible ? "Enlem boylam ızgarasını gizle" : "Enlem boylam ızgarasını göster"} title="Enlem / boylam ızgarası" aria-pressed={gridVisible} onClick={() => onGridChange(!gridVisible)}><Layers className="size-4" /></button>
          <button type="button" className={CONTROL} aria-label="Küreyi sıfırla" title="Kamerayı sıfırla" onClick={reset}><RotateCcw className="size-4" /></button>
        </div>
      </div>
      <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-wrap items-end justify-between gap-2">
        <div className="rounded bg-black/60 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-white/70">
          Sürükle: döndür · Tekerlek: zoom · Yüzeye tıkla: enlem/boylam
        </div>
        <div className="rounded bg-black/50 px-2 py-1 text-[10px] text-white/55">{body.name} · gerçek yüzey dokusu</div>
      </div>
    </div>
  );
}

function GalaxyViewer({
  view,
  spin,
  onError,
  onReset,
  onSpinChange,
}: {
  view: GalaxyView;
  spin: boolean;
  onError: (message: string) => void;
  onReset: () => void;
  onSpinChange: (spin: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GalaxySurfaceScene | null>(null);
  const errorRef = useRef(onError);
  const resetRef = useRef(onReset);
  const [error, setError] = useState<string | null>(null);
  errorRef.current = onError;
  resetRef.current = onReset;

  useEffect(() => {
    if (!containerRef.current) return;
    try {
      sceneRef.current = new GalaxySurfaceScene(containerRef.current, {
        onError: (message) => {
          errorRef.current(message);
          setError(message);
        },
      });
    } catch {
      setError("WebGL başlatılamadı. Galaksi listesini ve görüntü kredi bilgilerini kullanabilirsiniz.");
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => sceneRef.current?.setView(view), [view]);
  useEffect(() => sceneRef.current?.setSpin(spin), [spin]);

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#01030a]">
      <div ref={containerRef} className="absolute inset-0" data-testid="galaxy-surface" />
      {error && <div role="alert" className="absolute inset-0 grid place-items-center bg-[#01030a]/90 p-6 text-center text-sm text-white/75">{error}</div>}
      <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-start justify-between gap-2">
        <div className="rounded border border-white/10 bg-black/45 px-2.5 py-1.5 font-mono text-[10px] tracking-wide text-white/65 backdrop-blur-sm">
          <Orbit className="mr-1.5 inline size-3.5 text-glow" />GALAKSİ YÜZEY İNCELEME
        </div>
        <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
          <button type="button" className={CONTROL} aria-label="Galaksi görselini yakınlaştır" title="Yakınlaştır" onClick={() => sceneRef.current?.zoom(0.82)}><Plus className="size-4" /></button>
          <button type="button" className={CONTROL} aria-label="Galaksi görselini uzaklaştır" title="Uzaklaştır" onClick={() => sceneRef.current?.zoom(1.22)}><Minus className="size-4" /></button>
          <button type="button" className={CONTROL} aria-label={spin ? "Dönmeyi durdur" : "Galaksi görünümünü döndür"} title={spin ? "Dönmeyi durdur" : "Galaksi görünümünü döndür"} aria-pressed={spin} onClick={() => onSpinChange(!spin)}>{spin ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
          <button type="button" className={CONTROL} aria-label="Galaksi görünümünü sıfırla" title="Kamerayı sıfırla" onClick={() => { sceneRef.current?.reset(); resetRef.current(); }}><RotateCcw className="size-4" /></button>
        </div>
      </div>
      <div className="pointer-events-none absolute right-3 bottom-3 left-3 rounded bg-black/60 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-white/70">
        Sürükle: orbit · Sağ tık/sürükle: kaydır · Tekerlek: zoom
      </div>
    </div>
  );
}

export function SpaceAtlas({
  mode: controlledMode,
  onModeChange,
  query: controlledQuery,
  onQueryChange,
  showHeader = true,
}: SpaceAtlasProps = {}) {
  const [internalMode, setInternalMode] = useState<SpaceMode>("solar");
  const [internalQuery, setInternalQuery] = useState("");
  const mode = controlledMode ?? internalMode;
  const query = controlledQuery ?? internalQuery;
  const [bodyId, setBodyId] = useState("earth");
  const [galaxyId, setGalaxyId] = useState<"milkyway" | "andromeda">("milkyway");
  const [locationId, setLocationId] = useState<string | null>(null);
  const [surfacePoint, setSurfacePoint] = useState<SurfacePoint | null>(null);
  const [spin, setSpin] = useState(false);
  const [gridVisible, setGridVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = spaceBodyById(bodyId) ?? spaceBodyById("earth")!;
  const galaxy = galaxyViewById(galaxyId)!;
  const location = EARTH_LOCATIONS.find((item) => item.id === locationId) ?? null;
  const bodies = useMemo(() => filterSpaceBodies(query), [query]);
  const locations = useMemo(() => mode === "planets" && bodyId === "earth" ? filterEarthLocations(query) : [], [query, mode, bodyId]);
  const galaxies = useMemo(() => filterGalaxyViews(query), [query]);

  const updateQuery = (value: string) => {
    if (controlledQuery === undefined) setInternalQuery(value);
    onQueryChange?.(value);
  };
  const selectBody = (id: string) => {
    setBodyId(id);
    setLocationId(null);
    setSurfacePoint(null);
    updateQuery("");
    setSpin(false);
    setError(null);
  };
  const selectLocation = (id: string) => {
    setBodyId("earth");
    setLocationId(id);
    setSurfacePoint(null);
    updateQuery("");
    setSpin(false);
    setError(null);
  };
  const selectGalaxy = (id: "milkyway" | "andromeda") => {
    setGalaxyId(id);
    updateQuery("");
    setSpin(false);
    setError(null);
  };
  const changeMode = (next: SpaceMode) => {
    if (controlledMode === undefined) setInternalMode(next);
    onModeChange?.(next);
    updateQuery("");
    setSpin(false);
    setError(null);
  };
  const surfacePick = (point: SurfacePoint) => {
    setSurfacePoint(point);
    setLocationId(null);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#050914] text-white">
      {showHeader && (
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/15 bg-[#101a2b] p-2">
        <div role="tablist" aria-label="Uzay atlası görünümü" className="flex min-w-0 flex-wrap gap-1 rounded-[3px] bg-black/25 p-1">
          <button type="button" role="tab" aria-selected={mode === "solar"} className={`flex items-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium ${mode === "solar" ? "bg-petrol text-white" : "text-white/65 hover:bg-white/10"}`} onClick={() => changeMode("solar")}><Sun className="size-4" />Güneş Sistemi</button>
          <button type="button" role="tab" aria-selected={mode === "planets"} className={`flex items-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium ${mode === "planets" ? "bg-petrol text-white" : "text-white/65 hover:bg-white/10"}`} onClick={() => changeMode("planets")}><Globe className="size-4" />Gezegen Küreleri</button>
          <button type="button" role="tab" aria-selected={mode === "galaxies"} className={`flex items-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium ${mode === "galaxies" ? "bg-petrol text-white" : "text-white/65 hover:bg-white/10"}`} onClick={() => changeMode("galaxies")}><Orbit className="size-4" />Galaksi Yüzeyi</button>
        </div>
        {mode !== "solar" && (
          <label className="relative min-w-44 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-soft" />
            <input type="search" className="field w-full bg-white pl-8 text-ink" style={{ paddingLeft: "2rem" }} aria-label="Uzay atlasında ara" placeholder={mode === "planets" ? "Gezegen veya şehir ara" : "Galaksi ara"} value={query} onChange={(event) => updateQuery(event.target.value)} />
          </label>
        )}
      </header>
      )}

      {mode === "solar" && (
        <SolarSystem onOpenGlobe={(id) => {
          setBodyId(id);
          setLocationId(null);
          setSurfacePoint(null);
          changeMode("planets");
        }} />
      )}
      <div className={`min-h-0 min-w-0 flex-1 flex-col @lg:flex-row ${mode === "solar" ? "hidden" : "flex"}`}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {mode === "planets" ? (
            <GlobeViewer body={body} location={location} spin={spin} gridVisible={gridVisible} onSurfacePick={surfacePick} onReset={() => { setLocationId(null); setSurfacePoint(null); setSpin(false); }} onError={setError} onSpinChange={setSpin} onGridChange={setGridVisible} />
          ) : mode === "galaxies" ? (
            <GalaxyViewer view={galaxy} spin={spin} onError={setError} onReset={() => setSpin(false)} onSpinChange={setSpin} />
          ) : null}
        </div>

        <aside className="flex max-h-72 shrink-0 flex-col overflow-hidden border-t border-white/15 bg-[#0d1624] @lg:max-h-none @lg:w-72 @lg:overflow-visible @lg:border-t-0 @lg:border-l">
          <div className="max-h-36 shrink-0 overflow-y-auto border-b border-white/10 p-3 @lg:max-h-64">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-cond text-sm font-semibold">{mode === "planets" ? "Gök cisimleri" : "Galaksi görüntüleri"}</h3>
              <span className="font-mono text-[11px] text-white/55" aria-live="polite">{mode === "planets" ? bodies.length + locations.length : galaxies.length}</span>
            </div>
            {mode === "planets" ? (
              <section className="mt-3 rounded-[3px] border border-white/10 bg-white/5 p-2.5" aria-label="Seçili gök cismi bilgileri">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-cond text-base font-semibold">{location?.name ?? body.name}</h4>
                    <p className="break-words font-mono text-[11px] text-glow">{location ? location.country : body.englishName}</p>
                  </div>
                  {(location || surfacePoint) && <button type="button" className="shrink-0 text-xs text-white/60 underline hover:text-white" onClick={() => { setLocationId(null); setSurfacePoint(null); }}>Temizle</button>}
                </div>
                {location ? (
                  <><p className="mt-2 text-[11px] text-white/70">Enlem / boylam</p><p className="font-mono text-[11px] text-white">{formatLatLon(location.lat, location.lon)}</p><p className="mt-2 text-[11px] leading-relaxed text-white/60">Kamera seçilen konuma uçtu. Yüzeye tıklayarak başka bir nokta da seçebilirsiniz.</p></>
                ) : surfacePoint ? (
                  <><p className="mt-2 text-[11px] text-white/70">Yüzey noktası</p><p className="font-mono text-[11px] text-white">{formatLatLon(surfacePoint.lat, surfacePoint.lon)}</p></>
                ) : (
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px]">
                    <dt className="text-white/45">Yarıçap</dt><dd className="font-mono">{body.radiusKm}</dd>
                    <dt className="text-white/45">Gün</dt><dd>{body.day}</dd>
                    <dt className="text-white/45">Yıl</dt><dd>{body.year}</dd>
                    <dt className="text-white/45">Uydu</dt><dd>{body.moons}</dd>
                    <dt className="text-white/45">Mesafe</dt><dd>{body.distance}</dd>
                  </dl>
                )}
                <p className="mt-2 text-[11px] leading-relaxed text-white/65">{location ? "Seçili şehir, offline küçük bir gazeteci listesindendir; tam şehir veritabanı değildir." : body.description}</p>
              </section>
            ) : (
              <section className="mt-3 rounded-[3px] border border-white/10 bg-white/5 p-2.5" aria-label="Seçili galaksi bilgileri">
                <div className="flex items-start justify-between gap-2"><div><h4 className="font-cond text-base font-semibold">{galaxy.name}</h4><p className="break-words font-mono text-[11px] text-glow">{galaxy.englishName}</p></div>{galaxy.artist && <span className="rounded border border-amber-200/20 px-1.5 py-0.5 text-[9px] text-amber-100/70">SANATÇI İZLENİMİ</span>}</div>
                <p className="mt-2 text-[11px] leading-relaxed text-white/65">{galaxy.description}</p>
                <p className="mt-2 text-[11px] text-white/70">{galaxy.fact}</p>
                <p className="mt-2 break-words text-[10px] leading-relaxed text-white/45">{galaxy.credit}<br />{galaxy.license} · <a href={galaxy.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline hover:text-white">Kaynak <ExternalLink className="size-3" /></a></p>
              </section>
            )}
            {error && <p role="alert" className="mt-2 text-[11px] leading-relaxed text-amber-200/80">{error}</p>}
          </div>

          <ul className="h-20 shrink-0 overflow-y-auto p-2 @lg:h-auto @lg:min-h-0 @lg:flex-1" aria-label={mode === "planets" ? "Gök cismi ve şehir listesi" : "Galaksi listesi"}>
            {mode === "planets" ? (
              <>
                {bodies.map((item) => <li key={item.id}><button type="button" aria-pressed={!location && body.id === item.id} className={`w-full rounded-[3px] px-2 py-1.5 text-left ${!location && body.id === item.id ? "bg-petrol text-white" : "hover:bg-white/10"}`} onClick={() => selectBody(item.id)}><span className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ background: item.accent }} /><span className="min-w-0 flex-1 truncate text-xs font-medium">{item.name}</span><span className="text-[10px] text-white/45">{item.kind === "moon" ? "Uydu" : "Gezegen"}</span></span></button></li>)}
                {locations.length > 0 && <li className="px-2 pt-2 text-[10px] font-semibold uppercase tracking-wide text-white/40">Dünya · şehirler</li>}
                {locations.map((item) => <li key={item.id}><button type="button" aria-pressed={locationId === item.id} className={`flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left ${locationId === item.id ? "bg-petrol text-white" : "hover:bg-white/10"}`} onClick={() => selectLocation(item.id)}><MapPin className="size-3.5 shrink-0 text-glow" /><span className="min-w-0 flex-1 truncate text-xs">{item.name}</span><span className="truncate text-[10px] text-white/45">{item.country}</span></button></li>)}
              </>
            ) : galaxies.map((item) => <li key={item.id}><button type="button" aria-pressed={galaxyId === item.id} className={`w-full rounded-[3px] px-2 py-1.5 text-left ${galaxyId === item.id ? "bg-petrol text-white" : "hover:bg-white/10"}`} onClick={() => selectGalaxy(item.id)}><span className="block truncate text-xs font-medium">{item.name}</span><span className="mt-0.5 block truncate text-[10px] text-white/45">{item.artist ? "Sanatçı izlenimi" : "Gerçek gözlem görüntüsü"} · {item.license}</span></button></li>)}
            {((mode === "planets" && !bodies.length && !locations.length) || (mode === "galaxies" && !galaxies.length)) && <li className="p-3 text-xs text-white/55">Eşleşen kayıt yok. Farklı bir ad deneyin.</li>}
          </ul>

          <div className="flex shrink-0 items-start gap-2 border-t border-white/15 p-3 text-[10px] leading-relaxed text-white/45">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <p>Dokular offline paketlenir. Gezegen verileri eğitim amaçlı yaklaşıktır; efemeris değildir. <a className="underline hover:text-white" href={assetUrl("DATA_SOURCES.md")} target="_blank" rel="noreferrer">Veri, görsel ve lisans notları</a></p>
          </div>
        </aside>
      </div>
    </div>
  );
}
