/**
 * ליונל, מצב גיימינג: הכלכלה, הארנות ומאגר האתגרים. בלי מסד ובלי ריאקט,
 * כדי שגם השרת (שמחלק את הפרסים) וגם הדפדפן (שמציג) יקראו מאותו מקום.
 *
 * XP      התקדמות. לא יורד אף פעם, וקובע באיזו ארנה אתם.
 * יהלומים המטבע הרגיל. על כל משימה, ובונוס לאתגרים.
 * אבני חן המטבע הנדיר. רק מאתגרים שבועיים (ובהמשך מתיבות זהב).
 */

export type GameEvent = {
  /** מתי סומנה (ISO) */
  at: string;
  /** מתי נוצרה המשימה (ISO) */
  c: string;
  /** 0 רגילה, 1 חשובה, 2 דחופה */
  p: number;
  /** תאריך היעד לפני הסימון */
  due: string | null;
  /** שעת היעד */
  tm: string | null;
  fu: boolean;
  sp: "work" | "private";
  rec: boolean;
  sub: boolean;
  /** הייתה בנודניק */
  snz: boolean;
  /** חיכתה לתשובה ממישהו */
  wait: boolean;
  /** נוצרה וסומנה מיד: לא שווה כלום ולא נספרת לאתגרים */
  junk?: boolean;
};

export type Reward = { xp: number; diamonds: number; gems: number; crit?: boolean; capped?: boolean; junk?: boolean; mult?: number };

// ---------- הכלכלה ----------

/** משימה שנוצרה וסומנה בתוך הזמן הזה לא מקבלת פרס (אחרת מייצרים משימות כדי לסמן אותן) */
export const JUNK_MS = 2 * 60_000;
/** מעבר לזה ביום: רק מעט XP, בלי יהלומים */
export const DAILY_CAP = 20;
export const CRIT_CHANCE = 0.08;

export function rewardFor(e: GameEvent, doneToday: number, rand = Math.random()): Reward {
  if (e.junk) return { xp: 0, diamonds: 0, gems: 0, junk: true };
  if (doneToday >= DAILY_CAP) return { xp: 2, diamonds: 0, gems: 0, capped: true };
  let xp = e.sub ? 3 : 10;
  let diamonds = e.sub ? 3 : 10;
  if (e.p === 1) (xp += 3), (diamonds += 3);
  if (e.p === 2) (xp += 6), (diamonds += 6);
  const day = jlm(e.at).date;
  if (e.due && e.due >= day) diamonds += 2; // בזמן
  if (e.due && e.due < day) xp += 2; // חוב שנסגר
  const crit = rand < CRIT_CHANCE;
  if (crit) diamonds *= 2;
  return { xp, diamonds, gems: 0, crit };
}

// ---------- הארנות ----------

export type Arena = { id: string; name: string; xp: number; line: string; color: string };

export const ARENAS: Arena[] = [
  { id: "kitchen", name: "מטבחון", xp: 0, line: "כאן הכול מתחיל. גם הקפה.", color: "#f5b400" },
  { id: "storage", name: "מחסן הציוד", xp: 500, line: "מישהו ראה את המטען של המצלמה?", color: "#ff7a45" },
  { id: "meeting", name: "חדר ישיבות", xp: 1500, line: "הפגישה הזאת יכלה להיות מייל", color: "#0d9488" },
  { id: "editing", name: "חדר עריכה", xp: 3500, line: "עוד גרסה אחת וזהו", color: "#7c5cff" },
  { id: "studio", name: "אולפן", xp: 9000, line: "שקט, מצלמים", color: "#ed1e79" },
  { id: "board", name: "משרד ההנהלה", xp: 20000, line: "הכיסא מסתובב. אתם גם.", color: "#22c55e" },
  { id: "roof", name: "הגג", xp: 40000, line: "מכאן רואים את כל המשימות. סגורות.", color: "#38bdf8" },
];

export function arenaFor(xp: number) {
  let i = 0;
  while (i + 1 < ARENAS.length && xp >= ARENAS[i + 1].xp) i++;
  const next = ARENAS[i + 1] ?? null;
  const from = ARENAS[i].xp;
  return { index: i, arena: ARENAS[i], next, progress: next ? (xp - from) / (next.xp - from) : 1 };
}

// ---------- זמן (ירושלים) ----------

const FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jerusalem",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  weekday: "short",
});
const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** תאריך, דקה ביום ויום בשבוע לפי שעון ישראל */
export function jlm(iso: string | Date) {
  const parts = Object.fromEntries(FMT.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, mins: hour * 60 + Number(parts.minute), dow: DOW[parts.weekday] ?? 0 };
}

