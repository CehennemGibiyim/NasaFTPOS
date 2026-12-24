import { db } from "@/db";
import { images } from "@/db/schema";
import { classify } from "@/lib/archive";
import { fail } from "@/lib/upstream";
import { and, asc, desc, eq, ilike, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const search = (q.get("q") ?? "").trim().slice(0, 80);
  const dir = (q.get("dir") ?? "").slice(0, 500);
  const offset = Math.min(100000, Math.max(0, Number(q.get("offset")) || 0));
  try {
    const cond = [];
    if (search) cond.push(ilike(images.path, `%${search.replace(/[%_\\]/g, "\\$&")}%`));
    if (dir) cond.push(eq(images.dir, dir));
    const [rows, total] = await Promise.all([
      db
        .select()
        .from(images)
        .where(cond.length ? and(...cond) : undefined)
        .orderBy(desc(images.foundAt), asc(images.path))
        .limit(60)
        .offset(offset),
      db
        .select({ n: sql<number>`count(*)` })
        .from(images)
        .where(cond.length ? and(...cond) : undefined),
    ]);
    const dirs = await db.execute<{ dir: string; n: string; fits: string }>(sql`
      select dir, count(*) n, sum(fits) fits from images group by dir order by n desc limit 40`);
    return Response.json({
      items: rows.map((r) => ({ ...r, kind: classify(r.path.split("/").pop()!) })),
      total: Number(total[0].n),
      dirs: dirs.rows.map((d) => ({ dir: d.dir, n: Number(d.n), fits: Number(d.fits) })),
    });
  } catch (e) {
    return fail(e);
  }
}
