/**
 * היומן של משימה: מה קרה איתה ולמה, במקום אחד. מחליף את ההערות.
 * note = מה השתנה, נכתב לבד. body = מה שכתב אדם או עוזר. pinned = נעוץ למעלה.
 * tech = שינוי קטן (עדיפות, כותרת), שמקופל בתצוגה.
 */
import { q } from "./db";
import { addDays, dateInTz } from "./dates";
import { handlersText, type Via, type Who } from "./agents";
import type { LionelLogEntry, LionelTask } from "./types";

export const LOG_MAX = 10_000;

/**
 * העמודות של משימה, עם מה שהרשימה צריכה מהיומן: מה שנעוץ, והשורה המשמעותית האחרונה.
 * לשימוש רק כשהטבלה נקראת t
 */
export const TASK_COLS = `t.*,
  (SELECT string_agg(g.body, chr(10) ORDER BY g.at, g.id) FROM lionel_task_log g WHERE g.task_id = t.id AND g.pinned AND g.body IS NOT NULL) AS pinned_text,
  (SELECT json_build_object('via', g.via, 'email', g.email, 'at', g.at, 'action', g.action, 'note', g.note, 'body', g.body)
     FROM lionel_task_log g
     WHERE g.task_id = t.id AND NOT g.pinned AND g.action <> 'create' AND (g.body IS NOT NULL OR NOT COALESCE(g.tech, g.action = 'update'))
     ORDER BY g.at DESC, g.id DESC LIMIT 1) AS last_log`;

export type LogExtra = { note?: string | null; body?: string | null; pinned?: boolean; tech?: boolean; fields?: string | null };

