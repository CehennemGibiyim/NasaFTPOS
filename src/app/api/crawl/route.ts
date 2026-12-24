import { crawl } from "@/lib/crawl";
import { fail } from "@/lib/upstream";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { budget?: unknown };
  const budget = Math.min(120, Math.max(5, Number(b.budget) || 40));
  try {
    return Response.json(await crawl(budget));
  } catch (e) {
    return fail(e);
  }
}
