/**
 * Tüm 28 NASA programını yürüten ortak yürütücü (hem Web Worker hem ana iş parçacığı yedeği).
 */
import { assetUrl } from "./paths";
import { runIsmabs, runPimms, runViewing, type ToolResult } from "./astroTools";
import { runFitsTool, type WorkerFile } from "./fitsTools";

export type ExecRequest = {
  prog: string;
  args: string[];
  cwd: string;
  files: WorkerFile[];
  stdin: string | null;
  pfiles: Record<string, string>;
};

export type ExecResponse = ToolResult & {
  outFiles: WorkerFile[];
  pfiles: Record<string, string>;
};

let cachedSeedPars: Promise<Record<string, string>> | null = null;

export function loadSeedPars(): Promise<Record<string, string>> {
  cachedSeedPars ??= fetch(assetUrl("programs/seed.json"))
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
    .catch(() => {
      cachedSeedPars = null;
      return {};
    });
  return cachedSeedPars;
}

export async function executeToolRequest(req: ExecRequest): Promise<ExecResponse> {
  const { prog, args, cwd, files, stdin, pfiles } = req;
  const curPfiles = { ...pfiles };

  try {
    if (prog === "pimms") {
      const r = runPimms(args, stdin);
      return { ...r, outFiles: [], pfiles: curPfiles };
    }
    if (prog === "viewing") {
      const r = runViewing(args, stdin);
      return { ...r, outFiles: [], pfiles: curPfiles };
    }
    if (prog === "ismabs") {
      const r = runIsmabs(args);
      return { ...r, outFiles: [], pfiles: curPfiles };
    }
    const seedPars = await loadSeedPars();
    return runFitsTool(prog, {
      args,
      cwd,
      files: files.map((f) => ({ path: f.path, data: f.data })),
      pfiles: curPfiles,
      seedPars,
    });
  } catch (e) {
    return {
      code: 1,
      stdout: "",
      stderr: (e as Error).message || "Program çalıştırılırken hata oluştu.",
      outFiles: [],
      pfiles: curPfiles,
    };
  }
}
