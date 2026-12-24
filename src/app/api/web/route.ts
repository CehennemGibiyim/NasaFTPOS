import { fail, proxyPage } from "@/lib/upstream";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get("url") ?? "";
  if (!/^https?:[\/]{2}/i.test(url)) return Response.json({ error: "url parametresi eksik." }, { status: 400 });
  try {
    return Response.json(await proxyPage(url));
  } catch (e) {
    return fail(e);
  }
}
