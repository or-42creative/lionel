import { lionelCaller } from "@/lib/lionel/auth";
import { todayForWidget } from "@/lib/lionel/service";

/** לווידג'ט חיצוני: מה שצריך היום בסביבה אחת. GET ?space=work|private */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await lionelCaller(req);
  if (!me) return Response.json({ error: "נדרשת התחברות" }, { status: 401 });
  const space = new URL(req.url).searchParams.get("space") === "private" ? "private" : "work";
  return Response.json(await todayForWidget(me.email, space));
}
