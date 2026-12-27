import { randomBytes } from "node:crypto";
import { googleAuthUrl, googleConfigured, safeNext, STATE_COOKIE } from "@/lib/lionel/session";
import { originOf } from "@/lib/lionel/oauth";

// התחברות עם גוגל: שומרים state ולאן לחזור בעוגייה קצרה, ושולחים לגוגל
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!googleConfigured()) return new Response("ההתחברות עם גוגל עוד לא מוגדרת", { status: 503 });
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const state = randomBytes(16).toString("base64url");
  const res = Response.redirect(googleAuthUrl(originOf(req), state), 302);
  const headers = new Headers(res.headers);
  headers.append("set-cookie", `${STATE_COOKIE}=${state}.${encodeURIComponent(next)}; Path=/api/lionel/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
  return new Response(null, { status: 302, headers });
}
