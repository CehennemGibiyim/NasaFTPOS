"use client";
import { useEffect, useState } from "react";
import { classify, formatBytes, type Entry } from "@/lib/archive";
import { useApi } from "@/lib/client";
import { MISSIONS } from "@/lib/missions";
import { useDesk } from "../desk";
import { Busy, KindIcon, Problem } from "../ui";

type Result = { results: { path: string; e: Entry }[]; more: boolean };

export function SearchApp() {
  const { openPath } = useDesk();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const on = q.length >= 2;
  const { data, error, loading, reload } = useApi<Result>(on ? `/api/search?q=${encodeURIComponent(q)}` : null);
  const low = q.toLocaleLowerCase("tr");
  const missions = on
    ? MISSIONS.filter(
        (m) => m.name.toLocaleLowerCase("tr").includes(low) || m.about.toLocaleLowerCase("tr").includes(low),
      )
    : [];

  return (
    <>
      <div className="shrink-0 border-b border-rule bg-bar p-3">
        <input
          type="search"
          className="field h-10 w-full !text-base"
          placeholder="Dosya, klasör veya görev adı"
          aria-label="Dosya, klasör veya görev adı"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-well">
        {!on && (
          <p className="max-w-prose p-4 text-sm">
            Arama, bu uygulamada daha önce açılmış klasörlerin içindeki adlara bakar. NASA arşivinin tamamını
            taramaz; aradığınız dosya çıkmıyorsa önce ilgili görevin klasörünü açın.
          </p>
        )}
        {missions.length > 0 && (
          <ul className="border-b border-rule">
            {missions.map((m) => (
              <li key={m.dir}>
                <button
                  className="w-full px-4 py-2 text-left hover:bg-bar/60"
                  onClick={() => openPath(`${m.dir}/`)}
                >
                  <span className="block text-sm font-medium">{m.name}</span>
                  <span className="block text-xs text-soft">{m.about}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {on && loading && !data && <Busy label="Aranıyor" />}
        {error && <Problem text={error} retry={() => reload()} />}
        {on && data && !data.results.length && !missions.length && (
          <p className="p-4 text-sm">
            “{q}” açılmış klasörlerde bulunamadı. İlgili görev klasörünü açıp yeniden arayın.
          </p>
        )}
        <ul>
          {data?.results.map(({ path, e }) => {
            const full = path + e.n + (e.d ? "/" : "");
            return (
              <li key={full}>
                <button
                  className="flex w-full items-center gap-2.5 border-b border-rule/35 px-4 py-1.5 text-left hover:bg-bar/60"
                  onClick={() => openPath(full, e.b)}
                >
                  <KindIcon kind={e.d ? "dir" : classify(e.n)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{e.n}</span>
                    <span className="block truncate font-mono text-xs text-soft">/{path}</span>
                  </span>
                  <span className="font-mono text-xs text-soft">{e.d ? "" : formatBytes(e.b)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {data?.more && <p className="p-4 text-sm text-soft">İlk 200 sonuç gösteriliyor. Aramayı daraltın.</p>}
      </div>
    </>
  );
}
