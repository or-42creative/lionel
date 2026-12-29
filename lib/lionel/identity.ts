/**
 * אנשים וארגונים בליונל.
 *
 * כל אדם (lionel_users) תמיד עם מרחב פרטי. ארגון (lionel_orgs) לא חובה: מצטרפים בקישור הזמנה
 * או לפי דומיין של האימייל (lionel_org_domains). "עבודה" = הארגון. בלי ארגון: בלי שיתוף,
 * בלי העברת משימות ובלי דירוג. כל הטבלאות של ליונל ממשיכות לזהות אנשים לפי אימייל.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { q } from "./db";
import { LionelError } from "./errors";
import type { LionelOrg, LionelPerson } from "./types";

export type OrgRole = "owner" | "admin" | "member";

const norm = (e: string) => e.trim().toLowerCase();

// לא כותבים למסד בכל בקשה: last_seen מתעדכן לכל היותר פעם ב-10 דקות לאדם
const seen = ((globalThis as unknown as { __lionelSeen?: Map<string, number> }).__lionelSeen ??= new Map());

/** מי שפנה לליונל: נרשם (או מתעדכן השם), ומצטרף לארגון לפי הדומיין אם יש כזה */
export async function touchUser(email: string, name?: string | null): Promise<void> {
  email = norm(email);
  const last = seen.get(email) ?? 0;
  if (Date.now() - last < 10 * 60_000) return;
  seen.set(email, Date.now());
  await q(
    `INSERT INTO lionel_users (email, name, last_seen_at) VALUES ($1, $2, now())
     ON CONFLICT (email) DO UPDATE SET last_seen_at = now(), name = COALESCE(lionel_users.name, EXCLUDED.name)`,
    [email, name?.trim() || null],
  );
  await joinByDomain(email);
}

/** הצטרפות אוטומטית לפי דומיין. רק למי שעוד אין לו ארגון, ולא למי שהוצא מהארגון */
export async function joinByDomain(email: string): Promise<void> {
  email = norm(email);
  const domain = email.split("@")[1];
  if (!domain) return;
  await q(
    `INSERT INTO lionel_org_members (org_id, email, role)
     SELECT d.org_id, $1, 'member' FROM lionel_org_domains d
     WHERE d.domain = $2 AND d.auto_join
       AND NOT EXISTS (SELECT 1 FROM lionel_org_members m WHERE m.email = $1)
     LIMIT 1
     ON CONFLICT DO NOTHING`,
    [email, domain],
  );
}

/** הארגון שלי (אחד בשלב הזה), או null */
export async function orgOf(email: string): Promise<LionelOrg | null> {
  const rows = await q<LionelOrg>(
    `SELECT o.id, o.name, m.role FROM lionel_org_members m JOIN lionel_orgs o ON o.id = m.org_id
     WHERE m.email = $1 AND m.status = 'active' ORDER BY m.joined_at LIMIT 1`,
    [norm(email)],
  );
  return rows[0] ?? null;
}

/** שמות לתצוגה */
export async function namesFor(emails: string[]): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>(emails.map((e) => [e, null]));
  if (!emails.length) return map;
  const rows = await q<{ email: string; name: string | null }>(`SELECT email, name FROM lionel_users WHERE email = ANY($1)`, [emails]);
  for (const r of rows) map.set(r.email, r.name);
  return map;
}

/** האנשים בארגון שלי (אפשר לשתף איתם ולהעביר להם). בלי ארגון: אף אחד */
export async function orgPeople(email: string): Promise<LionelPerson[]> {
  const rows = await q<LionelPerson>(
    `SELECT m.email, u.name FROM lionel_org_members me
     JOIN lionel_org_members m ON m.org_id = me.org_id AND m.status = 'active'
     LEFT JOIN lionel_users u ON u.email = m.email
     WHERE me.email = $1 AND me.status = 'active'`,
    [norm(email)],
  );
  return rows.sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email, "he"));
}

