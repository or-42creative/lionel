/**
 * פענוח של שורת הוספה מהירה: "להתקשר לדני מחר 10:00 !"
 * מוציא תאריך, שעה ועדיפות מסוף השורה, ומשאיר את הכותרת.
 */
import { addDays } from "./dates";
import { todayStr } from "./format";

const DAYS: Record<string, number> = { ראשון: 0, שני: 1, שלישי: 2, רביעי: 3, חמישי: 4, שישי: 5, שבת: 6 };

export type Parsed = { title: string; due_date: string | null; due_time: string | null; priority: number };

export function parseQuickAdd(input: string): Parsed {
  let s = ` ${input.trim()} `;
  let due_date: string | null = null;
  let due_time: string | null = null;
  let priority = 0;
  const t = todayStr();

  if (/\s!!\s/.test(s)) {
    priority = 2;
    s = s.replace(/\s!!\s/, " ");
  } else if (/\s!\s/.test(s)) {
    priority = 1;
    s = s.replace(/\s!\s/, " ");
  }

  const time = s.match(/\s(?:ב-?|בשעה\s)?(\d{1,2}):(\d{2})\s/);
  if (time) {
    const h = Number(time[1]);
    const m = Number(time[2]);
    if (h < 24 && m < 60) {
      due_time = `${String(h).padStart(2, "0")}:${time[2]}`;
      s = s.replace(time[0], " ");
    }
  }

  const rel: [RegExp, number][] = [
    [/\s(?:ל)?היום\s/, 0],
    [/\s(?:ל)?מחרתיים\s/, 2],
    [/\s(?:ל)?מחר\s/, 1],
  ];
  for (const [re, n] of rel) {
    if (re.test(s)) {
      due_date = addDays(t, n);
      s = s.replace(re, " ");
      break;
    }
  }
  if (!due_date) {
    const m = s.match(/\s(?:ב?יום\s)(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)\s/);
    if (m) {
      const target = DAYS[m[1]];
      const wd = new Date(t + "T00:00:00Z").getUTCDay();
      const diff = (target - wd + 7) % 7 || 7;
      due_date = addDays(t, diff);
      s = s.replace(m[0], " ");
    }
  }
  if (!due_date) {
    // 12.1 או 12/1
    const m = s.match(/\s(?:ב-?)?(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\s/);
    if (m) {
      const d = Number(m[1]);
      const mo = Number(m[2]);
      if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
        let y = m[3] ? Number(m[3]) : Number(t.slice(0, 4));
        if (y < 100) y += 2000;
        let cand = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        if (!m[3] && cand < t) cand = `${y + 1}${cand.slice(4)}`;
        due_date = cand;
        s = s.replace(m[0], " ");
      }
    }
  }
  if (due_time && !due_date) due_date = t;

  return { title: s.replace(/\s+/g, " ").trim(), due_date, due_time, priority };
}
