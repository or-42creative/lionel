/**
 * ההתחברות של ליונל: גוגל (openid email profile). בעוגייה lionel_session קוד אקראי, ובמסד רק הגיבוב.
 */
import { createHash, randomBytes } from "node:crypto";
import { q } from "./db";
import { joinByDomain } from "./identity";

export const SESSION_COOKIE = "lionel_session";
export const STATE_COOKIE = "lionel_oauth_state";
const DAYS = 60;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** האימייל של עוגיית ההתחברות, אם בתוקף */
export async function sessionEmail(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const rows = await q<{ email: string }>(
    `SELECT s.email FROM lionel_sessions s JOIN lionel_users u ON u.email = s.email
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.disabled_at IS NULL`,
    [sha(token)],
  );
  return rows[0]?.email ?? null;
}

export async function createSession(email: string): Promise<{ token: string; maxAge: number }> {
  const token = randomBytes(32).toString("base64url");
  await q(`INSERT INTO lionel_sessions (token_hash, email, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [sha(token), email, DAYS]);
  return { token, maxAge: DAYS * 86400 };
}

export async function endSession(token: string | undefined) {
  if (token) await q(`DELETE FROM lionel_sessions WHERE token_hash = $1`, [sha(token)]);
}

/** לאן חוזרים אחרי התחברות: רק נתיב בתוך ליונל, לא כתובת חיצונית */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/lionel(\/|$|\?)/.test(next) && !next.startsWith("//") ? next : "/lionel";
}

export function googleAuthUrl(origin: string, state: string): string {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID ?? "");
  u.searchParams.set("redirect_uri", `${origin}/api/lionel/auth/callback`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", state);
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

/** מחליף קוד של גוגל באימייל מאומת, שם ותמונה. מקבלים את האסימון ישר מגוגל, בחיבור מוצפן */
export async function googleIdentity(origin: string, code: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: `${origin}/api/lionel/auth/callback`,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`google token ${res.status}`);
  const { id_token } = (await res.json()) as { id_token?: string };
  const claims = JSON.parse(Buffer.from((id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as {
    iss?: string;
    aud?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
    exp?: number;
  };
  if (!["accounts.google.com", "https://accounts.google.com"].includes(claims.iss ?? "")) throw new Error("iss");
  if (claims.aud !== process.env.GOOGLE_CLIENT_ID) throw new Error("aud");
  if (!claims.email || claims.email_verified !== true || !claims.sub) throw new Error("email");
  if ((claims.exp ?? 0) * 1000 < Date.now()) throw new Error("exp");
  return { sub: claims.sub, email: claims.email.toLowerCase(), name: claims.name ?? null, image: claims.picture ?? null };
}

/** אחרי התחברות: האדם נרשם (או מתעדכן), החשבון מקושר, ומצטרף לארגון לפי הדומיין */
export async function signInUser(provider: "google" | "apple", p: { sub: string; email: string; name: string | null; image: string | null }) {
  const [u] = await q<{ disabled: boolean }>(
    `INSERT INTO lionel_users (email, name, image, last_seen_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (email) DO UPDATE SET name = COALESCE(lionel_users.name, EXCLUDED.name), image = COALESCE(EXCLUDED.image, lionel_users.image), last_seen_at = now()
     RETURNING disabled_at IS NOT NULL AS disabled`,
    [p.email, p.name, p.image],
  );
  if (u?.disabled) throw new Error("disabled");
  await q(`INSERT INTO lionel_identities (provider, subject, email) VALUES ($1, $2, $3) ON CONFLICT (provider, subject) DO NOTHING`, [provider, p.sub, p.email]);
  await joinByDomain(p.email);
}