const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** השבוע מתחיל בראשון */
export function weekStart(day: string) {
  return addDays(day, -new Date(day + "T00:00:00Z").getUTCDay());
}

// ---------- אתגרים ----------

export type ChallengeKind = "daily" | "weekly";
export type Live = { openToday: number; overdue: number; now: string };

type Def = {
  id: string;
  kind: ChallengeKind;
  tier: 1 | 2 | 3;
  emoji: string;
  title: string;
  desc: string;
  target: number;
  /** כמה כבר נעשה (עד target) מתוך האירועים של התקופה */
  count: (ev: GameEvent[], live: Live) => number;
};

const H = (h: number, m = 0) => h * 60 + m;
const before = (mins: number) => (e: GameEvent) => jlm(e.at).mins < mins;
const between = (a: number, b: number) => (e: GameEvent) => {
  const m = jlm(e.at).mins;
  return m >= a && m < b;
};
const ageMin = (e: GameEvent) => (Date.parse(e.at) - Date.parse(e.c)) / 60_000;
const quick = (e: GameEvent) => !e.rec && ageMin(e) >= 10 && ageMin(e) <= 60;
const late = (e: GameEvent) => !!e.due && e.due < jlm(e.at).date;
const lateBy = (n: number) => (e: GameEvent) => !!e.due && addDays(e.due, n) <= jlm(e.at).date;
const onTime = (e: GameEvent) => !!e.due && e.due === jlm(e.at).date;
const beforeTime = (e: GameEvent) => {
  if (!e.due || !e.tm) return false;
  const t = jlm(e.at);
  const [h, m] = e.tm.split(":").map(Number);
  return e.due > t.date || (e.due === t.date && t.mins < H(h, m || 0));
};
const imp = (e: GameEvent) => e.p > 0;
const n = (f: (e: GameEvent) => boolean) => (ev: GameEvent[]) => ev.filter(f).length;
const all = (ev: GameEvent[]) => ev.length;

/** הכי הרבה סימונים בתוך חלון זמן אחד */
function maxInWindow(ev: GameEvent[], minutes: number) {
  const t = ev.map((e) => Date.parse(e.at)).sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; i < t.length; i++) {
    while (t[i] - t[j] > minutes * 60_000) j++;
    best = Math.max(best, i - j + 1);
  }
  return best;
}

