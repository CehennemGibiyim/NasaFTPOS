"use client";
import { useId, useMemo, useRef, useState } from "react";
import { showPath } from "@/lib/archive";
import { useLoad } from "@/lib/client";
import { useDisk } from "@/lib/disk";
import { assetUrl } from "@/lib/paths";
import { readPfiles } from "@/lib/storage";
import instruments from "@/lib/instruments.json";
import {
  IMAGE,
  INTERACTIVE,
  parseParFile,
  programOf,
  PROGRAMS,
  TABLE,
  type Field,
  type Program,
  type Values,
} from "@/lib/programs";
import { kill, run, useProcs } from "@/lib/runner";
import { useDesk } from "../desk";
import { Busy, Problem } from "../ui";

let seed: Promise<Record<string, string>> | null = null;
const loadSeed = () =>
  (seed ??= fetch(assetUrl("programs/seed.json"))
    .then((r) => {
      if (!r.ok) throw new Error("Parametre dosyaları alınamadı.");
      return r.json();
    })
    .catch((e) => {
      seed = null;
      throw e;
    }));

const shell = (a: string) => (/^[\w./:=+@%,-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`);

/** ~/a.fits → /home/a.fits, rosat/a.fits → /FTP/rosat/a.fits */
const mount = (p: string) =>
  p.startsWith("/FTP/") || p.startsWith("/home/") ? p : p.startsWith("~/") ? `/home/${p.slice(2)}` : `/FTP/${p.replace(/^\/+/, "")}`;

export function ProgramRunner({ prog, path }: { prog: string; path?: string }) {
  const [id, setId] = useState(prog);
  const p = programOf(id)!;
  const { data, error, retry } = useLoad(id, async () => {
    if (p.fields)
      return {
        fields: p.fields.map((f) =>
          f.key === "inst" ? { ...f, options: instruments.map((i): [string, string] => [i.toLowerCase(), i]) } : f,
        ),
        outputs: [] as string[],
      };
    return parseParFile(p, (await loadSeed())[`/syspfiles/${id}.par`] ?? "");
  });

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-rule bg-bar p-2">
        <select className="field min-w-0 flex-1" aria-label="Program" value={id} onChange={(e) => setId(e.target.value)}>
          {PROGRAMS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title}
            </option>
          ))}
        </select>
      </div>
      {error && <Problem text={error} retry={retry} />}
      {!data && !error && <Busy label="Program hazırlanıyor" />}
      {data && <Form key={id} p={p} fields={data.fields} outputs={data.outputs} path={path} />}
    </>
  );
}

function initial(p: Program, fields: Field[], path?: string): Values {
  const v: Values = {};
  for (const f of fields) v[f.key] = p.example?.[f.key] ?? f.def;
  const first = fields.find((f) => f.type === "file");
  if (path && first) {
    // Örnekteki [EVENTS] eki yalnızca örnek dosyaya aittir
    v[first.key] = mount(path);
  }
  return v;
}

function Form({ p, fields, outputs, path }: { p: Program; fields: Field[]; outputs: string[]; path?: string }) {
  const { open, openPath } = useDesk();
  const disk = useDisk();
  const procs = useProcs();
  const [v, setV] = useState<Values>(() => initial(p, fields, path));
  const [pid, setPid] = useState<number | null>(null);
  const [results, setResults] = useState<[string, string][]>([]);
  const [help, setHelp] = useState(false);
  const busyRef = useRef(false);
  const listId = useId();
  const proc = procs.find((x) => x.pid === pid);
  const busy = !!proc && !proc.ended;

  const built = useMemo(() => {
    if (p.build) return p.build(v);
    const args = fields
      .filter((f) => !f.adv || v[f.key] !== f.def)
      .map((f) => `${f.key}=${v[f.key]}`);
    return { args };
  }, [p, fields, v]);
  const missing = fields.filter((f) => !f.adv && f.type !== "text" && !v[f.key]?.trim());

  const start = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setResults([]);
    setHelp(false);
    const job = run(p.id, built.args, { stdin: "stdin" in built ? (built.stdin ?? null) : null });
    const { listProcs } = await import("@/lib/runner");
    setPid(listProcs().at(-1)!.pid);
    const { proc: done } = await job;
    if (outputs.length && done.state === "bitti")
      try {
        const text = readPfiles()[`${p.id}.par`] ?? "";
        const rows = text.split("\n").flatMap((l): [string, string][] => {
          const m = /^\s*(\w+)\s*,[^,]*,[^,]*,\s*("([^"]*)"|[^,]*)/.exec(l);
          return m && outputs.includes(m[1]) ? [[m[1], (m[3] ?? m[2]).trim()]] : [];
        });
        setResults(rows.filter(([, x]) => x));
      } catch {
        /* sonuç parametreleri okunamazsa çıktı yine görünür */
      }
    busyRef.current = false;
  };

  const input = (f: Field) => {
    const set = (x: string) => setV((o) => ({ ...o, [f.key]: x }));
    if (f.type === "bool")
      return (
        <label key={f.key} className="flex items-center gap-2 py-1 text-sm" title={f.hint}>
          <input
            type="checkbox"
            className="size-4 accent-petrol"
            checked={v[f.key] === "yes"}
            onChange={(e) => set(e.target.checked ? "yes" : "no")}
          />
          {f.label}
        </label>
      );
    return (
      <label key={f.key} className="block text-sm">
        <span className="mb-1 block">{f.label}</span>
        {f.type === "select" ? (
          <select className="field w-full" value={v[f.key]} onChange={(e) => set(e.target.value)}>
            {!f.options?.some(([o]) => o === v[f.key]) && <option value={v[f.key]}>{v[f.key]}</option>}
            {f.options?.map(([o, l]) => (
              <option key={o} value={o}>
                {l}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="field w-full font-mono !text-xs"
            value={v[f.key]}
            list={f.type === "file" ? listId : undefined}
            spellCheck={false}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !missing.length && start()}
          />
        )}
        {f.hint && <span className="mt-0.5 block text-xs text-soft">{f.hint}</span>}
      </label>
    );
  };
  const adv = fields.filter((f) => f.adv);
  const predicted = p.id === "pimms" && proc ? /\* PIMMS predicts\s+(\S+) cps with (.+)/.exec(proc.out) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto @2xl:flex-row @2xl:overflow-hidden">
      <div className="shrink-0 space-y-3 p-4 @2xl:w-80 @2xl:overflow-y-auto @2xl:border-r @2xl:border-rule">
        <p className="text-sm">{p.about}</p>
        <datalist id={listId}>
          {disk.map((f) => (
            <option key={f.path} value={`/home/${f.path}`} />
          ))}
          <option value={TABLE} />
          <option value={IMAGE} />
        </datalist>
        {fields.filter((f) => !f.adv).map(input)}
        {adv.length > 0 && (
          <details>
            <summary className="py-1 text-sm text-petrol">Diğer {adv.length} parametre</summary>
            <div className="mt-2 space-y-3">{adv.map(input)}</div>
          </details>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {busy ? (
            <button className="btn" onClick={() => kill(proc.pid)}>
              Durdur
            </button>
          ) : (
            <button
              className="btn !border-petrol-deep !bg-petrol !text-white hover:!bg-petrol-deep"
              disabled={missing.length > 0}
              onClick={start}
            >
              Çalıştır
            </button>
          )}
          {p.help && (
            <button className="btn" aria-pressed={help} onClick={() => setHelp(!help)}>
              Kılavuz
            </button>
          )}
          {INTERACTIVE.has(p.id) && (
            <button className="btn" onClick={() => open("terminal", { prog: p.id })}>
              Terminalde aç
            </button>
          )}
          <button className="btn" onClick={() => openPath(p.source)}>
            Kaynak klasörü
          </button>
        </div>
        {missing.length > 0 && <p className="text-xs text-soft">Eksik alan: {missing.map((m) => m.label).join(", ")}</p>}
      </div>

      <div className="flex min-h-64 min-w-0 flex-1 flex-col bg-lab text-[#d5e6e2]">
        {help ? (
          <iframe title={`${p.title} kılavuzu`} src={assetUrl(`programs/help/${p.help}`)} sandbox="" className="min-h-96 flex-1 bg-white" />
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">
              <p className="break-all text-glow">$ {[p.id, ...built.args.map(shell)].join(" ")}</p>
              {"stdin" in built && built.stdin && <pre className="text-glow/80">{built.stdin.trim()}</pre>}
              {proc && p.id === "ismabs" && proc.ended && <Absorption text={proc.out} />}
              {predicted && (
                <p className="my-3 border-y border-white/20 py-2 font-sans text-base text-white">
                  Beklenen sayım hızı:{" "}
                  <b className="font-semibold text-glow">
                    {Number(predicted[1]).toLocaleString("tr-TR", { maximumSignificantDigits: 4 })} sayım/sn
                  </b>{" "}
                  ({predicted[2]})
                </p>
              )}
              {proc && <pre className="mt-2 whitespace-pre">{proc.out}</pre>}
              {results.length > 0 && (
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4">
                  {results.map(([k, x]) => (
                    <div key={k} className="contents">
                      <dt className="text-white/70">{k}</dt>
                      <dd className="text-white">{x}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {proc?.error && <p className="mt-2 text-[#ff8f75]">{proc.error}</p>}
            </div>
            {proc && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/15 px-3 py-2 text-xs">
                <span role="status">
                  {busy
                    ? proc.state === "hazırlanıyor"
                      ? "Dosyalar ve program yükleniyor"
                      : "Çalışıyor"
                    : proc.state === "durduruldu"
                      ? "Durduruldu"
                      : proc.code === 0
                        ? `Tamamlandı, ${((proc.ended! - proc.started) / 1000).toFixed(1)} sn`
                        : p.id === "ftdiff" && proc.code! > 0
                          ? `${proc.code} fark bulundu`
                          : p.id === "fitsverify" && proc.code! > 0
                            ? `Denetim bitti, ${proc.code} hata bulundu`
                            : `Hata koduyla bitti: ${proc.code}`}
                </span>
                {proc.files.map((f) => (
                  <button key={f} className="btn" onClick={() => openPath(`~/${f}`)}>
                    {showPath(`~/${f}`)}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** ismabs çıktısının log-log grafiği */
function Absorption({ text }: { text: string }) {
  const pts = text
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.trim().split(/\s+/).map(Number))
    .filter((r) => r[0] > 0 && r[1] > 0);
  if (pts.length < 2) return null;
  const [W, H, L, B] = [520, 230, 56, 30];
  const lx = pts.map((r) => Math.log10(r[0]));
  const ly = pts.map((r) => Math.log10(r[1]));
  const [x0, x1, y0, y1] = [lx[0], lx[lx.length - 1], Math.floor(Math.min(...ly)), Math.ceil(Math.max(...ly))];
  const x = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - 24);
  const y = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - B - 10);
  const xt = [30, 100, 300, 1000, 3000, 10000].filter((t) => Math.log10(t) >= x0 - 1e-6 && Math.log10(t) <= x1 + 1e-6);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Enerjiye göre soğurma kesiti" className="mt-3 w-full max-w-2xl">
      {xt.map((t) => (
        <g key={t}>
          <line x1={x(Math.log10(t))} x2={x(Math.log10(t))} y1={10} y2={H - B} stroke="#2b3b3a" />
          <text x={x(Math.log10(t))} y={H - B + 14} textAnchor="middle" fontSize="10" fill="#a9bdb9">
            {t}
          </text>
        </g>
      ))}
      {Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).map((t) => (
        <g key={t}>
          <line x1={L} x2={W - 24} y1={y(t)} y2={y(t)} stroke="#2b3b3a" />
          <text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#a9bdb9">
            1e{t}
          </text>
        </g>
      ))}
      <polyline fill="none" stroke="#ff9a3c" strokeWidth="1.6" points={lx.map((v, i) => `${x(v)},${y(ly[i])}`).join(" ")} />
      <text x={(L + W) / 2} y={H - 3} textAnchor="middle" fontSize="10" fill="#d5e6e2">
        Enerji (eV), düşeyde kesit (cm²/H atomu)
      </text>
    </svg>
  );
}
