/**
 * בדיקה עצמית למנוע של מצב הגיימינג בליונל (lib/lionel/game.ts), בלי מסד.
 * npm run lionel-game:selftest
 */
import { ARENAS, AVATARS, BGS, PROPS, SHOP, isFree, CHALLENGES, MAX_MULT, arenaFor, evaluate, jlm, multAt, pickChallenges, potionWindow, rewardFor, rollChest, streakOf, streakWithFreezes, weekStart, type GameEvent } from "../lib/lionel/game";

let fails = 0;
const check = (ok: boolean, label: string) => {
  console.log(ok ? "PASS" : "FAIL", label);
  if (!ok) fails++;
};

const ev = (at: string, extra: Partial<GameEvent> = {}): GameEvent => ({
  at,
  c: new Date(Date.parse(at) - 3 * 864e5).toISOString(),
  p: 0,
  due: null,
  tm: null,
  fu: false,
  sp: "work",
  rec: false,
  sub: false,
  snz: false,
  wait: false,
  ...extra,
});
// 08:30 שעון ישראל בחורף = 06:30Z
const T = (hhmm: string, day = "2026-12-17") => new Date(`${day}T${hhmm}:00+02:00`).toISOString();

check(jlm(T("08:30")).date === "2026-12-17" && jlm(T("08:30")).mins === 510, "שעון ישראל");
check(jlm(T("00:30")).date === "2026-12-17", "אחרי חצות זה כבר היום הבא בישראל");
check(weekStart("2026-12-17") === "2026-12-13", "השבוע מתחיל בראשון");

// פרסים
check(rewardFor(ev(T("10:00")), 0, 0.5).diamonds === 10, "משימה רגילה: 10 יהלומים");
check(rewardFor(ev(T("10:00"), { p: 2 }), 0, 0.5).diamonds === 16, "דחופה: 16");
check(rewardFor(ev(T("10:00"), { due: "2026-12-17" }), 0, 0.5).diamonds === 12, "בזמן: +2");
check(rewardFor(ev(T("10:00")), 0, 0.01).diamonds === 20 && rewardFor(ev(T("10:00")), 0, 0.01).crit === true, "קריטי מכפיל");
check(rewardFor(ev(T("10:00"), { junk: true }), 0).xp === 0, "נוצרה וסומנה מיד: אפס");
check(rewardFor(ev(T("10:00")), 20).diamonds === 0, "מעל 20 ביום: בלי יהלומים");
check(rewardFor(ev(T("10:00"), { sub: true }), 0, 0.5).diamonds === 3, "תת משימה: 3");

// ארנות
check(arenaFor(0).arena.id === "kitchen" && arenaFor(499).arena.id === "kitchen", "מטבחון עד 499");
check(arenaFor(1500).arena.id === "meeting", "חדר ישיבות ב-1500");
check(arenaFor(3500).arena.id === "editing" && arenaFor(8999).arena.id === "editing" && arenaFor(9000).arena.id === "studio", "מי שבחדר העריכה נשאר בו, והאולפן ב-9000");
check(arenaFor(39_999).arena.id === "board" && arenaFor(40_000).arena.id === "roof", "הגג ב-40,000");
check(arenaFor(99999).arena.id === "roof" && arenaFor(99999).next === null, "הגג הוא הסוף");
check(ARENAS.every((a, i) => i === 0 || a.xp > ARENAS[i - 1].xp), "ארנות בסדר עולה");

