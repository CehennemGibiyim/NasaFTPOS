import { db } from "@/db";
import { visits } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { ensureDesk, fail } from "@/lib/upstream";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const probe = Response.json({});
  const deskId = ensureDesk(req, probe);
  try {
    const [totals, kinds, recent] = await Promise.all([
      db.execute<{ dirs: string; files: string; bytes: string }>(sql`
        select count(*) dirs, coalesce(sum(file_count),0) files, coalesce(sum(total_bytes),0) bytes
        from listings`),
      db.execute<{ kind: string; n: string }>(sql`
        select k.key kind, sum(k.value::int) n
        from listings, jsonb_each_text(kinds) k group by k.key order by n desc`),
      db
        .select({ path: visits.path, visitedAt: visits.visitedAt })
        .from(visits)
        .where(eq(visits.deskId, deskId))
        .orderBy(desc(visits.visitedAt))
        .limit(8),
    ]);
    const t = totals.rows[0];
    const res = Response.json({
      deskId,
      dirs: Number(t.dirs),
      files: Number(t.files),
      bytes: Number(t.bytes),
      kinds: kinds.rows.map((k) => ({ kind: k.kind, n: Number(k.n) })),
      recent,
    });
    const sc = probe.headers.get("set-cookie");
    if (sc) res.headers.set("Set-Cookie", sc);
    return res;
  } catch (e) {
    return fail(e);
  }
}
