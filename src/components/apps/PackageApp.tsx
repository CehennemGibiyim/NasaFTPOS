"use client";
import { useMemo, useState } from "react";
import { baseName, classify, formatBytes } from "@/lib/archive";
import { bundledRelPath } from "@/lib/bundled";
import { loadRaw, useLoad } from "@/lib/client";
import { diskWrite, tempPut } from "@/lib/disk";
import { unpack } from "@/lib/unpack";
import { useDesk } from "../desk";
import { Busy, FileBar, KindIcon, Problem } from "../ui";

const LIMIT = 40 * 1024 * 1024;
const HEAD = 10 * 1024 * 1024;

export function PackageApp({ path, size }: { path: string; size?: number | null }) {
  const { openPath, open } = useDesk();
  const name = baseName(path);
  const [dir, setDir] = useState("");
  const [q, setQ] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const { data, error, retry } = useLoad(path, async (s) => {
    // Boyut bilinmiyorsa (örneğin kısayoldan) önce küçük bir istekle öğrenilir
    const total = size ?? (await loadRaw(path, 1024, s)).total;
    const f = await loadRaw(path, total > LIMIT ? HEAD : undefined, s);
    const members = await unpack(name, f.bytes, f.partial);
    return { members, partial: f.partial, total: f.total };
  });

  const view = useMemo(() => {
    const all = data?.members ?? [];
    if (q) return { dirs: [] as [string, number][], files: all.filter((m) => m.path.toLowerCase().includes(q.toLowerCase())) };
    const dirs = new Map<string, number>();
    const files = [];
    for (const m of all) {
      if (!m.path.startsWith(dir)) continue;
      const rest = m.path.slice(dir.length);
      const cut = rest.indexOf("/");
      if (cut < 0) files.push(m);
      else dirs.set(rest.slice(0, cut), (dirs.get(rest.slice(0, cut)) ?? 0) + 1);
    }
    return { dirs: [...dirs].sort(), files };
  }, [data, dir, q]);

  const extract = async () => {
    const list = (data?.members ?? []).filter((m) => m.path.startsWith(dir) && m.data.length === m.size);
    const bytes = list.reduce((a, m) => a + m.size, 0);
    if (bytes > 200 * 1024 * 1024 || list.length > 3000) {
      setNote("Bu kadar dosya bir seferde çıkarılamıyor. Bir alt klasöre girip yeniden deneyin.");
      return;
    }
    const root = name.replace(/\.(tar|tgz|zip|conda|gz|Z)/gi, "");
    setNote("Çıkarılıyor");
    try {
      await diskWrite(list.map((m) => ({ path: `${root}/${m.path}`, data: m.data.slice() })));
      setNote(`${list.length} dosya /home/${root} altına çıkarıldı.`);
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  const row = "flex w-full items-center gap-2 border-b border-rule/35 px-3 py-1.5 text-left text-sm hover:bg-bar/60";
  const crumbs = dir.split("/").filter(Boolean);

  return (
    <>
      <FileBar path={path} size={size ?? data?.total} />
      {error && <Problem text={error} path={path} retry={retry} />}
      {!data && !error && <Busy label="Paket indirilip açılıyor" />}
      {data && (
        <>
          {bundledRelPath(path) && (
            <p className="shrink-0 border-b border-rule bg-glow/15 px-3 py-1.5 text-xs text-soft">
              Bu yerleşik paket, paket açma akışını göstermek için küçük bir örnek arşivdir; tam NASA kaynak dağıtımı değildir.
            </p>
          )}
          {data.partial && (
            <p className="shrink-0 border-b border-rule bg-glow/25 px-3 py-1.5 text-xs">
              Paket {formatBytes(data.total)}. Yalnızca ilk {formatBytes(HEAD)} bölümündeki dosyalar listeleniyor.
            </p>
          )}
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule px-2 py-1.5">
            <input
              type="search"
              className="field min-w-32 flex-1"
              placeholder={`${data.members.length.toLocaleString("tr-TR")} dosyada ara`}
              aria-label="Pakette ara"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button className="btn" onClick={extract}>
              {dir ? "Bu klasörü diske çıkar" : "Hepsini diske çıkar"}
            </button>
          </div>
          {note && (
            <p role="status" className="flex shrink-0 items-center gap-2 border-b border-rule px-3 py-1.5 text-xs">
              {note}
              {note.includes("/home/") && (
                <button className="text-petrol underline" onClick={() => open("disk")}>
                  Diskimi aç
                </button>
              )}
            </p>
          )}
          {dir && !q && (
            <nav aria-label="Paket içi konum" className="shrink-0 border-b border-rule px-3 py-1.5 font-mono text-xs">
              <button className="text-petrol underline" onClick={() => setDir("")}>
                {name}
              </button>
              {crumbs.map((c, i) => (
                <span key={i}>
                  {" / "}
                  <button className="text-petrol underline" onClick={() => setDir(`${crumbs.slice(0, i + 1).join("/")}/`)}>
                    {c}
                  </button>
                </span>
              ))}
            </nav>
          )}
          <ul className="min-h-0 flex-1 overflow-y-auto bg-well">
            {view.dirs.map(([d, n]) => (
              <li key={d}>
                <button className={row} onClick={() => setDir(`${dir}${d}/`)}>
                  <KindIcon kind="dir" />
                  <span className="min-w-0 flex-1 truncate">{d}</span>
                  <span className="text-xs text-soft">{n} dosya</span>
                </button>
              </li>
            ))}
            {view.files.slice(0, 1000).map((m, i) => (
              <li key={`${i}${m.path}`}>
                <button className={row} onClick={() => openPath(tempPut(`${name}/${m.path}`, m.data), m.size)}>
                  <KindIcon kind={classify(baseName(m.path))} />
                  <span className="min-w-0 flex-1 truncate">{q ? m.path : m.path.slice(dir.length)}</span>
                  <span className="font-mono text-xs text-soft">
                    {m.data.length < m.size ? "eksik " : ""}
                    {formatBytes(m.size)}
                  </span>
                </button>
              </li>
            ))}
            {!view.dirs.length && !view.files.length && <li className="p-4 text-sm">Eşleşen dosya yok.</li>}
            {view.files.length > 1000 && <li className="p-3 text-sm text-soft">İlk 1000 dosya gösteriliyor. Aramayı daraltın.</li>}
          </ul>
        </>
      )}
    </>
  );
}
