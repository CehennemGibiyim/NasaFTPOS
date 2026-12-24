"use client";
import { useState } from "react";
import { GROUPS, PACKAGES, PROGRAMS, type Package, type Program } from "@/lib/programs";
import { useDesk } from "../desk";

const STATE: Record<Package["state"], [string, string]> = {
  runs: ["Burada çalışıyor", "bg-petrol text-white"],
  open: ["İçi açılır", "bg-bar text-ink"],
  native: ["Bilgisayara kurulur", "bg-glow/35 text-ink"],
};

export function Programs() {
  const { open, openPath } = useDesk();
  const [tab, setTab] = useState<"installed" | "archive">("installed");
  const [q, setQ] = useState("");
  const low = q.toLocaleLowerCase("tr");
  const hit = (...s: string[]) => !q || s.some((x) => x.toLocaleLowerCase("tr").includes(low));
  const list = PROGRAMS.filter((p) => hit(p.title, p.id, p.about));
  const packs = PACKAGES.filter((p) => hit(p.title, p.about, p.path));

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule bg-bar p-2">
        <button className="btn" aria-pressed={tab === "installed"} onClick={() => setTab("installed")}>
          Kurulu ({PROGRAMS.length})
        </button>
        <button className="btn" aria-pressed={tab === "archive"} onClick={() => setTab("archive")}>
          Arşivdeki paketler ({PACKAGES.length})
        </button>
        <input
          type="search"
          className="field min-w-32 flex-1"
          placeholder="Program ara"
          aria-label="Program ara"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {tab === "installed" ? (
          <>
            <p className="mb-4 max-w-prose text-sm">
              Bunlar tarayıcıda yerel TypeScript motorlarıyla çalışan programlardır. Dosyalarınızı
              bilgisayarınızdan çıkarmadan çalışır; Terminalden de adlarıyla çağırabilirsiniz.
            </p>
            {(Object.keys(GROUPS) as Program["group"][]).map((g) => {
              const items = list.filter((p) => p.group === g);
              return items.length ? (
                <section key={g} className="mb-5">
                  <h3 className="mb-1 border-b border-rule pb-1 font-cond text-base font-semibold">{GROUPS[g]}</h3>
                  <ul className="grid gap-x-4 @xl:grid-cols-2">
                    {items.map((p) => (
                      <li key={p.id}>
                        <button
                          className="w-full rounded-[3px] px-2 py-2 text-left hover:bg-bar"
                          onClick={() => open("program", { prog: p.id })}
                        >
                          <span className="block text-sm font-medium">{p.title}</span>
                          <span className="block text-xs text-soft">{p.about}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null;
            })}
            {!list.length && <p className="text-sm">“{q}” adında kurulu program yok.</p>}
          </>
        ) : (
          <>
            <p className="mb-3 max-w-prose text-sm">
              Arşivdeki belli başlı yazılım paketleri. Listeyi elle seçtim; hepsi için{" "}
              <button className="text-petrol underline" onClick={() => openPath("software/")}>
                software
              </button>{" "}
              ve{" "}
              <button className="text-petrol underline" onClick={() => openPath("heasarc/software/")}>
                heasarc/software
              </button>{" "}
              klasörlerine bakın.
            </p>
            <ul>
              {packs.map((p) => (
                <li key={p.path} className="border-b border-rule/50">
                  <button
                    className="flex w-full items-start gap-3 px-1 py-2 text-left hover:bg-bar"
                    onClick={() => openPath(p.path)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{p.title}</span>
                      <span className="block text-xs text-soft">{p.about}</span>
                      <span className="block truncate font-mono text-xs text-soft">/{p.path}</span>
                    </span>
                    <span className={`shrink-0 rounded-[3px] px-2 py-0.5 text-xs ${STATE[p.state][1]}`}>
                      {STATE[p.state][0]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
