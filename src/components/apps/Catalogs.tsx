"use client";
import { useState } from "react";
import { formatBytes, relativeDay, type Listing } from "@/lib/archive";
import { listUrl, useApi } from "@/lib/client";
import { useDesk } from "../desk";
import { Busy, Problem } from "../ui";

const DIRS = [
  ["dump", "Katalog dökümleri (dbase/dump)"],
  ["pr_files", "Döküm biçim açıklamaları (pr_files)"],
  ["db_files", "Veritabanı dosyaları (db_files)"],
] as const;

export function Catalogs() {
  const { open, openPath } = useDesk();
  const [dir, setDir] = useState<(typeof DIRS)[number][0]>("dump");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const path = `heasarc/dbase/${dir}/`;
  const { data, error, loading, reload } = useApi<Listing>(listUrl(path));
  const low = q.toLowerCase();
  const rows = (data?.entries ?? []).filter((e) => !e.d && (!q || e.n.toLowerCase().includes(low)));
  const pages = Math.max(1, Math.ceil(rows.length / 200));
  const view = rows.slice(page * 200, (page + 1) * 200);
  const gz = rows.filter((r) => /\.gz$/.test(r.n)).length;

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule bg-bar p-2">
        {DIRS.map(([d, label]) => (
          <button key={d} className="btn" aria-pressed={d === dir} onClick={() => { setDir(d); setPage(0); setQ(""); }}>
            {label}
          </button>
        ))}
        <input
          type="search"
          className="field min-w-32 flex-1"
          placeholder={`${rows.length.toLocaleString("tr-TR")} dosyada ada göre ara`}
          aria-label="Kataloglarda ara"
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(0); }}
        />
      </div>
      <p className="shrink-0 border-b border-rule/60 px-3 py-2 text-sm">
        HEASARC&apos;ın tüm taranabilir kataloglarının düz metin dökümleri. Bir dosyaya tıklayınca ilk 512 KB&apos;ı gzip&apos;den
        açılıp metin olarak gösterilir.{" "}
        <button className="text-petrol underline" onClick={() => openPath(path)}>
          Klasörü Dosyalar&apos;da aç
        </button>
        {gz > 0 && <span className="text-soft"> ({gz.toLocaleString("tr-TR")} tanesi sıkıştırılmış .gz)</span>}
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto bg-well">
        {loading && !data && <Busy label="Katalog listesi alınıyor" />}
        {error && !data && <Problem text={error} path={path} retry={() => reload()} />}
        <ul>
          {view.map((e) => (
            <li key={e.n} className="border-b border-rule/35">
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-bar/60"
                title={`/${path}${e.n}`}
                onClick={() => open("text", { path: `${path}${e.n}`, size: e.b })}
              >
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{e.n}</span>
                <span className="shrink-0 text-xs text-soft">{relativeDay(e.m)}</span>
                <span className="shrink-0 font-mono text-xs text-soft tabular-nums">{formatBytes(e.b)}</span>
              </button>
            </li>
          ))}
        </ul>
        {rows.length > 200 && (
          <div className="flex items-center justify-between gap-2 p-3">
            <button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>
              Önceki
            </button>
            <span className="text-sm tabular-nums">
              {page + 1} / {pages.toLocaleString("tr-TR")}
            </span>
            <button className="btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
              Sonraki
            </button>
          </div>
        )}
      </div>
    </>
  );
}
