"use client";
import {
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { ImageLab } from "./ImageLab";
import {
  downloadBlob,
  loadNasaImageRaster,
  nasaMediaPoster,
  nasaMediaSources,
  nasaMediaUrl,
  type NasaMediaItem,
} from "@/lib/nasaMedia";
import type { NasaMedia } from "@/lib/nasaTypes";
import type { Raster } from "@/lib/imaging";

function MediaCard({ item, onOpen }: { item: NasaMediaItem; onOpen: (trigger: HTMLButtonElement) => void }) {
  const { media, mission } = item;
  const poster = nasaMediaPoster(media);
  return (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      className="group overflow-hidden rounded-[4px] border border-white/10 bg-white/[0.035] text-left transition-colors hover:border-sky-300/40 hover:bg-sky-300/[0.07]"
      aria-label={`${media.title} yerel medyasını aç`}
      aria-haspopup="dialog"
    >
      <span className="relative block aspect-[16/10] overflow-hidden bg-black">
        {poster ? (
          <img src={poster} alt="" loading="lazy" className="size-full object-cover transition-transform group-hover:scale-[1.02]" />
        ) : (
          <span className="grid size-full place-items-center text-white/30">
            {media.kind === "video" ? <Film className="size-8" /> : <ImageIcon className="size-8" />}
          </span>
        )}
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full border border-emerald-300/25 bg-black/70 px-2 py-0.5 text-[10px] text-emerald-200 backdrop-blur">
          {media.kind === "video" ? <Film className="size-3" /> : <ImageIcon className="size-3" />}
          Yerel {media.kind === "video" ? "video" : "görsel"}
        </span>
        {media.kind === "video" && (
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid size-10 place-items-center rounded-full border border-white/30 bg-black/55 text-white">
              <Play className="ml-0.5 size-4 fill-current" />
            </span>
          </span>
        )}
      </span>
      <span className="block p-2.5">
        <span className="block truncate text-xs font-medium text-white">{media.title}</span>
        <span className="mt-1 block truncate font-mono text-[10px] text-white/40">{mission.name}</span>
      </span>
    </button>
  );
}

function Provenance({ media }: { media: NasaMedia }) {
  const isMirrorDerived = media.provenanceStatus === "mirror-derived";
  const hasUnverifiedMirrorLicense = media.licenseStatus === "unverified-mirror";
  return (
    <div className="shrink-0 border-t border-white/10 bg-black/20 px-3 py-2 text-[11px] leading-relaxed text-white/55">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-white/75">Kaynak: {media.credit}</span>
        <span className={isMirrorDerived ? "text-amber-200/80" : "text-emerald-200/70"}>
          {isMirrorDerived ? "Ayna türevi · resmî binary doğrulanmadı" : "Resmî sayfa kontrol edildi"}
        </span>
        <span className={hasUnverifiedMirrorLicense ? "text-amber-200/80" : undefined}>Lisans: {media.license}</span>
        {media.licenseUrl && (
          <a href={media.licenseUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200">
            {hasUnverifiedMirrorLicense ? "NASA genel yönergesi" : "Kullanım koşulları"} <ExternalLink className="size-3" />
          </a>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <a href={media.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200">
          Resmî kaynak sayfası (provenance) <ExternalLink className="size-3" />
        </a>
        {media.mirrorUrl && (
          <a href={media.mirrorUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200">
            {hasUnverifiedMirrorLicense ? "İndirilen ayna (lisans doğrulanmadı)" : "İndirilen kaynak ayna"} <ExternalLink className="size-3" />
          </a>
        )}
        <span className="font-mono text-[10px] text-white/35">Yerel: {media.src}</span>
      </div>
      {media.provenanceNote && <p className="mt-1 text-white/45">Denetim: {media.provenanceNote}</p>}
      {media.processing && <p className="mt-1 text-white/45">İşleme: {media.processing}</p>}
    </div>
  );
}

function VideoWorkspace({ media, onClose }: { media: NasaMedia; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const [rate, setRate] = useState(1);
  const sources = nasaMediaSources(media);
  const poster = nasaMediaPoster(media);

  const toggle = async () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) await element.play().catch((e: Error) => setError(e.message));
    else element.pause();
  };
  const capture = () => {
    const element = video.current;
    if (!element || !element.videoWidth || element.readyState < 2) {
      setError("Kareyi almak için videonun yüklenmesini bekleyin.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    canvas.getContext("2d")?.drawImage(element, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${media.id}-kare.png`);
      else setError("Video karesi PNG olarak oluşturulamadı.");
    }, "image/png");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col bg-black">
        <video
          ref={video}
          className="min-h-0 w-full flex-1 object-contain"
          controls
          playsInline
          preload="metadata"
          poster={poster ?? undefined}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setError("Yerel video oynatılamadı. Dosya veya codec desteği kontrol edilmeli.")}
          aria-label={media.title}
        >
          {sources.map((source) => <source key={source.src} src={nasaMediaUrl(source.src)} type={source.type} />)}
        </video>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/10 bg-[#0a1625] p-2">
        <button type="button" className="btn border-white/15 bg-white/5 text-white" onClick={toggle} aria-label={playing ? "Videoyu duraklat" : "Videoyu oynat"}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          {playing ? "Duraklat" : "Oynat"}
        </button>
        <button type="button" className="btn border-white/15 bg-white/5 text-white" onClick={() => video.current?.requestFullscreen?.()}>
          <Maximize2 className="size-4" /> Tam ekran
        </button>
        <button type="button" className="btn border-white/15 bg-white/5 text-white" onClick={capture}>
          <Download className="size-4" /> Mevcut kareyi PNG indir
        </button>
        <label className="ml-auto flex items-center gap-1 text-[11px] text-white/50">
          Hız
          <select className="field nasa-field border-white/15 bg-[#122338] text-white" value={rate} onChange={(e) => { const value = Number(e.target.value); setRate(value); if (video.current) video.current.playbackRate = value; }} aria-label="Video oynatma hızı">
            {[0.5, 1, 1.5, 2].map((value) => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
        <a href={nasaMediaUrl(media.src)} download className="btn border-white/15 bg-white/5 text-white"><Download className="size-4" /> Yerel dosyayı indir</a>
        <button type="button" className="btn border-white/15 bg-white/5 text-white" onClick={onClose}><X className="size-4" /> Kapat</button>
      </div>
      {error && <p role="alert" className="shrink-0 border-t border-amber-300/20 bg-amber-300/5 px-3 py-2 text-xs text-amber-100">{error}</p>}
      <Provenance media={media} />
    </div>
  );
}

function ImageWorkspace({ media, onClose }: { media: NasaMedia; onClose: () => void }) {
  const [raster, setRaster] = useState<Raster | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setRaster(null);
    setError("");
    loadNasaImageRaster(media, controller.signal).then(setRaster).catch((e: Error) => {
      if (e.name !== "AbortError") setError(e.message);
    });
    return () => controller.abort();
  }, [media]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1">
        {error && <p role="alert" className="p-4 text-sm text-amber-100">{error}</p>}
        {!raster && !error && <p role="status" className="p-4 text-sm text-white/60">Yerel görüntü decode ediliyor…</p>}
        {raster && <ImageLab image={raster} name={media.title} />}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/10 bg-[#0a1625] p-2">
        <a href={nasaMediaUrl(media.src)} download className="btn border-white/15 bg-white/5 text-white"><Download className="size-4" /> Özgün yerel dosyayı indir</a>
        <button type="button" className="btn border-white/15 bg-white/5 text-white" onClick={onClose}><RotateCcw className="size-4" /> Galeri</button>
      </div>
      <Provenance media={media} />
    </div>
  );
}

type NasaMediaGalleryProps = {
  items: NasaMediaItem[];
  selectedId?: string | null;
  onSelectedIdChange?: (id: string | null) => void;
};

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "video[controls]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function NasaMediaGallery({ items, selectedId: controlledSelectedId, onSelectedIdChange }: NasaMediaGalleryProps) {
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const selectedId = controlledSelectedId !== undefined ? controlledSelectedId : internalSelectedId;
  const selected = items.find((item) => item.media.id === selectedId) ?? null;
  const setSelectedId = useCallback((id: string | null) => {
    if (onSelectedIdChange) onSelectedIdChange(id);
    if (controlledSelectedId === undefined) setInternalSelectedId(id);
  }, [controlledSelectedId, onSelectedIdChange]);
  const closeModal = useCallback(() => setSelectedId(null), [setSelectedId]);
  const restoreFocus = useCallback(() => {
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    if (target && target !== document.body && target.isConnected) target.focus();
    else {
      const search = document.querySelector<HTMLElement>('[aria-label="Yerel medyada ara"]');
      const activeTab = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      (search ?? activeTab)?.focus();
    }
  }, []);

  useEffect(() => {
    if (!selected) {
      restoreFocus();
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      if (!returnFocusRef.current) {
        const active = document.activeElement;
        returnFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
      }
    }
    const frame = requestAnimationFrame(() => closeButtonRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [selected, restoreFocus]);

  useEffect(() => () => restoreFocus(), [restoreFocus]);

  useEffect(() => {
    if (!selected) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeModal();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const outside = active === dialog || !dialog.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selected, closeModal]);

  const onGridKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const cards = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[aria-label$="yerel medyasını aç"]'));
    const current = cards.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0 || !cards.length) return;
    event.preventDefault();
    let next = current;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (current + 1) % cards.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (current - 1 + cards.length) % cards.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = cards.length - 1;
    cards[next]?.focus();
  };

  return (
    <>
      <div
        className="grid gap-2 @sm:grid-cols-2 @xl:grid-cols-3"
        role="group"
        aria-label="Yerel medya kartları; ok tuşlarıyla gezinebilirsiniz"
        onKeyDown={onGridKeyDown}
      >
        {items.map((item) => (
          <MediaCard
            key={item.media.id}
            item={item}
            onOpen={(trigger) => {
              returnFocusRef.current = trigger;
              setSelectedId(item.media.id);
            }}
          />
        ))}
      </div>
      {selected && typeof document !== "undefined" && createPortal(
        <div
          ref={dialogRef}
          tabIndex={-1}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onMouseDown={(e) => { if (e.target === e.currentTarget) closeModal(); }}
        >
          <div className="flex max-h-[92vh] w-full max-w-6xl min-h-0 flex-col overflow-hidden rounded-[5px] border border-white/20 bg-[#07111d] shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 bg-[#0d1b2b] p-3">
              <div>
                <p className="font-mono text-[10px] tracking-[0.14em] text-sky-300/80">YEREL MEDYA ÇALIŞMA ALANI</p>
                <h3 id={titleId} className="mt-1 font-cond text-lg font-semibold text-white">{selected.media.title}</h3>
                <p className="mt-0.5 text-xs text-white/45">{selected.mission.name}</p>
              </div>
              <button ref={closeButtonRef} type="button" className="btn border-white/15 bg-white/5 text-white" onClick={closeModal} aria-label="Medya penceresini kapat"><X className="size-4" /></button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              {selected.media.kind === "video" ? <VideoWorkspace media={selected.media} onClose={closeModal} /> : <ImageWorkspace media={selected.media} onClose={closeModal} />}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
