"use client";
import { ArrowLeft, ArrowRight, ArrowUp, LayoutGrid, List, RotateCw, ScanSearch } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  baseName,
  classify,
  formatBytes,
  KIND_LABEL,
  parentOf,
  relativeDay,
  type Kind,
} from "@/lib/archive";
import { useListing } from "@/lib/client";
import { missionOf } from "@/lib/missions";
import { useDesk } from "../desk";
import { ArchiveImg, Busy, DownloadLink, KindIcon, Problem, StarButton } from "../ui";

type Sort = "name" | "date" | "size";
const PAGE = 200;

export function Explorer({ start, setTitle }: { start: string; setTitle: (t: string) => void }) {
  const { open, openPath } = useDesk();
  const [nav, setNav] = useState({ stack: [start], at: 0 });
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [sort, setSort] = useState<{ by: Sort; desc: boolean }>({ by: "name", desc: false });
  const [grid, setGrid] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const path = nav.stack[nav.at];
  const { data, error, loading, reload } = useListing(path, { visit: true });

  const reset = () => {
    setFilter("");
    setKind("all");
    setShown(PAGE);
  };
  const go = (p: string) => {
    setNav((n) => ({ stack: [...n.stack.slice(0, n.at + 1), p], at: n.at + 1 }));
    reset();
  };
  const step = (d: number) => {
    setNav((n) => ({ ...n, at: n.at + d }));
    reset();
  };

  useEffect(() => setTitle(path ? baseName(path) : "Arşiv kökü"), [path, setTitle]);

  const rows = useMemo(
    () => (data?.entries ?? []).map((e) => ({ ...e, k: e.d ? ("dir" as const) : classify(e.n) })),
    [data],
  );
  const kinds = useMemo(() => [...new Set(rows.map((r) => r.k))], [rows]);
  const view = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const dir = sort.desc ? -1 : 1;
    return rows
      .filter(
        (r) =>
          (kind === "all" || r.k === kind) &&
          (!q ||
            r.n.toLowerCase().includes(q) ||
            (!path && (missionOf(r.n)?.name.toLowerCase().includes(q) ?? false))),
      )
      .sort((a, b) => {
        if (a.d !== b.d) return a.d ? -1 : 1;
        if (sort.by === "size") return ((a.b ?? 0) - (b.b ?? 0)) * dir;
        if (sort.by === "date") return (a.m ?? "").localeCompare(b.m ?? "") * dir;
        return a.n.localeCompare(b.n, "en", { numeric: true }) * dir;
      });
  }, [rows, filter, kind, sort, path]);

  const crumbs = path.split("/").filter(Boolean);
  const about = crumbs.length === 1 ? missionOf(crumbs[0]) : undefined;
  const bytes = view.reduce((a, r) => a + (r.b ?? 0), 0);

  const head = (by: Sort, label: string, cls = "") => (
    <button
      className={`truncate py-1.5 text-left hover:text-ink ${cls}`}
      onClick={() => setSort((s) => ({ by, desc: s.by === by ? !s.desc : by !== "name" }))}
    >
      {label}
      {sort.by === by && (sort.desc ? " ↓" : " ↑")}
    </button>
  );
  const cols =
    "grid grid-cols-[minmax(0,1fr)_4.5rem_4.25rem] @md:grid-cols-[minmax(0,1fr)_6.5rem_4.5rem_4.25rem] items-center gap-2 px-3";

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule bg-bar p-2">
        <button className="btn !px-2" aria-label="Geri" disabled={nav.at === 0} onClick={() => step(-1)}>
          <ArrowLeft className="size-4" />
        </button>
        <button
          className="btn !px-2"
          aria-label="İleri"
          disabled={nav.at >= nav.stack.length - 1}
          onClick={() => step(1)}
        >
          <ArrowRight className="size-4" />
        </button>
        <button className="btn !px-2" aria-label="Üst klasör" disabled={!path} onClick={() => go(parentOf(path))}>
          <ArrowUp className="size-4" />
        </button>
        <nav
          aria-label="Konum"
          className="flex h-8 min-w-40 flex-1 items-center overflow-x-auto rounded-[3px] border border-rule bg-white px-1 font-mono text-xs whitespace-nowrap"
        >
          <button className="rounded-sm px-1.5 py-1 hover:bg-bar" onClick={() => path && go("")}>
            FTP
          </button>
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center">
              <span className="text-soft">/</span>
              <button
                className="rounded-sm px-1.5 py-1 hover:bg-bar"
                aria-current={i === crumbs.length - 1 ? "page" : undefined}
                onClick={() => i < crumbs.length - 1 && go(crumbs.slice(0, i + 1).join("/") + "/")}
              >
                {c}
              </button>
            </span>
          ))}
        </nav>
        <button
          className="btn !px-2"
          aria-label="NASA'dan yeniden oku"
          title="NASA'dan yeniden oku"
          disabled={loading}
          onClick={() => reload(true)}
        >
          <RotateCw className="size-4" />
        </button>
        <button
          className="btn !px-2"
          aria-label="Alt klasörlerle birlikte incele"
          title="Alt klasörlerle birlikte incele"
          onClick={() => open("scan", { path })}
        >
          <ScanSearch className="size-4" />
        </button>
        {path && <StarButton path={path} />}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule px-2 py-1.5">
        <input
          type="search"
          className="field min-w-32 flex-1"
          placeholder="Bu klasörde süz"
          aria-label="Bu klasörde süz"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setShown(PAGE);
          }}
        />
        {kinds.length > 1 && (
          <select
            className="field"
            aria-label="Tür"
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind | "all")}
          >
            <option value="all">Tüm türler</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        )}
        <button className="btn !px-2" aria-label="Liste görünümü" aria-pressed={!grid} onClick={() => setGrid(false)}>
          <List className="size-4" />
        </button>
        <button className="btn !px-2" aria-label="Izgara görünümü" aria-pressed={grid} onClick={() => setGrid(true)}>
          <LayoutGrid className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-well">
        {about && (
          <p className="border-b border-rule/60 px-3 py-2 text-sm">
            <b className="font-semibold">{about.name}</b>
            {about.start ? ` (${about.start}${about.end ? `-${about.end}` : ""})` : ""}. {about.about}
          </p>
        )}
        {data?.stale && (
          <p className="border-b border-rule/60 bg-glow/25 px-3 py-2 text-sm">
            NASA yanıt vermedi. {new Date(data.fetchedAt).toLocaleString("tr-TR")} tarihli kopya gösteriliyor.
          </p>
        )}
        {loading && !data && <Busy label="NASA'dan klasör listesi alınıyor" />}
        {error && !data && <Problem text={error} path={path} retry={() => reload()} />}
        {data && !view.length && (
          <p className="p-4 text-sm text-soft">
            {rows.length
              ? "Süzgece uyan öğe yok."
              : data.source === "local"
                ? "Bu klasör boş veya yerleşik arşiv kopyasında içerik bulunmuyor."
                : "Bu klasör boş."}
          </p>
        )}

        {view.length > 0 && !grid && (
          <>
            <div className={`${cols} sticky top-0 z-10 border-b border-rule bg-pane text-xs font-medium text-soft`}>
              {head("name", "Ad")}
              {head("date", "Değişiklik", "hidden @md:block")}
              {head("size", "Boyut", "!text-right")}
              <span />
            </div>
            <ul>
              {view.slice(0, shown).map((r) => {
                const full = path + r.n + (r.d ? "/" : "");
                const m = !path && r.d ? missionOf(r.n) : undefined;
                return (
                  <li key={r.n} className={`${cols} border-b border-rule/35 hover:bg-bar/60`}>
                    <button
                      className="flex min-w-0 items-center gap-2 py-1.5 text-left text-sm"
                      onClick={() => (r.d ? go(full) : openPath(full, r.b))}
                    >
                      <KindIcon kind={r.k} />
                      <span className="truncate">
                        {r.n}
                        {m && <span className="text-soft"> {m.name}</span>}
                      </span>
                    </button>
                    <span className="hidden truncate text-xs text-soft @md:block" title={r.m ?? ""}>
                      {relativeDay(r.m)}
                    </span>
                    <span className="text-right font-mono text-xs text-soft tabular-nums">
                      {r.d ? "" : formatBytes(r.b)}
                    </span>
                    <span className="flex justify-end">
                      <StarButton path={full} size={r.b} />
                      {!r.d && <DownloadLink path={full} />}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {view.length > 0 && grid && (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-1 p-2">
            {view.slice(0, shown).map((r) => {
              const full = path + r.n + (r.d ? "/" : "");
              return (
                <li key={r.n}>
                  <button
                    className="flex w-full flex-col items-center gap-1.5 rounded-[4px] p-2 text-center hover:bg-bar"
                    title={r.n}
                    onClick={() => (r.d ? go(full) : openPath(full, r.b))}
                  >
                    {r.k === "image" && (r.b ?? 0) < 300_000 ? (
                      <span className="relative block h-20 w-full overflow-hidden bg-lab">
                        <ArchiveImg path={full} alt="" />
                      </span>
                    ) : (
                      <span className="grid h-20 place-items-center">
                        <KindIcon kind={r.k} className="size-10" />
                      </span>
                    )}
                    <span className="line-clamp-2 text-xs break-all">{r.n}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {view.length > shown && (
          <div className="p-3 text-center">
            <button className="btn" onClick={() => setShown((s) => s + PAGE)}>
              {Math.min(PAGE, view.length - shown)} öğe daha göster
            </button>
          </div>
        )}
      </div>
      <div className="shrink-0 truncate border-t border-rule bg-bar px-3 py-1 text-xs text-soft">
        {data
          ? `${view.length.toLocaleString("tr-TR")} öğe${bytes ? `, yaklaşık ${formatBytes(bytes)}` : ""}. ${
              data.cached ? "Önbellekten" : "NASA'dan"
            }, ${new Date(data.fetchedAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`
          : " "}
        {error && data ? ` · ${error}` : ""}
      </div>
    </>
  );
}
