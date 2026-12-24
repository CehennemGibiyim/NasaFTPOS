"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { classify, formatBytes, originalUrl, type Listing } from "@/lib/archive";
import { api, listUrl, loadFile, loadRaw } from "@/lib/client";
import { diskList, diskRemove, diskWrite } from "@/lib/disk";
import { INTERACTIVE, programOf, PROGRAMS } from "@/lib/programs";
import { absolute, kill, listProcs, run, Session } from "@/lib/runner";
import { useDesk } from "../desk";

type Line = { t: "in" | "out" | "err"; s: string };
type Node = { name: string; dir: boolean; size: number | null; m: string | null };

const HELP = `Yerler
  /home  diskiniz, yazılabilir        /FTP  NASA arşivi, salt okunur        /bin  programlar

Dosyalar
  ls [yer]   cd [yer]   pwd   cat <dosya>   head <dosya>   stat <ad>   find <metin>
  cp <kaynak> <hedef>   mv <ad> <yeni>   rm <dosya...>   df
  open <ad>             pencerede açar
  scan [klasör]         alt klasörlerle birlikte inceler
  wget <ad>             bilgisayarınız için indirme komutu yazar
  open <http://...>     heasarc web sayfası (örn. W3Browse katalogu) içeride açılır

Programlar
  programs              kurulu programları sıralar
  <program> [değerler]  çalıştırır.  Örnek: ftlist /FTP/heasarc/hera/sample_files/sample.table.fits HC
  man <program>         kılavuzunu açar
  ps   kill <no>        süreçler
  komut > dosya         çıktıyı /home altına yazar

clear temizler. Tab tamamlar, yukarı ok önceki komutu getirir, Ctrl+C durdurur.`;
const COMMANDS = "help ls cd pwd cat head stat find cp mv rm df open scan wget programs man ps kill uname clear".split(" ");

function tokenize(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  let open = "";
  let any = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (open) {
      if (c === open) open = "";
      else cur += c;
    } else if (c === "'" || c === '"') {
      open = c;
      any = true;
    } else if (c === "\\" && i + 1 < s.length) {
      cur += s[++i];
      any = true;
    } else if (/\s/.test(c)) {
      if (cur || any) out.push(cur);
      cur = "";
      any = false;
    } else cur += c;
  }
  if (open) throw new Error("Tırnak kapatılmamış.");
  if (cur || any) out.push(cur);
  return out;
}

const day = (t: number) => new Date(t).toISOString().slice(0, 16).replace("T", " ");

async function list(abs: string): Promise<Node[]> {
  if (abs === "/")
    return ["FTP", "bin", "home"].map((name) => ({ name, dir: true, size: null, m: null }));
  if (abs === "/bin") return PROGRAMS.map((p) => ({ name: p.id, dir: false, size: null, m: null }));
  if (abs === "/home" || abs.startsWith("/home/")) {
    const pre = abs === "/home" ? "" : `${abs.slice(6)}/`;
    const all = (await diskList()).filter((f) => f.path.startsWith(pre));
    if (pre && !all.length) throw new Error(`${abs}: böyle bir klasör yok`);
    const dirs = new Set<string>();
    const files: Node[] = [];
    for (const f of all) {
      const rest = f.path.slice(pre.length);
      if (rest.includes("/")) dirs.add(rest.slice(0, rest.indexOf("/")));
      else files.push({ name: rest, dir: false, size: f.size, m: day(f.mtime) });
    }
    return [...[...dirs].map((name) => ({ name, dir: true, size: null, m: null })), ...files];
  }
  if (abs === "/FTP" || abs.startsWith("/FTP/")) {
    const p = abs === "/FTP" ? "" : `${abs.slice(5)}/`;
    return (await api<Listing>(listUrl(p))).entries.map((e) => ({ name: e.n, dir: e.d, size: e.b, m: e.m }));
  }
  throw new Error(`${abs}: böyle bir klasör yok`);
}

