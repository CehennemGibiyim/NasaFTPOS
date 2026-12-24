import { db } from "@/db";
import { visits } from "@/db/schema";
import { normalizePath } from "@/lib/archive";
import { deskOf, ensureDesk, fail, getListing } from "@/lib/upstream";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  let path = normalizePath(q.get("path") ?? "");
  if (path === null) return Response.json({ error: "Geçersiz yol." }, { status: 400 });
  if (path && !path.endsWith("/")) path += "/";
  const placeholder = Response.json({});
  const deskId = deskOf(req) ?? ensureDesk(req, placeholder);
  try {
    const listing = await getListing(path, q.get("refresh") === "1", req.signal);
    if (deskId && path && q.get("visit") === "1") {
      const visitedAt = new Date();
      await db
        .insert(visits)
        .values({ deskId, path, visitedAt })
        .onConflictDoUpdate({ target: [visits.deskId, visits.path], set: { visitedAt } });
    }
    const r = Response.json(listing);
    const sc = placeholder.headers.get("set-cookie");
    if (sc) r.headers.set("Set-Cookie", sc);
    return r;
  } catch (e) {
    return fail(e);
  }
}
