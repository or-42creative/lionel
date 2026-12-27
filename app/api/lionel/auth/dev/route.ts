import { createSession, safeNext, SESSION_COOKIE, signInUser } from "@/lib/lionel/session";

/**
 * כניסת פיתוח, בלי גוגל: /api/lionel/auth/dev?email=...&name=...
 * רק כש-LIONEL_DEV_LOGIN=1, לא בפרודקשן, ורק מ-localhost.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (process.env.LIONEL_DEV_LOGIN !== "1" || process.env.NODE_ENV === "production" || !local) return new Response("not found", { status: 404 });
  const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return new Response("email?", { status: 400 });
  await signInUser("google", { sub: `dev:${email}`, email, name: url.searchParams.get("name"), image: null });
  const { token, maxAge } = await createSession(email);
  const headers = new Headers({ location: safeNext(url.searchParams.get("next")) });
  headers.append("set-cookie", `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`);
  return new Response(null, { status: 302, headers });
}
