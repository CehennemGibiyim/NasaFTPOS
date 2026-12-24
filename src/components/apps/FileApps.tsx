"use client";
import { useMemo, useState } from "react";
import { baseName, classify, formatBytes, isLocal, KIND_LABEL, originalUrl } from "@/lib/archive";
import { loadFile, loadRaw, useLoad } from "@/lib/client";
import { saveToComputer } from "@/lib/disk";
import { useDesk } from "../desk";
import { Busy, FileBar, KindIcon, Problem } from "../ui";

type P = { path: string; size?: number | null };
const TEXT_CAP = 512 * 1024;

export function TextApp({ path, size }: P) {
  const [q, setQ] = useState("");
  const [wrap, setWrap] = useState(true);
  const html = /\.html?$/i.test(path);
  const [page, setPage] = useState(html);
  const { data, error, retry } = useLoad(path, async (s) => {
    const f = await loadFile(path, TEXT_CAP, s);
    if (f.bytes.subarray(0, 4000).includes(0))
      throw new Error("Bu dosya metin değil, ikili veri içeriyor. Dosyayı indirip uygun programla açabilirsiniz.");
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(f.bytes);
    } catch {
      text = new TextDecoder("latin1").decode(f.bytes);
    }
    return { text: text.slice(0, 2_000_000), partial: f.partial, total: f.total };
  });
  const lines = useMemo(() => data?.text.split(/\r?\n/) ?? [], [data]);
  const hits = q.length > 1 ? lines.filter((l) => l.toLowerCase().includes(q.toLowerCase())) : null;

  return (
    <>
      <FileBar path={path} size={size}>
        {html && (
          <button className="btn" aria-pressed={page} onClick={() => setPage(!page)}>
            Sayfa
          </button>
        )}
        <button className="btn" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>
          Kaydır
        </button>
      </FileBar>
      <div className="flex shrink-0 items-center gap-3 border-b border-rule px-2 py-1.5 text-xs text-soft">
        <input
          type="search"
          className="field min-w-0 flex-1"
          placeholder="Satırlarda ara"
          aria-label="Satırlarda ara"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {data && (
          <span className="shrink-0">
            {hits ? `${hits.length} eşleşme` : `${lines.length.toLocaleString("tr-TR")} satır`}
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-white">
        {error && <Problem text={error} path={path} retry={retry} />}
        {!data && !error && <Busy label="Dosya alınıyor" />}
        {data && page && (
          <iframe title={baseName(path)} sandbox="" srcDoc={data.text} className="size-full bg-white" />
        )}
        {data && !page && (
          <pre className={`p-4 font-mono text-xs leading-relaxed ${wrap ? "break-words whitespace-pre-wrap" : ""}`}>
            {(hits ?? lines).join("\n")}
          </pre>
        )}
      </div>
      {data?.partial && (
        <p className="shrink-0 border-t border-rule bg-glow/25 px-3 py-1.5 text-xs">
          Dosyanın ilk {formatBytes(TEXT_CAP)} bölümü gösteriliyor. Tamamı {formatBytes(data.total)}.
        </p>
      )}
    </>
  );
}

export function PdfApp({ path, size }: P) {
  const { data, error, retry } = useLoad(path, async (s) => {
    const f = await loadRaw(path, undefined, s);
    return URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: "application/pdf" }));
  });
  return (
    <>
      <FileBar path={path} size={size} />
      {error && <Problem text={error} path={path} retry={retry} />}
      {!data && !error && <Busy label="PDF alınıyor" />}
      {data && <iframe title={baseName(path)} src={data} className="min-h-0 w-full flex-1 bg-white" />}
    </>
  );
}

export function InfoApp({ path, size }: P) {
  const { open } = useDesk();
  const [note, setNote] = useState("");
  const kind = classify(baseName(path));
  const download = async () => {
    try {
      saveToComputer(baseName(path), (await loadRaw(path)).bytes);
      setNote("İndirme başlatıldı.");
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  return (
    <>
      <FileBar path={path} size={size} />
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="flex items-start gap-3">
          <KindIcon kind={kind} className="size-9" />
          <div className="min-w-0">
            <h3 className="font-medium break-all">{baseName(path)}</h3>
            <p className="text-sm text-soft">
              {KIND_LABEL[kind]}, {size == null ? "boyutu bilinmiyor" : formatBytes(size)}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm">
          Bu tür için yerleşik önizleme yok. Dosyayı bilgisayarınıza indirip kendi programınızda açabilirsiniz;
          NASA&apos;daki özgün bağlantı da isteğe bağlıdır.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn" onClick={download}>Bilgisayara indir</button>
          <button className="btn" onClick={() => open("text", { path, size })}>
            Metin olarak dene
          </button>
          {!isLocal(path) && (
            <a className="btn" href={originalUrl(path)} target="_blank" rel="noreferrer">
              NASA&apos;da aç
            </a>
          )}
        </div>
        {note && <p role="status" className="mt-3 text-sm text-soft">{note}</p>}
      </div>
    </>
  );
}
