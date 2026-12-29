/**
 * ליונל: כל הלוגיקה של רשימות ומשימות, עם בדיקת הרשאות.
 * ה-API (app/api/lionel) והעמודים קוראים רק לכאן, כדי שהכללים יהיו במקום אחד.
 * אנשים מזוהים לפי אימייל. אנשים וארגונים: identity.ts.
 */
import { guessEmoji } from "./emoji";
import { randomUUID } from "node:crypto";
import { q } from "./db";
import { namesFor, orgOf, orgPeople, sameOrg } from "./identity";
import { dateInTz, nextDueAfterComplete, rollMissed } from "./dates";
import { dateDropsSnooze } from "./views";
import { gameState, revokeDone, rewardDone } from "./gameServer";
import type { Reward } from "./game";
import { handlersOf, isHandler, isWho, WHO, type Handler, type Via, type Who } from "./agents";
import { bumpTask, describeChange, LOG_MAX, logTask, readLog, TASK_COLS, type Change } from "./taskLog";
import type { LionelDone, LionelExamples, LionelInbox, LionelNotification, LionelList, LionelLogEntry, LionelPerson, LionelTaskLog, LionelSpace, LionelSync, LionelTask, Recur } from "./types";

import { LionelError } from "./errors";
export { LionelError };

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));

function toTask(r: Row): LionelTask {
  return {
    id: r.id as string,
    list_id: r.list_id as string,
    title: r.title as string,
    notes: (r.pinned_text as string) ?? null,
    last_log: r.last_log ? { ...(r.last_log as LionelTask["last_log"] & object), at: new Date((r.last_log as { at: string }).at).toISOString() } : null,
    due_date: (r.due_date as string) ?? null,
    due_time: (r.due_time as string) ?? null,
    priority: Number(r.priority ?? 0),
    recur: (r.recur as Recur) ?? null,
    snoozed_until: iso(r.snoozed_until),
    waiting_on: (r.waiting_on as string) ?? null,
    waiting_since: iso(r.waiting_since),
    follow_up_date: (r.follow_up_date as string) ?? null,
    follow_up: !!r.follow_up,
    assignee_email: (r.assignee_email as string) ?? null,
    done_at: iso(r.done_at),
    wont: !!r.done_at && !!r.wont,
    archived_at: iso(r.archived_at),
    parent_id: (r.parent_id as string) ?? null,
    sort: Number(r.sort ?? 0),
    via: (r.via as Via) ?? null,
    handlers: (r.handlers as Who[] | null)?.length ? (r.handlers as Who[]) : null,
    handler_email: (r.handler_email as string) ?? null,
    continues_id: (r.continues_id as string) ?? null,
    source_url: (r.source_url as string) ?? null,
    source_id: (r.source_id as string) ?? null,
    source_email: (r.source_email as string) ?? null,
    created_by: r.created_by as string,
    created_at: iso(r.created_at)!,
    updated_at: iso(r.updated_at)!,
  };
}

const bump = (listId: string) => q(`UPDATE lionel_lists SET rev = rev + 1 WHERE id = $1`, [listId]);

// ---------- אנשים ----------

export { namesFor };

/** כל מי שאפשר לשתף איתו ולהעביר לו: האנשים בארגון שלי. בלי ארגון: אף אחד */
export async function people(email: string): Promise<LionelPerson[]> {
  return orgPeople(email);
}

// ---------- הרשאות ----------

async function roleIn(email: string, listId: string): Promise<"owner" | "editor" | null> {
  const rows = await q<{ role: "owner" | "editor" }>(`SELECT role FROM lionel_members WHERE list_id = $1 AND email = $2`, [listId, email]);
  return rows[0]?.role ?? null;
}

async function requireMember(email: string, listId: string) {
  const role = await roleIn(email, listId);
  if (!role) throw new LionelError(404, "הרשימה לא נמצאה");
  return role;
}

export async function requireTask(email: string, taskId: string): Promise<LionelTask> {
  const rows = await q(
    `SELECT ${TASK_COLS} FROM lionel_tasks t JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1 WHERE t.id = $2`,
    [email, taskId],
  );
  if (!rows[0]) throw new LionelError(404, "המשימה לא נמצאה");
  return toTask(rows[0]);
}

// ---------- קריאה ----------