/** רושם שורה. לא זורק: כישלון ביומן לא מפיל פעולה שהצליחה */
export async function logTask(email: string, via: Via, taskId: string, action: string, x: LogExtra = {}): Promise<void> {
  const note = (x.note ?? "").trim().slice(0, 2000) || null;
  const body = (x.body ?? "").trim() || null;
  try {
    // הקלדה של שעה או בחירה חוזרת של תאריך שולחות כמה עדכונים ברצף: נשארת שורה אחת, עם הערך האחרון
    if (action === "update" && x.fields && !body) {
      const merged = await q(
        `UPDATE lionel_task_log SET note = $5, at = now()
         WHERE id = (SELECT id FROM lionel_task_log WHERE task_id = $1 ORDER BY at DESC, id DESC LIMIT 1)
           AND email = $2 AND via = $3 AND action = 'update' AND fields = $4 AND body IS NULL AND at > now() - interval '2 minutes'
         RETURNING 1`,
        [taskId, email, via, x.fields, note],
      );
      if (merged.length) return await bumpTask(taskId);
    }
    await q(`INSERT INTO lionel_task_log (task_id, email, via, action, note, body, pinned, tech, fields) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [
      taskId,
      email,
      via,
      action,
      note,
      body,
      !!x.pinned,
      !!x.tech && !body,
      x.fields ?? null,
    ]);
    await bumpTask(taskId);
  } catch (e) {
    console.error("[lionel log]", (e as Error).message);
  }
}

/** שאר המסכים הפתוחים ימשכו את היומן החדש */
export const bumpTask = (taskId: string) =>
  q(`UPDATE lionel_lists SET rev = rev + 1 WHERE id = (SELECT list_id FROM lionel_tasks WHERE id = $1)`, [taskId]).then(() => undefined);

const iso = (v: Date | string) => new Date(v).toISOString();

export async function readLog(taskId: string, email: string, names: (emails: string[]) => Promise<Map<string, string | null>>): Promise<LionelLogEntry[]> {
  const rows = await q<{
    id: string; email: string; via: string; action: string; note: string | null; body: string | null;
    pinned: boolean; tech: boolean | null; at: Date | string; edited_at: Date | string | null;
  }>(
    `SELECT id::text AS id, email, via, action, note, body, pinned, tech, at, edited_at FROM lionel_task_log
     WHERE task_id = $1 ORDER BY pinned DESC, lionel_task_log.at DESC, lionel_task_log.id DESC LIMIT 300`,
    [taskId],
  );
  const who = await names([...new Set(rows.map((r) => r.email))]);
  return rows
    .map((r) => ({
      id: r.id,
      who: who.get(r.email) ?? r.email,
      mine: r.email === email,
      via: r.via,
      action: r.action,
      note: r.note,
      body: r.body,
      pinned: r.pinned,
      tech: !r.body && (r.tech ?? r.action === "update"),
      at: iso(r.at),
      edited: !!r.edited_at,
    }))
    .sort((a, b) => b.at.localeCompare(a.at) || Number(b.id) - Number(a.id));
}

// ---------- תיאור של שינוי, במילים ----------

const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
/** "יום ראשון 3.1". תאריך מלא ולא "מחר", כי את היומן קוראים גם אחרי שבוע */
export function dayText(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const year = ymd.slice(0, 4) === dateInTz(new Date()).slice(0, 4) || ymd < addDays(dateInTz(new Date()), 120) ? "" : `.${String(y).slice(2)}`;
  return `${day === 6 ? "שבת" : `יום ${DAYS[day]}`} ${d}.${m}${year}`;
}
export function momentText(at: string): string {
  const d = new Date(at);
  return `${dayText(dateInTz(d))} בשעה ${d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" })}`;
}

const SMALL: Record<string, string> = { recur: "החזרה", follow_up: "פולואו אפ", assignee_email: "האחראי", source_url: "הקישור למקור", source_text: "טקסט המקור" };
const PRIORITY = ["רגיל", "חשוב", "דחוף"];

export type Change = { note: string; tech: boolean; fields: string; postponed: boolean };

/** מה באמת השתנה. null: שום דבר */
export function describeChange(before: LionelTask, after: LionelTask, sent: string[], names: { list?: string | null; person?: string | null } = {}): Change | null {
  const big: string[] = [];
  const small: string[] = [];
  const fields: string[] = [];
  const diff = (k: keyof LionelTask) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null);
  let postponed = false;
  const time = after.due_time ? ` בשעה ${after.due_time}` : "";
  if (diff("due_date")) {
    fields.push("due_date");
    if (!after.due_date) big.push("בלי תאריך");
    else if (!before.due_date) big.push(`נקבעה ל${dayText(after.due_date)}${time}`);
    else {
      postponed = after.due_date > before.due_date;
      big.push(`${postponed ? "נדחתה" : "הוקדמה"} ל${dayText(after.due_date)}${time}`);
    }
  } else if (diff("due_time")) {
    fields.push("due_time");
    big.push(after.due_time ? `השעה: ${after.due_time}` : "בלי שעה");
  }
  if (diff("snoozed_until")) {
    // נודניק שבוטל בגלל תאריך חדש הוא לא אירוע בפני עצמו
    if (after.snoozed_until) {
      fields.push("snoozed_until");
      postponed = true;
      big.push(`נודניק עד ${momentText(after.snoozed_until)}`);
    } else if (sent.includes("snoozed_until")) {
      fields.push("snoozed_until");
      small.push("הנודניק בוטל");
    }
  }
  if (diff("waiting_on")) {
    fields.push("waiting_on");
    big.push(after.waiting_on ? `מחכה ל${after.waiting_on}` : `כבר לא מחכה ל${before.waiting_on}`);
  }
  if (diff("follow_up_date") && after.follow_up_date) {
    fields.push("follow_up_date");
    small.push(`תזכורת להציק: ${dayText(after.follow_up_date)}`);
  }
  if (diff("handlers")) {
    fields.push("handlers");
    big.push(after.handlers?.length ? `${after.handlers.length > 1 ? "מטפלים" : "מטפל"} רק ${handlersText(after.handlers as Who[], names.person ?? "האדם עצמו")}` : "פתוחה לכל העוזרים");
  }
  if (diff("list_id")) {
    fields.push("list_id");
    big.push(`עברה לרשימה ${names.list ?? "אחרת"}`);
  }
  if (diff("continues_id") && after.continues_id) {
    fields.push("continues_id");
    big.push("חוברה למשימה הקודמת");
  }
  if (diff("title")) {
    fields.push("title");
    small.push(`הכותרת הייתה: ${before.title}`);
  }
  if (diff("priority")) {
    fields.push("priority");
    small.push(`עדיפות: ${PRIORITY[after.priority] ?? after.priority}`);
  }
  for (const k of ["recur", "follow_up", "assignee_email", "source_url"] as const)
    if (diff(k)) {
      fields.push(k);
      small.push(`${SMALL[k]}: ${k === "follow_up" ? (after.follow_up ? "כן" : "לא") : after[k] ? "עודכן" : "הוסר"}`);
    }
  if (sent.includes("source_text") && diff("source_id")) {
    fields.push("source_text");
    small.push(`${SMALL.source_text}: עודכן`);
  }
  if (!fields.length) return null;
  return { note: [...big, ...small].join(" · "), tech: !big.length, fields: fields.sort().join(","), postponed };
}
