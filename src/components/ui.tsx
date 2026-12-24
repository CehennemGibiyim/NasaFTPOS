"use client";
import {
  Archive,
  Atom,
  Download,
  HardDriveDownload,
  File,
  FileText,
  Folder,
  Image as ImageIcon,
  Star,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { baseName, classify, isLocal, originalUrl, showPath, type Kind } from "@/lib/archive";
import { diskWrite, saveToComputer } from "@/lib/disk";
import { loadFile, loadRaw, useLoad } from "@/lib/client";
import { parseFits, readImage } from "@/lib/fits";
import { flipRows, gaussian, limits, paint, sortedSample } from "@/lib/imaging";
import { useDesk } from "./desk";

const ICON: Record<Kind, [LucideIcon, string]> = {
  dir: [Folder, "text-petrol fill-petrol/25"],
  image: [ImageIcon, "text-ember"],
  fits: [Atom, "text-ember"],
  text: [FileText, "text-soft"],
  pdf: [FileText, "text-soft"],
  archive: [Archive, "text-soft"],
  other: [File, "text-soft"],
};

export function KindIcon({ kind, className = "size-4" }: { kind: Kind; className?: string }) {
  const [I, tone] = ICON[kind];
  return <I aria-hidden className={`${className} ${tone} shrink-0`} strokeWidth={1.75} />;
}

export function Busy({ label, dark }: { label: string; dark?: boolean }) {
  return (
    <div role="status" className={`p-4 text-sm ${dark ? "text-white/80" : "text-soft"}`}>
      {label}
      <div className={`mt-2 h-1 w-40 overflow-hidden rounded-full ${dark ? "bg-white/15" : "bg-bar"}`}>
        <div className="sweep h-full w-1/3 rounded-full bg-glow" />
      </div>
    </div>
  );
}

export function Problem({
  text,
  path,
  retry,
  dark,
}: {
  text: string;
  path?: string;
  retry?: () => void;
  dark?: boolean;
}) {
  return (
    <div role="alert" className={`max-w-prose p-4 text-sm ${dark ? "text-white" : ""}`}>
      <p>{text}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {retry && (
          <button className="btn" onClick={retry}>
            Yeniden dene
          </button>
        )}
        {path != null && !isLocal(path) && (
          <a className="btn" href={originalUrl(path)} target="_blank" rel="noreferrer">
            NASA&apos;da aç
          </a>
        )}
      </div>
    </div>
  );
}

export function StarButton({ path, size }: { path: string; size?: number | null }) {
  const { bookmarks, toggleBookmark } = useDesk();
  const on = bookmarks.some((b) => b.path === path);
  return (
    <button
      className="grid size-8 shrink-0 place-items-center rounded-[3px] text-soft hover:bg-bar hover:text-ink"
      aria-pressed={on}
      aria-label={on ? "Yer iminden çıkar" : "Yer imine ekle"}
      title={on ? "Yer iminden çıkar" : "Yer imine ekle"}
      onClick={() => toggleBookmark(path, size)}
    >
      <Star className={`size-4 ${on ? "fill-glow text-ember" : ""}`} />
    </button>
  );
}

/** Gerçek dosyayı tarayıcıdan indirir; NASA'ya veya sunucuya istek gerekmez. */
export function DownloadLink({ path }: { path: string }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const download = async () => {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      const f = await loadRaw(path);
      saveToComputer(baseName(path), f.bytes);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex items-center" title={note || "Bilgisayara indir"}>
      <button
        className="grid size-8 shrink-0 place-items-center rounded-[3px] text-soft hover:bg-bar hover:text-ink disabled:opacity-50"
        onClick={download}
        disabled={busy}
        aria-label="Bilgisayara indir"
      >
        <Download className="size-4" />
      </button>
      {note && <span className="sr-only" role="alert">{note}</span>}
    </span>
  );
}

/** Dosya pencerelerinin üst şeridi */
export function FileBar({
  path,
  size,
  children,
}: {
  path: string;
  size?: number | null;
  children?: ReactNode;
}) {
  const { open } = useDesk();
  const dir = path.replace(/[^/]+$/, "");
  const local = isLocal(path);
  const [note, setNote] = useState("");
  const act = async (f: () => Promise<string>) => {
    setNote("Alınıyor");
    try {
      setNote(await f());
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  const icon = "grid size-8 shrink-0 place-items-center rounded-[3px] text-soft hover:bg-bar hover:text-ink";
  return (
    <div className="flex min-h-10 shrink-0 items-center gap-1 border-b border-rule bg-bar px-2">
      <button
        className="min-w-0 flex-1 truncate px-1 text-left font-mono text-xs text-soft hover:text-ink hover:underline"
        title={local ? showPath(path) : `Klasörü aç: /${dir}`}
        onClick={() => (local ? path.startsWith("~/") && open("disk") : open("explorer", { path: dir }))}
      >
        {showPath(path)}
      </button>
      {note && (
        <span role="status" className="max-w-48 truncate text-xs" title={note}>
          {note}
        </span>
      )}
      {children}
      {classify(baseName(path)) === "fits" && !path.startsWith("~tmp/") && (
        <button className="btn" onClick={() => open("program", { prog: "ftlist", path })}>
          Programla aç
        </button>
      )}
      {!path.startsWith("~/") && (
        <button
          className={icon}
          aria-label="Diskime kopyala"
          title="Diskime kopyala"
          onClick={() =>
            act(async () => {
              await diskWrite([{ path: baseName(path), data: (await loadRaw(path)).bytes.slice() }]);
              return `/home/${baseName(path)} kaydedildi`;
            })
          }
        >
          <HardDriveDownload className="size-4" />
        </button>
      )}
      <StarButton path={path} size={size} />
      <DownloadLink path={path} />
    </div>
  );
}

/** Arşiv görselini canlı/yerleşik kaynaktan alır ve güvenli bir nesne URL'siyle gösterir. */
export function ArchiveImg({ path, alt }: { path: string; alt: string }) {
  const { data, error } = useLoad(path, async (signal) => {
    const f = await loadRaw(path, undefined, signal);
    const mime = /\.png$/i.test(path) ? "image/png" : /\.jpe?g$/i.test(path) ? "image/jpeg" : "image/gif";
    return URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: mime }));
  });
  useEffect(() => () => {
    if (data) URL.revokeObjectURL(data);
  }, [data]);
  if (error)
    return <span className="grid size-full place-items-center p-2 text-xs text-white/70">Görsel alınamadı</span>;
  if (!data)
    return (
      <span className="absolute inset-x-0 bottom-0 h-1 overflow-hidden" role="status" aria-label="Görsel yükleniyor">
        <span className="sweep block h-full w-1/3 bg-glow" />
      </span>
    );
  return <img src={data} alt={alt} className="size-full object-contain" />;
}