/** גרסה זעירה: משתנה בכל שינוי באחת הרשימות של המשתמש */
export async function version(email: string): Promise<string> {
  const rows = await q<{ v: string }>(
    `SELECT COALESCE(string_agg(l.id || ':' || l.rev || ':' || m.sort, ',' ORDER BY l.id), '') AS v
     FROM lionel_lists l JOIN lionel_members m ON m.list_id = l.id AND m.email = $1`,
    [email],
  );
  const nv = await q<{ v: string }>(
    `SELECT COALESCE(MAX(id), 0)::text || '.' || COUNT(*) FILTER (WHERE read_at IS NULL)::text AS v FROM lionel_notifications WHERE email = $1`,
    [email],
  ).catch(() => [{ v: "" }]);
  const ov = await q<{ v: string }>(`SELECT COUNT(*)::text AS v FROM lionel_handoffs WHERE from_email = $1 AND status = 'pending'`, [email]).catch(() => [{ v: "" }]);
  // מקצרים לגיבוב קטן, כדי שהתשובה תהיה כמה בתים
  const s = (rows[0]?.v ?? "") + "|" + (nv[0]?.v ?? "") + "|" + (ov[0]?.v ?? "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return `${s.length}-${(h >>> 0).toString(36)}`;
}

const asSpace = (v: unknown): LionelSpace => (v === "private" ? "private" : "work");

/** לכל אחד רשימה אישית בכל סביבה, גם אם הגיע לליונל דרך רשימה ששיתפו איתו */
async function ensurePersonal(email: string, lists: LionelList[], hasOrg: boolean): Promise<boolean> {
  let created = false;
  // "עבודה" רק למי שיש לו ארגון. פרטי לכולם
  for (const space of hasOrg ? (["work", "private"] as const) : (["private"] as const)) {
    if (!lists.some((l) => l.kind === "tasks" && l.owner_email === email && l.space === space && !l.archived)) {
      await createList(email, "המשימות שלי", "tasks", space);
      created = true;
    }
  }
  return created;
}

/** חוזרות במצב "מה שעבר מת" שהמופע שלהן עבר בלי סימון: קופצות למופע של היום או הבא */
async function rollSkipped(email: string) {
  const today = dateInTz(new Date());
  const rows = await q<{ id: string; list_id: string; due_date: string; recur: Recur }>(
    `SELECT t.id, t.list_id, t.due_date, t.recur FROM lionel_tasks t JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1
     WHERE t.done_at IS NULL AND t.archived_at IS NULL AND t.recur->>'missed' = 'skip' AND t.due_date < $2::date`,
    [email, today],
  );
  const lists = new Set<string>();
  for (const r of rows) {
    const next = rollMissed(String(r.due_date).slice(0, 10), r.recur, today);
    await q(`UPDATE lionel_tasks SET due_date = $1, updated_at = now() WHERE id = $2 AND due_date < $3::date`, [next, r.id, today]);
    lists.add(r.list_id);
  }
  for (const l of lists) await bump(l);
}

export async function sync(me: LionelPerson): Promise<LionelSync> {
  await rollSkipped(me.email);
  const org = await orgOf(me.email);
  let lists = await getLists(me.email);
  if (await ensurePersonal(me.email, lists, !!org)) lists = await getLists(me.email);
  // פתוחות, מה שבוצע בשבוע האחרון, ומה שבארכיון ב-90 הימים האחרונים
  const rows = await q(
    `SELECT ${TASK_COLS} FROM lionel_tasks t JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1
     WHERE (t.done_at IS NULL OR t.done_at > now() - interval '7 days')
       AND (t.archived_at IS NULL OR t.archived_at > now() - interval '90 days')`,
    [me.email],
  );
  const doneRows = await q<{ id: string; task_id: string; done_at: Date | string; wont: boolean }>(
    `SELECT d.id::text AS id, d.task_id, d.done_at, d.wont FROM lionel_done_log d
     JOIN lionel_tasks t ON t.id = d.task_id JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1
     WHERE d.email = $1 AND d.done_at > now() - interval '14 days' ORDER BY d.done_at DESC LIMIT 300`,
    [me.email],
  );
  // משימות שבוצעו ונמצאות ביומן נשארות בנתונים גם אחרי 7 ימים, כדי שרשימת "בוצעו" תראה אותן
  const have = new Set(rows.map((r) => r.id as string));
  const missing = [...new Set(doneRows.map((d) => d.task_id))].filter((id) => !have.has(id));
  const extra = missing.length ? await q(`SELECT ${TASK_COLS} FROM lionel_tasks t WHERE t.id = ANY($1)`, [missing]) : [];
  const done: LionelDone[] = doneRows.map((d) => ({ id: d.id, task_id: d.task_id, done_at: new Date(d.done_at).toISOString(), ...(d.wont ? { wont: true } : {}) }));
  const game = await gameState(me.email).catch((e) => (console.error("[lionel game]", (e as Error).message), null));
  return { me, org, lists, tasks: [...rows, ...extra].map(toTask), v: await version(me.email), examples: await examples(), agents: await agentsOf(me.email), done, inbox: await inbox(me.email), game };
}

/** לווידג'ט בעמוד הבית: רק מה שצריך היום, בשאילתה אחת קטנה */
/** הדוגמאות בשורת ההוספה, לפי סביבה (נערכות בניהול). אם המסד לא זמין: רשימה ריקה */
export async function examples(): Promise<LionelExamples> {
  const rows = await q<{ space: string; text: string }>(`SELECT space, text FROM lionel_examples WHERE active ORDER BY id`).catch(() => []);
  return {
    work: rows.filter((r) => r.space !== "private").map((r) => r.text),
    private: rows.filter((r) => r.space === "private").map((r) => r.text),
  };
}

export type WidgetData = {
  space: LionelSpace;
  examples: string[];
  tasks: LionelTask[];
  total: number;
  /** כמה סימנתי היום בסביבה הזאת */
  doneToday: number;
  defaultListId: string | null;
};

/** לווידג'ט בעמוד הבית ולתוסף בג'ימייל: רק מה שצריך היום בסביבה אחת, בשאילתה אחת קטנה */
export async function todayForWidget(email: string, space: LionelSpace = "work", limit = 8): Promise<WidgetData> {
  await rollSkipped(email);
  const today = dateInTz(new Date());
  const rows = await q(
    `SELECT ${TASK_COLS} FROM lionel_tasks t JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1
     JOIN lionel_lists l ON l.id = t.list_id AND l.kind = 'tasks'
     WHERE m.space = $3 AND m.archived_at IS NULL AND t.archived_at IS NULL
       AND t.done_at IS NULL AND (t.snoozed_until IS NULL OR t.snoozed_until <= now()) AND NOT t.follow_up
       AND (t.due_date <= $2 OR t.follow_up_date <= $2 OR t.snoozed_until IS NOT NULL)
     ORDER BY t.due_date NULLS LAST, t.priority DESC, t.sort`,
    [email, today, space],
  );
  const [dn] = await q<{ n: number }>(
    `SELECT count(*)::int AS n FROM lionel_done_log d JOIN lionel_tasks t ON t.id = d.task_id
     JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1
     WHERE d.email = $1 AND NOT d.wont AND m.space = $2 AND (d.done_at AT TIME ZONE 'Asia/Jerusalem')::date = $3::date`,
    [email, space, today],
  ).catch(() => [{ n: 0 }]);
  return {
    space,
    tasks: rows.slice(0, limit).map(toTask),
    total: rows.length,
    doneToday: dn?.n ?? 0,
    defaultListId: await defaultList(email, space),
    examples: (await examples())[space],
  };
}

/** הרשימה שאליה נכנסת משימה כשלא בחרו רשימה: האישית שלי בסביבה הזאת */
export async function defaultList(email: string, space: LionelSpace): Promise<string> {
  const def = await q<{ id: string }>(
    `SELECT l.id FROM lionel_lists l JOIN lionel_members m ON m.list_id = l.id AND m.email = $1
     WHERE l.kind = 'tasks' AND m.space = $2 AND m.archived_at IS NULL
     ORDER BY (l.owner_email = $1) DESC, m.sort, l.created_at LIMIT 1`,
    [email, space],
  );
  // מי שעוד לא פתח את ליונל: הרשימה האישית נוצרת כאן, כדי שההוספה תעבוד מיד
  return def[0]?.id ?? (await createList(email, "המשימות שלי", "tasks", space)).id;
}

export async function getLists(email: string): Promise<LionelList[]> {
  const lists = await q<Omit<LionelList, "members">>(
    `SELECT l.id, l.name, l.emoji, l.kind, l.owner_email, m.role, m.space, (m.archived_at IS NOT NULL) AS archived FROM lionel_lists l
     JOIN lionel_members m ON m.list_id = l.id AND m.email = $1
     ORDER BY m.sort, l.created_at`,
    [email],
  );
  if (!lists.length) return [];
  const members = await q<{ list_id: string; email: string }>(
    `SELECT list_id, email FROM lionel_members WHERE list_id = ANY($1) ORDER BY joined_at`,
    [lists.map((l) => l.id)],
  );
  const names = await namesFor([...new Set(members.map((m) => m.email))]);
  return lists.map((l) => ({
    ...l,
    space: asSpace(l.space),
    archived: Boolean(l.archived),
    members: members.filter((m) => m.list_id === l.id).map((m) => ({ email: m.email, name: names.get(m.email) ?? null })),
  }));
}

// ---------- רשימות ----------

export async function createList(email: string, name: string, kind: "tasks" | "shopping" = "tasks", space: LionelSpace = "work") {
  name = (name ?? "").trim().slice(0, 100);
  if (!name) throw new LionelError(400, "חסר שם לרשימה");
  if (kind !== "shopping") kind = "tasks";
  const id = randomUUID();
  const max = await q<{ s: number }>(`SELECT COALESCE(MAX(sort), 0) AS s FROM lionel_members WHERE email = $1`, [email]);
  await q(`INSERT INTO lionel_lists (id, name, kind, owner_email, emoji) VALUES ($1, $2, $3, $4, $5)`, [id, name, kind, email, guessEmoji(name, kind)]);
  await q(`INSERT INTO lionel_members (list_id, email, role, sort, space) VALUES ($1, $2, 'owner', $3, $4)`, [
    id,
    email,
    Number(max[0]?.s ?? 0) + 1,
    asSpace(space),
  ]);
  return { id };
}

/** העברת רשימה לסביבה אחרת. אצלי בלבד: מי ששיתפו איתו מחליט לעצמו */
export async function setListSpace(email: string, listId: string, space: LionelSpace) {
  await requireMember(email, listId);
  await q(`UPDATE lionel_members SET space = $1 WHERE list_id = $2 AND email = $3`, [asSpace(space), listId, email]);
  await bump(listId);
}

/** ארכוב רשימה (אצלי). המשימות נשמרות, והרשימה חוזרת בלחיצה */
export async function archiveList(email: string, listId: string, archived = true) {
  await requireMember(email, listId);
  await q(`UPDATE lionel_members SET archived_at = ${archived ? "now()" : "NULL"} WHERE list_id = $1 AND email = $2`, [listId, email]);
  await bump(listId);
}

/** שכפול רשימה: רשימה חדשה שלי, עם המשימות הפתוחות (בלי שיוך ובלי מה שבוצע) */
export async function duplicateList(email: string, listId: string, name?: string) {
  await requireMember(email, listId);
  const src = (await getLists(email)).find((l) => l.id === listId)!;
  const { id } = await createList(email, (name ?? "").trim().slice(0, 100) || `${src.name} (עותק)`, src.kind, src.space);
  await q(
    `WITH src AS MATERIALIZED (
       SELECT t.*, md5(random()::text || clock_timestamp()::text || t.id) AS nid FROM lionel_tasks t WHERE t.list_id = $3 AND t.done_at IS NULL AND t.archived_at IS NULL
     ), pins AS (
       INSERT INTO lionel_task_log (task_id, email, via, action, body, pinned)
       SELECT src.nid, $2, 'manual', 'note', g.body, true FROM src JOIN lionel_task_log g ON g.task_id = src.id AND g.pinned AND g.body IS NOT NULL ORDER BY g.at, g.id
     )
     INSERT INTO lionel_tasks (id, list_id, title, due_date, due_time, priority, recur, snoozed_until, waiting_on, waiting_since, follow_up_date, sort, created_by)
     SELECT nid, $1, title, due_date, due_time, priority, recur, snoozed_until, waiting_on, waiting_since, follow_up_date, sort, $2 FROM src`,
    [id, email, listId],
  );
  return { id };
}

/** מיזוג: כל המשימות עוברות לרשימה השנייה, והרשימה הראשונה נמחקת. רק מי שיצר אותה */
export async function mergeLists(email: string, fromId: string, intoId: string) {
  if (fromId === intoId) throw new LionelError(400, "אי אפשר למזג רשימה לתוך עצמה");
  const role = await requireMember(email, fromId);
  await requireMember(email, intoId);
  if (role !== "owner") throw new LionelError(403, "רק מי שיצר את הרשימה יכול למזג אותה (היא נמחקת במיזוג)");
  await q(
    `UPDATE lionel_tasks SET list_id = $1, updated_at = now(),
       assignee_email = CASE WHEN assignee_email IN (SELECT email FROM lionel_members WHERE list_id = $1) THEN assignee_email END
     WHERE list_id = $2`,
    [intoId, fromId],
  );
  await q(`DELETE FROM lionel_lists WHERE id = $1`, [fromId]);
  await bump(intoId);
}

/** סדר הרשימות שלי: המיקום של כל רשימה לפי הסדר שנשלח (רק אצלי, לא אצל השותפים) */
export async function reorderLists(email: string, ids: string[]) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some((x) => typeof x !== "string")) throw new LionelError(400, "סדר לא תקין");
  await q(
    `UPDATE lionel_members m SET sort = x.i FROM unnest($2::text[]) WITH ORDINALITY AS x(id, i)
     WHERE m.email = $1 AND m.list_id = x.id`,
    [email, ids],
  );
}

