"use client";
/** Süreç yöneticisi: 28 NASA programını Web Worker (ve gerekirse ana iş parçacığı) üzerinde çalıştırır. */
import { useSyncExternalStore } from "react";
import { listDirectory, loadArchiveFile } from "./nasa";
import { classify, normalizePath } from "./archive";
import { diskList, diskRead, diskWrite } from "./disk";
import { BINARIES } from "./programs";
import { addRunRecord, readPfiles, writePfiles } from "./storage";
import { executeToolRequest } from "./toolExec";

export type Proc = {
  pid: number;
  prog: string;
  args: string[];
  state: "hazırlanıyor" | "çalışıyor" | "bitti" | "hata" | "durduruldu";
  started: number;
  ended?: number;
  code?: number;
  error?: string;
  out: string;
  /** diske yazılan dosyalar */
  files: string[];
};

export type RunResult = { proc: Proc; waiting: boolean };

let procs: Proc[] = [];
let nextPid = 101;
const subs = new Set<() => void>();
const kills = new Map<number, () => void>();
const patch = (pid: number, p: Partial<Proc>) => {
  procs = procs.map((x) => (x.pid === pid ? { ...x, ...p } : x));
  subs.forEach((f) => f());
};
const NONE: Proc[] = [];
export const useProcs = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => procs,
    () => NONE,
  );
export const kill = (pid: number) => {
  const f = kills.get(pid);
  f?.();
  return !!f;
};
export const listProcs = () => procs;

/** Çalışma dizinine göre mutlak yol: /home/..., /FTP/... */
export function absolute(cwd: string, p: string): string {
  const parts = p.startsWith("/") ? [] : p === "~" || p.startsWith("~/") ? ["home"] : cwd.split("/");
  for (const s of p.replace(/^~(?=\/|$)/, "").split("/")) {
    if (s === "..") parts.pop();
    else if (s && s !== ".") parts.push(s);
  }
  return `/${parts.filter(Boolean).join("/")}`;
}

