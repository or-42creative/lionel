import { lionelCaller } from "@/lib/lionel/auth";
import { runOp, type OpBody } from "@/lib/lionel/ops";
import * as lionel from "@/lib/lionel/service";
import { LionelError } from "@/lib/lionel/service";
import { isOrgAdmin, orgOf } from "@/lib/lionel/identity";

export const dynamic = "force-dynamic";

function fail(err: unknown) {
  if (err instanceof LionelError) return Response.json({ error: err.message }, { status: err.status });
  console.error("[lionel]", (err as Error).message);
  return Response.json({ error: "משהו השתבש. נסו שוב" }, { status: 500 });
}

const unauthorized = () => Response.json({ error: "נדרשת התחברות" }, { status: 401 });

/**
 * GET ?v=<גרסה>   אם לא השתנה כלום: {same:true} (כמה בתים בלבד). אחרת: כל המצב.
 * GET ?people=1    כל מי שאפשר לשתף איתו (האנשים בארגון שלי).
 * GET ?stats=1     דוח שימוש של הארגון, במספרים בלבד (למנהלי הארגון).
 * מזהה את מי שפונה לפי עוגיית ההתחברות, או לפי אסימון (התוסף בג'ימייל). ראו lib/lionel/auth.ts
 */
export async function GET(req: Request) {
  const me = await lionelCaller(req);
  if (!me) return unauthorized();
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("people")) return Response.json({ people: await lionel.people(me.email) });
    if (url.searchParams.get("stats")) {
      const org = await orgOf(me.email);
      if (!org || !(await isOrgAdmin(me.email))) return Response.json({ error: "למנהלים בלבד" }, { status: 403 });
      return Response.json(await lionel.usageStats(org.id));
    }
    const known = url.searchParams.get("v");
    if (known && known === (await lionel.version(me.email))) return Response.json({ same: true });
    return Response.json(await lionel.sync({ email: me.email, name: me.name }));
  } catch (err) {
    return fail(err);
  }
}

/** כל שינוי: { op, ...פרמטרים }. הרשימה ב-lib/lionel/ops.ts */
export async function POST(req: Request) {
  const me = await lionelCaller(req);
  if (!me) return unauthorized();
  let b: OpBody;
  try {
    b = (await req.json()) as OpBody;
  } catch {
    return Response.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }
  try {
    return Response.json(await runOp(me.email, b, me.via === "addon" ? "gmail" : "manual"));
  } catch (err) {
    return fail(err);
  }
}