/** אימוג'י לרשימה (null: בלי) */
export async function setListEmoji(email: string, listId: string, emoji: string | null) {
  await requireMember(email, listId);
  const e = (emoji ?? "").trim();
  if ([...e].length > 8) throw new LionelError(400, "אימוג'י אחד בלבד");
  await q(`UPDATE lionel_lists SET emoji = $1, rev = rev + 1 WHERE id = $2`, [e || null, listId]);
}

export async function renameList(email: string, listId: string, name: string) {
  await requireMember(email, listId);
  name = (name ?? "").trim().slice(0, 100);
  if (!name) throw new LionelError(400, "חסר שם לרשימה");
  await q(`UPDATE lionel_lists SET name = $1, rev = rev + 1 WHERE id = $2`, [name, listId]);
}

export async function deleteList(email: string, listId: string) {
  const role = await requireMember(email, listId);
  if (role !== "owner") throw new LionelError(403, "רק מי שיצר את הרשימה יכול למחוק אותה");
  await q(`DELETE FROM lionel_lists WHERE id = $1`, [listId]);
}

export async function addMember(email: string, listId: string, newEmail: string) {
  await requireMember(email, listId);
  newEmail = (newEmail ?? "").trim().toLowerCase();
  if (!newEmail || !(await sameOrg(email, newEmail))) throw new LionelError(400, "אפשר לשתף רק עם אנשים מהארגון");
  const max = await q<{ s: number }>(`SELECT COALESCE(MAX(sort), 0) AS s FROM lionel_members WHERE email = $1`, [newEmail]);
  await q(`INSERT INTO lionel_members (list_id, email, role, sort) VALUES ($1, $2, 'editor', $3) ON CONFLICT DO NOTHING`, [
    listId,
    newEmail,
    Number(max[0]?.s ?? 0) + 1,
  ]);
  await bump(listId);
}

export async function removeMember(email: string, listId: string, memberEmail: string) {
  const role = await requireMember(email, listId);
  if (memberEmail !== email && role !== "owner") throw new LionelError(403, "רק מי שיצר את הרשימה יכול להסיר אנשים");
  if ((await roleIn(memberEmail, listId)) === "owner") throw new LionelError(400, "אי אפשר להסיר את מי שיצר את הרשימה");
  await q(`DELETE FROM lionel_members WHERE list_id = $1 AND email = $2`, [listId, memberEmail]);
  await q(`UPDATE lionel_tasks SET assignee_email = NULL WHERE list_id = $1 AND assignee_email = $2`, [listId, memberEmail]);
  await bump(listId);
}

// ---------- משימות ----------

export type TaskInput = Partial<
  Pick<
    LionelTask,
    "list_id" | "title" | "notes" | "due_date" | "due_time" | "priority" | "recur" | "snoozed_until" | "waiting_on" | "follow_up_date" | "follow_up" | "assignee_email" | "handlers" | "continues_id" | "source_url" | "source_id"
  >