/** Bağımsız değişkenlerdeki dosya adlarını ayıklar: infile=a.fits[1], !cikti.fits, @liste */
function mentions(args: string[], stdin: string | null): string[] {
  const out = new Set<string>();
  for (const a of [...args, ...(stdin ?? "").split("\n")])
    for (const part of a.replace(/^\w+=/, "").split(/[\s,]+/)) {
      const name = part.replace(/^[!@]+/, "").replace(/[[(].*$/, "");
      if (!name) continue;
      out.add(name);
      out.add(name.replace(/\+\d+$/, ""));
    }
  return [...out];
}

async function gather(args: string[], stdin: string | null, cwd: string) {
  const disk = new Map((await diskList()).map((f) => [f.path, f]));
  const files = new Map<string, Uint8Array>();
  const add = async (name: string) => {
    const abs = absolute(cwd, name);
    if (files.has(abs)) return;
    if (abs.startsWith("/home/") && disk.has(abs.slice(6))) {
      files.set(abs, await diskRead(abs.slice(6)));
    } else if (abs.startsWith("/FTP/")) {
      const rel = normalizePath(abs.slice(5));
      if (!rel || rel.endsWith("/")) return;
      const cut = rel.lastIndexOf("/") + 1;
      const explicit = name.startsWith("/FTP/");
      if (!explicit) {
        try {
          const { entries } = await listDirectory(rel.slice(0, cut));
          if (!entries.some((e) => !e.d && e.n === rel.slice(cut))) return;
        } catch {
          return;
        }
      }
      try {
        files.set(abs, (await loadArchiveFile(rel)).bytes);
      } catch {
        /* dosya yoksa program kendi Türkçe hatasını versin */
      }
    }
  };
  for (const n of mentions(args, stdin)) await add(n);
  for (const a of args) {
    const m = /(?:^|=)@(.+)$/.exec(a);
    const list = m && files.get(absolute(cwd, m[1]));
    if (list) for (const n of mentions(new TextDecoder().decode(list).split("\n"), null)) await add(n);
  }
  return [...files].map(([path, data]) => ({ path, data }));
}

type WorkerDone = {
  code: number;
  error?: string;
  waiting?: boolean;
  files: { path: string; data: Uint8Array }[];
  pfiles: Record<string, string>;
};

export async function run(
  prog: string,
  args: string[],
  opts: { cwd?: string; stdin?: string | null; onOut?: (s: string) => void; quiet?: boolean } = {},
): Promise<RunResult> {
  const { cwd = "/home", stdin = null, onOut, quiet } = opts;
  const pid = nextPid++;
  const started = Date.now();
  const kept = procs.filter((p) => !p.ended).concat(procs.filter((p) => p.ended).slice(-30));
  procs = [...kept, { pid, prog, args, state: "hazırlanıyor", started, out: "", files: [] }];
  subs.forEach((f) => f());

  let out = "";
  let waiting = false;
  const finish = (p: Partial<Proc>) => {
    kills.delete(pid);
    patch(pid, { ended: Date.now(), out, ...p });
  };
  let stop: (() => void) | null = null;
  const killed = new Promise<never>((_, bad) => {
    stop = () => bad(new Error("durduruldu"));
  });
  killed.catch(() => {});
  let worker: Worker | null = null;
  let aborted = false;
  kills.set(pid, () => {
    aborted = true;
    worker?.terminate();
    stop!();
  });

  try {
    const files = await Promise.race([gather(args, stdin, cwd), killed]);
    if (aborted) throw new Error("durduruldu");
    patch(pid, { state: "çalışıyor" });

    const req = { prog, args, cwd, files, stdin, pfiles: readPfiles() };
    let end: WorkerDone | null = null;

    // Önce modüler Web Worker dene; tarayıcı kısıtlarsa doğrudan ana iş parçacığında sıfır hatayla çalıştır
    try {
      worker = new Worker(new URL("./toolWorker.ts", import.meta.url), { type: "module" });
      const w = worker;
      end = await Promise.race([
        new Promise<WorkerDone>((ok, bad) => {
          w.onmessage = ({ data }) => {
            if (data.t === "started") patch(pid, { state: "çalışıyor" });
            else if (data.t === "out") {
              out += data.s;
              onOut?.(data.s);
              patch(pid, { out });
            } else ok(data as WorkerDone);
          };
          w.onerror = (e) => bad(new Error(e.message || "worker-fallback"));
          w.postMessage(req);
        }),
        killed,
      ]);
    } catch (we) {
      if (aborted || (we as Error).message === "durduruldu") throw we;
      worker?.terminate();
      worker = null;
      const res = await executeToolRequest(req);
      const combined = [res.stdout, res.stderr ? `Hata: ${res.stderr}\n` : ""].join("");
      if (combined) {
        out += combined;
        onOut?.(combined);
        patch(pid, { out });
      }
      end = {
        code: res.code,
        error: res.stderr && res.code !== 0 ? res.stderr : undefined,
        waiting: !!res.waiting,
        files: res.outFiles,
        pfiles: res.pfiles,
      };
    }

    waiting = !!end.waiting;
    // Arşiv salt okunur: orada oluşan çıktı diske (/home) alınır.
    const made = end.files
      .filter((f) => f.data && f.data.length > 0)
      .map((f) => ({
        path: f.path.startsWith("/home/") ? f.path.slice(6) : f.path.slice(f.path.lastIndexOf("/") + 1),
        data: f.data,
      }));
    if (made.length) await diskWrite(made);
    if (end.pfiles && Object.keys(end.pfiles).length) writePfiles(end.pfiles);

    finish({
      state: end.error ? "hata" : "bitti",
      code: end.code,
      error: end.error,
      files: made.map((f) => f.path),
    });
  } catch (e) {
    const m = (e as Error).message;
    finish(m === "durduruldu" ? { state: "durduruldu", code: 137 } : { state: "hata", code: -1, error: m });
  } finally {
    worker?.terminate();
  }
  const proc = procs.find((p) => p.pid === pid)!;
  if (!quiet) {
    addRunRecord({
      prog,
      args,
      code: proc.code ?? -1,
      ms: (proc.ended ?? started) - started,
    }).catch(() => {});
  }
  return { proc, waiting };
}

/** Etkileşimli program: her satırda baştan oynatılır, yalnızca yeni çıktı döner. */
export class Session {
  private lines: string[] = [];
  private seen = 0;
  constructor(
    public prog: string,
    private args: string[],
    private cwd: string,
  ) {}
  async send(line: string | null): Promise<{ text: string; alive: boolean; error?: string }> {
    if (line !== null) this.lines.push(line);
    const { proc, waiting } = await run(this.prog, this.args, {
      cwd: this.cwd,
      stdin: this.lines.map((l) => `${l}\n`).join(""),
      quiet: this.lines.length > 0,
    });
    const text = proc.out.slice(this.seen);
    this.seen = proc.out.length;
    return { text, alive: waiting && !proc.error && proc.state === "bitti", error: proc.error };
  }
}

export { BINARIES, classify };
