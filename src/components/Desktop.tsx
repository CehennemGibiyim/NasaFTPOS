"use client";
import {
  Activity,
  Database,
  FolderOpen,
  Gauge,
  HardDrive,
  Images,
  Info,
  Minus,
  Orbit,
  Package,
  Search,
  Square,
  SquareTerminal,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from "react";
import { baseName, classify } from "@/lib/archive";
import { api, useApi } from "@/lib/client";
import { missionOf } from "@/lib/missions";
import { DeskContext, WindowsContext, type AppId, type AppProps, type Bookmark, type DeskApi } from "./desk";
import { KindIcon } from "./ui";
import { ControlPanel } from "./apps/ControlPanel";
import { Explorer } from "./apps/Explorer";
import { Gallery } from "./apps/Gallery";
import { Missions } from "./apps/Missions";
import { SearchApp } from "./apps/SearchApp";
import { Terminal } from "./apps/Terminal";
import { About } from "./apps/About";
import { FitsApp, ImageApp } from "./apps/ImageApps";
import { Programs } from "./apps/Programs";
import { ProgramRunner } from "./apps/ProgramRunner";
import { DiskApp } from "./apps/DiskApp";
import { PackageApp } from "./apps/PackageApp";
import { Monitor } from "./apps/Monitor";
import { ScanApp } from "./apps/ScanApp";
import { Catalogs } from "./apps/Catalogs";
import { WebApp } from "./apps/WebApp";
import { programOf } from "@/lib/programs";
import { InfoApp, PdfApp, TextApp } from "./apps/FileApps";

const LAUNCHERS: { app: AppId; label: string; icon: LucideIcon }[] = [
  { app: "control", label: "Kontrol", icon: Gauge },
  { app: "explorer", label: "Dosyalar", icon: FolderOpen },
  { app: "programs", label: "Programlar", icon: Package },
  { app: "disk", label: "Diskim", icon: HardDrive },
  { app: "gallery", label: "Galeri", icon: Images },
  { app: "missions", label: "Görevler", icon: Orbit },
  { app: "search", label: "Ara", icon: Search },
  { app: "terminal", label: "Terminal", icon: SquareTerminal },
  { app: "catalogs", label: "Kataloglar", icon: Database },
  { app: "monitor", label: "İzleyici", icon: Activity },
  { app: "about", label: "Hakkında", icon: Info },
];

const SPEC: Record<AppId, { title: string; w: number; h: number; single?: boolean }> = {
  control: { title: "Kontrol Paneli", w: 760, h: 600, single: true },
  explorer: { title: "Dosyalar", w: 720, h: 520 },
  gallery: { title: "Galeri", w: 900, h: 620, single: true },
  missions: { title: "Görevler", w: 860, h: 600, single: true },
  search: { title: "Ara", w: 640, h: 500, single: true },
  terminal: { title: "Terminal", w: 700, h: 440, single: true },
  about: { title: "Hakkında", w: 560, h: 560, single: true },
  image: { title: "Görüntü Laboratuvarı", w: 980, h: 660 },
  fits: { title: "FITS", w: 1000, h: 680 },
  text: { title: "Metin", w: 720, h: 560 },
  pdf: { title: "PDF", w: 760, h: 640 },
  info: { title: "Dosya", w: 520, h: 380 },
  programs: { title: "Programlar", w: 720, h: 600, single: true },
  program: { title: "Program", w: 920, h: 620 },
  disk: { title: "Diskim", w: 620, h: 480, single: true },
  package: { title: "Paket", w: 700, h: 560 },
  monitor: { title: "Sistem İzleyici", w: 760, h: 600, single: true },
  scan: { title: "Klasör incelemesi", w: 860, h: 620 },
  catalogs: { title: "HEASARC katalogları", w: 760, h: 560, single: true },
  web: { title: "Web", w: 860, h: 640 },
};

const SHORTCUTS = ["fermi", "swift", "xrism", "ixpe", "rosat", "caldb", "software"];

type Win = {
  id: number;
  app: AppId;
  props: AppProps;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  min: boolean;
  max: boolean;
};
type State = { wins: Win[]; next: number };
type Action =
  | { t: "open"; app: AppId; props: AppProps; vw: number; vh: number; at?: Partial<Win> }
  | { t: "close" | "focus" | "min" | "max"; id: number }
  | { t: "move"; id: number; x: number; y: number }
  | { t: "size"; id: number; w: number; h: number }
  | { t: "title"; id: number; title: string };

function reducer(s: State, a: Action): State {
  const patch = (id: number, p: Partial<Win>) => ({
    ...s,
    wins: s.wins.map((w) => (w.id === id ? { ...w, ...p } : w)),
  });
  switch (a.t) {
    case "open": {
      const spec = SPEC[a.app];
      const same = s.wins.find(
        (w) => w.app === a.app && (spec.single || (a.app !== "explorer" && w.props.path === a.props.path && w.props.prog === a.props.prog)),
      );
      if (same)
        return {
          next: s.next + 1,
          wins: s.wins.map((w) =>
            w.id === same.id
              ? { ...w, z: s.next, min: false, props: spec.single ? { ...w.props, ...a.props } : w.props }
              : w,
          ),
        };
      const w = Math.min(spec.w, a.vw - 24);
      const h = Math.min(spec.h, a.vh - 24);
      const step = (s.wins.length % 6) * 28;
      const win: Win = {
        id: s.next,
        app: a.app,
        props: a.props,
        title:
          a.app === "program"
            ? (programOf(a.props.prog ?? "")?.title ?? spec.title)
            : a.app === "scan"
              ? `İnceleme: ${a.props.path ? baseName(a.props.path) : "arşiv kökü"}`
              : a.props.path
                ? baseName(a.props.path)
                : spec.title,
        w,
        h,
        x: Math.max(8, Math.min((a.vw - w) / 2 - 60 + step, a.vw - w - 8)),
        y: Math.max(8, Math.min((a.vh - h) / 2 - 40 + step, a.vh - h - 8)),
        z: s.next,
        min: false,
        max: false,
        ...a.at,
      };
      return { next: s.next + 1, wins: [...s.wins, win] };
    }
    case "close":
      return { ...s, wins: s.wins.filter((w) => w.id !== a.id) };
    case "focus":
      if (s.wins.every((w) => w.id === a.id || w.z < (s.wins.find((v) => v.id === a.id)?.z ?? 0)))
        return s.wins.find((w) => w.id === a.id)?.min ? patch(a.id, { min: false }) : s;
      return { ...patch(a.id, { z: s.next, min: false }), next: s.next + 1 };
    case "min":
      return patch(a.id, { min: true });
    case "max":
      return patch(a.id, { max: !s.wins.find((w) => w.id === a.id)?.max });
    case "move":
      return patch(a.id, { x: a.x, y: a.y });
    case "size":
      return patch(a.id, { w: a.w, h: a.h });
    case "title":
      return s.wins.some((w) => w.id === a.id && w.title === a.title) ? s : patch(a.id, { title: a.title });
  }
}

const AppHost = memo(function AppHost({
  app,
  props,
  setTitle,
}: {
  app: AppId;
  props: AppProps;
  setTitle: (t: string) => void;
}) {
  const path = props.path ?? "";
  switch (app) {
    case "control": return <ControlPanel />;
    case "explorer": return <Explorer start={path} setTitle={setTitle} />;
    case "gallery": return <Gallery />;
    case "missions": return <Missions />;
    case "search": return <SearchApp />;
    case "terminal": return <Terminal start={props.prog} />;
    case "about": return <About />;
    case "image": return <ImageApp path={path} size={props.size} />;
    case "fits": return <FitsApp path={path} size={props.size} />;
    case "text": return <TextApp path={path} size={props.size} />;
    case "pdf": return <PdfApp path={path} size={props.size} />;
    case "programs": return <Programs />;
    case "program": return <ProgramRunner prog={props.prog ?? "ftlist"} path={props.path} />;
    case "disk": return <DiskApp />;
    case "package": return <PackageApp path={path} size={props.size} />;
    case "monitor": return <Monitor />;
    case "scan": return <ScanApp path={path} />;
    case "catalogs": return <Catalogs />;
    case "web": return <WebApp path={path} />;
    case "info": return <InfoApp path={path} size={props.size} />;
  }
});

function WindowFrame({
  win,
  active,
  dispatch,
}: {
  win: Win;
  active: boolean;
  dispatch: (a: Action) => void;
}) {
  const drag = useRef<{ px: number; py: number; a: number; b: number } | null>(null);
  const setTitle = useCallback(
    (title: string) => dispatch({ t: "title", id: win.id, title }),
    [dispatch, win.id],
  );
  const begin = (e: RPointerEvent, a: number, b: number) => {
    if (e.button !== 0 || win.max) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, a, b };
  };
  const moved = (e: RPointerEvent) => {
    const d = drag.current;
    return d && { x: d.a + e.clientX - d.px, y: d.b + e.clientY - d.py };
  };
  const end = () => (drag.current = null);
  const ctl = "grid size-8 place-items-center text-white/85 hover:bg-white/20 hover:text-white md:size-7";

  return (
    <section
      aria-label={win.title}
      onPointerDownCapture={() => dispatch({ t: "focus", id: win.id })}
      className="win absolute flex flex-col overflow-hidden rounded-[5px] bg-pane"
      style={{
        zIndex: win.z,
        display: win.min ? "none" : undefined,
        ...(win.max
          ? { left: 0, top: 0, width: "100%", height: "100%" }
          : { left: win.x, top: win.y, width: win.w, height: win.h }),
      }}
    >
      <header
        className={`flex shrink-0 touch-none items-center select-none ${active ? "bg-petrol" : "bg-idle"}`}
        onPointerDown={(e) => !(e.target as Element).closest("button") && begin(e, win.x, win.y)}
        onPointerMove={(e) => {
          const p = moved(e);
          if (p)
            dispatch({
              t: "move",
              id: win.id,
              x: Math.min(Math.max(p.x, 80 - win.w), window.innerWidth - 80),
              y: Math.min(Math.max(p.y, 0), window.innerHeight - 110),
            });
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onDoubleClick={(e) =>
          !(e.target as Element).closest("button") && dispatch({ t: "max", id: win.id })
        }
      >
        <h2 className="min-w-0 flex-1 truncate px-3 py-1.5 font-cond text-sm font-semibold text-white">
          {win.title}
        </h2>
        <button className={`${ctl} max-md:hidden`} aria-label="Küçült" onClick={() => dispatch({ t: "min", id: win.id })}>
          <Minus className="size-4" />
        </button>
        <button
          className={`${ctl} max-md:hidden`}
          aria-label={win.max ? "Önceki boyut" : "Tam ekran"}
          onClick={() => dispatch({ t: "max", id: win.id })}
        >
          <Square className="size-3.5" />
        </button>
        <button className={ctl} aria-label="Kapat" onClick={() => dispatch({ t: "close", id: win.id })}>
          <X className="size-4" />
        </button>
      </header>
      <div className="@container flex min-h-0 flex-1 flex-col">
        <AppHost app={win.app} props={win.props} setTitle={setTitle} />
      </div>
      {!win.max && (
        <div
          aria-hidden
          className="absolute right-0 bottom-0 size-4 cursor-nwse-resize touch-none max-md:hidden"
          style={{
            background:
              "linear-gradient(135deg, transparent 50%, var(--color-idle) 50% 60%, transparent 60% 72%, var(--color-idle) 72% 82%, transparent 82%)",
          }}
          onPointerDown={(e) => begin(e, win.w, win.h)}
          onPointerMove={(e) => {
            const p = moved(e);
            if (p) dispatch({ t: "size", id: win.id, w: Math.max(320, p.x), h: Math.max(240, p.y) });
          }}
          onPointerUp={end}
          onPointerCancel={end}
        />
      )}
    </section>
  );
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return (
    <div className="text-right font-mono text-xs leading-tight text-white tabular-nums">
      <div>{now ? now.toISOString().slice(11, 19) : "--:--:--"} UTC</div>
      <div className="text-white/70">{now ? now.toISOString().slice(0, 10) : " "}</div>
    </div>
  );
}

function Link() {
  const { data, error, loading } = useApi<{ ok: boolean; latency: number }>("/api/status");
  const ok = data?.ok && !error;
  return (
    <div className="hidden items-center gap-2 text-xs text-white/85 lg:flex">
      <span
        aria-hidden
        className={`size-2 rounded-full ${loading ? "bg-white/40" : ok ? "bg-[#6fe0a0]" : "bg-[#ff6a4a]"}`}
      />
      {loading ? "NASA'ya bağlanıyor" : ok ? `NASA bağlı, ${data!.latency} ms` : "NASA yanıt vermiyor"}
    </div>
  );
}

export function Desktop() {
  const [state, dispatch] = useReducer(reducer, { wins: [], next: 1 });
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const area = useRef<HTMLDivElement>(null);

  const open = useCallback((app: AppId, props: AppProps = {}, at?: Partial<Win>) => {
    const r = area.current?.getBoundingClientRect();
    dispatch({ t: "open", app, props, vw: r?.width ?? 1200, vh: r?.height ?? 700, at });
  }, []);

  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const r = area.current!.getBoundingClientRect();
    if (r.width >= 1100) {
      const h = Math.min(640, r.height - 48);
      const cw = Math.min(760, r.width * 0.52);
      open("programs", {}, { x: cw + 52, y: 56, w: Math.min(560, r.width - cw - 190), h: h - 60 });
      open("control", {}, { x: 24, y: 24, w: cw, h });
    } else open("control");
    api<{ items: Bookmark[] }>("/api/bookmarks")
      .then((b) => setBookmarks(b.items))
      .catch(() => setNotice("Yer imleri yüklenemedi. Sayfayı yenileyin."));
  }, [open]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const desk = useMemo<DeskApi>(
    () => ({
      open: (app, props) => open(app, props),
      openPath: (path, size) => {
        if (/^https?:\/\//i.test(path)) return open("web", { path });
        if (!path || path.endsWith("/")) return open("explorer", { path });
        const k = classify(baseName(path));
        const packed = /(\.(tar|tgz|zip|z|conda)|\.gz)$/i.test(path) && !/\.dmg\.gz$/i.test(path);
        open(k === "archive" && packed ? "package" : k === "archive" || k === "other" || k === "dir" ? "info" : k, {
          path,
          size,
        });
      },
      bookmarks,
      toggleBookmark: (path, size = null) => {
        const on = bookmarks.some((b) => b.path === path);
        const before = bookmarks;
        setBookmarks(on ? before.filter((b) => b.path !== path) : [{ path, size }, ...before]);
        api(
          `/api/bookmarks${on ? `?path=${encodeURIComponent(path)}` : ""}`,
          on
            ? { method: "DELETE" }
            : {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ path, size }),
              },
        ).catch((e: Error) => {
          setBookmarks(before);
          setNotice(`Yer imi kaydedilemedi. ${e.message}`);
        });
      },
    }),
    [open, bookmarks],
  );

  const wins = state.wins;
  const windows = useMemo(
    () => ({
      wins: wins.map((w) => ({ id: w.id, title: w.title, min: w.min })),
      focus: (id: number) => dispatch({ t: "focus", id }),
      close: (id: number) => dispatch({ t: "close", id }),
    }),
    [wins],
  );

  const top = Math.max(0, ...state.wins.filter((w) => !w.min).map((w) => w.z));

  return (
    <DeskContext.Provider value={desk}>
      <WindowsContext.Provider value={windows}>
      <h1 className="sr-only">HEASARC Masaüstü</h1>
      <div className="flex h-dvh flex-col">
        <main
          ref={area}
          className="relative isolate min-h-0 flex-1 overflow-hidden bg-void bg-[url(/wallpaper.jpg)] bg-cover bg-center"
        >
          <nav aria-label="Kısayollar" className="absolute top-4 right-3 z-0 flex w-24 flex-col gap-1">
            {SHORTCUTS.map((d) => (
              <button
                key={d}
                onClick={() => open("explorer", { path: `${d}/` })}
                className="flex flex-col items-center gap-1 rounded-[4px] p-2 text-center text-xs text-white hover:bg-white/15"
              >
                <span className="grid size-9 place-items-center rounded-[4px] bg-pane">
                  <KindIcon kind="dir" className="size-6" />
                </span>
                <span className="rounded-sm bg-void/70 px-1">{missionOf(d)?.name ?? d}</span>
              </button>
            ))}
          </nav>
          <button
            onClick={() =>
              open("image", { path: "maxi/data/allskymaps/ssc2years/mx_mjd55060_55800_ssc_a_lrg.png" })
            }
            className="absolute bottom-3 left-3 rounded-sm bg-void/70 px-2 py-1 text-left text-xs text-white/85 hover:text-white hover:underline"
          >
            Zemin: MAXI, tüm gökyüzünün X-ışını haritası
          </button>
          {state.wins.map((w) => (
            <WindowFrame key={w.id} win={w} active={w.z === top} dispatch={dispatch} />
          ))}
          {notice && (
            <div
              role="alert"
              className="absolute bottom-4 left-1/2 z-[99999] -translate-x-1/2 rounded-[4px] bg-ember px-4 py-2 text-sm text-white"
            >
              {notice}
            </div>
          )}
        </main>
        <footer className="flex h-16 shrink-0 items-stretch gap-3 border-t border-white/15 bg-petrol-deep px-2 md:px-3">
          <nav aria-label="Uygulamalar" className="flex min-w-0 overflow-x-auto max-md:flex-1">
            {LAUNCHERS.map(({ app, label, icon: I }) => (
              <button
                key={app}
                onClick={() => open(app)}
                className="flex w-16 shrink-0 flex-col items-center justify-center gap-1 text-white/90 hover:bg-white/10 hover:text-white focus-visible:-outline-offset-2"
              >
                <I className="size-5" strokeWidth={1.6} aria-hidden />
                <span className="font-cond text-xs font-medium">{label}</span>
              </button>
            ))}
          </nav>
          <nav
            aria-label="Açık pencereler"
            className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto border-l border-white/15 pl-3 md:flex"
          >
            {state.wins.map((w) => (
              <button
                key={w.id}
                title={w.title}
                onClick={() => dispatch({ t: w.z === top && !w.min ? "min" : "focus", id: w.id })}
                className={`h-8 max-w-36 min-w-0 shrink-0 truncate rounded-[3px] px-2.5 text-xs text-white ${
                  w.z === top ? "bg-white/25" : "bg-white/10 hover:bg-white/20"
                } ${w.min ? "italic opacity-70" : ""}`}
              >
                {w.title}
              </button>
            ))}
          </nav>
          <div className="hidden items-center gap-5 sm:flex">
            <Link />
            <Clock />
          </div>
        </footer>
      </div>
      </WindowsContext.Provider>
    </DeskContext.Provider>
  );
}