> & {
  source_text?: string | null;
  /** חיבורים ולשוניות ישנות: מטפל אחד */
  handler?: string | null;
  /** בביטול מחיקה: המשימה שנמחקה, כדי שהיומן שלה יחזור */
  log_from?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const FIELDS = ["list_id", "title", "due_date", "due_time", "priority", "recur", "snoozed_until", "waiting_on", "follow_up_date", "follow_up", "assignee_email", "source_url", "continues_id"] as const;

/** טקסט ליומן. ארוך מדי: שגיאה, ולא חיתוך בשקט */
function logText(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  if (t.length > LOG_MAX) throw new LionelError(400, "הטקסט ארוך מדי ליומן (עד 10,000 תווים). טקסט ארוך: source_text או קישור");
  return t || null;
}

function clean(input: TaskInput): TaskInput {
  const out: TaskInput = {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  if ("title" in input) {
    const t = str(input.title);
    if (!t) throw new LionelError(400, "חסרה כותרת");
    out.title = t.slice(0, 500);
  }
  if ("list_id" in input) out.list_id = str(input.list_id) ?? undefined;
  if ("notes" in input) out.notes = logText(input.notes);
  if ("continues_id" in input) out.continues_id = str(input.continues_id);
  if ("due_date" in input) {
    const d = str(input.due_date);
    if (d && !DATE_RE.test(d)) throw new LionelError(400, "תאריך לא תקין");
    out.due_date = d;
  }
  if ("due_time" in input) {
    const t = str(input.due_time);
    if (t && !TIME_RE.test(t)) throw new LionelError(400, "שעה לא תקינה");
    out.due_time = t;
  }
  if ("priority" in input) out.priority = Math.max(0, Math.min(2, Number(input.priority) || 0));
  if ("recur" in input) {
    const r = input.recur;
    if (r && !["daily", "weekly", "monthly", "yearly"].includes(r.freq)) throw new LionelError(400, "חזרה לא תקינה");
    out.recur = r
      ? {
          freq: r.freq,
          interval: Math.max(1, Math.floor(Number(r.interval) || 1)),
          ...(Array.isArray(r.days) && r.days.length ? { days: r.days.map(Number).filter((d) => d >= 0 && d <= 6) } : {}),
          ...(r.missed === "stack" || r.missed === "skip" ? { missed: r.missed } : {}),
        }
      : null;
  }
  if ("snoozed_until" in input) {
    const s = str(input.snoozed_until);
    if (s && isNaN(Date.parse(s))) throw new LionelError(400, "זמן נודניק לא תקין");
    out.snoozed_until = s ? new Date(s).toISOString() : null;
  }
  if ("waiting_on" in input) out.waiting_on = str(input.waiting_on)?.slice(0, 200) ?? null;
  if ("follow_up_date" in input) {
    const d = str(input.follow_up_date);
    if (d && !DATE_RE.test(d)) throw new LionelError(400, "תאריך מעקב לא תקין");
    out.follow_up_date = d;
  }
  if ("assignee_email" in input) out.assignee_email = str(input.assignee_email)?.toLowerCase() ?? null;
  if ("handlers" in input) {
    const list = input.handlers == null ? [] : Array.isArray(input.handlers) ? (input.handlers as unknown[]) : [input.handlers];
    if (!list.every(isWho)) throw new LionelError(400, "עוזר לא מוכר");
    // כולם מסומנים זה כמו אף אחד: פתוחה לכולם
    const picked = WHO.filter((w) => list.includes(w));
    out.handlers = picked.length && picked.length < WHO.length ? picked : null;
  } else if ("handler" in input) {
    const h = str(input.handler);
    if (h && h !== "me" && !isHandler(h)) throw new LionelError(400, "עוזר לא מוכר");
    out.handlers = isHandler(h) ? [h] : null;
  }
  if ("source_url" in input) {
    const u = str(input.source_url);
    if (u && !/^https?:\/\/\S+$/i.test(u)) throw new LionelError(400, "קישור למקור צריך להתחיל ב-https");
    out.source_url = u?.slice(0, 2000) ?? null;
  }
  if ("follow_up" in input) out.follow_up = input.follow_up === true || (input.follow_up as unknown) === "true";
  return out;
}

// ---------- עוזרים, מקור ויומן ----------

/** העוזרים שהאדם חיבר (אסימון ליונל בתוקף) */
async function agentsOf(email: string): Promise<Handler[]> {
  const rows = await q<{ name: string | null }>(
    `SELECT DISTINCT c.name FROM lionel_oauth_tokens t JOIN lionel_oauth_clients c ON c.client_id = t.client_id
     WHERE t.email = $1 AND t.expires_at > now()`,
    [email],
  );
  return handlersOf(rows.map((r) => r.name));
}

const SOURCE_MAX = 200_000;

/** שומר טקסט מקור ומחזיר את המזהה שלו. טקסטים שאף משימה לא מצביעה עליהם נמחקים אחרי שבוע (עד אז ביטול מחיקה מחזיר אותם) */
async function saveSource(email: string, text: string): Promise<string> {
  if (text.length > SOURCE_MAX) throw new LionelError(400, "טקסט המקור ארוך מדי (עד 200,000 תווים)");
  await q(`DELETE FROM lionel_sources s WHERE s.created_at < now() - interval '7 days' AND NOT EXISTS (SELECT 1 FROM lionel_tasks t WHERE t.source_id = s.id)`);
  const id = randomUUID();
  await q(`INSERT INTO lionel_sources (id, email, body) VALUES ($1, $2, $3)`, [id, email, text]);
  return id;
}

/** טקסט המקור שהקלט מבקש לצרף: חדש (source_text), או קיים שלי (source_id, בביטול מחיקה ובשכפול) */
async function sourceFor(email: string, input: TaskInput): Promise<string | null> {
  if (typeof input.source_text === "string" && input.source_text.trim()) return saveSource(email, input.source_text.trim());
  if (typeof input.source_id === "string" && input.source_id) {
    const [own] = await q(`SELECT 1 FROM lionel_sources WHERE id = $1 AND email = $2`, [input.source_id, email]);
    if (own) return input.source_id;
  }
  return null;
}

/** הטקסט המלא. רק למי ששמר אותו, גם כשהמשימה משותפת או עברה למישהו אחר */
export async function getSource(email: string, taskId: string) {
  const task = await requireTask(email, taskId);
  const [row] = task.source_id
    ? await q<{ body: string }>(`SELECT body FROM lionel_sources WHERE id = $1 AND email = $2`, [task.source_id, email])
    : [];
  if (!row) throw new LionelError(404, "אין למשימה הזאת טקסט מקור שלך");
  return { title: task.title, source_url: task.source_url, text: row.body };
}

/** היומן של משימה אחת, החדש ראשון */
export async function taskHistory(email: string, taskId: string): Promise<LionelLogEntry[]> {
  await requireTask(email, taskId);
  return readLog(taskId, email, namesFor);
}

/** היומן, ועם משימת המשך גם היומן של המשימה הקודמת (אם יש לי גישה אליה) */
export async function taskLog(email: string, taskId: string): Promise<LionelTaskLog> {
  const task = await requireTask(email, taskId);
  const before = task.continues_id ? await requireTask(email, task.continues_id).catch(() => null) : null;
  const next = await q<{ id: string; title: string; done_at: Date | string | null; wont: boolean }>(
    `SELECT t.id, t.title, t.done_at, t.wont FROM lionel_tasks t JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1 WHERE t.continues_id = $2 ORDER BY t.created_at`,
    [email, taskId],
  );
  return {
    log: await readLog(taskId, email, namesFor),
    prev: before && { id: before.id, title: before.title, done_at: before.done_at, wont: before.wont, log: await readLog(before.id, email, namesFor) },
    next: next.map((n) => ({ id: n.id, title: n.title, done_at: iso(n.done_at), wont: !!n.wont })),
  };
}

/** שורה חדשה ביומן */
export async function addLog(email: string, via: Via, taskId: string, text: unknown, pinned = false, note?: string | null): Promise<LionelTask> {
  await requireTask(email, taskId);
  const body = logText(text);
  if (!body) throw new LionelError(400, "חסר טקסט לשורה ביומן");
  await logTask(email, via, taskId, "note", { body, pinned, note });
  return requireTask(email, taskId);
}

async function requireLog(email: string, logId: string) {
  const [row] = await q<{ id: string; task_id: string; email: string; action: string; ref: string | null }>(
    `SELECT id::text AS id, task_id, email, action, ref FROM lionel_task_log WHERE id = $1`,
    [Number(logId) || 0],
  );
  if (!row) throw new LionelError(404, "השורה לא נמצאה");
  await requireTask(email, row.task_id);
  return row;
}

/** תיקון או מחיקה (טקסט ריק) של מה שכתוב בשורה שלי. מה שנרשם לבד נשאר */
export async function editLog(email: string, logId: string, text: unknown) {
  const row = await requireLog(email, logId);
  if (row.email !== email) throw new LionelError(403, "אפשר לתקן רק שורות שלך");
  const body = logText(text);
  if (!body && row.action === "note") await q(`DELETE FROM lionel_task_log WHERE id = $1`, [Number(row.id)]);
  else await q(`UPDATE lionel_task_log SET body = $1, edited_at = now(), pinned = pinned AND $1::text IS NOT NULL WHERE id = $2`, [body, Number(row.id)]);
  // הגיבוי של ההערה הישנה: שלא תחזור כשהסכימה רצה שוב
  if (row.ref === "notes") await q(`UPDATE lionel_tasks SET notes = NULL WHERE id = $1`, [row.task_id]);
  await bumpTask(row.task_id);
  return { ok: true };
}

export async function pinLog(email: string, logId: string, pinned: boolean) {
  const row = await requireLog(email, logId);
  await q(`UPDATE lionel_task_log SET pinned = $1 WHERE id = $2 AND body IS NOT NULL`, [pinned, Number(row.id)]);
  await bumpTask(row.task_id);
  return { ok: true };
}

/** עדכון משימה עם שורה ביומן: מה השתנה נכתב לבד, ו-why הוא הסיבה */
export async function updateTaskLogged(email: string, via: Via, taskId: string, input: TaskInput, why?: unknown, suffix = ""): Promise<{ task: LionelTask; change: Change | null }> {
  const before = await requireTask(email, taskId);
  const body = [logText(why), logText(input.notes)].filter(Boolean).join("\n") || null;
  const task = await updateTask(email, taskId, input);
  let listName: string | null = null;
  if (task.list_id !== before.list_id) listName = (await q<{ name: string }>(`SELECT name FROM lionel_lists WHERE id = $1`, [task.list_id]))[0]?.name ?? null;
  const person = task.handlers?.includes("me") ? (await namesFor([email])).get(email) : null;
  const change = describeChange(before, task, Object.keys(input), { list: listName, person });
  if (change) await logTask(email, via, taskId, "update", { ...change, note: change.note + suffix, body });
  else if (body) await logTask(email, via, taskId, "note", { body, note: suffix.replace(/^ · /, "") });
  return { task: change || body ? await requireTask(email, taskId) : task, change };
}

async function checkAssignee(listId: string, assignee: string | null | undefined) {
  if (assignee && !(await roleIn(assignee, listId))) throw new LionelError(400, "אפשר לשייך משימה רק למי שחבר ברשימה");
}

export async function createTask(email: string, input: TaskInput & { parent_id?: string | null }, via: Via = "manual"): Promise<LionelTask> {
  const d = clean({ title: "", ...input });
  // תת משימה: תמיד באותה רשימה של האבא, ורק רמה אחת
  let parentId: string | null = null;
  if (typeof input.parent_id === "string" && input.parent_id) {
    const parent = await requireTask(email, input.parent_id);
    if (parent.parent_id) throw new LionelError(400, "אי אפשר להוסיף תת משימה לתת משימה");
    parentId = parent.id;
    d.list_id = parent.list_id;
  }
  if (!d.list_id) throw new LionelError(400, "חסרה רשימה");
  await requireMember(email, d.list_id);
  await checkAssignee(d.list_id, d.assignee_email);
  const before = d.continues_id ? await requireTask(email, d.continues_id) : null;
  const sourceId = await sourceFor(email, input);
  const id = randomUUID();
  await q(
    `INSERT INTO lionel_tasks (id, list_id, title, continues_id, due_date, due_time, priority, recur, snoozed_until, waiting_on, follow_up_date, assignee_email, sort, created_by, parent_id, follow_up,
       via, handlers, handler_email, source_url, source_id, source_email, handler, waiting_since)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, CASE WHEN $10::text IS NULL THEN NULL ELSE now() END)`,
    [
      id,
      d.list_id,
      d.title,
      d.continues_id ?? null,
      d.due_date ?? null,
      d.due_time ?? null,
      d.priority ?? 0,
      d.recur ? JSON.stringify(d.recur) : null,
      d.snoozed_until ?? null,
      d.waiting_on ?? null,
      d.follow_up_date ?? null,
      d.assignee_email ?? null,
      Date.now(),
      email,
      parentId,
      d.follow_up ?? false,
      via,
      d.handlers ?? null,
      d.handlers ? email : null,
      d.source_url ?? null,
      sourceId,
      sourceId ? email : null,
      soleHandler(d.handlers),
    ],
  );
  if (!(await restoreLog(email, input.log_from, id))) {
    await logTask(email, via, id, "create", { note: before ? `המשך של: ${before.title}` : null });
    if (d.notes) await logTask(email, via, id, "note", { body: d.notes, pinned: true });
    if (before) await logTask(email, via, before.id, "next", { note: `נפתחה משימת המשך: ${d.title}` });
  }
  await bump(d.list_id);
  return requireTask(email, id);
}

/** העמודה הישנה (עוזר יחיד), כדי שאפשר יהיה לחזור לגרסה קודמת */
const soleHandler = (h: Who[] | null | undefined) => (h?.length === 1 && h[0] !== "me" ? h[0] : null);

/** ביטול מחיקה: היומן של המשימה שמחקתי עובר למשימה שנוצרה במקומה */
async function restoreLog(email: string, from: unknown, id: string): Promise<boolean> {
  if (typeof from !== "string" || !from) return false;
  const [gone] = await q(
    `SELECT 1 FROM lionel_task_log WHERE task_id = $1 AND email = $2 AND action = 'delete' AND at > now() - interval '1 hour'
       AND NOT EXISTS (SELECT 1 FROM lionel_tasks WHERE id = $1) LIMIT 1`,
    [from, email],
  );
  if (!gone) return false;
  await q(`DELETE FROM lionel_task_log WHERE task_id = $1 AND action = 'delete'`, [from]);
  await q(`UPDATE lionel_task_log SET task_id = $1, ref = NULL WHERE task_id = $2`, [id, from]);
  await q(`UPDATE lionel_tasks t SET via = g.via, created_by = g.email FROM lionel_task_log g WHERE t.id = $1 AND g.task_id = $1 AND g.action = 'create'`, [id]);
  return true;
}

export async function updateTask(email: string, taskId: string, input: TaskInput): Promise<LionelTask> {
  const task = await requireTask(email, taskId);
  const d = clean(input);
  if (d.list_id && d.list_id !== task.list_id) {
    await requireMember(email, d.list_id);
    if (!("assignee_email" in d) && task.assignee_email && !(await roleIn(task.assignee_email, d.list_id))) d.assignee_email = null;
  }
  await checkAssignee(d.list_id ?? task.list_id, d.assignee_email);
  if (dateDropsSnooze(task, d)) d.snoozed_until = null;
  if (d.continues_id) {
    if (d.continues_id === taskId) throw new LionelError(400, "משימה לא יכולה להמשיך את עצמה");
    await requireTask(email, d.continues_id);
  }
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const k of FIELDS) {
    if (!(k in d)) continue;
    const v = d[k];
    vals.push(k === "recur" ? (v ? JSON.stringify(v) : null) : (v ?? null));
    sets.push(`${k} = $${vals.length}`);
  }
  if ("handlers" in d) {
    vals.push(d.handlers ?? null, d.handlers ? email : null, soleHandler(d.handlers));
    sets.push(`handlers = $${vals.length - 2}`, `handler_email = $${vals.length - 1}`, `handler = $${vals.length}`);
  }
  if ("waiting_on" in d && (d.waiting_on ?? null) !== task.waiting_on) sets.push(`waiting_since = ${d.waiting_on ? "now()" : "NULL"}`);
  if (typeof input.source_text === "string" && input.source_text.trim()) {
    if (task.source_id && task.source_email !== email) throw new LionelError(400, "למשימה הזאת כבר יש טקסט מקור של מישהו אחר");
    vals.push(await sourceFor(email, { source_text: input.source_text }), email);
    sets.push(`source_id = $${vals.length - 1}`, `source_email = $${vals.length}`);
  }
  const moving = !!d.list_id && d.list_id !== task.list_id;
  // תת משימה שעוברת לרשימה אחרת נעשית משימה רגילה
  if (moving && task.parent_id) sets.push("parent_id = NULL");
  if (sets.length) {
    vals.push(taskId);
    await q(`UPDATE lionel_tasks SET ${sets.join(", ")}, updated_at = now() WHERE id = $${vals.length}`, vals);
    // אבא שעובר רשימה לוקח איתו את תתי המשימות
    if (moving)
      await q(
        `UPDATE lionel_tasks SET list_id = $1, updated_at = now(),
           assignee_email = CASE WHEN assignee_email IN (SELECT email FROM lionel_members WHERE list_id = $1) THEN assignee_email END
         WHERE parent_id = $2`,
        [d.list_id, taskId],
      );
    await bump(task.list_id);
    if (d.list_id && d.list_id !== task.list_id) await bump(d.list_id);
  }
  return requireTask(email, taskId);
}

/**
 * סימון כבוצע. משימה חוזרת עוברת לתאריך הבא במקום להיסגר.
 * wont = "לא יקרה": אותה סגירה (חוזרת תחזור במופע הבא), אבל לא נספר כבוצע ובלי פרס.
 */
export async function completeTask(email: string, taskId: string, today = dateInTz(new Date()), wont = false): Promise<{ task: LionelTask; previous: LionelTask; log_id?: string; reward?: Reward | null }> {
  const task = await requireTask(email, taskId);
  if (!task.recur && task.done_at) {
    if (wont && task.wont) return { task, previous: task };
    // שינוי דעה: סימון אחד מחליף את השני
    if (wont !== task.wont) {
      await uncompleteTask(email, taskId);
      return completeTask(email, taskId, today, wont);
    }
  }
  if (task.recur) {
    // המופע של היום כבר סומן, והמשימה עברה למופע עתידי: סימון נוסף באותו יום הוא כמעט תמיד טעות
    // (למשל מתוך הרשימה, שם המשימה נראית פתוחה), ולא מקפיצים אותה עוד מופע קדימה
    if (task.due_date && task.due_date > today && task.snoozed_until && Date.parse(task.snoozed_until) <= Date.now()) {
      // חזרה מנודניק של מופע שכבר עבר: סוגרים את הנודניק, ולא מדלגים על המופע הבא
      await q(`UPDATE lionel_tasks SET snoozed_until = NULL, updated_at = now() WHERE id = $1`, [taskId]);
      await bump(task.list_id);
      return { task: await requireTask(email, taskId), previous: task };
    }
    if (task.due_date && task.due_date > today) {
      const [already] = await q<{ id: string; email: string; wont: boolean }>(
        `SELECT id::text AS id, email, wont FROM lionel_done_log WHERE task_id = $1 AND (done_at AT TIME ZONE 'Asia/Jerusalem')::date = $2::date
         ORDER BY lionel_done_log.id DESC LIMIT 1`,
        [taskId, today],
      );
      if (already && already.wont !== wont && already.email === email) {
        // "לא יקרה" ובסוף כן קרה (או להפך): הסימון של היום מתחלף, והמופע הבא נשאר
        await undoDone(email, already.id);
        return completeTask(email, taskId, today, wont);
      }
      if (already) return { task, previous: task };
    }
    const next = nextDueAfterComplete(task.due_date, task.recur, today);
    let followUp = task.follow_up_date;
    if (followUp && task.due_date) {
      const diff = (Date.parse(followUp) - Date.parse(task.due_date)) / 864e5;
      followUp = new Date(Date.parse(next) + diff * 864e5).toISOString().slice(0, 10);
    }
    await q(`UPDATE lionel_tasks SET due_date = $1, follow_up_date = $2, snoozed_until = NULL, updated_at = now() WHERE id = $3`, [next, followUp, taskId]);
    // משימה חוזרת: תתי המשימות נפתחות מחדש לסבב הבא, והתאריכים שלהן זזים באותו מרחק
    const shift = task.due_date ? Math.round((Date.parse(next) - Date.parse(task.due_date)) / 864e5) : 0;
    await q(
      `UPDATE lionel_tasks SET done_at = NULL, wont = false, snoozed_until = NULL, updated_at = now(),
         due_date = CASE WHEN due_date IS NULL THEN NULL ELSE due_date + $2::int END
       WHERE parent_id = $1`,
      [taskId, shift],
    );
    const log = await logDone(email, task, wont);
    await bump(task.list_id);
    return { task: await requireTask(email, taskId), previous: task, ...log };
  }
  // אבא שנסגר סוגר איתו את תתי המשימות הפתוחות (באותו רגע, כדי שביטול יחזיר בדיוק אותן)
  await q(
    `UPDATE lionel_tasks SET done_at = now(), wont = $2, snoozed_until = NULL, updated_at = now()
     WHERE id = $1 OR (parent_id = $1 AND done_at IS NULL)`,
    [taskId, wont],
  );
  const log = await logDone(email, task, wont);
  await bump(task.list_id);
  return { task: await requireTask(email, taskId), previous: task, ...log };
}

async function logDone(email: string, task: LionelTask, wont: boolean): Promise<{ log_id: string; reward: Reward | null }> {
  const [row] = await q<{ id: string }>(`INSERT INTO lionel_done_log (task_id, email, prev, wont) VALUES ($1, $2, $3, $4) RETURNING id::text AS id`, [
    task.id,
    email,
    JSON.stringify({ due_date: task.due_date, follow_up_date: task.follow_up_date, snoozed_until: task.snoozed_until }),
    wont,
  ]);
  if (wont) return { log_id: row.id, reward: null };
  // פרס של מצב גיימינג. נכשל? הסימון עצמו כבר נשמר, וזה העיקר
  const reward = await rewardDone(email, task, Number(row.id)).catch((e) => (console.error("[lionel game]", (e as Error).message), null));
  return { log_id: row.id, reward };
}

/**
 * ביטול של סימון מתוך רשימת "בוצעו": משימה רגילה נפתחת שוב,
 * ומשימה חוזרת חוזרת לתאריך שהיה לה לפני הסימון (אם לא סומנה שוב מאז).
 */
export async function undoDone(email: string, logId: string) {
  const [row] = await q<{ task_id: string; prev: { due_date: string | null; follow_up_date: string | null; snoozed_until: string | null } | null }>(
    `SELECT task_id, prev FROM lionel_done_log WHERE id = $1 AND email = $2`,
    [Number(logId) || 0, email],
  );
  if (!row) throw new LionelError(404, "הסימון לא נמצא");
  const task = await requireTask(email, row.task_id);
  if (task.recur) {
    const [later] = await q(`SELECT 1 FROM lionel_done_log WHERE task_id = $1 AND id > $2 LIMIT 1`, [task.id, Number(logId)]);
    if (!later && row.prev)
      await q(`UPDATE lionel_tasks SET due_date = $1, follow_up_date = $2, snoozed_until = $3, updated_at = now() WHERE id = $4`, [
        row.prev.due_date,
        row.prev.follow_up_date,
        row.prev.snoozed_until,
        task.id,
      ]);
  } else {
    await reopen(task);
  }
  await q(`DELETE FROM lionel_done_log WHERE id = $1`, [Number(logId)]);
  await revokeDone(email, [Number(logId)]);
  await bump(task.list_id);
  return requireTask(email, task.id);
}

/** פתיחה מחדש: המשימה, ותתי המשימות שנסגרו יחד איתה */
async function reopen(task: LionelTask) {
  await q(
    `UPDATE lionel_tasks SET done_at = NULL, wont = false, updated_at = now()
     WHERE id = $1 OR (parent_id = $1 AND $2::timestamptz IS NOT NULL AND done_at = $2::timestamptz)`,
    [task.id, task.done_at],
  );
}

export async function uncompleteTask(email: string, taskId: string) {
  const task = await requireTask(email, taskId);
  await reopen(task);
  // הסימון האחרון יוצא מהיומן
  const gone = await q<{ id: string }>(
    `DELETE FROM lionel_done_log WHERE id = (SELECT id FROM lionel_done_log WHERE task_id = $1 AND email = $2 ORDER BY id DESC LIMIT 1) RETURNING id::text AS id`,
    [taskId, email],
  );
  await revokeDone(email, gone.map((g) => g.id));
  await bump(task.list_id);
  return requireTask(email, taskId);
}

export async function deleteTask(email: string, taskId: string) {
  const task = await requireTask(email, taskId);
  // תתי המשימות נמחקות יחד: נרשם גם אצלן, כדי שביטול יחזיר גם את היומן שלהן
  await q(`INSERT INTO lionel_task_log (task_id, email, via, action) SELECT id, $2, 'manual', 'delete' FROM lionel_tasks WHERE parent_id = $1`, [taskId, email]);
  await q(`DELETE FROM lionel_tasks WHERE id = $1`, [taskId]);
  await bump(task.list_id);
}

export async function clearDone(email: string, listId: string) {
  await requireMember(email, listId);
  await q(`DELETE FROM lionel_tasks WHERE list_id = $1 AND done_at IS NOT NULL`, [listId]);
  await bump(listId);
}

/** שכפול משימה באותה רשימה (פתוחה, גם אם המקורית בוצעה), עם תתי המשימות */
export async function duplicateTask(email: string, taskId: string): Promise<LionelTask> {
  const t = await requireTask(email, taskId);
  const copy = await createTask(email, {
    parent_id: t.parent_id,
    list_id: t.list_id,
    title: t.title,
    notes: t.notes,
    due_date: t.due_date,
    due_time: t.due_time,
    priority: t.priority,
    recur: t.recur,
    waiting_on: t.waiting_on,
    follow_up_date: t.follow_up_date,
    follow_up: t.follow_up,
    assignee_email: t.assignee_email,
    source_url: t.source_url,
    source_id: t.source_id,
    ...(t.handler_email === email ? { handlers: t.handlers } : {}),
  });
  if (!t.parent_id)
    await q(
      `WITH src AS MATERIALIZED (
         SELECT s.*, md5(random()::text || clock_timestamp()::text || s.id) AS nid FROM lionel_tasks s WHERE s.parent_id = $1 AND s.archived_at IS NULL
       ), pins AS (
         INSERT INTO lionel_task_log (task_id, email, via, action, body, pinned)
         SELECT src.nid, $2, 'manual', 'note', g.body, true FROM src JOIN lionel_task_log g ON g.task_id = src.id AND g.pinned AND g.body IS NOT NULL ORDER BY g.at, g.id
       )
       INSERT INTO lionel_tasks (id, list_id, title, due_date, due_time, priority, recur, waiting_on, waiting_since, follow_up_date, assignee_email, sort, created_by, parent_id)
       SELECT nid, list_id, title, due_date, due_time, priority, recur, waiting_on, waiting_since, follow_up_date, assignee_email, sort, $2, $3 FROM src`,
      [t.id, email, copy.id],
    );
  return copy;
}

/** ארכוב משימה: נעלמת מכל התצוגות ונשמרת בארכיון של הרשימה */
export async function archiveTask(email: string, taskId: string, archived = true) {
  const task = await requireTask(email, taskId);
  await q(`UPDATE lionel_tasks SET archived_at = ${archived ? "now()" : "NULL"}, updated_at = now() WHERE id = $1 OR parent_id = $1`, [taskId]);
  await bump(task.list_id);
  return requireTask(email, taskId);
}

/** במיזוג: קישור המקור הראשון, וכל טקסטי המקור שלי יחד, כדי ששום תמליל לא יאבד עם המשימות שנמחקות */
async function mergedSource(email: string, tasks: LionelTask[]): Promise<TaskInput> {
  const [first, ...rest] = tasks;
  const url = tasks.find((t) => t.source_url)?.source_url;
  const out: TaskInput = url && url !== first.source_url ? { source_url: url } : {};
  if (tasks.some((t) => t.source_id && t.source_email !== email)) throw new LionelError(400, "לאחת המשימות יש טקסט מקור של מישהו אחר, אז אי אפשר למזג אותה");
  if (!rest.some((t) => t.source_id)) return out;
  const parts: string[] = [];
  for (const t of tasks) if (t.source_id) parts.push(`${t.title}\n${(await getSource(email, t.id)).text}`);
  return { ...out, source_text: parts.join("\n\n") };
}

/**
 * מיזוג משימות: הראשונה נשארת, והשאר נכנסות ליומן שלה (כותרת ומה שנעוץ, ואחריהן מה שנכתב בהן) ונמחקות.
 * תאריך: המוקדם מביניהן. עדיפות: הגבוהה מביניהן.
 */
export async function mergeTasks(email: string, ids: string[]): Promise<LionelTask> {
  ids = [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string"))];
  if (ids.length < 2) throw new LionelError(400, "צריך לבחור לפחות שתי משימות");
  const tasks: LionelTask[] = [];
  for (const id of ids) tasks.push(await requireTask(email, id));
  const [first, ...rest] = tasks;
  const dates = tasks.map((t) => t.due_date).filter(Boolean) as string[];
  await updateTask(email, first.id, {
    priority: Math.max(...tasks.map((t) => t.priority)),
    ...(dates.length ? { due_date: dates.sort()[0] } : {}),
    ...(await mergedSource(email, tasks)),
  });
  // תתי המשימות של המשימות שמתמזגות עוברות למשימה שנשארת
  await q(`UPDATE lionel_tasks SET parent_id = $1 WHERE parent_id = ANY($2) AND id <> $1`, [first.id, rest.map((t) => t.id)]);
  if (first.parent_id) await q(`UPDATE lionel_tasks SET parent_id = NULL WHERE parent_id = $1`, [first.id]);
  for (const t of rest) {
    await logTask(email, "manual", first.id, "note", { body: t.notes ? `• ${t.title}\n${t.notes}` : `• ${t.title}`, pinned: true, note: "מוזגה לכאן" });
    await q(`UPDATE lionel_task_log SET task_id = $1, ref = NULL WHERE task_id = $2 AND body IS NOT NULL AND NOT pinned`, [first.id, t.id]);
    await q(`UPDATE lionel_tasks SET continues_id = $1 WHERE continues_id = $2 AND id <> $1`, [first.id, t.id]);
    await deleteTask(email, t.id);
  }
  return requireTask(email, first.id);
}

/** חיפוש חופשי בכותרות וביומן (ל-Claude ולתוסף) */
export async function searchTasks(email: string, text: string, includeDone = false): Promise<LionelTask[]> {
  const rows = await q(
    `SELECT ${TASK_COLS} FROM lionel_tasks t JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1
     WHERE (t.title ILIKE $2 OR EXISTS (SELECT 1 FROM lionel_task_log g WHERE g.task_id = t.id AND g.body ILIKE $2)) AND t.archived_at IS NULL ${includeDone ? "" : "AND t.done_at IS NULL"}
     ORDER BY t.done_at NULLS FIRST, t.due_date NULLS LAST LIMIT 50`,
    [email, `%${(text ?? "").replace(/[%_\\]/g, (c) => "\\" + c)}%`],
  );
  return rows.map(toTask);
}


// ---------- העברת משימה לחבר צוות ----------

/** חלון ההתראות (30 יום) והעברות שלי שעוד מחכות */
export async function inbox(email: string): Promise<LionelInbox> {
  const rows = await q<{
    id: string;
    kind: LionelNotification["kind"];
    actor_email: string | null;
    handoff_id: string | null;
    status: LionelNotification["status"];
    title: string | null;
    message: string | null;
    notes: string | null;
    due_date: string | null;
    created_at: Date | string;
    read_at: Date | string | null;
  }>(
    `SELECT n.id::text, n.kind, n.actor_email, n.handoff_id::text, h.status, n.title, n.message, h.notes, h.due_date, n.created_at, n.read_at
     FROM lionel_notifications n LEFT JOIN lionel_handoffs h ON h.id = n.handoff_id
     WHERE n.email = $1 AND n.created_at > now() - interval '30 days'
     ORDER BY n.created_at DESC LIMIT 100`,
    [email],
  ).catch(() => []);
  const out = await q<{ id: string; task_id: string; to_email: string }>(
    `SELECT id::text, task_id, to_email FROM lionel_handoffs WHERE from_email = $1 AND status = 'pending'`,
    [email],
  ).catch(() => []);
  const names = await namesFor([...new Set([...rows.map((r) => r.actor_email).filter(Boolean), ...out.map((o) => o.to_email)] as string[])]);
  return {
    notifications: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      actor: r.actor_email ? { email: r.actor_email, name: names.get(r.actor_email) ?? null } : null,
      handoff_id: r.handoff_id,
      status: r.status ?? null,
      title: r.title,
      message: r.message,
      notes: r.kind === "handoff_request" ? r.notes : null,
      due_date: r.kind === "handoff_request" ? r.due_date : null,
      created_at: new Date(r.created_at).toISOString(),
      read: !!r.read_at,
    })),
    outgoing: out.map((o) => ({ id: o.id, task_id: o.task_id, to: { email: o.to_email, name: names.get(o.to_email) ?? null } })),
  };
}