/** האם שני אנשים באותו ארגון */
export async function sameOrg(a: string, b: string): Promise<boolean> {
  const rows = await q(
    `SELECT 1 FROM lionel_org_members x JOIN lionel_org_members y ON y.org_id = x.org_id AND y.status = 'active'
     WHERE x.email = $1 AND y.email = $2 AND x.status = 'active' LIMIT 1`,
    [norm(a), norm(b)],
  );
  return rows.length > 0;
}

/** מנהל בארגון שלו (בעלים או מנהל): רואה את דוח השימוש של הארגון */
export async function isOrgAdmin(email: string): Promise<boolean> {
  const org = await orgOf(email);
  return !!org && (org.role === "owner" || org.role === "admin");
}

/** האימיילים בארגון שלי, כולל אני (לטבלת הדירוג). בלי ארגון: רק אני */
export async function orgEmails(email: string): Promise<string[]> {
  const me = norm(email);
  const rows = await q<{ email: string }>(
    `SELECT m.email FROM lionel_org_members me JOIN lionel_org_members m ON m.org_id = me.org_id AND m.status = 'active'
     WHERE me.email = $1 AND me.status = 'active'`,
    [me],
  );
  return [...new Set([me, ...rows.map((r) => r.email)])];
}

// ---------- ניהול ארגון ----------


const hash = (s: string) => createHash("sha256").update(s).digest("hex");

