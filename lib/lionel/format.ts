import { addDays, dateInTz } from "./dates";

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Jerusalem";

export const todayStr = () => dateInTz(new Date(), TZ);

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

/** "היום", "מחר", "יום שלישי", "12.1" */
export function dayLabel(ymd: string): string {
  const t = todayStr();
  if (ymd === t) return "היום";
  if (ymd === addDays(t, 1)) return "מחר";
  if (ymd === addDays(t, -1)) return "אתמול";
  const [y, m, d] = ymd.split("-").map(Number);
  const diff = (Date.UTC(y, m - 1, d) - Date.parse(t + "T00:00:00Z")) / 864e5;
  if (diff > 1 && diff < 7) return `יום ${DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
  const sameYear = y === Number(t.slice(0, 4));
  return sameYear ? `${d}.${m}` : `${d}.${m}.${String(y).slice(2)}`;
}

export function dateTimeLabel(iso: string): string {
  const d = new Date(iso);
  const ymd = dateInTz(d, TZ);
  const time = d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return `${dayLabel(ymd)} ${time}`;
}

/** זמן מקומי בפורמט ISO, לשדה snoozed_until */
export function localIso(ymd: string, hhmm: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const [h, min] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).toISOString();
}

export type SnoozeOption = { label: string; until: string };

/** אותה שעה ודקה, בעוד n ימים (בלי שניות) */
export function sameTimeIn(days: number, now = new Date()): string {
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

/** "תזכיר לי שוב": האפשרויות שמופיעות כשמגיעה תזכורת */
export function snoozeOptions(now = new Date()): SnoozeOption[] {
  const t = todayStr();
  const opts: SnoozeOption[] = [{ label: "בעוד שעה", until: new Date(now.getTime() + 36e5).toISOString() }];
  if (now.getHours() < 18) opts.push({ label: "בערב", until: localIso(t, "19:00") });
  opts.push({ label: "מחר בבוקר", until: localIso(addDays(t, 1), "08:00") });
  opts.push({ label: "מחר באותה שעה", until: sameTimeIn(1, now) });
  // ראשון הקרוב ב-12:00. ביום ראשון לפני הצהריים: היום
  const wd = now.getDay();
  let toSunday = (7 - wd) % 7;
  if (toSunday === 0 && now.getHours() >= 12) toSunday = 7;
  opts.push({ label: "ראשון בצהריים", until: localIso(addDays(t, toSunday), "12:00") });
  opts.push({ label: "בדיוק בעוד שבוע", until: sameTimeIn(7, now) });
  return opts;
}

export function initials(name: string | null, email: string): string {
  const src = (name || email).trim();
  return src.slice(0, 1).toUpperCase();
}