const notify = (email: string, kind: LionelNotification["kind"], actor: string, handoffId: string | number, title: string, message: string | null) =>
  q(`INSERT INTO lionel_notifications (email, kind, actor_email, handoff_id, title, message) VALUES ($1, $2, $3, $4, $5, $6)`, [
    email,
    kind,
    actor,
    Number(handoffId),
    title,
    message,
  ]);

/** בקשה להעביר משימה למישהו בארגון. המשימה נשארת אצלי עד שהוא מאשר */
export async function handoffTask(email: string, taskId: string, toEmail: string, message?: string | null) {
  const task = await requireTask(email, taskId);
  toEmail = (toEmail ?? "").trim().toLowerCase();
  if (!toEmail || toEmail === email) throw new LionelError(400, "צריך לבחור מישהו אחר");
  if (!(await sameOrg(email, toEmail))) throw new LionelError(400, "אפשר להעביר רק לאנשים מהארגון");
  const msg = (message ?? "").trim().slice(0, 500) || null;
  // בקשה קודמת על אותה משימה מתבטלת
  const old = await q<{ id: string; to_email: string }>(
    `UPDATE lionel_handoffs SET status = 'cancelled', decided_at = now() WHERE task_id = $1 AND status = 'pending' RETURNING id::text, to_email`,
    [taskId],
  );
  for (const o of old) await q(`UPDATE lionel_notifications SET read_at = now() WHERE handoff_id = $1 AND read_at IS NULL`, [Number(o.id)]);
  const [h] = await q<{ id: string }>(
    `INSERT INTO lionel_handoffs (task_id, from_email, to_email, title, notes, due_date, message) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id::text`,
    [taskId, email, toEmail, task.title, task.notes, task.due_date, msg],
  );
  await notify(toEmail, "handoff_request", email, h.id, task.title, msg);
  await bump(task.list_id);
  return { id: h.id };
}

