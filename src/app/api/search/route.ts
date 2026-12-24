import { db } from "@/db";
import { sql } from "drizzle-orm";
import { fail } from "@/lib/upstream";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return Response.json({ results: [], more: false });
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  try {
    const r = await db.execute<{ path: string; e: unknown }>(sql`
      select l.path, e
      from listings l, jsonb_array_elements(l.entries) e
      where e->>'n' ilike ${like}
      order by (e->>'d')::boolean desc, length(l.path), l.path, e->>'n'
      limit 201`);
    return Response.json({ results: r.rows.slice(0, 200), more: r.rows.length > 200 });
  } catch (e) {
    return fail(e);
  }
}
