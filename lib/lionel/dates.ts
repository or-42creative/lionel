import type { Recur } from "./types";

/** תאריך בפורמט YYYY-MM-DD לפי שעון ישראל (או אזור אחר) */
export function dateInTz(d: Date, tz = "Asia/Jerusalem"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function parse(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(ymd: string, n: number): string {
  const d = parse(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}

function addMonthsClamped(ymd: string, n: number, dayOfMonth: number): string {
  const d = parse(ymd);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return fmt(new Date(Date.UTC(y, m, Math.min(dayOfMonth, last))));
}

export function weekday(ymd: string): number {
  return parse(ymd).getUTCDay();
}

/** המופע הבא אחרי from (לא כולל from) */
export function nextOccurrence(from: string, r: Recur, anchorDay?: number): string {
  const interval = Math.max(1, Math.floor(r.interval || 1));
  switch (r.freq) {
    case "daily":
      return addDays(from, interval);
    case "weekly": {
      const days = (r.days ?? []).filter((x) => x >= 0 && x <= 6);
      if (days.length === 0) return addDays(from, 7 * interval);
      const set = new Set(days);
      let d = from;
      for (let i = 1; i <= 7; i++) {
        d = addDays(from, i);
        const wd = weekday(d);
        if (set.has(wd)) {
          // מעבר לשבוע הבא: מדלגים לפי המרווח
          const wrapped = wd <= weekday(from) || i === 7;
          return wrapped && interval > 1 ? addDays(d, 7 * (interval - 1)) : d;
        }
      }
      return d;
    }
    case "monthly":
      return addMonthsClamped(from, interval, anchorDay ?? parse(from).getUTCDate());
    case "yearly":
      return addMonthsClamped(from, 12 * interval, anchorDay ?? parse(from).getUTCDate());
  }
}

/** התאריך הבא של משימה חוזרת: אחרי תאריך היעד, ולא בעבר */
export function nextDueAfterComplete(due: string | null, r: Recur, today: string): string {
  const base = due ?? today;
  const anchor = parse(base).getUTCDate();
  // כל מופע עומד בפני עצמו: סימון מופע שפוספס מעביר רק למופע הבא שלו, גם אם הוא היום או עדיין בעבר
  if (r.missed === "stack" && due) return nextOccurrence(due, r, anchor);
  let next = nextOccurrence(base, r, anchor);
  let guard = 0;
  while (next <= today && guard++ < 1000) next = nextOccurrence(next, r, anchor);
  return next;
}

/** "מה שעבר מת": מופע שעבר בלי סימון נעלם, והמשימה קופצת למופע של היום או למופע הבא */
export function rollMissed(due: string, r: Recur, today: string): string {
  if (due >= today) return due;
  const anchor = parse(due).getUTCDate();
  let d = due;
  let guard = 0;
  while (d < today && guard++ < 2000) d = nextOccurrence(d, r, anchor);
  return d;
}

export function describeRecur(r: Recur): string {
  const n = Math.max(1, r.interval || 1);
  const dayNames = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
  switch (r.freq) {
    case "daily":
      return n === 1 ? "כל יום" : `כל ${n} ימים`;
    case "weekly": {
      const days = r.days?.length ? ` (${[...r.days].sort().map((d) => dayNames[d]).join(", ")})` : "";
      return (n === 1 ? "כל שבוע" : `כל ${n} שבועות`) + days;
    }
    case "monthly":
      return n === 1 ? "כל חודש" : `כל ${n} חודשים`;
    case "yearly":
      return n === 1 ? "כל שנה" : `כל ${n} שנים`;
  }
}

/** האם משימה חוזרת (או רגילה) חלה ביום הזה. משימה חוזרת שלא סומנה אתמול עדיין חלה היום, אם היום הוא אחד המופעים שלה */
export function occursOn(due: string | null, r: Recur | null, day: string): boolean {
  if (!due || due > day) return false;
  if (due === day) return true;
  if (!r) return false;
  const anchor = parse(due).getUTCDate();
  let d = due;
  let guard = 0;
  while (d < day && guard++ < 2000) d = nextOccurrence(d, r, anchor);
  return d === day;
}

/** השעה עכשיו בשעון ישראל, HH:MM */
export function timeInTz(d: Date, tz = "Asia/Jerusalem"): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}
