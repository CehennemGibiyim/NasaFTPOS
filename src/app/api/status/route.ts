import { ensureDesk, fail, getStatus } from "@/lib/upstream";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const probe = Response.json({});
  const deskId = ensureDesk(req, probe);
  try {
    const res = Response.json({ ...(await getStatus()), deskId });
    const sc = probe.headers.get("set-cookie");
    if (sc) res.headers.set("Set-Cookie", sc);
    return res;
  } catch (e) {
    return fail(e);
  }
}
