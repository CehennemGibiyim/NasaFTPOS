"use client";
import { useState } from "react";
import type { Listing } from "@/lib/archive";
import { api, listUrl, useApi } from "@/lib/client";
import { burstImage, COLLECTIONS } from "@/lib/missions";
import { useDesk } from "../desk";
import { ArchiveImg, Busy, FitsThumb, Problem } from "../ui";

type Found = { items: { path: string; dir: string; size: number; mtime: string | null; fits: number; kind: string }[]; total: number; dirs: { dir: string; n: number; fits: number }[] };

function ArchiveGallery() {
  const { open } = useDesk();
  const [q, setQ] = useState("");
  const [dir, setDir] = useState("");
  const [offset, setOffset] = useState(0);
  const [info, setInfo] = useState<Found | null>(null);
  const [crawling, setCrawling] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi<Found>(`/api/images?q=${encodeURIComponent(q)}&dir=${encodeURIComponent(dir)}&offset=${offset}`);
  const crawlMore = async () => {
    setCrawling("Tarama yapılıyor; her klasör sırayla ve nazikçe okunuyor");
    try {
      const r = await api<{ dirsRead: number; filesSeen: number; found: number; totalImages: number; totalDirs: number; more: boolean; busy?: boolean }>("/api/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ budget: 60 }),
      });
      setCrawling(
        r.busy
          ? "Başka bir tarama zaten çalışıyor"
          : `${r.dirsRead} klasör okundu, ${r.filesSeen.toLocaleString("tr-TR")} dosya görüldü, ${r.found} yeni görsel bulundu. Toplam ${r.totalImages.toLocaleString("tr-TR")} görsel, ${r.totalDirs.toLocaleString("tr-TR")} klasör tarandı.${r.more ? " Devamı var." : " Tarama tamamlandı."}`
      );
      reload();
    } catch (e) {
      setCrawling((e as Error).message);
    }
  };
  const items = data?.items ?? [];
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-lab text-white">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-3">
        <input
          type="search"
          className="field w-44"
          placeholder="Dosya adında ara"
          aria-label="Bulunanlarda ara"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOffset(0); }}
        />
        <select className="field max-w-56" aria-label="Klasöre göre" value={dir} onChange={(e) => { setDir(e.target.value); setOffset(0); }}>
          <option value="">Tüm klasörler</option>
          {(data?.dirs ?? info?.dirs ?? []).slice(0, 40).map((d) => (
            <option key={d.dir} value={d.dir}>{`/${d.dir} (${d.n})`}</option>
          ))}
        </select>
        <button className="btn" disabled={!!crawling} onClick={crawlMore}>
          60 klasör daha tara
        </button>
        <span className="min-w-40 flex-1 text-xs text-white/80" role="status">
          {crawling ?? (data ? `${data.total.toLocaleString("tr-TR")} görsel bulundu. Daha fazlası için taramayı sürdürün.` : "Yükleniyor")}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {loading && !data && <Busy dark label="Görsel dizini okunuyor" />}
        {error && <Problem dark text={error} retry={() => reload()} />}
        {!items.length && data && <p className="text-sm text-white/80">Henüz bu koşulda görsel yok. Yukarıdaki düğmeyle arşivi tarayın.</p>}
        <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-4 @4xl:grid-cols-5">
          {items.map((it) => {
            const fits = it.fits === 1 || /\.fits?$/i.test(it.path);
            const small = it.size <= 8 * 1024 * 1024;
            return (
              <li key={it.path}>
                <button
                  className="group block w-full text-left"
                  title={`/${it.path}`}
                  onClick={() => open(fits ? "fits" : "image", { path: it.path, size: it.size })}
                >
                  <span className="relative block aspect-[4/3] overflow-hidden border border-white/15 bg-black group-hover:border-glow">
                    {fits ? (small ? <FitsThumb path={it.path} alt={it.path} /> : <span className="grid size-full place-items-center p-2 text-center text-xs text-white/70">{(it.size / 1048576).toFixed(0)} MB FITS — başı okunur</span>) : <ArchiveImg path={it.path} alt={it.path} />}
                  </span>
                  <span className="mt-1 block truncate font-mono text-xs text-white/80">{it.path.split("/").pop()}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {data && data.total > items.length + offset && (
        <div className="flex shrink-0 justify-center border-t border-white/15 px-4 py-2">
          <button className="btn" onClick={() => setOffset(offset + 60)}>60 tane daha göster</button>
        </div>
      )}
    </div>
  );
}

export function Gallery() {
  const { open, openPath } = useDesk();
  const [id, setId] = useState<string>(COLLECTIONS[0].id);
  const archiveWide = id === "__all";
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const c = COLLECTIONS.find((x) => x.id === id) ?? COLLECTIONS[0];
  const { data, error, loading, reload } = useApi<Listing>(archiveWide ? null : listUrl(c.path));
  if (archiveWide)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <nav aria-label="Koleksiyonlar" className="flex shrink-0 gap-1 overflow-x-auto border-b border-rule bg-bar p-2">
          <button aria-current className="shrink-0 rounded-[3px] bg-petrol px-2.5 py-2 text-left text-sm text-white">Tüm arşiv (tarama)</button>
          {COLLECTIONS.map((x) => (
            <button key={x.id} className="shrink-0 rounded-[3px] px-2.5 py-2 text-left text-sm hover:bg-pane" onClick={() => setId(x.id)}>
              {x.title}
            </button>
          ))}
        </nav>
        <ArchiveGallery />
      </div>
    );


  const all = data?.entries.filter((e) => c.match.test(e.n)) ?? [];
  if (c.bursts) all.reverse();
  const found = q ? all.filter((e) => e.n.toLowerCase().includes(q.toLowerCase())) : all;
  const pages = Math.max(1, Math.ceil(found.length / c.perPage));
  const items = found.slice(page * c.perPage, (page + 1) * c.perPage);

  return (
    <div className="flex min-h-0 flex-1 flex-col @2xl:flex-row">
      <nav
        aria-label="Koleksiyonlar"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-rule bg-bar p-2 @2xl:w-52 @2xl:flex-col @2xl:overflow-y-auto @2xl:border-r @2xl:border-b-0"
      >
        <button
          aria-current={archiveWide}
          className={`shrink-0 rounded-[3px] px-2.5 py-2 text-left text-sm ${archiveWide ? "bg-petrol text-white" : "hover:bg-pane"}`}
          onClick={() => { setId("__all"); }}
        >
          Tüm arşiv (tarama)
        </button>
        {COLLECTIONS.map((x) => (
          <button
            key={x.id}
            aria-current={x.id === id}
            className={`shrink-0 rounded-[3px] px-2.5 py-2 text-left text-sm ${
              x.id === id ? "bg-petrol text-white" : "hover:bg-pane"
            }`}
            onClick={() => {
              setId(x.id);
              setPage(0);
              setQ("");
            }}
          >
            {x.title}
          </button>
        ))}
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-lab text-white">
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <p className="min-w-52 flex-1 text-sm text-white/85">
            {c.about}{" "}
            <button className="text-glow underline underline-offset-2" onClick={() => openPath(c.path)}>
              Klasörü aç
            </button>
          </p>
          <input
            type="search"
            className="field w-40"
            placeholder="Ada göre bul"
            aria-label="Ada göre bul"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {loading && !data && <Busy dark label="Koleksiyon listesi alınıyor" />}
          {error && !data && <Problem dark text={error} path={c.path} retry={() => reload()} />}
          {data && !items.length && <p className="text-sm text-white/80">Gösterilecek görsel bulunamadı.</p>}
          <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @4xl:grid-cols-4">
            {items.map((e) => {
              const thumb = c.path + (c.bursts ? `${e.n}/${burstImage(e.n)}` : e.n);
              const target = c.full ? c.path + c.full(e.n) : thumb;
              const fits = /\.fits$/.test(e.n);
              return (
                <li key={thumb}>
                  <button
                    className="group block w-full text-left"
                    onClick={() => open(fits ? "fits" : "image", { path: target, size: c.full ? null : e.b })}
                  >
                    <span className="relative block aspect-[4/3] overflow-hidden border border-white/15 bg-black group-hover:border-glow">
                      {fits ? <FitsThumb path={thumb} alt={e.n} /> : <ArchiveImg path={thumb} alt={e.n} />}
                    </span>
                    <span className="mt-1 block truncate font-mono text-xs text-white/80">{e.n}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {found.length > c.perPage && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/15 px-4 py-2 text-sm">
            <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>
              Önceki
            </button>
            <span className="text-white/85 tabular-nums">
              {(page + 1).toLocaleString("tr-TR")} / {pages.toLocaleString("tr-TR")} (
              {found.length.toLocaleString("tr-TR")} görsel)
            </span>
            <button className="btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
              Sonraki
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