async function locate(cwd: string, arg: string): Promise<Node & { abs: string; app: string }> {
  const abs = absolute(cwd, arg);
  if (["/", "/FTP", "/home", "/bin"].includes(abs)) return { name: abs, dir: true, size: null, m: null, abs, app: "" };
  const cut = abs.lastIndexOf("/");
  const node = (await list(abs.slice(0, cut) || "/")).find((n) => n.name === abs.slice(cut + 1));
  if (!node) throw new Error(`${arg}: böyle bir dosya veya klasör yok`);
  const app = abs.startsWith("/home/") ? `~/${abs.slice(6)}` : abs.slice(5) + (node.dir ? "/" : "");
  return { ...node, abs, app };
}

export function Terminal({ start }: { start?: string }) {
  const { openPath, open } = useDesk();
  const [lines, setLines] = useState<Line[]>([
    {
      t: "out",
      s: `HEASARC masaüstü kabuğu. ${PROGRAMS.length} NASA programı kurulu. Komutlar için: help\nDenemek için: ftlist /FTP/heasarc/hera/sample_files/sample.table.fits HC`,
    },
  ]);
  const [cwd, setCwd] = useState("/home");
  const [cmd, setCmd] = useState("");
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState<string | null>(null);
  const session = useRef<Session | null>(null);
  const pid = useRef<number | null>(null);
  const hist = useRef<string[]>([]);
  const at = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
    if (!busy) input.current?.focus({ preventScroll: true });
  }, [lines, busy]);

  const print = useCallback((s: string, t: Line["t"] = "out") => {
    if (s) setLines((l) => [...l.slice(-400), { t, s }]);
  }, []);
  /** Akan çıktıyı son satır kümesine ekler */
  const stream = (s: string) =>
    setLines((l) => {
      const last = l[l.length - 1];
      return last?.t === "out" && last.s.length < 200_000
        ? [...l.slice(0, -1), { t: "out", s: last.s + s }]
        : [...l, { t: "out", s }];
    });

  const talk = useCallback(
    async (line: string | null) => {
      const s = session.current!;
      const r = await s.send(line);
      const cut = r.text.lastIndexOf("\n") + 1;
      print((r.alive ? r.text.slice(0, cut) : r.text).replace(/\n$/, ""));
      if (r.error) print(r.error, "err");
      if (r.alive) setPrompt(r.text.slice(cut).trim() || `${s.prog} >`);
      else {
        session.current = null;
        setPrompt(null);
      }
    },
    [print],
  );

  const begun = useRef("");
  useEffect(() => {
    if (!start || begun.current === start || !INTERACTIVE.has(start)) return;
    begun.current = start;
    const t = setTimeout(async () => {
      print(`${cwd} $ ${start}`, "in");
      setBusy(true);
      session.current = new Session(start, [], cwd);
      await talk(null);
      setBusy(false);
      begun.current = "";
    }, 0);
    return () => clearTimeout(t);
  }, [start, cwd, print, talk]);

  const exec = async (raw: string): Promise<string | null> => {
    const words = tokenize(raw);
    const [c, ...rest] = words;
    const arg = rest[0] ?? "";
    const need = (n = 1) => {
      if (rest.length < n) throw new Error(`${c}: eksik değer. Kullanım için: help`);
    };
    const id = c.replace(/^\/bin\//, "");
    if (programOf(id)) {
      if (INTERACTIVE.has(id)) {
        session.current = new Session(id, rest, cwd);
        await talk(null);
        return null;
      }
      const job = run(id, rest, { cwd, onOut: redirect.current ? undefined : stream });
      pid.current = listProcs().at(-1)!.pid;
      print(" ");
      const { proc } = await job;
      pid.current = null;
      if (proc.error) throw new Error(proc.error);
      if (proc.state === "durduruldu") throw new Error("durduruldu");
      const made = proc.files.filter((f) => !/\.par$/.test(f)).map((f) => `/home/${f}`);
      const tail = [
        made.length ? `[yazıldı: ${made.join(", ")}]` : "",
        proc.code ? `[çıkış kodu ${proc.code}]` : "",
      ].filter(Boolean);
      if (redirect.current) return proc.out;
      return tail.join("\n");
    }
    switch (c) {
      case "help":
        return HELP;
      case "pwd":
        return cwd;
      case "ls": {
        const p = rest.find((r) => !r.startsWith("-")) ?? ".";
        const n = await locate(cwd, p);
        const es = n.dir ? await list(n.abs) : [n];
        const out = es
          .slice(0, 500)
          .map((e) => `${(e.m ?? "").padEnd(17)}${(e.size === null ? "-" : formatBytes(e.size)).padStart(9)}  ${e.name}${e.dir ? "/" : ""}`);
        if (es.length > 500) out.push(`… ${es.length - 500} öğe daha. Tamamı için: open ${p}`);
        return out.join("\n") || "(boş)";
      }
      case "cd": {
        const n = await locate(cwd, arg || "/home");
        if (!n.dir) throw new Error(`${arg}: klasör değil`);
        await list(n.abs);
        setCwd(n.abs);
        return "";
      }
      case "cat":
      case "head": {
        need();
        const n = await locate(cwd, arg);
        if (n.dir) throw new Error(`${arg}: bu bir klasör`);
        const f = await loadFile(n.app, 65536);
        if (f.bytes.subarray(0, 2000).includes(0) || /^SIMPLE  =/.test(new TextDecoder("latin1").decode(f.bytes.subarray(0, 10))))
          throw new Error(`${arg}: ikili dosya. Bakmak için: open ${arg}  veya  ftlist ${arg} HC`);
        const text = new TextDecoder("latin1").decode(f.bytes);
        if (c === "head") return text.split("\n").slice(0, 20).join("\n");
        return text + (f.partial ? "\n… (ilk 64 KB)" : "");
      }
      case "open": {
        if (/^https?:\/\//i.test(arg)) {
          open("web", { path: arg });
          return `Açıldı: ${arg}`;
        }
        const n = await locate(cwd, arg || ".");
        if (n.abs.startsWith("/home") && n.dir) open("disk");
        else if (n.abs === "/bin") open("programs");
        else if (n.abs.startsWith("/bin/")) open("program", { prog: n.name });
        else openPath(n.app, n.size);
        return `Açıldı: ${n.abs}`;
      }
      case "scan": {
        const n = await locate(cwd, arg || ".");
        if (!n.dir || !n.abs.startsWith("/FTP")) throw new Error("scan: /FTP altında bir klasör verin");
        open("scan", { path: n.app });
        return `İnceleniyor: ${n.abs}`;
      }
      case "stat": {
        need();
        const n = await locate(cwd, arg);
        return `yol      ${n.abs}\ntür      ${n.dir ? "klasör" : classify(n.name)}\nboyut    ${formatBytes(n.size)}\ndeğişim  ${n.m ?? "–"}${n.abs.startsWith("/FTP") ? `\nadres    ${originalUrl(n.app)}` : ""}`;
      }
      case "find": {
        if (arg.length < 2) throw new Error("find: en az iki harf yazın");
        const mine = (await diskList()).filter((f) => f.path.toLowerCase().includes(arg.toLowerCase()));
        const r = await api<{ results: { path: string; e: { n: string; d: boolean } }[]; more: boolean }>(
          `/api/search?q=${encodeURIComponent(arg)}`,
        );
        const all = [
          ...mine.map((f) => `/home/${f.path}`),
          ...r.results.map((x) => `/FTP/${x.path}${x.e.n}${x.e.d ? "/" : ""}`),
        ];
        return all.join("\n") || "Diskinizde ve açılmış arşiv klasörlerinde sonuç yok.";
      }
      case "cp":
      case "mv": {
        need(2);
        const n = await locate(cwd, arg);
        if (n.dir) throw new Error(`${c}: klasörler kopyalanmıyor, dosya adı verin`);
        if (c === "mv" && !n.abs.startsWith("/home/")) throw new Error("mv: arşiv salt okunur, cp kullanın");
        if (n.abs.startsWith("/bin/")) throw new Error(`${c}: /bin salt okunur`);
        let to = absolute(cwd, rest[1]);
        if (to === "/home" || rest[1].endsWith("/")) to += `/${n.name}`;
        if (!to.startsWith("/home/")) throw new Error(`${c}: hedef /home altında olmalı`);
        if (to === n.abs) return "";
        await diskWrite([{ path: to.slice(6), data: (await loadRaw(n.app)).bytes.slice() }]);
        if (c === "mv") await diskRemove([n.abs.slice(6)]);
        return to;
      }
      case "rm": {
        need();
        const all = (await diskList()).map((f) => f.path);
        const gone = rest.filter((r) => !r.startsWith("-")).flatMap((r) => {
          const abs = absolute(cwd, r);
          if (!abs.startsWith("/home/")) throw new Error(`${r}: yalnızca /home altındaki dosyalar silinebilir`);
          const p = abs.slice(6);
          const hit = p.includes("*")
            ? all.filter((x) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, "[^/]*")}$`).test(x))
            : all.filter((x) => x === p || (rest.includes("-r") && x.startsWith(`${p}/`)));
          if (!hit.length) throw new Error(`${r}: böyle bir dosya yok. Klasör silmek için: rm -r <klasör>`);
          return hit;
        });
        await diskRemove(gone);
        return `${gone.length} dosya silindi`;
      }
      case "df": {
        const fs = await diskList();
        const q = await navigator.storage?.estimate?.().catch(() => null);
        return `/home   ${fs.length} dosya, ${formatBytes(fs.reduce((a, f) => a + f.size, 0))} dolu${q?.quota ? `, ${formatBytes(q.quota)} ayrılabilir` : ""}\n/FTP    NASA arşivi, salt okunur`;
      }
      case "wget": {
        need();
        const n = await locate(cwd, arg);
        if (!n.abs.startsWith("/FTP")) throw new Error("wget: arşivden bir ad verin");
        const u = originalUrl(n.app);
        return n.dir
          ? `wget -c -r -np -nH --cut-dirs=${n.app.split("/").filter(Boolean).length} --wait=1 -e robots=off -R "index.html*" "${u}"\n# Klasör çok büyük olabilir; önce scan ile bakın.`
          : `wget -c "${u}"\n# Buradaki diskinize almak için: cp ${arg} /home/`;
      }
      case "programs":
        return PROGRAMS.map((p) => `${p.id.padEnd(12)} ${p.about}`).join("\n");
      case "man": {
        need();
        const p = programOf(arg);
        if (!p) throw new Error(`${arg}: kurulu program değil. Liste için: programs`);
        if (!p.help) return `${p.title}\n${p.about}\nKaynak: /FTP/${p.source}${INTERACTIVE.has(p.id) ? `\nProgramın içinde help yazabilirsiniz.` : ""}`;
        const html = await (await fetch(`/programs/help/${p.help}`)).text();
        return new DOMParser().parseFromString(html, "text/html").body.textContent!.replace(/\n{3,}/g, "\n\n").trim();
      }
      case "ps":
        return (
          listProcs()
            .map((p) => `${String(p.pid).padEnd(6)}${p.state.padEnd(14)}${p.prog} ${p.args.join(" ").slice(0, 80)}`)
            .join("\n") || "Bu oturumda program çalışmadı."
        );
      case "kill":
        need();
        if (!kill(Number(arg))) throw new Error(`${arg}: çalışan böyle bir süreç yok`);
        return "";
      case "uname":
        return "HEASARC masaüstü, WebAssembly. Programlar NASA kaynak kodundan derlendi ve tarayıcınızda çalışır.\nNASA sunucusunda komut çalıştırılmaz; /FTP yalnızca okunur.";
      case "clear":
        setLines([]);
        return null;
      default:
        throw new Error(`${c}: komut bulunamadı. Liste için: help`);
    }
  };

  const redirect = useRef<string | null>(null);
  const submit = async () => {
    if (busy) return;
    const raw = cmd;
    setCmd("");
    print(`${prompt ?? `${cwd} $`} ${raw}`, "in");
    if (!raw.trim() && !session.current) return;
    if (raw.trim()) {
      hist.current.push(raw);
      at.current = hist.current.length;
    }
    setBusy(true);
    try {
      if (session.current) await talk(raw);
      else {
        // "PHA > 5" gibi tırnaklı ifadelerle karışmasın diye yalnızca sondaki yalın > aranır
        const m = /^((?:[^'"]|'[^']*'|"[^"]*")*?)\s>\s*(\S+)\s*$/.exec(raw);
        redirect.current = m ? m[2] : null;
        const out = await exec(m ? m[1] : raw);
        if (redirect.current && out !== null) {
          const to = absolute(cwd, redirect.current);
          const path = to.startsWith("/home/") ? to.slice(6) : to.split("/").pop()!;
          await diskWrite([{ path, data: new TextEncoder().encode(out) }]);
          print(`[yazıldı: /home/${path}]`);
        } else if (out) print(out);
      }
    } catch (e) {
      print((e as Error).message, "err");
    }
    redirect.current = null;
    setBusy(false);
  };

  const complete = async () => {
    const m = /^(.*\s)?(\S*)$/.exec(cmd);
    if (!m || session.current) return;
    const word = m[2];
    try {
      let hits: { name: string; dir: boolean }[];
      let head = "";
      let stem = word;
      if (!m[1] && !word.includes("/"))
        hits = [...COMMANDS, ...PROGRAMS.map((p) => p.id)].map((name) => ({ name, dir: false }));
      else {
        const eq = /^\w+=/.exec(word)?.[0] ?? "";
        const cut = Math.max(word.lastIndexOf("/") + 1, eq.length);
        head = word.slice(0, cut);
        stem = word.slice(cut);
        hits = await list(absolute(cwd, head.slice(eq.length) || "."));
      }
      hits = hits.filter((h) => h.name.startsWith(stem));
      if (!hits.length) return;
      let common = hits[0].name;
      for (const h of hits) while (!h.name.startsWith(common)) common = common.slice(0, -1);
      if (hits.length === 1) common += hits[0].dir ? "/" : m[1] ? "" : " ";
      else if (common === stem) print(hits.slice(0, 80).map((h) => h.name + (h.dir ? "/" : "")).join("  "));
      setCmd((m[1] ?? "") + head + common);
    } catch {
      /* tamamlanacak bir şey yok */
    }
  };

  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey && (e.key === "c" || e.key === "d") && !window.getSelection()?.toString()) {
      e.preventDefault();
      const running = listProcs().find((p) => !p.ended && (p.pid === pid.current || p.prog === session.current?.prog));
      if (busy && running) kill(running.pid);
      else if (session.current) {
        session.current = null;
        setPrompt(null);
        print("^C", "in");
      } else setCmd("");
    } else if (busy) return;
    else if (e.key === "Enter") submit();
    else if (e.key === "Tab" && !e.shiftKey && cmd) {
      e.preventDefault();
      complete();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      at.current = Math.max(0, Math.min(hist.current.length, at.current + (e.key === "ArrowUp" ? -1 : 1)));
      setCmd(hist.current[at.current] ?? "");
    }
  };

  return (
    <div
      className="min-h-0 flex-1 overflow-auto bg-lab p-3 font-mono text-[0.8125rem] leading-relaxed text-[#d5e6e2]"
      onClick={() => !window.getSelection()?.toString() && input.current?.focus({ preventScroll: true })}
    >
      <div aria-live="polite">
        {lines.map((l, i) => (
          <pre
            key={i}
            className={`font-mono break-words whitespace-pre-wrap ${
              l.t === "in" ? "text-glow" : l.t === "err" ? "text-[#ff8f75]" : ""
            }`}
          >
            {l.s}
          </pre>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <span className="max-w-[60%] shrink-0 truncate text-glow">{prompt ?? `${cwd} $`}</span>
        {busy && <span role="status">çalışıyor…</span>}
        <input
          ref={input}
          aria-label="Komut"
          className="min-w-0 flex-1 bg-transparent text-white caret-glow focus-visible:!outline-none"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          readOnly={busy}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={key}
        />
      </div>
      <div ref={end} />
    </div>
  );
}