/** ארגון חדש. מי שיוצר הוא הבעלים. ארגון אחד לאדם בשלב הזה */
export async function createOrg(email: string, name: string): Promise<LionelOrg> {
  email = norm(email);
  name = (name ?? "").trim().slice(0, 80);
  if (!name) throw new LionelError(400, "חסר שם לארגון");
  if (await orgOf(email)) throw new LionelError(400, "כבר יש לך ארגון");
  const id = `org_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await q(`INSERT INTO lionel_orgs (id, name, created_by) VALUES ($1, $2, $3)`, [id, name, email]);
  await q(
    `INSERT INTO lionel_org_members (org_id, email, role) VALUES ($1, $2, 'owner')
     ON CONFLICT (org_id, email) DO UPDATE SET role = 'owner', status = 'active'`,
    [id, email],
  );
  return { id, name, role: "owner" };
}

async function requireOrgAdmin(email: string): Promise<LionelOrg> {
  const org = await orgOf(email);
  if (!org) throw new LionelError(404, "אין לך ארגון");
  if (org.role === "member") throw new LionelError(403, "רק מנהלי הארגון");
  return org;
}

/** קישור הזמנה לארגון (14 יום). מחזיר את הקוד פעם אחת, ובמסד רק הגיבוב */
export async function createInvite(email: string): Promise<{ token: string; expires_at: string }> {
  const org = await requireOrgAdmin(email);
  const token = randomBytes(18).toString("base64url");
  const [r] = await q<{ expires_at: Date }>(
    `INSERT INTO lionel_org_invites (token_hash, org_id, created_by, expires_at) VALUES ($1, $2, $3, now() + interval '14 days') RETURNING expires_at`,
    [hash(token), org.id, norm(email)],
  );
  return { token, expires_at: new Date(r.expires_at).toISOString() };
}

/** מה ההזמנה (לדף ההצטרפות), או null אם פגה */
export async function inviteInfo(token: string): Promise<{ org_id: string; org_name: string } | null> {
  const [r] = await q<{ org_id: string; org_name: string }>(
    `SELECT o.id AS org_id, o.name AS org_name FROM lionel_org_invites i JOIN lionel_orgs o ON o.id = i.org_id
     WHERE i.token_hash = $1 AND i.revoked_at IS NULL AND i.expires_at > now()`,
    [hash(token ?? "")],
  );
  return r ?? null;
}

/** הצטרפות בקישור. מי שכבר בארגון אחר צריך לעזוב אותו קודם */
export async function acceptInvite(email: string, token: string): Promise<LionelOrg> {
  email = norm(email);
  const inv = await inviteInfo(token);
  if (!inv) throw new LionelError(410, "ההזמנה פגה או בוטלה");
  const cur = await orgOf(email);
  if (cur && cur.id !== inv.org_id) throw new LionelError(400, `כבר יש לך ארגון (${cur.name}). צריך לעזוב אותו קודם`);
  await q(
    `INSERT INTO lionel_org_members (org_id, email, role) VALUES ($1, $2, 'member')
     ON CONFLICT (org_id, email) DO UPDATE SET status = 'active'`,
    [inv.org_id, email],
  );
  return (await orgOf(email))!;
}

/** החברים בארגון שלי, עם תפקיד (לדף הארגון) */
export async function orgMembers(email: string) {
  const org = await orgOf(email);
  if (!org) return { org: null, members: [] as (LionelPerson & { role: OrgRole })[] };
  const members = await q<LionelPerson & { role: OrgRole }>(
    `SELECT m.email, u.name, m.role FROM lionel_org_members m LEFT JOIN lionel_users u ON u.email = m.email
     WHERE m.org_id = $1 AND m.status = 'active' ORDER BY (m.role = 'member'), u.name NULLS LAST, u.email`,
    [org.id],
  );
  return { org, members };
}

/** הוצאה מהארגון (מנהל), או עזיבה (אני). הרשימות הפרטיות נשארות. הבעלים לא יוצא */
export async function removeFromOrg(email: string, who: string) {
  email = norm(email);
  who = norm(who);
  const org = who === email ? await orgOf(email) : await requireOrgAdmin(email);
  if (!org) throw new LionelError(404, "אין לך ארגון");
  const [t] = await q<{ role: OrgRole }>(`SELECT role FROM lionel_org_members WHERE org_id = $1 AND email = $2 AND status = 'active'`, [org.id, who]);
  if (!t) throw new LionelError(404, "לא בארגון");
  if (t.role === "owner") throw new LionelError(400, "הבעלים לא יכול לצאת מהארגון");
  await q(`UPDATE lionel_org_members SET status = 'removed' WHERE org_id = $1 AND email = $2`, [org.id, who]);
}

/** הצטרפות אוטומטית לפי הדומיין של הארגון (למשל כל מי שבאימייל של החברה). רק בעלים */
export async function setOrgDomain(email: string, domain: string | null) {
  const org = await requireOrgAdmin(email);
  if (org.role !== "owner") throw new LionelError(403, "רק הבעלים");
  const d = (domain ?? "").trim().toLowerCase().replace(/^@/, "");
  const PUBLIC = ["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "walla.co.il", "live.com", "me.com"];
  if (d && (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) || PUBLIC.includes(d))) throw new LionelError(400, "דומיין לא מתאים");
  if (d && !norm(email).endsWith(`@${d}`)) throw new LionelError(400, "אפשר רק את הדומיין של האימייל שלך");
  await q(`DELETE FROM lionel_org_domains WHERE org_id = $1`, [org.id]);
  if (d) {
    const taken = await q(`SELECT 1 FROM lionel_org_domains WHERE domain = $1`, [d]);
    if (taken.length) throw new LionelError(400, "הדומיין כבר שייך לארגון אחר");
    await q(`INSERT INTO lionel_org_domains (domain, org_id, auto_join) VALUES ($1, $2, true)`, [d, org.id]);
  }
}

/** תמונות הפרופיל של אנשי הארגון שלי: מהתחברות עם גוגל. מי שאין לו תמונה מקבל ראשי תיבות */
export async function orgPhotos(email: string, myImage: string | null): Promise<Record<string, string>> {
  const rows = await q<{ email: string; image: string }>(`SELECT email, image FROM lionel_users WHERE email = ANY($1) AND image LIKE 'https://%'`, [
    await orgEmails(email),
  ]);
  const out = Object.fromEntries(rows.map((r) => [r.email.toLowerCase(), r.image]));
  if (myImage?.startsWith("https://")) out[email.toLowerCase()] = myImage;
  return out;
}
