import { db } from "@/db";
import { runs } from "@/db/schema";
import { BINARIES } from "@/lib/programs";
import { ensureDesk, fail } from "@/lib/upstream";
import { desc, eq } from "drizzle-orm";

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
      .select({ id: runs.id, prog: runs.prog, args: runs.args, code: runs.code, ms: runs.ms, createdAt: runs.createdAt })
      .from(runs)
      .where(eq(runs.deskId, deskId))
      .orderBy(desc(runs.createdAt))
      .limit(40);
    return respond(probe, Response.json({ deskId, items }));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const probe = Response.json({});
  const deskId = ensureDesk(req, probe);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const ok =
    b &&
    typeof b.prog === "string" &&
    Object.hasOwn(BINARIES, b.prog) &&
    Array.isArray(b.args) &&
    b.args.length <= 60 &&
    b.args.every((a) => typeof a === "string" && a.length <= 2000) &&
    Number.isInteger(b.code) &&
    Math.abs(b.code as number) < 1e6 &&
    Number.isInteger(b.ms) &&
    (b.ms as number) >= 0 &&
    (b.ms as number) < 1e9;
  if (!ok) return respond(probe, Response.json({ error: "Geçersiz çalıştırma kaydı." }, { status: 400 }));
  try {
    await db.insert(runs).values({
      deskId,
      prog: b.prog as string,
      args: b.args as string[],
      code: b.code as number,
      ms: b.ms as number,
    });
    return respond(probe, Response.json({ ok: true }));
  } catch (e) {
    return fail(e);
  }
}
