"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { Busy, Problem } from "../ui";

type Page = { url: string; type: string; text: string; total: number };

const EXAMPLE = "https://heasarc.gsfc.nasa.gov/W3Browse/einstein/sssraw.html";

export function WebApp({ path }: { path?: string }) {
  const [url, setUrl] = useState(path ?? EXAMPLE);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"sayfa" | "metin">("sayfa");

  const go = async (u: string) => {
    setBusy(true);
    setError(null);
    setPage(null);
    try {
      const p = await api<Page>(`/api/web?url=${encodeURIComponent(u)}`);
      setPage(p);
      if (!/html/i.test(p.type)) setMode("metin");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const html = page && /html/i.test(page.type);
  const loaded = useRef(false);
  useEffect(() => {
    if (path && !loaded.current) {
      loaded.current = true;
      void go(path);
    }
  }, [path]);
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule bg-bar p-2">
        <input
          className="field min-w-40 flex-1 font-mono !text-xs"
          aria-label="heasarc.gsfc.nasa.gov adresi"
          placeholder="https://heasarc.gsfc.nasa.gov/W3Browse/…"
          value={url}
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go(url)}
        />
        <button className="btn" disabled={busy || !url} onClick={() => go(url)}>
          {busy ? "Alınıyor" : "Aç"}
        </button>
        {page && (
          <>
            {html && (
              <button className="btn" aria-pressed={mode === "sayfa"} onClick={() => setMode("sayfa")}>
                Sayfa
              </button>
            )}
            <button className="btn" aria-pressed={mode === "metin"} onClick={() => setMode("metin")}>
              Kaynak
            </button>
            <a className="btn" href={page.url} target="_blank" rel="noreferrer">
              NASA&apos;da aç
            </a>
          </>
        )}
      </div>
      <p className="shrink-0 border-b border-rule/60 px-3 py-1.5 text-xs text-soft">
        Yalnızca heasarc.gsfc.nasa.gov adresleri açılır; robots.txt&apos;te kapalı bölümler (cgi-bin, xamin vb.) reddedilir.
        W3Browse sorgularındaki <code>|tarih|tarih</code> eki sayfanın kendisini değil sorguyu gösterir; bu yüzden uzantıdan
        öncesi alınır.
      </p>
      <div className="min-h-0 flex-1 overflow-auto bg-white">
        {busy && <Busy label="Sayfa alınıyor" />}
        {error && <Problem text={error} retry={() => go(url)} />}
        {page && mode === "sayfa" && html && (
          <iframe title={page.url} sandbox="" srcDoc={page.text} className="size-full bg-white" />
        )}
        {page && (mode === "metin" || !html) && (
          <pre className="p-4 font-mono text-xs break-words whitespace-pre-wrap">
            {page.text}
            {page.total > 2_000_000 ? `\n… (toplam ${page.total.toLocaleString("tr-TR")} bayt)` : ""}
          </pre>
        )}
      </div>
    </>
  );
}
