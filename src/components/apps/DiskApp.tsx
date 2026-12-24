"use client";
import { Download, Pencil, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { classify, formatBytes } from "@/lib/archive";
import { loadRaw } from "@/lib/client";
import { diskRead, diskRemove, diskRename, diskWrite, saveToComputer, useDisk } from "@/lib/disk";
import { IMAGE, TABLE } from "@/lib/programs";
import { useDesk } from "../desk";
import { KindIcon } from "../ui";

export function DiskApp() {
  const { open, openPath } = useDesk();
  const files = useDisk();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ path: string; to: string } | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);

  const act = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setNote(null);
    try {
      await f();
    } catch (e) {
      setNote((e as Error).message);
    }
    setBusy(false);
  };
  const upload = (list: FileList | null) =>
    list?.length &&
    act(async () => {
      const items = [];
      for (const f of Array.from(list)) items.push({ path: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      await diskWrite(items);
    });
  const samples = () =>
    act(async () => {
      for (const s of [TABLE, IMAGE]) {
        const { bytes } = await loadRaw(s.slice(5));
        await diskWrite([{ path: s.split("/").pop()!, data: bytes }]);
      }
    });
  const icon = "grid size-8 place-items-center rounded-[3px] text-soft hover:bg-bar hover:text-ink";

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files);
      }}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-rule bg-bar p-2">
        <button className="btn" disabled={busy} onClick={() => pick.current?.click()}>
          <Upload className="size-4" /> Bilgisayardan yükle
        </button>
        <input
          ref={pick}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            upload(e.target.files);
            e.target.value = "";
          }}
        />
        <button className="btn" disabled={busy} onClick={samples}>
          Örnek dosyaları getir
        </button>
        <span className="ml-auto text-xs text-soft">
          {files.length} dosya, {formatBytes(files.reduce((a, f) => a + f.size, 0))}
        </span>
      </div>
      {note && (
        <p role="alert" className="shrink-0 bg-glow/30 px-3 py-2 text-sm">
          {note}
        </p>
      )}
      <div className={`min-h-0 flex-1 overflow-y-auto ${over ? "bg-glow/25" : "bg-well"}`}>
        {!files.length && (
          <p className="max-w-prose p-4 text-sm">
            Diskiniz boş. Programların ürettiği dosyalar buraya, /home altına kaydedilir. Bilgisayarınızdan dosya
            sürükleyip bırakabilir veya arşivdeki örnekleri getirebilirsiniz. Dosyalar yalnızca bu tarayıcıda durur.
          </p>
        )}
        <ul>
          {files.map((f) => {
            const name = f.path.split("/").pop()!;
            const kind = classify(name);
            return (
              <li key={f.path} className="flex items-center gap-2 border-b border-rule/40 py-0.5 pr-2 pl-3 hover:bg-bar/60">
                <KindIcon kind={kind} />
                {edit?.path === f.path ? (
                  <form
                    className="flex flex-1 gap-2 py-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      act(() => diskRename(f.path, edit.to)).then(() => setEdit(null));
                    }}
                  >
                    <input
                      autoFocus
                      className="field min-w-0 flex-1"
                      aria-label="Yeni ad"
                      value={edit.to}
                      onChange={(e) => setEdit({ ...edit, to: e.target.value })}
                      onKeyDown={(e) => e.key === "Escape" && setEdit(null)}
                    />
                    <button className="btn">Adını değiştir</button>
                  </form>
                ) : (
                  <button className="min-w-0 flex-1 py-1.5 text-left" onClick={() => openPath(`~/${f.path}`, f.size)}>
                    <span className="block truncate text-sm">{f.path}</span>
                    <span className="block text-xs text-soft">
                      {formatBytes(f.size)}, {new Date(f.mtime).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                  </button>
                )}
                {ask === f.path ? (
                  <>
                    <button
                      className="btn !border-ember !bg-ember !text-white"
                      onClick={() => act(() => diskRemove([f.path])).then(() => setAsk(null))}
                    >
                      Sil
                    </button>
                    <button className="btn" onClick={() => setAsk(null)}>
                      Vazgeç
                    </button>
                  </>
                ) : (
                  <span className="flex shrink-0">
                    {kind === "fits" && (
                      <button className="btn mr-1" onClick={() => open("program", { prog: "ftlist", path: `~/${f.path}` })}>
                        Programla aç
                      </button>
                    )}
                    <button className={icon} aria-label={`${name} adını değiştir`} title="Adını değiştir" onClick={() => setEdit({ path: f.path, to: f.path })}>
                      <Pencil className="size-4" />
                    </button>
                    <button
                      className={icon}
                      aria-label={`${name} bilgisayara indir`}
                      title="Bilgisayara indir"
                      onClick={() => act(async () => saveToComputer(name, await diskRead(f.path)))}
                    >
                      <Download className="size-4" />
                    </button>
                    <button className={icon} aria-label={`${name} sil`} title="Sil" onClick={() => setAsk(f.path)}>
                      <Trash2 className="size-4" />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