/** ביטול בקשה ששלחתי (לפני שענו עליה) */
export async function cancelHandoff(email: string, handoffId: string) {
  const [h] = await q<{ id: string; to_email: string; title: string; task_id: string }>(
    `UPDATE lionel_handoffs SET status = 'cancelled', decided_at = now() WHERE id = $1 AND from_email = $2 AND status = 'pending'
     RETURNING id::text, to_email, title, task_id`,
    [Number(handoffId) || 0, email],
  );
  if (!h) throw new LionelError(404, "הבקשה לא נמצאה או שכבר ענו עליה");
  await q(`UPDATE lionel_notifications SET read_at = now() WHERE handoff_id = $1 AND read_at IS NULL`, [Number(h.id)]);
  await notify(h.to_email, "handoff_cancelled", email, h.id, h.title, null);
  const [t] = await q<{ list_id: string }>(`SELECT list_id FROM lionel_tasks WHERE id = $1`, [h.task_id]);
  if (t) await bump(t.list_id);
  return { ok: true };
}

/** תשובה על בקשה שקיבלתי: אישור (המשימה עוברת אליי, לרשימה האישית בעבודה) או דחייה, עם הודעה */
export async function respondHandoff(email: string, handoffId: string, accept: boolean, reply?: string | null) {
  const [h] = await q<{ id: string; task_id: string; from_email: string; title: string }>(
    `SELECT id::text, task_id, from_email, title FROM lionel_handoffs WHERE id = $1 AND to_email = $2 AND status = 'pending'`,
    [Number(handoffId) || 0, email],
  );
  if (!h) throw new LionelError(404, "הבקשה כבר לא פתוחה");
  const msg = (reply ?? "").trim().slice(0, 500) || null;
  const [task] = await q<{ list_id: string }>(`SELECT list_id FROM lionel_tasks WHERE id = $1`, [h.task_id]);
  if (accept && !task) {
    await q(`UPDATE lionel_handoffs SET status = 'cancelled', decided_at = now() WHERE id = $1`, [Number(h.id)]);
    throw new LionelError(410, "המשימה נמחקה בינתיים");
  }
  await q(`UPDATE lionel_handoffs SET status = $1, reply = $2, decided_at = now() WHERE id = $3`, [accept ? "accepted" : "declined", msg, Number(h.id)]);
  await q(`UPDATE lionel_notifications SET read_at = now() WHERE handoff_id = $1 AND email = $2 AND read_at IS NULL`, [Number(h.id), email]);
  let listId: string | null = null;
  if (accept && task) {
    listId = await defaultList(email, "work");
    await q(`UPDATE lionel_tasks SET list_id = $1, assignee_email = NULL, handler = NULL, handlers = NULL, handler_email = NULL, snoozed_until = NULL, parent_id = NULL, updated_at = now() WHERE id = $2`, [listId, h.task_id]);
    await q(`UPDATE lionel_tasks SET list_id = $1, assignee_email = NULL, handler = NULL, handlers = NULL, handler_email = NULL, updated_at = now() WHERE parent_id = $2`, [listId, h.task_id]);
    await bump(task.list_id);
    await bump(listId);
  } else if (task) await bump(task.list_id);
  await notify(h.from_email, accept ? "handoff_accepted" : "handoff_declined", email, h.id, h.title, msg);
  return { ok: true, list_id: listId, task_id: h.task_id };
}

