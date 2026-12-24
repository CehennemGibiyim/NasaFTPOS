"use client";
import { Box, Globe, Info, Search, Star } from "lucide-react";
import { useMemo, useState } from "react";
import {
  filterSkyObjects,
  formatDec,
  formatDistance,
  formatRa,
  KIND_COLOR,
  KIND_LABEL,
  SKY_OBJECTS,
  type SkyObject,
} from "@/lib/skyMap";
import { Galaxy3D } from "./Galaxy3D";
import { SkyAtlas } from "./SkyAtlas";

type MapTab = "atlas" | "galaxy";

export function SkyMap() {
  const [tab, setTab] = useState<MapTab>("atlas");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const objects = useMemo(() => filterSkyObjects(query), [query]);
  const selected = SKY_OBJECTS.find((object) => object.id === selectedId) ?? null;

  const select = (object: SkyObject) => setSelectedId(object.id);
  const clearSelection = () => setSelectedId(null);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#050914] text-white">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/15 bg-[#101a2b] p-2">
        <div role="tablist" aria-label="Harita görünümü" className="flex shrink-0 gap-1 rounded-[3px] bg-black/25 p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "atlas"}
            className={`flex items-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium ${
              tab === "atlas" ? "bg-petrol text-white" : "text-white/65 hover:bg-white/10 hover:text-white"
            }`}
            onClick={() => setTab("atlas")}
          >
            <Globe className="size-4" />2B Atlas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "galaxy"}
            className={`flex items-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium ${
              tab === "galaxy" ? "bg-petrol text-white" : "text-white/65 hover:bg-white/10 hover:text-white"
            }`}
            onClick={() => setTab("galaxy")}
          >
            <Box className="size-4" />3B Samanyolu
          </button>
        </div>
        <label className="relative min-w-44 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-soft" />
          <input
            type="search"
            className="field w-full bg-white pl-8 text-ink"
            style={{ paddingLeft: "2rem" }}
            aria-label="Haritada nesne ara"
            placeholder="Nesne, takımyıldızı veya katalog kodu ara"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              clearSelection();
            }}
          />
        </label>
      </header>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {tab === "atlas" ? (
            <SkyAtlas objects={objects} selected={selected} onSelect={select} onReset={clearSelection} />
          ) : (
            <Galaxy3D />
          )}
        </div>

        <aside className="flex max-h-72 shrink-0 flex-col border-t border-white/15 bg-[#0d1624] lg:max-h-none lg:w-72 lg:border-t-0 lg:border-l">
          <div className="max-h-64 shrink-0 overflow-y-auto border-b border-white/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-cond text-sm font-semibold">Nesne kataloğu</h3>
              <span className="font-mono text-[11px] text-white/55" aria-live="polite">
                {objects.length} / {SKY_OBJECTS.length}
              </span>
            </div>
            {selected ? (
              <section className="mt-3 rounded-[3px] border border-white/10 bg-white/5 p-2.5" aria-label="Seçili nesne bilgileri">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-cond text-base font-semibold">{selected.name}</h4>
                    {selected.alias && <p className="font-mono text-[11px] text-glow">{selected.alias}</p>}
                  </div>
                  <button type="button" className="text-xs text-white/60 underline hover:text-white" onClick={clearSelection}>
                    Temizle
                  </button>
                </div>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px]">
                  <dt className="text-white/45">Tür</dt>
                  <dd>{KIND_LABEL[selected.kind]}</dd>
                  <dt className="text-white/45">RA</dt>
                  <dd className="font-mono">{formatRa(selected.ra)}</dd>
                  <dt className="text-white/45">Dec</dt>
                  <dd className="font-mono">{formatDec(selected.dec)}</dd>
                  <dt className="text-white/45">Uzaklık</dt>
                  <dd>{formatDistance(selected.distanceLy)}</dd>
                  <dt className="text-white/45">Takımyıldız</dt>
                  <dd>{selected.constellation}</dd>
                </dl>
                <p className="mt-2 text-[11px] leading-relaxed text-white/65">{selected.description}</p>
              </section>
            ) : (
              <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-white/55">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                Haritadaki bir işaretçi veya listedeki bir nesneye dokunarak koordinatlarını ve kısa bilgisini görüntüleyin.
              </p>
            )}
          </div>

          <ul className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Harita nesneleri">
            {objects.map((object) => (
              <li key={object.id}>
                <button
                  type="button"
                  aria-pressed={selectedId === object.id}
                  className={`w-full rounded-[3px] px-2 py-1.5 text-left ${
                    selectedId === object.id ? "bg-petrol text-white" : "hover:bg-white/10"
                  }`}
                  onClick={() => select(object)}
                >
                  <span className="flex items-center gap-2">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: KIND_COLOR[object.kind] }} />
                    <span className="min-w-0 flex-1 truncate text-xs font-medium">{object.name}</span>
                    {object.alias && <span className="shrink-0 font-mono text-[10px] text-white/50">{object.alias}</span>}
                  </span>
                  <span className="mt-0.5 block truncate pl-4 text-[10px] text-white/45">
                    {KIND_LABEL[object.kind]} · {object.constellation}
                  </span>
                </button>
              </li>
            ))}
            {!objects.length && (
              <li className="p-3 text-xs text-white/55">Aramanızla eşleşen nesne yok. Farklı bir ad veya katalog kodu deneyin.</li>
            )}
          </ul>

          <div className="flex shrink-0 items-start gap-2 border-t border-white/10 p-3 text-[10px] leading-relaxed text-white/45">
            <Star className="mt-0.5 size-3 shrink-0" />
            <p>Demo katalog: koordinatlar yuvarlanmıştır. 3B galaksi modeli temsili ölçekte olup bilimsel mesafe haritası değildir.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
