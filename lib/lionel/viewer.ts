/** מי מחובר לליונל באתר: עוגיית lionel_session (התחברות עם גוגל). ראו session.ts */
import { cookies } from "next/headers";
import { q } from "./db";
import { touchUser } from "./identity";
import { SESSION_COOKIE, sessionEmail } from "./session";

export type Viewer = { email: string; name: string | null; image: string | null };

/** מי מחובר בבקשה הזאת (דף או API בלי אסימון), או null */
export async function currentViewer(): Promise<Viewer | null> {
  const email = await sessionEmail((await cookies()).get(SESSION_COOKIE)?.value);
  if (!email) return null;
  const [u] = await q<{ name: string | null; image: string | null }>(`SELECT name, image FROM lionel_users WHERE email = $1`, [email]);
  await touchUser(email, null);
  return { email, name: u?.name ?? null, image: u?.image ?? null };
}

/** מותר לו להיכנס עם אסימון (Claude, התוסף): לא חסום */
export async function tokenAllowed(email: string): Promise<boolean> {
  const rows = await q(`SELECT 1 FROM lionel_users WHERE email = $1 AND disabled_at IS NOT NULL`, [email.toLowerCase()]);
  return rows.length === 0;
}
