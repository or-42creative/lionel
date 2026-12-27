/**
 * מי פונה לליונל. שלוש דרכים, ובכולן מגיעים לאימייל:
 *  1. באתר: עוגיית ההתחברות של ליונל. דרך viewer.ts.
 *  2. אסימון OAuth שליונל הנפיק ל-Claude (MCP), בכותרת Authorization.
 *  3. אסימון זהות של גוגל מהתוסף בג'ימייל וביומן (ScriptApp.getIdentityToken),
 *     רק אם ה-aud שלו רשום ב-LIONEL_ADDON_AUDIENCES.
 * בכולן: האדם נרשם בליונל (lionel_users) ומצטרף לארגון לפי הדומיין.
 * חסום (disabled_at): לא נכנס עם אסימון, גם אם בתוקף.
 */
import { createHash, randomBytes } from "node:crypto";
import { q } from "./db";
import { namesFor, touchUser } from "./identity";
import { currentViewer, tokenAllowed } from "./viewer";

export type LionelCaller = { email: string; name: string | null; via: "session" | "oauth" | "addon" };

const addonAudiences = new Set(
  (process.env.LIONEL_ADDON_AUDIENCES ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean),
);

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newSecret = (bytes = 32) => randomBytes(bytes).toString("base64url");

/** אסימון OAuth של ליונל (ל-Claude) */
export async function emailForAccessToken(token: string): Promise<string | null> {
  const rows = await q<{ email: string }>(
    `SELECT email FROM lionel_oauth_tokens WHERE token_hash = $1 AND kind = 'access' AND expires_at > now()`,
    [sha256(token)],
  );
  return rows[0]?.email ?? null;
}

/** שם החיבור שהאסימון שייך לו (למשל הסנג'ר), כדי לרשום דרך מי נעשתה פעולה */
export async function oauthClientName(token: string): Promise<string | null> {
  const rows = await q<{ name: string | null }>(
    `SELECT c.name FROM lionel_oauth_tokens t JOIN lionel_oauth_clients c ON c.client_id = t.client_id WHERE t.token_hash = $1`,
    [sha256(token)],
  );
  return rows[0]?.name ?? null;
}

/** אסימון זהות של גוגל מהתוסף. גוגל בודקת את החתימה, ואנחנו את הקהל, הדומיין והתוקף */
async function emailForGoogleIdToken(token: string): Promise<string | null> {
  if (!addonAudiences.size) return null;
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!res.ok) return null;
  const info = (await res.json()) as { aud?: string; email?: string; email_verified?: string | boolean; exp?: string; iss?: string };
  if (!info.aud || !addonAudiences.has(info.aud)) return null;
  if (!["accounts.google.com", "https://accounts.google.com"].includes(info.iss ?? "")) return null;
  if (String(info.email_verified) !== "true" || !info.email) return null;
  if (Number(info.exp ?? 0) * 1000 < Date.now()) return null;
  return info.email.toLowerCase();
}

/** מי מחובר באתר (עוגייה), בלי אסימון. לדפים: /lionel, החיבור ל-Claude, הווידג'ט */
export async function sessionCaller(): Promise<LionelCaller | null> {
  const viewer = await currentViewer();
  return viewer ? { email: viewer.email, name: viewer.name, via: "session" } : null;
}

/** אימייל מאסימון OAuth (שרת ה-MCP), רק אם מותר לו להיכנס */
export async function oauthCaller(token: string): Promise<string | null> {
  const email = await emailForAccessToken(token);
  if (!email || !(await tokenAllowed(email))) return null;
  await touchUser(email, null);
  return email;
}

export async function lionelCaller(req: Request): Promise<LionelCaller | null> {
  const header = req.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  if (!bearer) return sessionCaller();
  const isJwt = bearer.split(".").length === 3;
  const email = isJwt ? await emailForGoogleIdToken(bearer) : await emailForAccessToken(bearer);
  if (!email || !(await tokenAllowed(email))) return null;
  await touchUser(email, null);
  return { email, name: (await namesFor([email])).get(email) ?? null, via: isJwt ? "addon" : "oauth" };
}