/** FITS dosyasını indirip küçük resim olarak boyar. */
export function FitsThumb({ path, alt }: { path: string; alt: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { data, error } = useLoad(path, async (signal) => {
    const { bytes } = await loadFile(path, undefined, signal);
    const fits = parseFits(bytes);
    const hdu = fits.hdus.find((h) => h.kind === "image");
    if (!hdu) throw new Error("Bu FITS dosyasında görüntü HDU'su yok");
    const { w, h, data: raw } = readImage(fits, hdu);
    const px = gaussian({ w, h, data: flipRows(raw, w, h) }, w > 400 ? 2 : 0);
    return paint({ w, h, data: px }, px, limits(sortedSample(px), 2, 99.7), {
      stretch: "sqrt",
      palette: "heat",
      lo: 2,
      hi: 99.7,
      smooth: 0,
      filter: "none",
      invert: false,
    });
  });
  useEffect(() => {
    const c = ref.current;
    if (!c || !data) return;
    c.width = data.width;
    c.height = data.height;
    c.getContext("2d")!.putImageData(data, 0, 0);
  }, [data]);
  if (error)
    return <span className="grid size-full place-items-center p-2 text-xs text-white/70">FITS görüntüsü yok</span>;
  return (
    <>
      {!data && (
        <span className="absolute inset-x-0 bottom-0 h-1 overflow-hidden">
          <span className="sweep block h-full w-1/3 bg-glow" />
        </span>
      )}
      <canvas ref={ref} role="img" aria-label={alt} className="size-full object-contain" />
    </>
  );
}