/** סימון התראות כנקראו (בלי ids: הכול, חוץ מבקשות שעוד מחכות לתשובה) */
export async function markRead(email: string, ids?: string[]) {
  if (ids?.length)
    await q(`UPDATE lionel_notifications SET read_at = now() WHERE email = $1 AND id = ANY($2) AND read_at IS NULL`, [email, ids.map(Number)]);
  else
    await q(
      `UPDATE lionel_notifications n SET read_at = now() WHERE n.email = $1 AND n.read_at IS NULL
       AND NOT (n.kind = 'handoff_request' AND EXISTS (SELECT 1 FROM lionel_handoffs h WHERE h.id = n.handoff_id AND h.status = 'pending'))`,
      [email],
    );
  return { ok: true };
}

// ---------- דוח שימוש (למנהלי הארגון בלבד, רק מספרים, בלי שמות) ----------

/** דוח שימוש של ארגון. הספירות של התוכן הן של כל ליונל, עד שיהיו ארגונים נוספים */
export async function usageStats(orgId: string) {
  const one = async (sql: string, params: unknown[] = []) => Number((await q<{ n: number }>(sql, params).catch(() => [{ n: 0 }]))[0]?.n ?? 0);
  const org = await one(`SELECT count(*)::int AS n FROM lionel_org_members WHERE org_id = $1 AND status = 'active'`, [orgId]);
  const seen30 = await one(
    `SELECT count(*)::int AS n FROM lionel_users u JOIN lionel_org_members m ON m.email = u.email AND m.org_id = $1 AND m.status = 'active'
     WHERE u.last_seen_at > now() - interval '30 days'`,
    [orgId],
  );
  const seen7 = await one(
    `SELECT count(*)::int AS n FROM lionel_users u JOIN lionel_org_members m ON m.email = u.email AND m.org_id = $1 AND m.status = 'active'
     WHERE u.last_seen_at > now() - interval '7 days'`,
    [orgId],
  );
  const withList = await one(`SELECT count(DISTINCT email)::int AS n FROM lionel_members`);
  const creators = await one(`SELECT count(DISTINCT created_by)::int AS n FROM lionel_tasks`);
  const ownLists = await one(`SELECT count(DISTINCT owner_email)::int AS n FROM lionel_lists WHERE name <> 'המשימות שלי'`);
  const active7 = await one(
    `SELECT count(DISTINCT e)::int AS n FROM (
       SELECT created_by AS e FROM lionel_tasks WHERE created_at > now() - interval '7 days'
       UNION SELECT email FROM lionel_done_log WHERE done_at > now() - interval '7 days') x`,
  );
  const active1 = await one(
    `SELECT count(DISTINCT e)::int AS n FROM (
       SELECT created_by AS e FROM lionel_tasks WHERE created_at > now() - interval '1 day'
       UNION SELECT email FROM lionel_done_log WHERE done_at > now() - interval '1 day') x`,
  );
  const completers = await one(`SELECT count(DISTINCT email)::int AS n FROM lionel_done_log WHERE NOT wont`);
  const claude = await one(`SELECT count(DISTINCT email)::int AS n FROM lionel_oauth_tokens`);
  const tasks = await one(`SELECT count(*)::int AS n FROM lionel_tasks`);
  const tasks7 = await one(`SELECT count(*)::int AS n FROM lionel_tasks WHERE created_at > now() - interval '7 days'`);
  const done = await one(`SELECT count(*)::int AS n FROM lionel_done_log WHERE NOT wont`);
  const done7 = await one(`SELECT count(*)::int AS n FROM lionel_done_log WHERE NOT wont AND done_at > now() - interval '7 days'`);
  const lists = await one(`SELECT count(*)::int AS n FROM lionel_lists`);
  const customLists = await one(`SELECT count(*)::int AS n FROM lionel_lists WHERE name <> 'המשימות שלי'`);
  const shopping = await one(`SELECT count(*)::int AS n FROM lionel_lists WHERE kind = 'shopping'`);
  const shared = await one(`SELECT count(*)::int AS n FROM (SELECT list_id FROM lionel_members GROUP BY list_id HAVING count(*) > 1) x`);
  const recurring = await one(`SELECT count(*)::int AS n FROM lionel_tasks WHERE recur IS NOT NULL AND done_at IS NULL`);
  const waiting = await one(`SELECT count(*)::int AS n FROM lionel_tasks WHERE waiting_on IS NOT NULL`);
  const subtasks = await one(`SELECT count(*)::int AS n FROM lionel_tasks WHERE parent_id IS NOT NULL`);
  const handoffs = await one(`SELECT count(*)::int AS n FROM lionel_handoffs`);
  const handoffsAccepted = await one(`SELECT count(*)::int AS n FROM lionel_handoffs WHERE status = 'accepted'`);
  const daily = await q<{ d: string; users: number; created: number; done: number }>(
    `SELECT to_char(d, 'YYYY-MM-DD') AS d,
       (SELECT count(DISTINCT e)::int FROM (SELECT created_by AS e FROM lionel_tasks WHERE (created_at AT TIME ZONE 'Asia/Jerusalem')::date = d
          UNION SELECT email FROM lionel_done_log WHERE (done_at AT TIME ZONE 'Asia/Jerusalem')::date = d) x) AS users,
       (SELECT count(*)::int FROM lionel_tasks WHERE (created_at AT TIME ZONE 'Asia/Jerusalem')::date = d) AS created,
       (SELECT count(*)::int FROM lionel_done_log WHERE NOT wont AND (done_at AT TIME ZONE 'Asia/Jerusalem')::date = d) AS done
     FROM generate_series((now() AT TIME ZONE 'Asia/Jerusalem')::date - 13, (now() AT TIME ZONE 'Asia/Jerusalem')::date, interval '1 day') d`,
  ).catch(() => []);
  return {
    people: { org, seen30, seen7, withList, creators, ownLists, completers, active7, active1, claude },
    content: { tasks, tasks7, done, done7, lists, customLists, shopping, shared, recurring, waiting, subtasks, handoffs, handoffsAccepted },
    daily,
  };
}
