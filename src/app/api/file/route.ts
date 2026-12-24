import { classify, normalizePath } from "@/lib/archive";
import { fail, getFile, MAX_FILE } from "@/lib/upstream";

export const dynamic = "force-dynamic";

const IMAGE: Record<string, string> = {
  gif: "image/gif",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const path = normalizePath(q.get("path") ?? "");
  if (!path || path.endsWith("/")) return Response.json({ error: "Geçersiz yol." }, { status: 400 });
  const n = Number(q.get("bytes"));
  const bytes = Number.isInteger(n) && n > 0 ? Math.min(n, MAX_FILE) : null;

  try {
    const { body, total } = await getFile(path, bytes, req.signal);
    const kind = classify(path.split("/").pop()!);
    const ext = path.split(".").pop()!.toLowerCase();
    // HTML dahil hiçbir arşiv içeriği bu sitenin kökeninde çalıştırılmaz.
    const type =
      kind === "image"
        ? IMAGE[ext]
        : kind === "pdf"
          ? "application/pdf"
          : kind === "text" && ext !== "gz"
            ? "text/plain; charset=iso-8859-1"
            : "application/octet-stream";
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        "X-Total-Size": String(total),
        "Cache-Control": "public, max-age=86400",
        ...(kind === "pdf" ? {} : { "Content-Security-Policy": "sandbox; default-src 'none'" }),
      },
    });
  } catch (e) {
    return fail(e);
  }
}
