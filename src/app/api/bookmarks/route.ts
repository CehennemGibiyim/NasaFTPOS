import { db } from "@/db";
import { bookmarks } from "@/db/schema";
import { normalizePath } from "@/lib/archive";
import { ensureDesk, fail } from "@/lib/upstream";
import { and, count, desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const respond = (probe: Response, res: Response) => {
  const sc = probe.headers.get("set-cookie");
  if (sc) res.headers.set("Set-Cookie", sc);
  return res;
};

export async function GET(req: Request) {
  const probe = Response.json({});
  const deskId = ensureDesk(req, probe);
  try {
    const items = await db
      .select({ path: bookmarks.path, size: bookmarks.size })
      .from(bookmarks)
      .where(eq(bookmarks.deskId, deskId))
      .orderBy(desc(bookmarks.createdAt));
    return respond(probe, Response.json({ deskId, items }));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const probe = Response.json({});
  const deskId = ensureDesk(req, probe);
  const body = (await req.json().catch(() => null)) as { path?: unknown; size?: unknown } | null;
  const path = typeof body?.path === "string" ? normalizePath(body.path) : null;
  if (!path) return respond(probe, Response.json({ error: "Geçersiz yol." }, { status: 400 }));
  const size = Number.isSafeInteger(body?.size) ? (body!.size as number) : null;
  try {
    const [{ n }] = await db
      .select({ n: count() })
      .from(bookmarks)
      .where(eq(bookmarks.deskId, deskId));
    if (n >= 300)
      return respond(probe, Response.json({ error: "En fazla 300 yer imi tutulabilir." }, { status: 409 }));
    await db.insert(bookmarks).values({ deskId, path, size }).onConflictDoNothing();
    return respond(probe, Response.json({ ok: true, deskId }));
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  const probe = Response.json({});
  const deskId = ensureDesk(req, probe);
  const path = normalizePath(new URL(req.url).searchParams.get("path") ?? "");
  if (!path) return respond(probe, Response.json({ error: "Geçersiz yol." }, { status: 400 }));
  try {
    await db.delete(bookmarks).where(and(eq(bookmarks.deskId, deskId), eq(bookmarks.path, path)));
    return respond(probe, Response.json({ ok: true }));
  } catch (e) {
    return fail(e);
  }
}
