"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { baseName, classify, formatBytes, KIND_LABEL, relativeDay, type Entry, type Kind, type Listing } from "@/lib/archive";
import { api, listUrl } from "@/lib/client";
import { useDesk } from "../desk";
import { KindIcon } from "../ui";

type Item = Entry & { path: string };

/** Bir klasörün altını kullanıcı isteğiyle, sırayla ve sınırlı sayıda okur. */
export function ScanApp({ path }: { path: string }) {
  const { openPath } = useDesk();
  const [files, setFiles] = useState<Item[]>([]);
  const [read, setRead] = useState(0);
  const [left, setLeft] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [running, setRunning] = useState(false);
  const queue = useRef<string[]>([path]);
  const ctl = useRef<AbortController | null>(null);

  const go = useCallback(async (count: number) => {
    if (ctl.current) return;
    const c = new AbortController();
    ctl.current = c;
    setRunning(true);
    for (let i = 0; i < count && queue.current.length && !c.signal.aborted; i++) {
      const dir = queue.current[0];
      try {
        const { entries } = await api<Listing>(listUrl(dir), { signal: c.signal });
        queue.current.shift();
        queue.current.push(...entries.filter((e) => e.d).map((e) => `${dir}${e.n}/`));
        setFiles((f) => [...f, ...entries.filter((e) => !e.d).map((e) => ({ ...e, path: dir + e.n }))]);
        setRead((n) => n + 1);
      } catch {
        if (c.signal.aborted) break;
        queue.current.shift();
        setSkipped((n) => n + 1);
      }
      setLeft(queue.current.length);
    }
    if (ctl.current === c) {
      ctl.current = null;
      setRunning(false);
    }
  }, []);
  const stop = () => {
    ctl.current?.abort();
    ctl.current = null;
    setRunning(false);
  };
  useEffect(() => {
    const t = setTimeout(() => go(20), 0);
    return () => {
      clearTimeout(t);
      ctl.current?.abort();
      ctl.current = null;
    };
  }, [go]);

  const sum = useMemo(() => {
    const kinds = new Map<Kind, { n: number; b: number }>();
    const exts = new Map<string, number>();
    const dirs = new Map<string, { n: number; b: number }>();
    let bytes = 0;
    for (const f of files) {
      const b = f.b ?? 0;
      bytes += b;
      const k = classify(f.n);
      const a = kinds.get(k) ?? { n: 0, b: 0 };
      kinds.set(k, { n: a.n + 1, b: a.b + b });
      const x = /\.[A-Za-z][\w]{0,7}(\.(gz|Z))?$/.exec(f.n)?.[0].toLowerCase() ?? "uzantısız";
      exts.set(x, (exts.get(x) ?? 0) + 1);
      const rest = f.path.slice(path.length);
      const d = rest.includes("/") ? rest.slice(0, rest.indexOf("/") + 1) : "(bu klasör)";
      const e = dirs.get(d) ?? { n: 0, b: 0 };
      dirs.set(d, { n: e.n + 1, b: e.b + b });
    }
    return {
      bytes,
      kinds: [...kinds].sort((a, b) => b[1].b - a[1].b),
      exts: [...exts].sort((a, b) => b[1] - a[1]).slice(0, 16),
      dirs: [...dirs].sort((a, b) => b[1].b - a[1].b).slice(0, 12),
      big: [...files].sort((a, b) => (b.b ?? 0) - (a.b ?? 0)).slice(0, 10),
      fresh: files.filter((f) => f.m).sort((a, b) => b.m!.localeCompare(a.m!)).slice(0, 10),
    };
  }, [files, path]);
  const h = "mb-1 border-b border-rule pb-1 font-cond text-base font-semibold";
  const top = Math.max(1, ...sum.dirs.map((d) => d[1].b));
  const list = (items: Item[], right: (i: Item) => string) => (
    <ul>
      {items.map((f) => (
        <li key={f.path}>
          <button
            className="flex w-full items-center gap-2 rounded-[3px] px-1 py-1 text-left text-sm hover:bg-bar"
            title={`/${f.path}`}
            onClick={() => openPath(f.path, f.b)}
          >
            <KindIcon kind={classify(f.n)} />
            <span className="min-w-0 flex-1 truncate">{f.n}</span>
            <span className="shrink-0 font-mono text-xs text-soft">{right(f)}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="shrink-0 border-b border-rule bg-bar px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-52 flex-1 text-sm" role="status">
            <b className="font-semibold">/{path}</b>: {read} klasör okundu, {files.length.toLocaleString("tr-TR")} dosya,{" "}
            {formatBytes(sum.bytes)}.{" "}
            {left > 0 ? `${left.toLocaleString("tr-TR")} klasör sırada.` : !running && read > 0 ? "Hepsi okundu." : ""}
            {skipped > 0 ? ` ${skipped} klasör okunamadı.` : ""}
          </p>
          {running ? (
            <button className="btn" onClick={stop}>
              Durdur
            </button>
          ) : (
            left > 0 && (
              <button className="btn" onClick={() => go(50)}>
                50 klasör daha oku
              </button>
            )
          )}
        </div>
        {running && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-pane">
            <div className="sweep h-full w-1/3 bg-glow" />
          </div>
        )}
      </div>
      <div className="grid min-h-0 flex-1 content-start gap-6 overflow-y-auto p-4 @2xl:grid-cols-2">
        <section>
          <h3 className={h}>Yer kaplayan klasörler</h3>
          <ul>
            {sum.dirs.map(([d, s]) => (
              <li key={d}>
                <button
                  className="w-full rounded-[3px] px-1 py-1 text-left text-sm hover:bg-bar"
                  onClick={() => openPath(d.endsWith("/") ? path + d : path)}
                >
                  <span className="flex justify-between gap-2">
                    <span className="truncate">{d}</span>
                    <span className="shrink-0 font-mono text-xs text-soft">
                      {formatBytes(s.b)}, {s.n} dosya
                    </span>
                  </span>
                  <span className="mt-1 block h-2 bg-bar">
                    <span className="block h-full bg-petrol" style={{ width: `${Math.max(0.5, (s.b / top) * 100)}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className={h}>Türler ve uzantılar</h3>
          <ul className="text-sm">
            {sum.kinds.map(([k, s]) => (
              <li key={k} className="flex items-center gap-2 py-0.5">
                <KindIcon kind={k} />
                <span className="flex-1">{KIND_LABEL[k]}</span>
                <span className="font-mono text-xs text-soft">
                  {s.n.toLocaleString("tr-TR")} dosya, {formatBytes(s.b)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 font-mono text-xs leading-relaxed text-soft">
            {sum.exts.map(([x, n]) => `${x} ${n}`).join("   ")}
          </p>
        </section>
        <section className="min-w-0">
          <h3 className={h}>En büyük dosyalar</h3>
          {list(sum.big, (f) => formatBytes(f.b))}
        </section>
        <section className="min-w-0">
          <h3 className={h}>En yeni dosyalar</h3>
          {list(sum.fresh, (f) => relativeDay(f.m))}
        </section>
        {!running && read > 0 && !files.length && (
          <p className="text-sm">Okunan klasörlerde henüz dosya yok; {baseName(path)} yalnızca alt klasör içeriyor.</p>
        )}
      </div>
    </>
  );
}
