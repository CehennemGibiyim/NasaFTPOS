"use client";
import { useEffect, useState, type ReactNode } from "react";
import { baseName, classify, formatBytes, KIND_LABEL, relativeDay, type Kind, type Listing } from "@/lib/archive";
import { listUrl, useApi } from "@/lib/client";
import { burstImage, burstPath, missionOf } from "@/lib/missions";
import { useDesk } from "../desk";
import { ArchiveImg, Busy, KindIcon, Problem } from "../ui";

type Stats = {
  dirs: number;
  files: number;
  bytes: number;
  kinds: { kind: Kind; n: number }[];
  recent: { path: string; visitedAt: string }[];
};

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-rule pb-1">
        <h3 className="font-cond text-base font-semibold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

const linkCls = "text-xs text-petrol underline underline-offset-2 hover:text-ink";

/** bn261220945 → 20 Aralık 2026, günün 0,945'i */
function burstDate(dir: string) {
  const m = /^bn(\d\d)(\d\d)(\d\d)(\d{3})/.exec(dir);
  if (!m) return dir;
  const t = new Date(Date.UTC(2000 + +m[1], +m[2] - 1, +m[3]) + (+m[4] / 1000) * 864e5);
  return t.toLocaleString("tr-TR", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Bursts() {
  const { open, openPath } = useDesk();
  const thisYear = new Date().getUTCFullYear();
  const [year, setYear] = useState(thisYear);
  const { data, error, loading, reload } = useApi<Listing>(listUrl(burstPath(year)));
  const dirs = data?.entries.filter((e) => /^bn\d+$/.test(e.n)) ?? [];
  const latest = dirs.slice(-3).reverse();
  return (
    <Section
      title="Son gama ışını patlama tetikleri"
      aside={
        <button className={linkCls} onClick={() => openPath(burstPath(year))}>
          {dirs.length ? `${year} yılının ${dirs.length} kaydı` : "Klasörü aç"}
        </button>
      }
    >
      {loading && !data ? (
        <Busy label="Fermi kayıtları alınıyor" />
      ) : !latest.length ? (
        <div>
          {error ? <Problem text={error} retry={() => reload()} /> : <p className="text-sm">Bu yıl henüz kayıt yok.</p>}
          {year === thisYear && (
            <button className="btn mt-2" onClick={() => setYear(year - 1)}>
              {year - 1} kayıtlarını göster
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3">
          {latest.map((e, i) => {
            const path = `${burstPath(year)}${e.n}/${burstImage(e.n)}`;
            return (
              <li key={e.n} className={i === 2 ? "hidden @xl:block" : ""}>
                <button className="group block w-full text-left" onClick={() => open("image", { path })}>
                  <span className="relative block aspect-[4/3] overflow-hidden border border-rule bg-white group-hover:border-petrol [&>img]:object-cover [&>img]:object-top [&>span]:text-soft">
                    <ArchiveImg path={path} alt={`${e.n} ışık eğrileri`} />
                  </span>
                  <span className="mt-1 block text-sm font-medium">{burstDate(e.n)} UTC</span>
                  <span className="block font-mono text-xs text-soft">{e.n}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Movers() {
  const { openPath } = useDesk();
  const { data, error, loading, reload } = useApi<Listing>(listUrl(""));
  const rows = (data?.entries.filter((e) => e.d && e.m) ?? [])
    .sort((a, b) => (a.m! < b.m! ? 1 : -1))
    .slice(0, 8);
  return (
    <Section
      title="En son güncellenen klasörler"
      aside={
        <button className={linkCls} onClick={() => openPath("")}>
          {data ? `Kökteki ${data.entries.filter((e) => e.d).length} klasör` : "Kökü aç"}
        </button>
      }
    >
      {loading && !data ? <Busy label="Kök dizin okunuyor" /> : null}
      {error && <Problem text={error} retry={() => reload()} />}
      <ul>
        {rows.map((e) => (
          <li key={e.n}>
            <button
              className="flex w-full items-center gap-2 rounded-[3px] px-1 py-1.5 text-left text-sm hover:bg-bar"
              onClick={() => openPath(`${e.n}/`)}
            >
              <KindIcon kind="dir" />
              <span className="min-w-0 flex-1 truncate">{missionOf(e.n)?.name ?? e.n}</span>
              <span className="shrink-0 text-xs text-soft">{relativeDay(e.m)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Marks() {
  const { bookmarks, openPath } = useDesk();
  return (
    <Section title="Yer imleri">
      {!bookmarks.length ? (
        <p className="text-sm text-soft">
          Bir dosya veya klasörün yanındaki yıldıza basın, burada listelensin.
        </p>
      ) : (
        <ul className="max-h-52 overflow-y-auto">
          {bookmarks.map((b) => (
            <li key={b.path}>
              <button
                className="flex w-full items-center gap-2 rounded-[3px] px-1 py-1.5 text-left text-sm hover:bg-bar"
                title={`/${b.path}`}
                onClick={() => openPath(b.path, b.size)}
              >
                <KindIcon kind={b.path.endsWith("/") ? "dir" : classify(baseName(b.path))} />
                <span className="truncate">{baseName(b.path)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Index() {
  const { openPath, open } = useDesk();
  const { data, error, reload, loading } = useApi<Stats>("/api/stats");
  useEffect(() => {
    // İlk açılışta klasörler sayımdan sonra gelir; kısa bir süre sonra bir kez daha sayılır.
    const first = setTimeout(() => reload(), 5000);
    const every = setInterval(() => !document.hidden && reload(), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [reload]);
  const max = Math.max(1, ...(data?.kinds.map((k) => k.n) ?? [1]));
  return (
    <>
      <Section
        title="Yerel dizin"
        aside={
          <button className={linkCls} onClick={() => reload()} disabled={loading}>
            {loading ? "Yenileniyor" : "Yenile"}
          </button>
        }
      >
        {error && <Problem text={error} retry={() => reload()} />}
        {data && (
          <>
            <p className="text-sm">
              Şimdiye kadar açılan {data.dirs.toLocaleString("tr-TR")} klasörde{" "}
              {data.files.toLocaleString("tr-TR")} dosya görüldü, toplam yaklaşık {formatBytes(data.bytes)}.
              Gezdikçe büyür; <button className="text-petrol underline" onClick={() => open("search")}>arama</button>{" "}
              da bu dizinde yapılır.
            </p>
            <dl className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 text-sm">
              {data.kinds.map((k) => (
                <div key={k.kind} className="contents">
                  <dt>{KIND_LABEL[k.kind]}</dt>
                  <dd className="h-2.5 bg-bar">
                    <div
                      className={`h-full ${k.kind === "image" || k.kind === "fits" ? "bg-ember" : "bg-petrol"}`}
                      style={{ width: `${Math.max(1, (k.n / max) * 100)}%` }}
                    />
                  </dd>
                  <dd className="text-right font-mono text-xs tabular-nums">{k.n.toLocaleString("tr-TR")}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </Section>
      <Section title="Son gezilenler">
        {data && !data.recent.length && (
          <p className="text-sm text-soft">Açtığınız klasörler burada sıralanır.</p>
        )}
        <ul>
          {data?.recent.map((r) => (
            <li key={r.path}>
              <button
                className="w-full truncate rounded-[3px] px-1 py-1.5 text-left font-mono text-xs hover:bg-bar"
                onClick={() => openPath(r.path)}
              >
                /{r.path}
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

export function ControlPanel() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <Bursts />
      <div className="mt-6 grid items-start gap-6 @xl:grid-cols-2">
        <div className="grid min-w-0 gap-6">
          <Movers />
          <Marks />
        </div>
        <div className="grid min-w-0 gap-6">
          <Index />
        </div>
      </div>
    </div>
  );
}
