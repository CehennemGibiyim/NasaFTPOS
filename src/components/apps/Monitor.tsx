"use client";
import { useEffect, useState } from "react";
import { formatBytes } from "@/lib/archive";
import { useApi } from "@/lib/client";
import { useDisk } from "@/lib/disk";
import { kill, useProcs } from "@/lib/runner";
import { useDesk, useWindows } from "../desk";
import { Problem } from "../ui";

type Status = { ok: boolean; latency: number; active: number; queued: number; deskId?: string };
type Past = { items: { id: number; prog: string; args: string[]; code: number; ms: number; createdAt: string }[] };

export function Monitor() {
  const { open } = useDesk();
  const { wins, focus, close } = useWindows();
  const procs = useProcs();
  const disk = useDisk();
  const status = useApi<Status>("/api/status");
  const past = useApi<Past>("/api/runs");
  const [now, setNow] = useState(() => Date.now());
  const [quota, setQuota] = useState<StorageEstimate | null>(null);
  const [view, setView] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const ended = procs.filter((p) => p.ended).length;
  const { reload } = past;
  const { reload: poll } = status;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    const s = setInterval(() => !document.hidden && poll(), 5000);
    return () => {
      clearInterval(t);
      clearInterval(s);
    };
  }, [poll]);
  useEffect(() => {
    navigator.storage?.estimate?.().then(setQuota).catch(() => {});
  }, [disk]);
  useEffect(() => {
    if (!ended) return;
    const t = setTimeout(() => reload(), 600);
    return () => clearTimeout(t);
  }, [ended, reload]);

  const secs = (a: number, b = now) => `${Math.max(0, (b - a) / 1000).toFixed(1)} sn`;
  const h = "mb-1 border-b border-rule pb-1 font-cond text-base font-semibold";
  const shown = procs.find((p) => p.pid === view);

  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm @xl:grid-cols-4">
        <div>
          <dt className="text-xs text-soft">Çalışan program</dt>
          <dd className="font-mono text-lg">{procs.length - ended}</dd>
        </div>
        <div>
          <dt className="text-xs text-soft">Açık pencere</dt>
          <dd className="font-mono text-lg">{wins.length}</dd>
        </div>
        <div>
          <dt className="text-xs text-soft">Disk</dt>
          <dd className="font-mono text-lg">{formatBytes(disk.reduce((a, f) => a + f.size, 0))}</dd>
          {quota?.quota && <dd className="text-xs text-soft">Tarayıcının verdiği yer {formatBytes(quota.quota)}</dd>}
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-soft">Masaüstü kimliği</dt>
          <dd className="flex items-center gap-2 font-mono text-xs">
            <span className="truncate" title={status.data?.deskId}>{status.data?.deskId ?? "…"}</span>
            {status.data?.deskId && (
              <button
                className="btn !min-h-6 !px-1.5 !text-xs"
                onClick={() => {
                  navigator.clipboard?.writeText(status.data!.deskId!).then(() => setCopied(true));
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? "Kopyalandı" : "Kopyala"}
              </button>
            )}
          </dd>
          <dd className="text-xs text-soft">Yer imleri ve geçmiş bu kimlikle tutulur</dd>
        </div>
        <div>
          <dt className="text-xs text-soft">NASA bağlantısı</dt>
          <dd className="font-mono text-lg">{status.data ? (status.data.ok ? `${status.data.latency} ms` : "yok") : "…"}</dd>
          {status.data && (
            <dd className="text-xs text-soft">
              {status.data.active} etkin, {status.data.queued} bekleyen istek
            </dd>
          )}
        </div>
      </dl>

      <section>
        <h3 className={h}>Programlar</h3>
        {!procs.length && (
          <p className="text-sm">
            Bu oturumda program çalıştırılmadı.{" "}
            <button className="text-petrol underline" onClick={() => open("programs")}>
              Programları aç
            </button>
          </p>
        )}
        <ul>
          {[...procs].reverse().map((p) => (
            <li key={p.pid} className="flex items-center gap-3 border-b border-rule/40 py-1 text-sm">
              <span className="w-10 shrink-0 font-mono text-xs text-soft">{p.pid}</span>
              <button className="min-w-0 flex-1 text-left hover:underline" onClick={() => setView(view === p.pid ? null : p.pid)}>
                <span className="font-medium">{p.prog}</span>{" "}
                <span className="font-mono text-xs break-all text-soft">{p.args.join(" ").slice(0, 160)}</span>
              </button>
              <span className="shrink-0 text-xs">
                {p.state}
                {p.code ? ` (${p.code})` : ""}
              </span>
              <span className="w-16 shrink-0 text-right font-mono text-xs">{secs(p.started, p.ended)}</span>
              {!p.ended && (
                <button className="btn" onClick={() => kill(p.pid)}>
                  Sonlandır
                </button>
              )}
            </li>
          ))}
        </ul>
        {shown && (
          <pre className="mt-2 max-h-60 overflow-auto rounded-[3px] bg-lab p-3 font-mono text-xs text-[#d5e6e2]">
            {shown.out || "(çıktı yok)"}
            {shown.error ? `\n${shown.error}` : ""}
          </pre>
        )}
      </section>

      <section>
        <h3 className={h}>Pencereler</h3>
        <ul>
          {wins.map((w) => (
            <li key={w.id} className="flex items-center gap-2 border-b border-rule/40 py-1 text-sm">
              <button className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => focus(w.id)}>
                {w.title}
              </button>
              {w.min && <span className="text-xs text-soft">küçültülmüş</span>}
              <button className="btn" onClick={() => close(w.id)}>
                Kapat
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className={h}>Geçmiş çalıştırmalar</h3>
        {past.error && <Problem text={past.error} retry={() => reload()} />}
        {past.data && !past.data.items.length && <p className="text-sm text-soft">Kayıt yok.</p>}
        <ul>
          {past.data?.items.map((r) => (
            <li key={r.id} className="flex items-baseline gap-3 border-b border-rule/40 py-1 text-sm">
              <button className="min-w-0 flex-1 text-left hover:underline" onClick={() => open("program", { prog: r.prog })}>
                <span className="font-medium">{r.prog}</span>{" "}
                <span className="font-mono text-xs break-all text-soft">{r.args.join(" ").slice(0, 160)}</span>
              </button>
              <span className="shrink-0 text-xs text-soft">
                {r.code === 0 ? "tamam" : `kod ${r.code}`}, {(r.ms / 1000).toFixed(1)} sn
              </span>
              <span className="shrink-0 text-xs text-soft">
                {new Date(r.createdAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
