import { assetUrl } from "./paths.ts";
import { normalizeNasaText } from "./nasaCatalog.ts";
import type { Raster } from "./imaging.ts";
import type { NasaMedia, NasaMediaSource, NasaMission } from "./nasaTypes.ts";

export type NasaMediaItem = {
  media: NasaMedia;
  mission: NasaMission;
};

/** Return only packaged, same-origin media sources. Remote URLs are provenance, never player sources. */
function assertLocalMediaPath(path: string): void {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path)) {
    throw new Error("Yerel medya yolu bekleniyordu; dış URL oyuncu kaynağı olarak kullanılamaz.");
  }
}

export function nasaMediaSources(media: NasaMedia): NasaMediaSource[] {
  const sources = media.sources?.length
    ? media.sources
    : [{
        src: media.src,
        type: media.src.toLowerCase().endsWith(".webm")
          ? "video/webm"
          : media.src.toLowerCase().endsWith(".mp4")
            ? "video/mp4"
            : "image/jpeg",
      }];
  sources.forEach((source) => assertLocalMediaPath(source.src));
  return sources;
}

export function nasaMediaUrl(path: string): string {
  assertLocalMediaPath(path);
  return assetUrl(path);
}

export function nasaMediaPoster(media: NasaMedia): string | null {
  const path = media.posterSrc ?? media.thumbnailSrc ?? (media.kind === "image" ? media.src : undefined);
  return path ? nasaMediaUrl(path) : null;
}

export function allNasaMedia(missions: NasaMission[] = []): NasaMediaItem[] {
  return missions.flatMap((mission) => (mission.media ?? []).map((media) => ({ media, mission })));
}

export type NasaMediaFilter = {
  query?: string;
  missionId?: string;
};

/** Turkish, accent-insensitive search across local media and their parent mission. */
export function filterNasaMedia(items: NasaMediaItem[], filter: NasaMediaFilter = {}): NasaMediaItem[] {
  const query = normalizeNasaText(filter.query ?? "");
  return items.filter(({ media, mission }) => {
    if (filter.missionId && filter.missionId !== "all" && mission.id !== filter.missionId) return false;
    if (!query) return true;
    const searchText = normalizeNasaText([
      media.id,
      media.title,
      media.description ?? "",
      media.credit,
      media.license,
      media.sourceUrl,
      media.originalUrl ?? "",
      media.mirrorUrl ?? "",
      media.provenanceStatus,
      media.licenseStatus,
      media.provenanceNote,
      media.processing ?? "",
      media.kind === "video" ? "video medya" : "image görsel",
      mission.id,
      mission.name,
      mission.summary,
    ].join(" "));
    return searchText.includes(query);
  });
}

/** Decode a packaged image into the raster format used by the existing local ImageLab. */
export async function loadNasaImageRaster(media: NasaMedia, signal?: AbortSignal): Promise<Raster> {
  if (media.kind !== "image") throw new Error("Bu kayıt bir görüntü değildir.");
  const response = await fetch(nasaMediaUrl(media.src), { signal });
  if (!response.ok) throw new Error(`Yerel görüntü açılamadı (HTTP ${response.status}).`);
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Görsel için canvas oluşturulamadı.");
    context.drawImage(bitmap, 0, 0);
    const rgb = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const data = new Float32Array(canvas.width * canvas.height);
    for (let i = 0; i < data.length; i++) {
      data[i] = rgb[i * 4] * 0.299 + rgb[i * 4 + 1] * 0.587 + rgb[i * 4 + 2] * 0.114;
    }
    return { w: canvas.width, h: canvas.height, data, rgb };
  } finally {
    bitmap.close();
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