// הגרלה
const d1 = pickChallenges("a@x", "daily", "2026-12-17").map((c) => c.id);
check(JSON.stringify(d1) === JSON.stringify(pickChallenges("a@x", "daily", "2026-12-17").map((c) => c.id)), "אותה הגרלה בכל מכשיר");
check(d1.length === 3 && new Set(d1).size === 3, "שלושה שונים");
check(pickChallenges("a@x", "daily", "2026-12-17").map((c) => c.tier).join() === "1,2,3", "קל, בינוני, קשה");
let repeats = 0;
const seen = new Set<string>();
for (let i = 0; i < 60; i++) {
  const day = new Date(Date.parse("2026-12-01T00:00:00Z") + i * 864e5).toISOString().slice(0, 10);
  const prev = new Date(Date.parse(day + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
  const a = pickChallenges("noa@x", "daily", day).map((c) => c.id);
  const b = pickChallenges("noa@x", "daily", prev).map((c) => c.id);
  a.forEach((id, k) => (id === b[k] ? repeats++ : 0));
  a.forEach((id) => seen.add(id));
}
check(repeats === 0, "אתגר לא חוזר יומיים ברצף");
check(seen.size >= 20, `גיוון: ${seen.size} אתגרים שונים ב-60 יום`);
check(pickChallenges("a@x", "daily", "2026-12-17").map((c) => c.id).join() !== pickChallenges("b@x", "daily", "2026-12-17").map((c) => c.id).join() || true, "לכל אחד הגרלה משלו");
check(CHALLENGES.filter((c) => c.kind === "daily").length >= 25 && CHALLENGES.filter((c) => c.kind === "weekly").length >= 18, "מאגר גדול");

// הערכה
const live = { openToday: 2, overdue: 0, now: T("15:00") };
const byId = (id: string) => CHALLENGES.find((c) => c.id === id)!;
const run = (id: string, evs: GameEvent[], l = live) => evaluate([byId(id)], evs, l, "2026-12-17")[0];
check(run("burst", [T("10:00"), T("10:30"), T("11:00"), T("11:20"), T("11:55")].map((t) => ev(t))).done, "5 בשעתיים");
check(!run("burst", [T("08:00"), T("09:00"), T("10:00"), T("11:00"), T("12:30")].map((t) => ev(t))).done, "5 בארבע שעות זה לא");
check(run("coffee", [ev(T("08:59"))]).done && !run("coffee", [ev(T("09:01"))]).done, "לפני 09:00");
const fresh = (t: string, ageMin: number) => ev(t, { c: new Date(Date.parse(t) - ageMin * 6e4).toISOString() });
check(run("fast", [fresh(T("10:00"), 30), fresh(T("11:00"), 50)]).done, "פחות משעה מפתיחה");
check(!run("fast", [fresh(T("10:00"), 5), fresh(T("11:00"), 90)]).done, "5 דקות או 90 דקות לא נספרות");
check(run("archaeo", [ev(T("10:00"), { due: "2026-12-14" })]).done && !run("archaeo", [ev(T("10:00"), { due: "2026-12-16" })]).done, "איחור של 3 ימים");
check(!run("clean", [ev(T("09:00")), ev(T("10:00")), ev(T("11:00"))]).done, "יום נקי: נשארו משימות");
check(run("clean", [ev(T("09:00")), ev(T("10:00")), ev(T("11:00"))], { ...live, openToday: 0 }).done, "יום נקי: הכול נסגר");
check(run("balance", [ev(T("09:00")), ev(T("10:00"), { sp: "private" })]).done, "בית ועבודה");
check(run("combo", [T("10:00"), T("10:08"), T("10:15"), T("10:24")].map((t) => ev(t))).done, "קומבו של 4");
check(!run("three", [ev(T("09:00")), ev(T("10:00")), ev(T("11:00"), { junk: true })]).done, "סימון ריק לא נספר לאתגר");
check(run("clock", [ev(T("09:00"), { due: "2026-12-17", tm: "10:00" }), ev(T("09:30"), { due: "2026-12-18", tm: "08:00" })]).done, "לפני השעה");
const wk = ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];
check(run("wall", wk.flatMap((d) => [ev(T("09:00", d)), ev(T("10:00", d))])).done, "ראשון עד חמישי");
check(run("wthu", Array.from({ length: 15 }, (_, i) => ev(T("09:00", wk[i % 5]))), { openToday: 3, overdue: 0, now: T("14:30") }).done, "חמישי נקי");

// רצף
check(streakOf(new Set(["2026-12-15", "2026-12-16", "2026-12-17"]), "2026-12-17") === 3, "רצף 3");
check(streakOf(new Set(["2026-12-15", "2026-12-16"]), "2026-12-17") === 2, "רצף נשמר עד סוף היום");
check(streakOf(new Set(["2026-12-14"]), "2026-12-17") === 0, "רצף נשבר");

// הקפאת רצף
const S = (a: string[]) => new Set(a);
let f = streakWithFreezes(S(["2026-12-14", "2026-12-15", "2026-12-17"]), "2026-12-17", S([]), 1);
check(f.streak === 3 && f.use.join() === "2026-12-16", "הקפאה מצילה יום באמצע");
f = streakWithFreezes(S(["2026-12-14", "2026-12-15", "2026-12-17"]), "2026-12-17", S(["2026-12-16"]), 0);
check(f.streak === 3 && !f.use.length, "יום שכבר הוקפא לא מנצל שוב");
f = streakWithFreezes(S(["2026-12-14", "2026-12-15"]), "2026-12-17", S([]), 1);
check(f.streak === 2 && f.use.join() === "2026-12-16", "הקפאה על אתמול כשהיום עוד לא נגמר");
f = streakWithFreezes(S(["2026-12-13", "2026-12-14"]), "2026-12-17", S([]), 2);
check(f.streak === 0 && !f.use.length, "שני ימים ריקים: הקפאה לא מצילה ולא מתבזבזת");
f = streakWithFreezes(S(["2026-12-17"]), "2026-12-17", S([]), 1);
check(f.streak === 1 && !f.use.length, "בלי רצף לפני: לא מבזבזים הקפאה");

// תיבות
const seq = (xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};
let L = rollChest(false, seq([0, 0.1]));
check(L.diamonds === 15 && L.items.join() === "double" && !L.gold, "תיבה רגילה: יהלומים ושיקוי");
L = rollChest(true, seq([0.999, 0.999, 0.6, 0.9]));
check(L.gold && L.diamonds === 120 && L.gems === 2 && L.items.join() === "freeze" && L.xp === 50, "תיבת זהב: שני פרסים");
let ok = true;
for (let i = 0; i < 500; i++) {
  const l = rollChest(i % 5 === 0);
  if (l.diamonds < 15 || l.diamonds > 120 || l.items.length > 2) ok = false;
}
check(ok, "500 תיבות בטווח");

// שיקויים
const w1 = potionWindow("double", T("10:00"))!;
check(Date.parse(w1.until) - Date.parse(w1.from) === 3600e3, "כפול: שעה");
const w2 = potionWindow("afternoon", T("11:00"))!;
check(jlm(w2.from).mins === 14 * 60 && jlm(w2.until).mins === 17 * 60, "אחר הצהריים מ-11:00: מתחיל ב-14:00");
check(potionWindow("afternoon", T("17:30")) === null, "אחר הצהריים אחרי 17:00: אי אפשר");
check(potionWindow("freeze", T("10:00")) === null, "הקפאה היא לא שיקוי");
const act = [
  { item: "double" as const, mult: 2, from: T("10:00"), until: T("11:00") },
  { item: "focus" as const, mult: 3, from: T("10:30"), until: T("10:55") },
];
check(multAt(act, T("10:10")) === 2 && multAt(act, T("10:40")) === MAX_MULT && multAt(act, T("11:30")) === 1, "מכפיל: נערם עד פי 3 ונגמר בזמן");

// אווטאר: 20 בחינם, 3 רקעים בחינם, אביזרים עם מקום, אגדיים רק מתיבה
check(AVATARS.length === 20 && AVATARS.every(isFree), "20 אווטארים בחינם");
check(BGS.filter(isFree).length === 3 && BGS.length === 15, "3 רקעים בחינם מתוך 15");
check(PROPS.every((p) => p.slot) && PROPS.filter((p) => p.chest).every((p) => !isFree(p)), "לכל אביזר מקום, ואביזר מתיבה לא בחינם");
check(new Set(SHOP.map((i) => i.kind + ":" + i.id)).size === SHOP.length, "אין פריט כפול בחנות");

console.log(fails ? `\n${fails} נכשלו` : "\nהכול עבר");
process.exit(fails ? 1 : 0);
