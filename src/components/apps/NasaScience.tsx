"use client";
import {
  Archive,
  Building2,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  Film,
  FlaskConical,
  Globe,
  Image as ImageIcon,
  Orbit,
  RefreshCw,
  Search,
  Satellite,
  Telescope,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { NasaMediaGallery } from "./NasaMedia";
import { allNasaMedia, downloadBlob, filterNasaMedia } from "@/lib/nasaMedia";
import { createNasaLiveExport, type NasaLiveExportFormat } from "@/lib/nasaLiveExport";
import { filterAndSortNasaLiveDatasets, getNasaLiveThemes, type NasaLiveSort } from "@/lib/nasaLiveResults";
import { loadNasaScienceSessionState, saveNasaScienceSessionState } from "@/lib/nasaScienceState";
import {
  filterNasaCenters,
  filterNasaMissions,
  findNasaCenter,
  findNasaSource,
  NASA_CATALOG,
  NASA_CENTERS,
  NASA_MISSIONS,
  NASA_OPEN_DATA_TIMEOUT_MS,
  NasaOpenDataTimeoutError,
  queryNasaOpenData,
  searchNasaOffline,
} from "@/lib/nasaCatalog";
import {
  NASA_CENTER_KIND_LABEL,
  NASA_CATALOG_META,
  NASA_DOMAINS,
  NASA_DOMAIN_LABEL,
  NASA_STATUS_LABEL,
  type NasaCenter,
  type NasaDomain,
  type NasaLiveDataset,
  type NasaMission,
  type NasaStatus,
} from "@/lib/nasaTypes";

type View = "missions" | "centers" | "media" | "live";
const VIEW_IDS: View[] = ["missions", "centers", "media", "live"];
const nasaTabId = (prefix: string, id: View) => `${prefix}-tab-${id}`;
const nasaPanelId = (prefix: string, id: View) => `${prefix}-panel-${id}`;
type DomainFilter = NasaDomain | "all";
type StatusFilter = NasaStatus | "all";
type LivePhase = "idle" | "loading" | "success" | "error" | "cancelled";
type LiveState = {
  phase: LivePhase;
  query: string;
  count: number;
  datasets: NasaLiveDataset[];
  message: string;
};
type OfflineFallback = { query: string; missions: NasaMission[]; centers: NasaCenter[] } | null;

const IDLE_LIVE: LiveState = { phase: "idle", query: "", count: 0, datasets: [], message: "" };
const cancelLiveState = (current: LiveState): LiveState =>
  current.phase === "loading"
    ? { ...current, phase: "cancelled", count: 0, datasets: [], message: "Sorgu iptal edildi." }
    : current;
const isLiveNetworkOrTimeoutError = (error: unknown) =>
  error instanceof Error && (
    error.name === "AbortError" ||
    error.name === "TimeoutError" ||
    /failed to fetch|networkerror|timeout|abort|zaman aşımı|ulaşılamadı/i.test(error.message)
  );
const domainColor = (domain: NasaDomain) => NASA_DOMAINS.find((item) => item.id === domain)?.color ?? "#8cc8ff";

function DomainBadges({ domains }: { domains: NasaDomain[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {domains.map((domain) => (
        <span
          key={domain}
          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-white/70"
        >
          <span className="size-1.5 rounded-full" style={{ backgroundColor: domainColor(domain) }} />
          {NASA_DOMAIN_LABEL[domain]}
        </span>
      ))}
    </span>
  );
}

function StatusBadge({ status }: { status: NasaStatus }) {
  const tone =
    status === "active"
      ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-200"
      : status === "planned"
        ? "border-sky-300/25 bg-sky-300/10 text-sky-200"
        : status === "unknown"
          ? "border-amber-300/25 bg-amber-300/10 text-amber-200"
          : "border-white/15 bg-white/5 text-white/60";
  return <span className={`rounded-full border px-2 py-0.5 text-[10px] ${tone}`}>{NASA_STATUS_LABEL[status]}</span>;
}

function SourceLinks({ ids }: { ids: string[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {ids.map((id) => {
        const source = findNasaSource(id);
        if (!source) return null;
        return (
          <a
            key={id}
            href={source.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-sky-300 underline decoration-sky-300/40 underline-offset-2 hover:text-sky-200"
            title={source.name}
          >
            {source.name} <ExternalLink className="size-3" />
          </a>
        );
      })}
    </div>
  );
}

function EmptyState({ title, children, onReset }: { title: string; children: string; onReset: () => void }) {
  return (
    <div className="grid min-h-40 place-items-center p-6 text-center">
      <div>
        <Search className="mx-auto size-6 text-white/30" />
        <h3 className="mt-3 font-cond text-base font-semibold text-white">{title}</h3>
        <p className="mt-1 text-xs text-white/50">{children}</p>
        <button type="button" className="btn mt-3 border-white/15 bg-white/10 text-white" onClick={onReset}>
          Filtreleri temizle
        </button>
      </div>
    </div>
  );
}

function MissionDetail({
  mission,
  onOpenCenter,
  onOpenMedia,
}: {
  mission: NasaMission;
  onOpenCenter: (id: string) => void;
  onOpenMedia: (id: string) => void;
}) {
  const centers = mission.centerIds.map(findNasaCenter).filter((center): center is NasaCenter => !!center);
  return (
    <div className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] tracking-[0.16em] text-sky-300/80">GÖREV KAYDI</p>
          <h3 className="mt-1 font-cond text-xl leading-tight font-semibold text-white">{mission.name}</h3>
        </div>
        <Orbit className="size-5 shrink-0 text-sky-300/60" />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <DomainBadges domains={mission.domains} />
        <StatusBadge status={mission.status} />
      </div>
      <p className="mt-3 text-sm leading-relaxed text-white/70">{mission.summary}</p>
      <dl className="mt-4 grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-2 text-xs">
        <dt className="text-white/40">Dönem</dt>
        <dd className="text-white/80">{mission.period}</dd>
        <dt className="text-white/40">Ajans</dt>
        <dd className="text-white/80">{mission.agency}</dd>
        {mission.partner && (
          <>
            <dt className="text-white/40">Ortak</dt>
            <dd className="text-white/80">{mission.partner}</dd>
          </>
        )}
        {mission.destination && (
          <>
            <dt className="text-white/40">Hedef</dt>
            <dd className="text-white/80">{mission.destination}</dd>
          </>
        )}
        {mission.platform && (
          <>
            <dt className="text-white/40">Platform</dt>
            <dd className="text-white/80">{mission.platform}</dd>
          </>
        )}
      </dl>
      {!!mission.instruments?.length && (
        <div className="mt-4">
          <h4 className="text-[11px] font-semibold tracking-wide text-white/45 uppercase">Enstrümanlar</h4>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {mission.instruments.map((instrument) => (
              <span key={instrument} className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/65">
                {instrument}
              </span>
            ))}
          </div>
        </div>
      )}
      {!!mission.objectives?.length && (
        <div className="mt-4">
          <h4 className="text-[11px] font-semibold tracking-wide text-white/45 uppercase">Amaçlar</h4>
          <ul className="mt-1 list-disc pl-4 text-xs text-white/65">
            {mission.objectives.map((objective) => <li key={objective}>{objective}</li>)}
          </ul>
        </div>
      )}
      {!!mission.media?.length && (
        <div className="mt-5 border-t border-white/10 pt-3">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-white/45 uppercase">
            <ImageIcon className="size-3.5" /> Yerel medya
          </h4>
          <div className="mt-2 grid gap-1">
            {mission.media.map((media) => (
              <button
                type="button"
                key={media.id}
                onClick={() => onOpenMedia(media.id)}
                className="flex items-center gap-2 rounded border border-white/10 bg-white/5 px-2 py-1.5 text-left text-xs text-white/75 hover:border-sky-300/30 hover:bg-sky-300/10 hover:text-white"
              >
                {media.kind === "video" ? <Film className="size-3.5 shrink-0 text-sky-300/70" /> : <ImageIcon className="size-3.5 shrink-0 text-sky-300/70" />}
                <span className="min-w-0 flex-1 truncate">{media.title}</span>
                <ChevronRight className="size-3.5 shrink-0 text-white/35" />
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-5 border-t border-white/10 pt-3">
        <h4 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-white/45 uppercase">
          <Database className="size-3.5" /> Veri ve operasyon merkezleri
        </h4>
        <div className="mt-2 grid gap-1">
          {centers.map((center) => (
            <button
              type="button"
              key={center.id}
              onClick={() => onOpenCenter(center.id)}
              className="flex items-center gap-2 rounded border border-white/10 bg-white/5 px-2 py-1.5 text-left text-xs text-white/75 hover:border-sky-300/30 hover:bg-sky-300/10 hover:text-white"
            >
              <Building2 className="size-3.5 shrink-0 text-sky-300/70" />
              <span className="min-w-0 flex-1 truncate">{center.acronym} · {center.name}</span>
              <ChevronRight className="size-3.5 shrink-0 text-white/35" />
            </button>
          ))}
        </div>
      </div>
      {mission.statusNote && (
        <p className="mt-4 rounded border border-amber-300/20 bg-amber-300/5 p-2 text-[11px] leading-relaxed text-amber-100/75">
          {mission.statusNote}
        </p>
      )}
      <div className="mt-4 space-y-3">
        <a
          href={mission.url}
          target="_blank"
          rel="noreferrer"
          className="btn w-full border-sky-300/25 bg-sky-300/10 text-sky-100 hover:bg-sky-300/20"
        >
          Resmî görev sayfası <ExternalLink className="size-3.5" />
        </a>
        <SourceLinks ids={mission.sourceIds} />
      </div>
    </div>
  );
}

function CenterDetail({ center, onOpenMission }: { center: NasaCenter; onOpenMission: (id: string) => void }) {
  const related = NASA_MISSIONS.filter((mission) => mission.centerIds.includes(center.id)).slice(0, 8);
  return (
    <div className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] tracking-[0.16em] text-emerald-300/80">VERİ / OPERASYON KAYDI</p>
          <h3 className="mt-1 font-cond text-xl leading-tight font-semibold text-white">{center.acronym}</h3>
          <p className="mt-1 text-xs text-white/55">{center.name}</p>
        </div>
        <Archive className="size-5 shrink-0 text-emerald-300/60" />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <DomainBadges domains={center.domains} />
        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-white/60">
          {NASA_CENTER_KIND_LABEL[center.kind]}
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-white/70">{center.description}</p>
      <dl className="mt-4 grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-2 text-xs">
        <dt className="text-white/40">İşleten</dt>
        <dd className="text-white/80">{center.operator}</dd>
        <dt className="text-white/40">Konum</dt>
        <dd className="text-white/80">{center.location}</dd>
      </dl>
      <div className="mt-4">
        <h4 className="text-[11px] font-semibold tracking-wide text-white/45 uppercase">Veri türleri</h4>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {center.dataTypes.map((type) => (
            <span key={type} className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-white/65">
              {type}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-5 border-t border-white/10 pt-3">
        <h4 className="text-[11px] font-semibold tracking-wide text-white/45 uppercase">Bağlı görev örnekleri</h4>
        <div className="mt-2 grid gap-1">
          {related.length ? (
            related.map((mission) => (
              <button
                type="button"
                key={mission.id}
                onClick={() => onOpenMission(mission.id)}
                className="flex items-center gap-2 rounded border border-white/10 bg-white/5 px-2 py-1.5 text-left text-xs text-white/75 hover:border-emerald-300/30 hover:bg-emerald-300/10 hover:text-white"
              >
                <Satellite className="size-3.5 shrink-0 text-emerald-300/70" />
                <span className="min-w-0 flex-1 truncate">{mission.name}</span>
                <ChevronRight className="size-3.5 shrink-0 text-white/35" />
              </button>
            ))
          ) : (
            <p className="text-xs text-white/40">Bu snapshot’ta bağlı görev kaydı yok.</p>
          )}
        </div>
      </div>
      <div className="mt-4 space-y-3">
        <a
          href={center.url}
          target="_blank"
          rel="noreferrer"
          className="btn w-full border-emerald-300/25 bg-emerald-300/10 text-emerald-100 hover:bg-emerald-300/20"
        >
          Resmi merkez sayfası <ExternalLink className="size-3.5" />
        </a>
        <SourceLinks ids={center.sourceIds} />
      </div>
    </div>
  );
}

function LiveDatasetCard({ dataset }: { dataset: NasaLiveDataset }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const modified = dataset.modified ? new Date(dataset.modified) : null;
  const dateLabel = modified && !Number.isNaN(modified.getTime()) ? modified.toLocaleDateString("tr-TR") : dataset.modified;
  const visibleResources = expanded ? dataset.resources : dataset.resources.slice(0, 3);
  return (
    <article className="rounded-[4px] border border-white/10 bg-white/[0.035] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="font-cond text-base font-semibold text-white">{dataset.title}</h4>
          <p className="mt-0.5 truncate font-mono text-[10px] text-white/40">{dataset.name}</p>
        </div>
        <Database className="size-4 shrink-0 text-sky-300/60" />
      </div>
      <div id={detailsId}>
        <p className={`mt-2 text-xs leading-relaxed text-white/60 ${expanded ? "" : "line-clamp-3"}`}>{dataset.description}</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-white/45">
          <span>{dataset.maintainer}</span>
          {dateLabel && <span>Güncelleme: {dateLabel}</span>}
        </div>
        {!!dataset.themes.length && (
          <div className="mt-2 flex flex-wrap gap-1">
            {dataset.themes.map((theme) => <span key={theme} className="rounded-full bg-sky-300/10 px-2 py-0.5 text-[10px] text-sky-200">{theme}</span>)}
          </div>
        )}
        {expanded && (
          <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 border-t border-white/10 pt-3 text-[11px]">
            <dt className="text-white/35">Dataset ID</dt><dd className="break-all font-mono text-white/55">{dataset.id}</dd>
            <dt className="text-white/35">Kayıt adı</dt><dd className="break-all font-mono text-white/55">{dataset.name}</dd>
            <dt className="text-white/35">Sağlayıcı</dt><dd className="text-white/65">{dataset.maintainer}</dd>
            <dt className="text-white/35">Son değişiklik</dt><dd className="text-white/65">{dataset.modified || "Bilinmiyor"}</dd>
            <dt className="text-white/35">Temalar</dt><dd className="text-white/65">{dataset.themes.join(", ") || "Belirtilmemiş"}</dd>
            <dt className="text-white/35">Kaynak sayısı</dt><dd className="text-white/65">{dataset.resources.length}</dd>
            <dt className="text-white/35">Dataset URL</dt><dd className="break-all"><a href={dataset.url} target="_blank" rel="noreferrer" className="text-sky-300 underline underline-offset-2">{dataset.url}</a></dd>
          </dl>
        )}
        {expanded && dataset.resources.length > 0 && (
          <h5 className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-white/40">Tüm kaynaklar · {dataset.resources.length}</h5>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a href={dataset.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-sky-300 underline underline-offset-2 hover:text-sky-200">
            Dataset sayfası <ExternalLink className="size-3" />
          </a>
          {visibleResources.map((resource, index) => {
            const key = `${resource.url}-${resource.name}-${index}`;
            return /^https?:\/\//i.test(resource.url) ? (
              <a key={key} href={resource.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-white/55 underline underline-offset-2 hover:text-white">
                {resource.name} · {resource.format} <ExternalLink className="size-3" />
              </a>
            ) : (
              <span key={key} className="break-all text-[11px] text-white/45">{resource.name} · {resource.format} · {resource.url}</span>
            );
          })}
        </div>
        {expanded && dataset.resources.length === 0 && (
          <p className="mt-3 text-[11px] text-white/40">Bu dataset için kaynak listelenmemiş.</p>
        )}
      </div>
      <button
        type="button"
        className="btn mt-3 border-white/15 bg-white/5 text-white/70 hover:bg-white/10"
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={() => setExpanded((value) => !value)}
      >
        {expanded ? "Detayları gizle" : "Detayları göster"}
      </button>
    </article>
  );
}

export function NasaScience() {
  const viewId = useId();
  const [initialSession] = useState(loadNasaScienceSessionState);
  const [view, setView] = useState<View>(initialSession.view);
  const [query, setQuery] = useState(initialSession.query);
  const [domain, setDomain] = useState<DomainFilter>(initialSession.domain);
  const [status, setStatus] = useState<StatusFilter>(initialSession.status);
  const [mediaQuery, setMediaQuery] = useState(initialSession.mediaQuery);
  const [mediaMissionId, setMediaMissionId] = useState(initialSession.mediaMissionId);
  const [mediaOpenId, setMediaOpenId] = useState<string | null>(null);
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(NASA_MISSIONS[0]?.id ?? null);
  const [selectedCenterId, setSelectedCenterId] = useState<string | null>(NASA_CENTERS[0]?.id ?? null);
  const [liveQuery, setLiveQuery] = useState(initialSession.liveQuery);
  const [live, setLive] = useState<LiveState>(IDLE_LIVE);
  const [fallback, setFallback] = useState<OfflineFallback>(null);
  const [liveResultQuery, setLiveResultQuery] = useState("");
  const [liveTheme, setLiveTheme] = useState("all");
  const [liveSort, setLiveSort] = useState<NasaLiveSort>("default");
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    saveNasaScienceSessionState({
      view,
      query,
      domain,
      status,
      mediaQuery,
      mediaMissionId,
      liveQuery,
    });
  }, [view, query, domain, status, mediaQuery, mediaMissionId, liveQuery]);

  const invalidateLive = useCallback(() => {
    requestRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  useEffect(() => {
    // pagehide covers navigation and bfcache; merely hiding the tab must not cancel.
    const handlePageHide = () => {
      invalidateLive();
      setLive(cancelLiveState);
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      invalidateLive();
    };
  }, [invalidateLive]);

  const missions = useMemo(() => filterNasaMissions({ query, domain, status }), [query, domain, status]);
  const centers = useMemo(() => filterNasaCenters({ query, domain }), [query, domain]);
  const mediaItems = useMemo(() => allNasaMedia(NASA_MISSIONS), []);
  const mediaMissions = useMemo(() => NASA_MISSIONS.filter((mission) => !!mission.media?.length), []);
  const filteredMedia = useMemo(
    () => filterNasaMedia(mediaItems, { query: mediaQuery, missionId: mediaMissionId }),
    [mediaItems, mediaQuery, mediaMissionId],
  );
  const liveThemes = useMemo(() => getNasaLiveThemes(live.datasets), [live.datasets]);
  const visibleLiveDatasets = useMemo(
    () => filterAndSortNasaLiveDatasets(live.datasets, {
      query: liveResultQuery,
      theme: liveTheme,
      sort: liveSort,
    }),
    [live.datasets, liveResultQuery, liveTheme, liveSort],
  );
  const selectedMission = missions.find((mission) => mission.id === selectedMissionId) ?? missions[0];
  const selectedCenter = centers.find((center) => center.id === selectedCenterId) ?? centers[0];

  useEffect(() => {
    if (mediaOpenId && !filteredMedia.some((item) => item.media.id === mediaOpenId)) setMediaOpenId(null);
  }, [filteredMedia, mediaOpenId]);

  const resetFilters = () => {
    setQuery("");
    setDomain("all");
    setStatus("all");
  };
  const resetMediaFilters = () => {
    setMediaQuery("");
    setMediaMissionId("all");
    setMediaOpenId(null);
  };
  const openCenter = (id: string) => {
    setSelectedCenterId(id);
    changeView("centers");
    setQuery("");
    setDomain("all");
    setStatus("all");
  };
  const openMission = (id: string) => {
    setSelectedMissionId(id);
    changeView("missions");
    setQuery("");
    setDomain("all");
    setStatus("all");
  };
  const resetLiveResultControls = () => {
    setLiveResultQuery("");
    setLiveTheme("all");
    setLiveSort("default");
  };
  const exportLiveResults = (format: NasaLiveExportFormat) => {
    const file = createNasaLiveExport(visibleLiveDatasets, format);
    downloadBlob(new Blob([file.content], { type: file.mimeType }), file.filename);
  };
  const runLiveQuery = async (rawQuery: string) => {
    const q = rawQuery.trim();
    invalidateLive();
    resetLiveResultControls();
    const request = requestRef.current;
    if (!q) {
      setLive({ ...IDLE_LIVE, phase: "error", message: "Canlı sorgu için en az bir arama terimi girin." });
      setFallback(null);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLive({ phase: "loading", query: q, count: 0, datasets: [], message: "" });
    setFallback(null);
    try {
      const result = await queryNasaOpenData(q, controller.signal, { timeoutMs: NASA_OPEN_DATA_TIMEOUT_MS });
      if (request !== requestRef.current) return;
      if (abortRef.current === controller) abortRef.current = null;
      setLive({ phase: "success", query: q, count: result.count, datasets: result.datasets, message: "" });
    } catch (error) {
      if (request !== requestRef.current) return;
      if (abortRef.current === controller) abortRef.current = null;
      if (controller.signal.aborted) {
        setFallback(null);
        setLive({ phase: "cancelled", query: q, count: 0, datasets: [], message: "Sorgu iptal edildi." });
        return;
      }
      const message =
        error instanceof NasaOpenDataTimeoutError
          ? error.message
          : isLiveNetworkOrTimeoutError(error)
            ? "NASA Open Data’a ulaşılamadı; ağ, zaman aşımı veya CORS kısıtı oluştu."
            : error instanceof Error
              ? error.message
              : "NASA Open Data sorgusu başarısız oldu.";
      const offline = searchNasaOffline(q);
      setFallback({ query: q, ...offline });
      setLive({ phase: "error", query: q, count: 0, datasets: [], message });
    }
  };
  const runLive = (event: FormEvent) => {
    event.preventDefault();
    void runLiveQuery(liveQuery);
  };
  const retryLive = () => {
    const q = live.query.trim();
    if (!q) return;
    setLiveQuery(q);
    void runLiveQuery(q);
  };
  const cancelLive = () => {
    invalidateLive();
    setFallback(null);
    setLive(cancelLiveState);
  };

  const changeView = (next: View) => {
    setView(next);
    if (next !== "media") setMediaOpenId(null);
    if (next !== "live") {
      invalidateLive();
      setLive(cancelLiveState);
    }
  };
  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowLeft") nextIndex = (index + VIEW_IDS.length - 1) % VIEW_IDS.length;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % VIEW_IDS.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = VIEW_IDS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const tabList = event.currentTarget.parentElement;
    const nextView = VIEW_IDS[nextIndex];
    changeView(nextView);
    tabList?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
  };
  const openMedia = (id: string) => {
    setMediaQuery("");
    setMediaMissionId("all");
    setMediaOpenId(id);
    changeView("media");
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#07111d] text-[#e8f0f7]">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-white/10 bg-[#0d1b2b] px-3 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-[4px] bg-sky-300/10 text-sky-300">
            <Telescope className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-cond text-lg leading-none font-semibold tracking-wide text-white">NASA Bilim</h2>
            <p className="mt-1 truncate text-[11px] text-white/45">Görevler · veri merkezleri · açık veri</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-300/5 px-2 py-1 text-[10px] text-emerald-200">
          <span className="size-1.5 rounded-full bg-emerald-300" /> Offline snapshot
        </span>
      </header>

      <nav role="tablist" aria-label="NASA Bilim görünümü" aria-orientation="horizontal" className="flex shrink-0 gap-1 border-b border-white/10 bg-[#0a1624] p-2">
        {([
          ["missions", "Görev kataloğu", Orbit],
          ["centers", "Veri merkezleri", Building2],
          ["media", "Yerel medya", ImageIcon],
          ["live", "Canlı açık veri", Wifi],
        ] as const).map(([id, label, Icon], index) => (
          <button
            key={id}
            id={nasaTabId(viewId, id)}
            type="button"
            role="tab"
            aria-selected={view === id}
            aria-controls={view === id ? nasaPanelId(viewId, id) : undefined}
            tabIndex={view === id ? 0 : -1}
            onClick={() => changeView(id)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
            className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-xs font-medium ${
              view === id ? "bg-sky-300/15 text-sky-200" : "text-white/50 hover:bg-white/5 hover:text-white/80"
            }`}
          >
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
        <span className="ml-auto hidden self-center font-mono text-[10px] text-white/30 sm:inline">{NASA_CATALOG.catalogVersion}</span>
      </nav>

      {view === "missions" && (
        <div id={nasaPanelId(viewId, "missions")} role="tabpanel" aria-labelledby={nasaTabId(viewId, "missions")} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-white/10 bg-[#0b1827] p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-44 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-white/35" />
                <input
                  type="search"
                  className="field nasa-field w-full border-white/15 bg-white/5 pl-8 text-white placeholder:text-white/35"
                  aria-label="Offline NASA görevlerinde ara"
                  placeholder="Görev, enstrüman veya merkez ara"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <select className="field nasa-field border-white/15 bg-[#122338] text-white" aria-label="Bilim alanı filtresi" value={domain} onChange={(event) => setDomain(event.target.value as DomainFilter)}>
                <option value="all">Tüm bilim alanları</option>
                {NASA_DOMAINS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <select className="field nasa-field border-white/15 bg-[#122338] text-white" aria-label="Görev durumu filtresi" value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}>
                <option value="all">Tüm durumlar</option>
                {(Object.keys(NASA_STATUS_LABEL) as NasaStatus[]).map((item) => <option key={item} value={item}>{NASA_STATUS_LABEL[item]}</option>)}
              </select>
              <button type="button" className="btn border-white/15 bg-white/5 text-white/70" onClick={resetFilters}>Temizle</button>
            </div>
            <p className="mt-2 text-[11px] text-white/40" aria-live="polite">
              {missions.length.toLocaleString("tr-TR")} görev gösteriliyor · {NASA_MISSIONS.length.toLocaleString("tr-TR")} kayıtlı araştırma snapshot’ı · Tam liste değildir
            </p>
          </div>
          <div className="flex min-h-0 flex-1 flex-col @lg:flex-row">
            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-2">
              {missions.length ? (
                <ul className="grid gap-2 @2xl:grid-cols-2">
                  {missions.map((mission) => (
                    <li key={mission.id}>
                      <button
                        type="button"
                        aria-pressed={selectedMission?.id === mission.id}
                        onClick={() => setSelectedMissionId(mission.id)}
                        className={`w-full rounded-[4px] border border-l-2 p-2.5 text-left transition-colors ${
                          selectedMission?.id === mission.id ? "border-sky-300/35 bg-sky-300/10" : "border-white/10 border-l-white/15 bg-white/[0.025] hover:bg-white/[0.06]"
                        }`}
                        style={{ borderLeftColor: domainColor(mission.domains[0]) }}
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-white">{mission.name}</span>
                            <span className="mt-0.5 block font-mono text-[10px] text-white/35">{mission.period}</span>
                          </span>
                          <StatusBadge status={mission.status} />
                        </span>
                        <span className="mt-2 line-clamp-2 block text-xs leading-relaxed text-white/50">{mission.summary}</span>
                        <span className="mt-2 block"><DomainBadges domains={mission.domains} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="Görev bulunamadı" onReset={resetFilters}>Arama terimini veya filtreleri değiştirin.</EmptyState>
              )}
            </div>
            <aside className="max-h-80 shrink-0 overflow-y-auto border-t border-white/10 bg-[#0a1625] @lg:max-h-none @lg:w-80 @lg:border-t-0 @lg:border-l">
              {selectedMission ? <MissionDetail mission={selectedMission} onOpenCenter={openCenter} onOpenMedia={openMedia} /> : <EmptyState title="Kayıt seçilmedi" onReset={resetFilters}>Bir görev seçin.</EmptyState>}
            </aside>
          </div>
        </div>
      )}

      {view === "centers" && (
        <div id={nasaPanelId(viewId, "centers")} role="tabpanel" aria-labelledby={nasaTabId(viewId, "centers")} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-white/10 bg-[#0b1827] p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-44 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-white/35" />
                <input
                  type="search"
                  className="field nasa-field w-full border-white/15 bg-white/5 pl-8 text-white placeholder:text-white/35"
                  aria-label="Offline NASA veri merkezlerinde ara"
                  placeholder="Arşiv, DAAC, kurum veya veri türü ara"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <select className="field nasa-field border-white/15 bg-[#122338] text-white" aria-label="Merkez bilim alanı filtresi" value={domain} onChange={(event) => setDomain(event.target.value as DomainFilter)}>
                <option value="all">Tüm bilim alanları</option>
                {NASA_DOMAINS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <button type="button" className="btn border-white/15 bg-white/5 text-white/70" onClick={resetFilters}>Temizle</button>
            </div>
            <p className="mt-2 text-[11px] text-white/40" aria-live="polite">
              {centers.length.toLocaleString("tr-TR")} merkez gösteriliyor · arşiv, operasyon ve keşif portalları ayrı türlerle işaretlenir
            </p>
          </div>
          <div className="flex min-h-0 flex-1 flex-col @lg:flex-row">
            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-2">
              {centers.length ? (
                <ul className="grid gap-2 @2xl:grid-cols-2">
                  {centers.map((center) => (
                    <li key={center.id}>
                      <button
                        type="button"
                        aria-pressed={selectedCenter?.id === center.id}
                        onClick={() => setSelectedCenterId(center.id)}
                        className={`w-full rounded-[4px] border p-2.5 text-left ${
                          selectedCenter?.id === center.id ? "border-emerald-300/35 bg-emerald-300/10" : "border-white/10 bg-white/[0.025] hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-white">{center.acronym} · {center.name}</span>
                            <span className="mt-0.5 block text-[11px] text-white/40">{center.operator}</span>
                          </span>
                          <Archive className="size-4 shrink-0 text-emerald-300/60" />
                        </span>
                        <span className="mt-2 line-clamp-2 block text-xs leading-relaxed text-white/50">{center.description}</span>
                        <span className="mt-2 flex flex-wrap gap-1">
                          <DomainBadges domains={center.domains} />
                          <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-white/50">{NASA_CENTER_KIND_LABEL[center.kind]}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="Merkez bulunamadı" onReset={resetFilters}>Arama terimini veya bilim alanını değiştirin.</EmptyState>
              )}
            </div>
            <aside className="max-h-80 shrink-0 overflow-y-auto border-t border-white/10 bg-[#0a1625] @lg:max-h-none @lg:w-80 @lg:border-t-0 @lg:border-l">
              {selectedCenter ? <CenterDetail center={selectedCenter} onOpenMission={openMission} /> : <EmptyState title="Kayıt seçilmedi" onReset={resetFilters}>Bir merkez seçin.</EmptyState>}
            </aside>
          </div>
        </div>
      )}

      {view === "media" && (
        <div id={nasaPanelId(viewId, "media")} role="tabpanel" aria-labelledby={nasaTabId(viewId, "media")} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-white/10 bg-[#0b1827] p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-44 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-white/35" />
                <input
                  type="search"
                  className="field nasa-field w-full border-white/15 bg-white/5 pl-8 text-white placeholder:text-white/35"
                  aria-label="Yerel medyada ara"
                  placeholder="Medya, görev veya kaynak ara"
                  value={mediaQuery}
                  onChange={(event) => { setMediaQuery(event.target.value); setMediaOpenId(null); }}
                />
              </label>
              <select
                className="field nasa-field border-white/15 bg-[#122338] text-white"
                aria-label="Medya görevi filtresi"
                value={mediaMissionId}
                onChange={(event) => { setMediaMissionId(event.target.value); setMediaOpenId(null); }}
              >
                <option value="all">Tüm görevlerin medyası</option>
                {mediaMissions.map((mission) => <option key={mission.id} value={mission.id}>{mission.name}</option>)}
              </select>
              <button type="button" className="btn border-white/15 bg-white/5 text-white/70" onClick={resetMediaFilters}>Temizle</button>
            </div>
            <p className="mt-2 text-[11px] text-white/40" aria-live="polite">
              {filteredMedia.length.toLocaleString("tr-TR")} medya kaydı gösteriliyor · {mediaItems.length.toLocaleString("tr-TR")} yerel kayıt
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="mb-3 flex flex-wrap items-start gap-3 rounded-[4px] border border-emerald-300/20 bg-emerald-300/[0.04] p-3">
              <ImageIcon className="mt-0.5 size-5 shrink-0 text-emerald-300" />
              <div>
                <h3 className="font-cond text-base font-semibold text-white">Yerel medya çalışma alanı</h3>
                <p className="mt-1 max-w-3xl text-xs leading-relaxed text-white/55">
                  Görüntüleri mevcut yerel görüntü laboratuvarında açın; videoyu yerel MP4/WebM kaynaklarıyla oynatın.
                  Dış bağlantılar yalnızca resmî kaynak sayfası veya açıkça işaretli indirme aynası içindir; lisans durumu kayıt bazında gösterilir.
                </p>
              </div>
            </div>
            {filteredMedia.length ? (
              <NasaMediaGallery items={filteredMedia} selectedId={mediaOpenId} onSelectedIdChange={setMediaOpenId} />
            ) : (
              <EmptyState title="Medya bulunamadı" onReset={resetMediaFilters}>Arama terimini veya görev filtresini değiştirin.</EmptyState>
            )}
          </div>
        </div>
      )}

      {view === "live" && (
        <div id={nasaPanelId(viewId, "live")} role="tabpanel" aria-labelledby={nasaTabId(viewId, "live")} className="min-h-0 flex-1 overflow-y-auto p-3">
          <section className="rounded-[4px] border border-sky-300/20 bg-sky-300/[0.055] p-3">
            <div className="flex items-start gap-2">
              <FlaskConical className="mt-0.5 size-5 shrink-0 text-sky-300" />
              <div>
                <h3 className="font-cond text-base font-semibold text-white">Canlı NASA Open Data sorgusu</h3>
                <p className="mt-1 max-w-3xl text-xs leading-relaxed text-white/55">
                  Bu sekme <strong className="font-medium text-white/75">dataset metadata’sı</strong> arar; görevlerin gerçek zamanlı durumunu döndürmez. Varsayılan olarak ağ isteği yapılmaz. Sorgu ancak aşağıdaki butona bastığınızda gönderilir.
                </p>
              </div>
            </div>
            <form className="mt-3 flex flex-wrap gap-2" onSubmit={runLive}>
              <label className="relative min-w-52 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-white/35" />
                <input
                  type="search"
                  className="field nasa-field w-full border-white/15 bg-white/5 pl-8 text-white placeholder:text-white/35"
                  aria-label="Canlı NASA dataset araması"
                  placeholder="Örn. hubble, mars, earth observation"
                  value={liveQuery}
                  onChange={(event) => setLiveQuery(event.target.value)}
                />
              </label>
              <button type="submit" className="btn border-sky-300/30 bg-sky-300/15 text-sky-100 hover:bg-sky-300/25" disabled={live.phase === "loading"}>
                {live.phase === "loading" ? <RefreshCw className="size-4 animate-spin" /> : <Wifi className="size-4" />}
                {live.phase === "loading" ? "Sorgulanıyor" : "Canlı dataset ara"}
              </button>
              {live.phase === "loading" && (
                <button type="button" className="btn border-white/15 bg-white/5 text-white/75 hover:bg-white/10" onClick={cancelLive}>
                  <WifiOff className="size-4" /> Sorguyu iptal et
                </button>
              )}
            </form>
            <p className="mt-2 text-[11px] text-white/35">Kaynak: {NASA_CATALOG_META.liveApiUrl} · 12 kayıt · toplam sorgu için {NASA_OPEN_DATA_TIMEOUT_MS / 1000} sn zaman aşımı</p>
            <p className="mt-1 text-[10px] leading-relaxed text-white/30">Doğrudan erişim başarısız olursa mevcut CORS yedekleri yalnızca bu istek sırasında denenebilir; sorgu metni ilgili hizmetlere iletilebilir. İptal edebilir veya hatalı sorguyu “Tekrar dene” ile yeniden başlatabilirsiniz; otomatik istek yapılmaz.</p>
          </section>

          {live.phase === "idle" && (
            <div className="mt-3 rounded-[4px] border border-white/10 bg-white/[0.025] p-4 text-center">
              <Globe className="mx-auto size-6 text-white/25" />
              <h3 className="mt-2 font-cond text-base font-semibold text-white/75">Offline katalog hazır</h3>
              <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-white/45">
                Görev ve merkez sekmelerinde {NASA_MISSIONS.length} görev ve {NASA_CENTERS.length} merkez kaydı çevrimdışı olarak kullanılabilir. Canlı sorgu denemeden önce bu kayıtları inceleyebilirsiniz.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button type="button" className="btn border-white/15 bg-white/5 text-white/75" onClick={() => changeView("missions")}>Görev kataloğuna git</button>
                <a href={NASA_CATALOG_META.openDataUrl} target="_blank" rel="noreferrer" className="btn border-white/15 bg-white/5 text-white/75">NASA Open Data <ExternalLink className="size-3.5" /></a>
              </div>
            </div>
          )}

          {live.phase === "loading" && (
            <div role="status" className="mt-3 rounded-[4px] border border-white/10 p-4 text-sm text-white/60">
              <RefreshCw className="mr-2 inline size-4 animate-spin text-sky-300" /> NASA Open Data sorgulanıyor. Offline katalog değiştirilmiyor.
            </div>
          )}

          {live.phase === "cancelled" && (
            <div role="status" className="mt-3 rounded-[4px] border border-white/10 bg-white/[0.025] p-3">
              <div className="flex items-start gap-2">
                <WifiOff className="mt-0.5 size-5 shrink-0 text-white/45" />
                <div>
                  <h3 className="font-cond text-base font-semibold text-white/75">Sorgu iptal edildi</h3>
                  <p className="mt-1 text-xs text-white/45">{live.message} Offline katalog değiştirilmedi.</p>
                  {live.query && (
                    <button type="button" className="btn mt-3 border-sky-300/25 bg-sky-300/10 text-sky-100" onClick={retryLive}>
                      <RefreshCw className="size-4" /> Tekrar dene
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {live.phase === "error" && (
            <div role="alert" className="mt-3 rounded-[4px] border border-amber-300/25 bg-amber-300/[0.06] p-3">
              <div className="flex items-start gap-2">
                <WifiOff className="mt-0.5 size-5 shrink-0 text-amber-300" />
                <div>
                  <h3 className="font-cond text-base font-semibold text-amber-100">Canlı sorgu tamamlanamadı</h3>
                  <p className="mt-1 text-xs text-amber-100/70">{live.message} Offline verilere dönüldü; canlı sonuç iddia edilmiyor.</p>
                </div>
              </div>
              {fallback && (
                <div className="mt-3 border-t border-amber-300/15 pt-3">
                  <h4 className="text-xs font-semibold text-amber-100/80">“{fallback.query}” için offline eşleşmeler</h4>
                  {fallback.missions.length || fallback.centers.length ? (
                    <div className="mt-2 grid gap-1 @lg:grid-cols-2">
                      {fallback.missions.slice(0, 4).map((mission) => (
                        <button key={mission.id} type="button" onClick={() => openMission(mission.id)} className="flex items-center gap-2 rounded border border-white/10 bg-white/5 px-2 py-1.5 text-left text-xs text-white/75 hover:bg-white/10">
                          <Orbit className="size-3.5 shrink-0 text-sky-300/70" /><span className="truncate">{mission.name}</span><ChevronRight className="ml-auto size-3.5 text-white/30" />
                        </button>
                      ))}
                      {fallback.centers.slice(0, 4).map((center) => (
                        <button key={center.id} type="button" onClick={() => openCenter(center.id)} className="flex items-center gap-2 rounded border border-white/10 bg-white/5 px-2 py-1.5 text-left text-xs text-white/75 hover:bg-white/10">
                          <Building2 className="size-3.5 shrink-0 text-emerald-300/70" /><span className="truncate">{center.acronym} · {center.name}</span><ChevronRight className="ml-auto size-3.5 text-white/30" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-white/45">Offline katalogda da eşleşme yok. Arama terimini değiştirebilirsiniz.</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {live.query && (
                      <button type="button" className="btn border-sky-300/25 bg-sky-300/10 text-sky-100" onClick={retryLive}>
                        <RefreshCw className="size-4" /> Tekrar dene
                      </button>
                    )}
                    <button type="button" className="btn border-white/15 bg-white/5 text-white/75" onClick={() => { setQuery(fallback.query); setDomain("all"); setStatus("all"); changeView("missions"); }}>Offline görev kataloğunu aç</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {live.phase === "success" && (
            <section className="mt-3" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-cond text-base font-semibold text-white">Canlı sonuçlar · “{live.query}”</h3>
                  <p className="mt-0.5 text-[11px] text-white/40">Toplam {live.count.toLocaleString("tr-TR")} dataset · {visibleLiveDatasets.length} / {live.datasets.length} kayıt gösteriliyor</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/20 bg-emerald-300/5 px-2 py-1 text-[10px] text-emerald-200"><Wifi className="size-3" /> Canlı metadata</span>
              </div>
              {live.datasets.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <label className="relative min-w-52 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-white/35" />
                    <input
                      type="search"
                      className="field nasa-field w-full border-white/15 bg-white/5 pl-8 text-white placeholder:text-white/35"
                      aria-label="Canlı sonuçlarda ara"
                      placeholder="Başlık, açıklama, sağlayıcı veya tema"
                      value={liveResultQuery}
                      onChange={(event) => setLiveResultQuery(event.target.value)}
                    />
                  </label>
                  <select
                    className="field nasa-field border-white/15 bg-[#122338] text-white"
                    aria-label="Canlı sonuç tema filtresi"
                    value={liveTheme}
                    onChange={(event) => setLiveTheme(event.target.value)}
                  >
                    <option value="all">Tüm temalar</option>
                    {liveThemes.map((theme) => <option key={theme} value={theme}>{theme}</option>)}
                  </select>
                  <select
                    className="field nasa-field border-white/15 bg-[#122338] text-white"
                    aria-label="Canlı sonuç sıralaması"
                    value={liveSort}
                    onChange={(event) => setLiveSort(event.target.value as NasaLiveSort)}
                  >
                    <option value="default">API sırası</option>
                    <option value="title">Başlık (A–Z)</option>
                    <option value="maintainer">Sağlayıcı (A–Z)</option>
                    <option value="modified-desc">Değişiklik: yeni → eski</option>
                    <option value="modified-asc">Değişiklik: eski → yeni</option>
                  </select>
                  <button
                    type="button"
                    className="btn border-white/15 bg-white/5 text-white/70 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={!visibleLiveDatasets.length}
                    onClick={() => exportLiveResults("csv")}
                  >
                    <Download className="size-3.5" /> CSV indir
                  </button>
                  <button
                    type="button"
                    className="btn border-white/15 bg-white/5 text-white/70 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={!visibleLiveDatasets.length}
                    onClick={() => exportLiveResults("json")}
                  >
                    <Download className="size-3.5" /> JSON indir
                  </button>
                </div>
              )}
              {live.datasets.length > 0 ? (
                visibleLiveDatasets.length ? (
                  <div className="mt-3 grid gap-2 @2xl:grid-cols-2">{visibleLiveDatasets.map((dataset) => <LiveDatasetCard key={dataset.id} dataset={dataset} />)}</div>
                ) : (
                  <div className="mt-3 rounded border border-white/10 p-4 text-sm text-white/50">
                    <p>Filtrelere uyan canlı dataset bulunamadı.</p>
                    <button type="button" className="btn mt-3 border-white/15 bg-white/5 text-white/75" onClick={resetLiveResultControls}>Filtreleri temizle</button>
                  </div>
                )
              ) : (
                <div className="mt-3 rounded border border-white/10 p-4 text-sm text-white/50">Bu sorguda dataset bulunamadı. Offline görev ve merkez sekmelerini deneyin.</div>
              )}
            </section>
          )}
        </div>
      )}

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-t border-white/10 bg-[#0a1624] px-3 py-1.5 text-[10px] text-white/35">
        <span>{NASA_CATALOG.generatedAt} · derlenmiş araştırma snapshot’ı · tam kapsam: hayır</span>
        <a href={NASA_CATALOG_META.scienceMissionsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-white/70">Resmî NASA Science indeks <ExternalLink className="size-3" /></a>
      </footer>
    </div>
  );
}