/** הרצף הכי ארוך שבו בין סימון לסימון עברו פחות מ-gap דקות */
function maxChain(ev: GameEvent[], gap: number) {
  const t = ev.map((e) => Date.parse(e.at)).sort((a, b) => a - b);
  let best = t.length ? 1 : 0;
  for (let i = 1, run = 1; i < t.length; i++) {
    run = t[i] - t[i - 1] < gap * 60_000 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

function byDay(ev: GameEvent[]) {
  const m = new Map<string, GameEvent[]>();
  for (const e of ev) {
    const d = jlm(e.at).date;
    m.set(d, [...(m.get(d) ?? []), e]);
  }
  return m;
}
const daysWith = (min: number, f: (day: GameEvent[]) => number = all) => (ev: GameEvent[]) =>
  [...byDay(ev).values()].filter((d) => f(d) >= min).length;

export const CHALLENGES: Def[] = [
  // יומיים, קלים
  { id: "coffee", kind: "daily", tier: 1, emoji: "☕", title: "לפני הקפה", desc: "משימה אחת לפני 09:00", target: 1, count: n(before(H(9))) },
  { id: "three", kind: "daily", tier: 1, emoji: "🪄", title: "שלוש זה קסם", desc: "3 משימות היום", target: 3, count: all },
  { id: "important", kind: "daily", tier: 1, emoji: "📌", title: "חשוב לי", desc: "משימה חשובה או דחופה", target: 1, count: n(imp) },
  { id: "lunch", kind: "daily", tier: 1, emoji: "🥗", title: "בין הסלטים", desc: "משימה בין 13:00 ל-14:00", target: 1, count: n(between(H(13), H(14))) },
  { id: "habits", kind: "daily", tier: 1, emoji: "🔁", title: "שגרה זה סקסי", desc: "2 משימות חוזרות", target: 2, count: n((e) => e.rec) },
  { id: "ontime", kind: "daily", tier: 1, emoji: "⏱️", title: "דייקנות", desc: "3 משימות ביום היעד שלהן", target: 3, count: n(onTime) },
  { id: "subs", kind: "daily", tier: 1, emoji: "🧩", title: "פירוק לגורמים", desc: "2 תתי משימות", target: 2, count: n((e) => e.sub) },
  { id: "balance", kind: "daily", tier: 1, emoji: "⚖️", title: "בית ועבודה", desc: "משימה בעבודה ומשימה בפרטי", target: 2, count: (ev) => new Set(ev.map((e) => e.sp)).size },
  { id: "dusty", kind: "daily", tier: 1, emoji: "🕸️", title: "מתחת לאבק", desc: "משימה שנוצרה לפני שבוע או יותר", target: 1, count: n((e) => ageMin(e) >= 7 * 24 * 60) },
  { id: "future", kind: "daily", tier: 1, emoji: "🔮", title: "חיים בעתיד", desc: "משימה שתאריך היעד שלה עוד לא הגיע", target: 1, count: n((e) => !!e.due && e.due > jlm(e.at).date) },
  // יומיים, בינוניים
  { id: "early", kind: "daily", tier: 2, emoji: "🐦", title: "ציפור מוקדמת", desc: "3 משימות לפני 10:00", target: 3, count: n(before(H(10))) },
  { id: "fast", kind: "daily", tier: 2, emoji: "🏎️", title: "מהיר ועצבני", desc: "2 משימות שנסגרו פחות משעה אחרי שנפתחו", target: 2, count: n(quick) },
  { id: "debts", kind: "daily", tier: 2, emoji: "🧹", title: "מנקים את השולחן", desc: "2 משימות באיחור", target: 2, count: n(late) },
  { id: "noon", kind: "daily", tier: 2, emoji: "🚒", title: "דחוף זה דחוף", desc: "משימה דחופה לפני 12:00", target: 1, count: n((e) => e.p === 2 && before(H(12))(e)) },
  { id: "six", kind: "daily", tier: 2, emoji: "🥚", title: "חצי תריסר", desc: "6 משימות היום", target: 6, count: all },
  { id: "slump", kind: "daily", tier: 2, emoji: "😴", title: "השפל של אחר הצהריים", desc: "3 משימות בין 14:00 ל-17:00", target: 3, count: n(between(H(14), H(17))) },
  { id: "followup", kind: "daily", tier: 2, emoji: "👀", title: "פולואו אפר", desc: "לסגור פולואו אפ", target: 1, count: n((e) => e.fu) },
  { id: "clock", kind: "daily", tier: 2, emoji: "⏰", title: "לפני השעון", desc: "2 משימות עם שעה, שנסגרו לפני השעה שלהן", target: 2, count: n(beforeTime) },
  { id: "snooze", kind: "daily", tier: 2, emoji: "💤", title: "הנודניק נגמר", desc: "לסגור משימה שהייתה בנודניק", target: 1, count: n((e) => e.snz) },
  { id: "reply", kind: "daily", tier: 2, emoji: "📨", title: "סוף סוף תשובה", desc: "לסגור משימה שחיכתה לתשובה ממישהו", target: 1, count: n((e) => e.wait) },
  { id: "focus", kind: "daily", tier: 2, emoji: "🎧", title: "שעה של פוקוס", desc: "4 משימות בתוך שעה", target: 4, count: (ev) => maxInWindow(ev, 60) },
  // יומיים, קשים
  { id: "burst", kind: "daily", tier: 3, emoji: "⚡", title: "ריצה קצרה", desc: "5 משימות בתוך שעתיים", target: 5, count: (ev) => maxInWindow(ev, 120) },
  { id: "sprint", kind: "daily", tier: 3, emoji: "🏃", title: "ספרינט", desc: "3 משימות בתוך 20 דקות", target: 3, count: (ev) => maxInWindow(ev, 20) },
  { id: "marathon", kind: "daily", tier: 3, emoji: "🏅", title: "מרתון", desc: "8 משימות היום", target: 8, count: all },
  { id: "archaeo", kind: "daily", tier: 3, emoji: "🦴", title: "ארכיאולוגיה", desc: "משימה באיחור של 3 ימים או יותר", target: 1, count: n(lateBy(3)) },
  { id: "clean", kind: "daily", tier: 3, emoji: "✨", title: "יום נקי", desc: "3 משימות, ולא להשאיר כלום בהיום", target: 1, count: (ev, l) => (ev.length >= 3 && l.openToday === 0 ? 1 : 0) },
  { id: "fires", kind: "daily", tier: 3, emoji: "🔥", title: "יום של כיבוי שריפות", desc: "3 משימות חשובות או דחופות", target: 3, count: n(imp) },
  { id: "combo", kind: "daily", tier: 3, emoji: "🎯", title: "קומבו", desc: "4 משימות ברצף, פחות מ-10 דקות בין אחת לשנייה", target: 4, count: (ev) => maxChain(ev, 10) },
  { id: "blitz", kind: "daily", tier: 3, emoji: "🌩️", title: "בזק", desc: "3 משימות שנסגרו פחות משעה אחרי שנפתחו", target: 3, count: n(quick) },
  // שבועיים, קלים
  { id: "w20", kind: "weekly", tier: 1, emoji: "📦", title: "שבוע עבודה", desc: "20 משימות השבוע", target: 20, count: all },
  { id: "wdays", kind: "weekly", tier: 1, emoji: "📅", title: "נוכחות מלאה", desc: "4 ימים עם משימה אחת לפחות", target: 4, count: daysWith(1) },
  { id: "whabits", kind: "weekly", tier: 1, emoji: "🔁", title: "מכונת הרגלים", desc: "10 משימות חוזרות", target: 10, count: n((e) => e.rec) },
  { id: "wimp", kind: "weekly", tier: 1, emoji: "📌", title: "סדרי עדיפויות", desc: "5 משימות חשובות או דחופות", target: 5, count: n(imp) },
  { id: "whome", kind: "weekly", tier: 1, emoji: "🏠", title: "גם לבית מגיע", desc: "5 משימות בפרטי", target: 5, count: n((e) => e.sp === "private") },
  { id: "wsubs", kind: "weekly", tier: 1, emoji: "🧩", title: "פירוק מקצועי", desc: "6 תתי משימות", target: 6, count: n((e) => e.sub) },
  { id: "wontime", kind: "weekly", tier: 1, emoji: "⌚", title: "שעון שוויצרי", desc: "10 משימות ביום היעד שלהן", target: 10, count: n(onTime) },
  // שבועיים, בינוניים
  { id: "w35", kind: "weekly", tier: 2, emoji: "💪", title: "שבוע חזק", desc: "35 משימות השבוע", target: 35, count: all },
  { id: "wgrind", kind: "weekly", tier: 2, emoji: "🧗", title: "התמדה", desc: "5 ימים עם 3 משימות לפחות", target: 5, count: daysWith(3) },
  { id: "wearly", kind: "weekly", tier: 2, emoji: "🌅", title: "בוקר טוב", desc: "8 משימות לפני 10:00", target: 8, count: n(before(H(10))) },
  { id: "wfu", kind: "weekly", tier: 2, emoji: "👀", title: "פולואו אפר סדרתי", desc: "3 פולואו אפים", target: 3, count: n((e) => e.fu) },
  { id: "wdebts", kind: "weekly", tier: 2, emoji: "🧾", title: "חיסול חובות", desc: "6 משימות באיחור", target: 6, count: n(late) },
  { id: "wfast", kind: "weekly", tier: 2, emoji: "🏎️", title: "זריזות", desc: "6 משימות שנסגרו פחות משעה אחרי שנפתחו", target: 6, count: n(quick) },
  { id: "wdusty", kind: "weekly", tier: 2, emoji: "🕸️", title: "חופרים", desc: "4 משימות שחיכו שבוע או יותר", target: 4, count: n((e) => ageMin(e) >= 7 * 24 * 60) },
  { id: "wreply", kind: "weekly", tier: 2, emoji: "📨", title: "שרשרת תשובות", desc: "3 משימות שחיכו לתשובה", target: 3, count: n((e) => e.wait) },
  // שבועיים, קשים
  { id: "w50", kind: "weekly", tier: 3, emoji: "👹", title: "מפלצת משימות", desc: "50 משימות השבוע", target: 50, count: all },
  { id: "wbig", kind: "weekly", tier: 3, emoji: "🤯", title: "יום מטורף", desc: "יום אחד עם 10 משימות", target: 10, count: (ev) => Math.max(0, ...[...byDay(ev).values()].map((d) => d.length)) },
  { id: "wbursts", kind: "weekly", tier: 3, emoji: "⚡", title: "שלושה ספרינטים", desc: "3 ימים עם 5 משימות בתוך שעתיים", target: 3, count: daysWith(5, (d) => maxInWindow(d, 120)) },
  { id: "wfires", kind: "weekly", tier: 3, emoji: "🚒", title: "שבוע של שריפות", desc: "10 משימות חשובות או דחופות", target: 10, count: n(imp) },
  { id: "wall", kind: "weekly", tier: 3, emoji: "🗓️", title: "ראשון עד חמישי", desc: "בכל יום מראשון עד חמישי, 2 משימות לפחות", target: 5, count: (ev) => [...byDay(ev).entries()].filter(([d, x]) => new Date(d + "T00:00:00Z").getUTCDay() <= 4 && x.length >= 2).length },
  { id: "wthu", kind: "weekly", tier: 3, emoji: "🧼", title: "חמישי נקי", desc: "להגיע לחמישי אחרי 14:00 בלי אף משימה באיחור, ו-15 משימות בשבוע", target: 1, count: (ev, l) => {
    const t = jlm(l.now);
    return ev.length >= 15 && l.overdue === 0 && (t.dow > 4 || (t.dow === 4 && t.mins >= H(14))) ? 1 : 0;
  } },
];

export const CHALLENGE_REWARD: Record<ChallengeKind, Record<1 | 2 | 3, Reward>> = {
  daily: { 1: { xp: 20, diamonds: 15, gems: 0 }, 2: { xp: 40, diamonds: 30, gems: 0 }, 3: { xp: 80, diamonds: 60, gems: 0 } },
  weekly: { 1: { xp: 100, diamonds: 80, gems: 0 }, 2: { xp: 200, diamonds: 150, gems: 1 }, 3: { xp: 400, diamonds: 300, gems: 3 } },
};

function seeded(s: string) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function perm<T>(items: T[], seed: string): T[] {
  const rnd = seeded(seed);
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * שלושה אתגרים לתקופה (קל, בינוני, קשה), אקראיים לכל אחד ולכל יום או שבוע.
 * בכל רמה עוברים על כל המאגר בסדר אקראי לפני שמשהו חוזר, ולכן אין אתגר שחוזר יומיים ברצף
 * ויש גיוון אמיתי. אותה הגרלה בכל מכשיר, בלי לשמור כלום.
 */
export function pickChallenges(email: string, kind: ChallengeKind, period: string): Def[] {
  const days = Math.round(Date.parse(period + "T00:00:00Z") / 864e5);
  const k = kind === "daily" ? days : Math.floor(days / 7);
  return ([1, 2, 3] as const).map((tier) => {
    const pool = CHALLENGES.filter((c) => c.kind === kind && c.tier === tier);
    const m = pool.length;
    const cycle = Math.floor(k / m);
    const order = perm(pool, `${email}|${kind}|${tier}|${cycle}`);
    // תחילת סבב חדש לא חוזרת על האחרון של הסבב הקודם
    if (m > 2 && order[0] === perm(pool, `${email}|${kind}|${tier}|${cycle - 1}`)[m - 1]) [order[0], order[1]] = [order[1], order[0]];
    return order[k % m];
  });
}

export type ChallengeState = {
  id: string;
  kind: ChallengeKind;
  tier: 1 | 2 | 3;
  emoji: string;
  title: string;
  desc: string;
  target: number;
  progress: number;
  done: boolean;
  reward: Reward;
  /** מתי נגמרת התקופה (תאריך) */
  ends: string;
};

export function evaluate(defs: Def[], events: GameEvent[], live: Live, ends: string): ChallengeState[] {
  const ev = events.filter((e) => !e.junk);
  return defs.map((d) => {
    const progress = Math.min(d.target, d.count(ev, live));
    return {
      id: d.id,
      kind: d.kind,
      tier: d.tier,
      emoji: d.emoji,
      title: d.title,
      desc: d.desc,
      target: d.target,
      progress,
      done: progress >= d.target,
      reward: CHALLENGE_REWARD[d.kind][d.tier],
      ends,
    };
  });
}

/** ימים רצופים (עד היום או אתמול) עם משימה אחת לפחות */
export function streakOf(days: Set<string>, today: string) {
  return streakWithFreezes(days, today, new Set(), 0).streak;
}

/**
 * רצף עם הקפאות: יום בודד בלי משימה, בין שני ימים עם משימה (או בין יום כזה לבין היום),
 * נשמר אם יש הקפאה. bridged = ימים שכבר הוקפאו, free = כמה הקפאות עוד לא נוצלו.
 * מחזיר את הרצף ואת הימים שצריך לנצל עליהם הקפאה חדשה.
 */
export function streakWithFreezes(days: Set<string>, today: string, bridged: Set<string>, free: number) {
  const use: string[] = [];
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  for (;;) {
    if (days.has(d)) {
      n++;
    } else if (bridged.has(d) && days.has(addDays(d, -1))) {
      // יום שכבר הוקפא
    } else if (free > use.length && days.has(addDays(d, -1)) && (n > 0 || d === addDays(today, -1))) {
      use.push(d);
    } else break;
    d = addDays(d, -1);
  }
  return { streak: n, use };
}

// ---------- תיבות ושיקויים ----------

/** כל כך הרבה יהלומים שנצברו (מסימונים ואתגרים, לא מתיבות) = תיבה. כל חמישית: תיבת זהב */
export const CHEST_EVERY = 150;
export const GOLD_EVERY = 5;

export type ItemId = "double" | "focus" | "afternoon" | "freeze";
export const ITEMS: Record<ItemId, { name: string; desc: string; emoji: string; mult?: number; minutes?: number }> = {
  double: { name: "שיקוי כפול", desc: "כל הפרסים ×2 לשעה", emoji: "🧪", mult: 2, minutes: 60 },
  focus: { name: "שיקוי פוקוס", desc: "×3 ל-25 דקות. פומודורו על סטרואידים", emoji: "⚡", mult: 3, minutes: 25 },
  afternoon: { name: "שיקוי אחר הצהריים", desc: "×2 מ-14:00 עד 17:00. נגד השפל של הצהריים", emoji: "☕", mult: 2 },
  freeze: { name: "הקפאת רצף", desc: "יום בלי משימה לא שובר את הרצף. נכנס לפעולה לבד", emoji: "🧊" },
};
/** כמה שיקויים פעילים ביחד: עד פי 3 */
export const MAX_MULT = 3;

export type Loot = { diamonds: number; gems: number; xp: number; items: ItemId[]; gold: boolean; title?: string; prop?: string };

/** מה יוצא מתיבה. rand מוזרק כדי שאפשר לבדוק */
export function rollChest(gold: boolean, rand: () => number = Math.random): Loot {
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const drop = (): Partial<Loot> => {
    const r = rand();
    if (r < 0.28) return { items: ["double"] };
    if (r < 0.43) return { items: ["focus"] };
    if (r < 0.55) return { items: ["afternoon"] };
    if (r < 0.7) return { items: ["freeze"] };
    if (r < 0.85) return { gems: 1 };
    return { xp: 50 };
  };
  const loot: Loot = { diamonds: gold ? between(60, 120) : between(15, 40), gems: gold ? between(1, 2) : 0, xp: 0, items: [], gold };
  for (let i = 0; i < (gold ? 2 : 1); i++) {
    const d = drop();
    loot.gems += d.gems ?? 0;
    loot.xp += d.xp ?? 0;
    loot.items.push(...(d.items ?? []));
  }
  return loot;
}

export type ActivePotion = { item: ItemId; mult: number; from: string; until: string };

/** החלון של שיקוי ששותים עכשיו. null: אי אפשר עכשיו (שיקוי אחר הצהריים אחרי 17:00) */
export function potionWindow(item: ItemId, nowIso: string): { from: string; until: string } | null {
  const def = ITEMS[item];
  if (!def.mult) return null;
  const now = Date.parse(nowIso);
  if (def.minutes) return { from: nowIso, until: new Date(now + def.minutes * 60_000).toISOString() };
  // אחר הצהריים: 14:00 עד 17:00 שעון ישראל, היום
  const { mins } = jlm(nowIso);
  if (mins >= H(17)) return null;
  const at = (m: number) => new Date(now + (m - mins) * 60_000).toISOString();
  return { from: mins < H(14) ? at(H(14)) : nowIso, until: at(H(17)) };
}

/** המכפיל ברגע מסוים: מכפלת השיקויים הפעילים, עד MAX_MULT */
export function multAt(active: ActivePotion[], iso: string) {
  const t = Date.parse(iso);
  let m = 1;
  for (const p of active) if (Date.parse(p.from) <= t && t < Date.parse(p.until)) m *= p.mult;
  return Math.min(MAX_MULT, m);
}

export type Bag = {
  /** יהלומים שנצברו בדרך לתיבה הבאה, מתוך CHEST_EVERY */
  progress: number;
  /** תיבות שמחכות לפתיחה. gold: כמה מהן זהב */
  chests: number;
  gold: number;
  /** האם התיבה הבאה שתיפתח היא זהב */
  openGold: boolean;
  /** האם התיבה הבאה שתושג היא זהב */
  nextGold: boolean;
  items: Record<ItemId, number>;
  active: ActivePotion[];
  mult: number;
};

export type GameState = {
  enabled: boolean;
  xp: number;
  diamonds: number;
  gems: number;
  streak: number;
  today: number;
  daily: ChallengeState[];
  weekly: ChallengeState[];
  bag?: Bag;
  look?: Look;
};

export const periodEnds = { addDays };

// ---------- חנות: מסגרות, תגים ומשפטים ----------

export type LookKind = "frame" | "badge" | "title" | "avatar" | "bg" | "prop";
/** מחיר: יהלומים, או אבני חן לפריטים האגדיים */
export type Price = { diamonds?: number; gems?: number };
export type PropSlot = "head" | "eyes" | "mouth" | "neck" | "side";
/** chest: לא נמכר, יוצא רק מתיבת זהב. slot: איפה האביזר יושב (אחד לכל מקום) */
export type LookItem = { kind: LookKind; id: string; name: string; price: Price; rare?: "rare" | "legend"; chest?: true; slot?: PropSlot };
export type Look = { frame: string | null; badge: string | null; title: string | null; avatar: string | null; bg: string | null; props: string[] };
export const NO_LOOK: Look = { frame: null, badge: null, title: null, avatar: null, bg: null, props: [] };

const D = (diamonds: number): Price => ({ diamonds });
const G = (gems: number): Price => ({ gems });

/** מסגרות לאווטאר: מצוירות ב-CSS (.game-frame-<id>) */
export const FRAMES: LookItem[] = [
  { kind: "frame", id: "gold", name: "זהב", price: D(150) },
  { kind: "frame", id: "fire", name: "להבה", price: D(300), rare: "rare" },
  { kind: "frame", id: "ice", name: "קרח", price: D(300), rare: "rare" },
  { kind: "frame", id: "neon", name: "ניאון", price: D(400), rare: "rare" },
  { kind: "frame", id: "rainbow", name: "קשת", price: D(600), rare: "rare" },
  { kind: "frame", id: "galaxy", name: "גלקסיה", price: G(3), rare: "legend" },
];

/** תגים שיושבים על פינת האווטאר (public/lionel/game/badge-<id>.png) */
export const BADGES: LookItem[] = [
  { kind: "badge", id: "coffee", name: "קפה", price: D(100) },
  { kind: "badge", id: "pizza", name: "פיצה", price: D(100) },
  { kind: "badge", id: "cat", name: "חתול משרד", price: D(150) },
  { kind: "badge", id: "headphones", name: "אוזניות", price: D(150) },
  { kind: "badge", id: "sunglasses", name: "משקפי שמש", price: D(200) },
  { kind: "badge", id: "clapper", name: "קלאפר", price: D(200) },
  { kind: "badge", id: "lightning", name: "ברק", price: D(250), rare: "rare" },
  { kind: "badge", id: "rocket", name: "טיל", price: D(300), rare: "rare" },
  { kind: "badge", id: "unicorn", name: "חד קרן", price: D(400), rare: "rare" },
  { kind: "badge", id: "trophy", name: "גביע", price: D(500), rare: "rare" },
  { kind: "badge", id: "crystal", name: "כדור בדולח", price: G(2), rare: "legend" },
  { kind: "badge", id: "crown", name: "כתר", price: G(4), rare: "legend" },
];

/** משפטים ליד השם. בלי מגדר: כל אחד יכול לשים כל משפט */
export const TITLES: LookItem[] = (
  [
    ["meeting", "בדרך לפגישה שהייתה יכולה להיות מייל", 80],
    ["awkward", "מסמנים וי ברמה מביכה", 80],
    ["mood", "פרודוקטיביות זה מצב רוח", 80],
    ["computer", "סגרתי הכול חוץ מהמחשב", 80],
    ["coffee", "עוד קפה אחד וזה נסגר", 80],
    ["opener", "מומחיות: לפתוח משימות", 80],
    ["deadline", "דדליין? מכירים אישית", 80],
    ["late", "אני והאיחור שלנו מסתדרים", 80],
    ["final", "גרסה_סופית_סופית_3", 80],
    ["undo", "Ctrl+Z זה סגנון חיים", 80],
    ["snooze", "נודניק מקצועי", 80],
    ["followup", "פולואו אפ זה אהבה", 80],
    ["early", "מוקדם בבוקר. מוקדם מדי", 80],
    ["diamonds", "כאן בשביל היהלומים", 80],
    ["kitchen", "ליגת המטבחון, מקום ראשון", 120],
    ["whilereading", "בזמן שקראת את זה סגרתי שתיים", 150, "rare"],
    ["voted", "הצבעתי בעד הפגישה הזאת. בטעות", 150, "rare"],
    ["afternoon", "חי בין 14:00 ל-17:00", 150, "rare"],
    ["onemore", "עוד גרסה אחת וזהו (שקר)", 150, "rare"],
    ["roof", "הגג? ראיתי אותו פעם בתמונה", 150, "rare"],
    ["mailtask", "המייל הזה היה יכול להיות משימה", 200, "rare"],
    ["beforecoffee", "שלוש משימות לפני הקפה הראשון", 200, "rare"],
    ["lionel", "לא שוכחים. יש ליונל", 200, "rare"],
    ["todotodo", "הרשימה שלי צריכה רשימה", 200, "rare"],
    ["advice", "ייעוץ חינם: תסמנו וי", 250, "rare"],
    ["legend", "אגדה מקומית במסדרון", 0, "legend"],
    ["zero", "Inbox Zero. פעם אחת. ב-2019", 0, "legend"],
    ["ceo", "המנכ\"ל של הרשימה שלי", 0, "legend"],
  ] as [string, string, number, ("rare" | "legend")?][]
).map(([id, name, d, rare]) => ({ kind: "title" as const, id, name, price: rare === "legend" ? G(2) : D(d), rare }));

/** אווטארים: בחינם, בוחרים ומחליפים מתי שרוצים (public/lionel/avatar/a01.png...) */
export const AVATARS: LookItem[] = (
  [
    ["a01", "תלתלים"], ["a02", "ג'ינג'י"], ["a03", "רובוט"], ["a04", "גור אריות"], ["a05", "קארה"],
    ["a06", "זקן מלא"], ["a07", "חיג'אב"], ["a08", "סבא"], ["a09", "קוקו"], ["a10", "אפרו"],
    ["a11", "שיער חלק"], ["a12", "פלנל"], ["a13", "חתול"], ["a14", "ינשוף"], ["a15", "חייזר"],
    ["a16", "דינו"], ["a17", "פנדה"], ["a18", "שועל"], ["a19", "כסופה"], ["a20", "גיימר"],
  ] as [string, string][]
).map(([id, name]) => ({ kind: "avatar" as const, id, name, price: {} }));

/** רקעים: שלושה בחינם (צבע ב-CSS), והשאר איורים (public/lionel/avatar/bg-<id>.jpg) */
export const FREE_BGS = ["violet", "teal", "sunset"];
export const BGS: LookItem[] = [
  { kind: "bg", id: "violet", name: "סגול", price: {} },
  { kind: "bg", id: "teal", name: "טורקיז", price: {} },
  { kind: "bg", id: "sunset", name: "שקיעה", price: {} },
  { kind: "bg", id: "kitchen", name: "המטבחון", price: D(120) },
  { kind: "bg", id: "meeting", name: "חדר ישיבות", price: D(120) },
  { kind: "bg", id: "library", name: "ספרייה", price: D(120) },
  { kind: "bg", id: "beach", name: "חוף", price: D(150) },
  { kind: "bg", id: "mountains", name: "הרים", price: D(150) },
  { kind: "bg", id: "city", name: "עיר בשקיעה", price: D(150) },
  { kind: "bg", id: "forest", name: "יער", price: D(150) },
  { kind: "bg", id: "stage", name: "במה", price: D(200) },
  { kind: "bg", id: "sea", name: "מתחת לים", price: D(200) },
  { kind: "bg", id: "space", name: "חלל", price: D(250), rare: "rare" },
  { kind: "bg", id: "candy", name: "ארץ הממתקים", price: D(250), rare: "rare" },
  { kind: "bg", id: "arcade", name: "ארקייד", price: D(300), rare: "rare" },
];

/** אביזרים על האווטאר, אחד לכל מקום (public/lionel/avatar/prop-<id>.png) */
export const PROPS: LookItem[] = [
  { kind: "prop", id: "coffee", name: "כוס קפה", price: D(100), slot: "side" },
  { kind: "prop", id: "mustache", name: "שפם", price: D(100), slot: "mouth" },
  { kind: "prop", id: "partyhat", name: "כובע מסיבה", price: D(120), slot: "head" },
  { kind: "prop", id: "bowtie", name: "פפיון", price: D(120), slot: "neck" },
  { kind: "prop", id: "cap", name: "כובע מצחייה", price: D(150), slot: "head" },
  { kind: "prop", id: "sunglasses", name: "משקפי שמש", price: D(150), slot: "eyes" },
  { kind: "prop", id: "scarf", name: "צעיף", price: D(150), slot: "neck" },
  { kind: "prop", id: "flowers", name: "זר פרחים", price: D(200), slot: "head" },
  { kind: "prop", id: "headphones", name: "אוזניות", price: D(200), slot: "head" },
  { kind: "prop", id: "pirate", name: "כובע פיראט", price: D(250), slot: "head", rare: "rare" },
  { kind: "prop", id: "cat", name: "חתול על הכתף", price: D(300), slot: "side", rare: "rare" },
  { kind: "prop", id: "wizard", name: "כובע קוסם", price: G(2), slot: "head", rare: "legend" },
  { kind: "prop", id: "crown", name: "כתר", price: {}, slot: "head", rare: "legend", chest: true },
  { kind: "prop", id: "halo", name: "הילה", price: {}, slot: "head", rare: "legend", chest: true },
];

export const isFree = (i: LookItem) => !i.chest && !i.price.diamonds && !i.price.gems;

export const SHOP: LookItem[] = [...FRAMES, ...BADGES, ...TITLES, ...AVATARS, ...BGS, ...PROPS];
export const lookItem = (kind: LookKind, id: string | null | undefined) =>
  id ? SHOP.find((i) => i.kind === kind && i.id === id) ?? null : null;
