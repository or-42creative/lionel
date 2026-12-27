import { cookies } from "next/headers";
import { createSession, googleIdentity, safeNext, SESSION_COOKIE, signInUser, STATE_COOKIE } from "@/lib/lionel/session";
import { originOf } from "@/lib/lionel/oauth";

// חזרה מגוגל: בודקים state, מקבלים אימייל מאומת, פותחים חיבור ומחזירים לאן שהיה
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const [state, rawNext] = (jar.get(STATE_COOKIE)?.value ?? "").split(".");
  const next = safeNext(decodeURIComponent(rawNext ?? ""));
  const fail = (why: string) => Response.redirect(`${originOf(req)}/lionel/login?error=${why}&next=${encodeURIComponent(next)}`, 302);
  if (!state || url.searchParams.get("state") !== state || !url.searchParams.get("code")) return fail("state");
  try {
    const who = await googleIdentity(originOf(req), url.searchParams.get("code")!);
    await signInUser("google", who);
    const { token, maxAge } = await createSession(who.email);
    const headers = new Headers({ location: `${originOf(req)}${next}` });
    headers.append("set-cookie", `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`);
    headers.append("set-cookie", `${STATE_COOKIE}=; Path=/api/lionel/auth; Max-Age=0`);
    return new Response(null, { status: 302, headers });
  } catch (err) {
    console.error("[lionel:login]", (err as Error).message);
    return fail((err as Error).message === "disabled" ? "disabled" : "google");
  }
}
