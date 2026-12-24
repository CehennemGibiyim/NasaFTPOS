/**
 * Web Worker giriş noktası — tüm 28 NASA programını ana arayüzü dondurmadan çalıştırır.
 */
import { executeToolRequest, type ExecRequest } from "./toolExec";

self.onmessage = async (ev: MessageEvent<ExecRequest>) => {
  const req = ev.data;
  self.postMessage({ t: "started" });
  try {
    const res = await executeToolRequest(req);
    const combined = [res.stdout, res.stderr ? `Hata: ${res.stderr}\n` : ""].join("");
    if (combined) self.postMessage({ t: "out", s: combined });
    self.postMessage({
      t: "done",
      code: res.code,
      error: res.stderr && res.code !== 0 ? res.stderr : undefined,
      waiting: !!res.waiting,
      files: res.outFiles,
      pfiles: res.pfiles,
    });
  } catch (e) {
    self.postMessage({
      t: "done",
      code: 1,
      error: (e as Error).message || "Çalışma hatası",
      waiting: false,
      files: [],
      pfiles: req.pfiles ?? {},
    });
  }
};
