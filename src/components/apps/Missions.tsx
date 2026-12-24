"use client";
import { useState } from "react";
import { relativeDay, type Listing } from "@/lib/archive";
import { listUrl, useApi } from "@/lib/client";
import { GROUP_LABEL, MISSIONS, type Mission } from "@/lib/missions";
import { useDesk } from "../desk";

const FIRST = 1965;
const TONE: Record<Mission["group"], string> = {
  x: "bg-petrol",
  gamma: "bg-ember",
  other: "bg-idle",
  tool: "bg-idle",
};

export function Missions() {
  const { openPath } = useDesk();
  const { data } = useApi<Listing>(listUrl(""));
  const [group, setGroup] = useState<Mission["group"] | "all">("all");
  const [sel, setSel] = useState<Mission>(MISSIONS.find((m) => m.dir === "fermi")!);
  const now = new Date().getUTCFullYear();
  const span = now + 1 - FIRST;
  const pct = (y: number) => ((y - FIRST) / span) * 100;
  const list = MISSIONS.filter((m) => group === "all" || m.group === group);
  const dated = list.filter((m) => m.start);
  const rest = list.filter((m) => !m.start);
  const updated = data?.entries.find((e) => e.n === sel.dir)?.m ?? null;
  const decades = [1970, 1980, 1990, 2000, 2010, 2020];

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule bg-bar p-2">
        {(["all", "x", "gamma", "other", "tool"] as const).map((g) => (
          <button key={g} className="btn" aria-pressed={group === g} onClick={() => setGroup(g)}>
            {g === "all" ? "Tümü" : GROUP_LABEL[g]}
          </button>
        ))}
      </div>
      <div className="shrink-0 border-b border-rule bg-well px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <h3 className="font-cond text-lg font-semibold">
              {sel.name}
              {sel.start && (
                <span className="ml-2 text-sm font-medium text-soft">
                  {sel.end ? "" : "başlangıç "}
                  {sel.start}
                  {sel.end && sel.end !== sel.start ? `-${sel.end}` : ""}
                </span>
              )}
            </h3>
            <p className="text-sm">{sel.about}</p>
          </div>
          <div className="flex items-center gap-3">
            {updated && <span className="text-xs text-soft">Klasör {relativeDay(updated)} değişti</span>}
            <button className="btn" onClick={() => openPath(`${sel.dir}/`)}>
              Klasörünü aç
            </button>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {dated.length > 0 && (
          <div className="relative">
            <div aria-hidden className="absolute inset-y-0 right-0 left-32 @lg:left-40">
              {decades.map((y) => (
                <span
                  key={y}
                  className="absolute inset-y-0 border-l border-rule/70 pl-1 font-mono text-xs text-soft"
                  style={{ left: `${pct(y)}%` }}
                >
                  {y}
                </span>
              ))}
            </div>
            <ul className="relative pt-6">
              {dated.map((m) => {
                const to = m.end ?? now;
                return (
                  <li key={m.dir}>
                    <button
                      aria-pressed={sel.dir === m.dir}
                      onClick={() => setSel(m)}
                      onDoubleClick={() => openPath(`${m.dir}/`)}
                      className={`grid w-full grid-cols-[7.5rem_1fr] items-center gap-2 rounded-[3px] py-1 text-left text-sm @lg:grid-cols-[9.5rem_1fr] ${
                        sel.dir === m.dir ? "bg-glow/30" : "hover:bg-bar/70"
                      }`}
                    >
                      <span className="truncate pl-1">{m.name}</span>
                      <span className="relative block h-3">
                        <span
                          className={`absolute inset-y-0 rounded-[2px] ${TONE[m.group]}`}
                          style={{
                            left: `${pct(m.start!)}%`,
                            width: `${Math.max(1.2, pct(to) - pct(m.start!))}%`,
                          }}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-soft">
              Yıllar ve açıklamalar elle derlenmiştir, arşiv sunucusundan gelmez. Bitiş yılı kesin yazılmayan
              görevler bugüne kadar uzatılmıştır.
            </p>
          </div>
        )}
        {rest.length > 0 && (
          <>
            <h3 className="mt-4 mb-2 border-b border-rule pb-1 font-cond text-base font-semibold">
              Projeler, balonlar ve ortak klasörler
            </h3>
            <ul className="grid gap-1 @lg:grid-cols-2">
              {rest.map((m) => (
                <li key={m.dir}>
                  <button
                    aria-pressed={sel.dir === m.dir}
                    onClick={() => setSel(m)}
                    className={`w-full rounded-[3px] px-2 py-1.5 text-left ${
                      sel.dir === m.dir ? "bg-glow/30" : "hover:bg-bar/70"
                    }`}
                  >
                    <span className="block text-sm font-medium">{m.name}</span>
                    <span className="block text-xs text-soft">{m.about}</span>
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
