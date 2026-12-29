/**
 * ליונל, מצב גיימינג בצד השרת: כל פרס נכתב ליומן (lionel_game_ledger) ברגע הסימון,
 * והיתרות הן סכום היומן. ביטול סימון מוחק את השורה שלו, ולכן אי אפשר לצבור על ידי סימון וביטול.
 * הדפדפן רק מציג: הוא לא יכול לבקש פרס, רק לסמן משימה.
 */
import { q } from "./db";
// שגיאה שמגיעה למשתמש כמו שהיא (בשימוש רק בתוך פונקציות, ולכן הייבוא ההדדי עם service בסדר)
import { LionelError } from "./service";
import {
  CHEST_EVERY,
  GOLD_EVERY,
  ITEMS,
  JUNK_MS,
  multAt,
  potionWindow,
  rollChest,
  streakWithFreezes,
  type ActivePotion,
  type Bag,
  type ItemId,
  type Look,
  type LookKind,
  type Loot,
  TITLES,
  PROPS,
  isFree,
  lookItem,
  evaluate,
  jlm,
  periodEnds,
  pickChallenges,
  rewardFor,
  weekStart,
  type ChallengeState,
  type GameEvent,
  type GameState,
  type Reward,
} from "./game";
import type { LionelTask } from "./types";

type Totals = { xp: number; diamonds: number; gems: number };

async function totals(email: string): Promise<Totals> {
  const [r] = await q<Totals>(
    `SELECT COALESCE(SUM(xp),0)::int AS xp, COALESCE(SUM(diamonds),0)::int AS diamonds, COALESCE(SUM(gems),0)::int AS gems
     FROM lionel_game_ledger WHERE email = $1`,
    [email],
  );
  return r ?? { xp: 0, diamonds: 0, gems: 0 };
}

/** פרס על סימון. נקרא מ-completeTask אחרי שהסימון נרשם ביומן הסימונים */
export async function rewardDone(email: string, task: LionelTask, logId: number): Promise<Reward> {
  const [list] = await q<{ space: string }>(`SELECT space FROM lionel_members WHERE list_id = $1 AND email = $2`, [task.list_id, email]);
  const at = new Date().toISOString();
  const ev: GameEvent = {
    at,
    c: task.created_at,
    p: task.priority,
    due: task.due_date,
    tm: task.due_time,
    fu: task.follow_up,
    sp: list?.space === "private" ? "private" : "work",
    rec: !!task.recur,
    sub: !!task.parent_id,
    snz: !!task.snoozed_until,
    wait: !!task.waiting_on,
  };
  // נוצרה וסומנה מיד: לא שווה כלום (משימה חוזרת נוצרה מזמן, ולכן לא נפסלת)
  if (!ev.rec && Date.parse(at) - Date.parse(task.created_at) < JUNK_MS) ev.junk = true;
  const today = jlm(at).date;
  const [c] = await q<{ n: number }>(
    `SELECT count(*)::int AS n FROM lionel_game_ledger
     WHERE email = $1 AND kind = 'done' AND NOT COALESCE((meta->>'junk')::boolean, false)
       AND (created_at AT TIME ZONE 'Asia/Jerusalem')::date = $2::date`,
    [email, today],
  );
  const r = rewardFor(ev, c?.n ?? 0);
  // שיקוי פעיל מכפיל את הפרס (לא משימה פסולה, ולא מעבר למכסה היומית)
  if (!r.junk && !r.capped) {
    const m = multAt(await activePotions(email), at);
    if (m > 1) (r.xp *= m), (r.diamonds *= m), (r.mult = m);
  }
  await q(
    `INSERT INTO lionel_game_ledger (email, kind, ref, xp, diamonds, gems, meta) VALUES ($1, 'done', $2, $3, $4, $5, $6)
     ON CONFLICT (email, ref) DO NOTHING`,
    [email, `done:${logId}`, r.xp, r.diamonds, r.gems, JSON.stringify({ ...ev, crit: r.crit || undefined, capped: r.capped || undefined, mult: r.mult || undefined })],
  );
  return r;
}

/** ביטול סימון: הפרס שלו יוצא מהיומן */
export async function revokeDone(email: string, logIds: (number | string)[]) {
  if (!logIds.length) return;
  await q(`DELETE FROM lionel_game_ledger WHERE email = $1 AND ref = ANY($2)`, [email, logIds.map((id) => `done:${id}`)]);
}

export async function setEnabled(email: string, enabled: boolean) {
  await q(
    `INSERT INTO lionel_game_profiles (email, enabled) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET enabled = $2, updated_at = now()`,
    [email, enabled],
  );
}

async function liveCounts(email: string, today: string) {
  const [r] = await q<{ open_today: number; overdue: number }>(
    `SELECT count(*) FILTER (WHERE t.due_date <= $2::date)::int AS open_today,
            count(*) FILTER (WHERE t.due_date < $2::date)::int AS overdue
     FROM lionel_tasks t JOIN lionel_members m ON m.list_id = t.list_id AND m.email = $1
     WHERE t.done_at IS NULL AND t.archived_at IS NULL AND NOT t.follow_up AND m.archived_at IS NULL
       AND (t.snoozed_until IS NULL OR t.snoozed_until <= now())
       AND (t.assignee_email IS NULL OR t.assignee_email = $1)`,
    [email, today],
  );
  return { openToday: r?.open_today ?? 0, overdue: r?.overdue ?? 0 };
}

type LookRow = { frame: string | null; badge: string | null; title: string | null; avatar: string | null; bg: string | null; props: string | null };
const splitProps = (v: string | null | undefined) => (v ? v.split(",").filter(Boolean) : []);
export function lookOf(r: Partial<LookRow> | undefined | null): Look {
  return { frame: r?.frame ?? null, badge: r?.badge ?? null, title: r?.title ?? null, avatar: r?.avatar ?? null, bg: r?.bg ?? null, props: splitProps(r?.props) };
}

/** האווטארים של מי שבגיימינג, לתצוגה בכל ליונל (רק מי שבחר אווטאר) */
export async function avatarLooks(emails: string[]): Promise<Record<string, Look>> {
  if (!emails.length) return {};
  const rows = await q<{ email: string } & LookRow>(
    `SELECT email, frame, badge, title, avatar, bg, props FROM lionel_game_profiles WHERE enabled AND avatar IS NOT NULL AND lower(email) = ANY($1)`,
    [emails.map((e) => e.toLowerCase())],
  );
  return Object.fromEntries(rows.map((r) => [r.email.toLowerCase(), lookOf(r)]));
}

/**
 * המצב המלא לתצוגה. אתגר שהושלם מקבל את הפרס שלו כאן (פעם אחת, לפי מפתח ייחודי),
 * ולכן גם אתגר "חי" כמו "יום נקי" נספר ברגע שרואים אותו.
 */
export async function gameState(email: string): Promise<GameState & { justDone: ChallengeState[] }> {
  const [p] = await q<{ enabled: boolean } & LookRow>(`SELECT enabled, frame, badge, title, avatar, bg, props FROM lionel_game_profiles WHERE email = $1`, [email]);
  // מי שלא בגיימינג: רק הדגל, בלי שאילתות נוספות בכל סנכרון
  if (!p?.enabled) return { enabled: false, xp: 0, diamonds: 0, gems: 0, streak: 0, today: 0, daily: [], weekly: [], justDone: [] };
  const now = new Date().toISOString();
  const today = jlm(now).date;
  const week = weekStart(today);
  const rows = await q<{ meta: GameEvent }>(
    `SELECT meta FROM lionel_game_ledger WHERE email = $1 AND kind = 'done' AND created_at >= ($2::date - 1) ORDER BY id`,
    [email, week],
  );
  const events = rows.map((r) => r.meta).filter((e) => e && e.at && jlm(e.at).date >= week);
  const live = { ...(await liveCounts(email, today)), now };
  const daily = evaluate(pickChallenges(email, "daily", today), events.filter((e) => jlm(e.at).date === today), live, today);
  const weekly = evaluate(pickChallenges(email, "weekly", week), events, live, periodEnds.addDays(week, 6));

  const justDone: ChallengeState[] = [];
  for (const c of [...daily, ...weekly].filter((x) => x.done)) {
    const ref = `ch:${c.kind === "daily" ? today : week}:${c.id}`;
    const ins = await q(
      `INSERT INTO lionel_game_ledger (email, kind, ref, xp, diamonds, gems, meta) VALUES ($1, 'challenge', $2, $3, $4, $5, $6)
       ON CONFLICT (email, ref) DO NOTHING RETURNING id`,
      [email, ref, c.reward.xp, c.reward.diamonds, c.reward.gems, JSON.stringify({ title: c.title, kind: c.kind, tier: c.tier })],
    );
    if (ins.length) justDone.push(c);
  }

  const bag = await bagOf(email);
  const days = await q<{ d: string }>(
    `SELECT DISTINCT (created_at AT TIME ZONE 'Asia/Jerusalem')::date::text AS d FROM lionel_game_ledger
     WHERE email = $1 AND kind = 'done' AND NOT COALESCE((meta->>'junk')::boolean, false) AND created_at > now() - interval '400 days'`,
    [email],
  );
  const t = await totals(email);
  return {
    enabled: !!p?.enabled,
    ...t,
    streak: await streakFor(email, new Set(days.map((x) => String(x.d).slice(0, 10))), today, bag),
    bag,
    look: lookOf(p),
    today: events.filter((e) => !e.junk && jlm(e.at).date === today).length,
    daily,
    weekly,
    justDone,
  };
}

// ---------- תיבות ושיקויים ----------

async function activePotions(email: string): Promise<ActivePotion[]> {
  const rows = await q<{ item: ItemId; active_from: string; active_until: string }>(
    `SELECT item, active_from::text, active_until::text FROM lionel_game_items
     WHERE email = $1 AND active_until > now() ORDER BY active_from`,
    [email],
  );
  return rows.map((r) => ({
    item: r.item,
    mult: ITEMS[r.item]?.mult ?? 1,
    from: new Date(r.active_from).toISOString(),
    until: new Date(r.active_until).toISOString(),
  }));
}

/** התיק: תיבות שמחכות, שיקויים, הקפאות ושיקויים פעילים */
async function bagOf(email: string): Promise<Bag> {
  const [e] = await q<{ earned: number; opened: number }>(
    `SELECT COALESCE(SUM(diamonds) FILTER (WHERE kind IN ('done', 'challenge') AND diamonds > 0), 0)::int AS earned,
            count(*) FILTER (WHERE kind = 'chest')::int AS opened
     FROM lionel_game_ledger WHERE email = $1`,
    [email],
  );
  const earned = e?.earned ?? 0;
  const opened = e?.opened ?? 0;
  const total = Math.floor(earned / CHEST_EVERY);
  let gold = 0;
  for (let n = opened + 1; n <= total; n++) if (n % GOLD_EVERY === 0) gold++;
  const inv = await q<{ item: ItemId; n: number }>(
    `SELECT item, count(*)::int AS n FROM lionel_game_items WHERE email = $1 AND used_at IS NULL GROUP BY item`,
    [email],
  );
  const items = { double: 0, focus: 0, afternoon: 0, freeze: 0 } as Record<ItemId, number>;
  for (const r of inv) if (r.item in items) items[r.item] = r.n;
  const active = await activePotions(email);
  return {
    progress: earned % CHEST_EVERY,
    chests: Math.max(0, total - opened),
    gold,
    openGold: total > opened && (opened + 1) % GOLD_EVERY === 0,
    nextGold: (total + 1) % GOLD_EVERY === 0,
    items,
    active,
    mult: multAt(active, new Date().toISOString()),
  };
}

/** הרצף, עם הקפאות. הקפאה שצריך מנוצלת כאן, פעם אחת, לפי היום שהיא מצילה */
async function streakFor(email: string, days: Set<string>, today: string, bag: Bag) {
  const used = await q<{ d: string }>(
    `SELECT used_for::text AS d FROM lionel_game_items WHERE email = $1 AND item = 'freeze' AND used_for IS NOT NULL`,
    [email],
  );
  const s = streakWithFreezes(days, today, new Set(used.map((u) => String(u.d).slice(0, 10))), bag.items.freeze);
  for (const d of s.use) {
    const r = await q(
      `UPDATE lionel_game_items SET used_at = now(), used_for = $2::date
       WHERE id = (SELECT id FROM lionel_game_items WHERE email = $1 AND item = 'freeze' AND used_at IS NULL ORDER BY id LIMIT 1)
       RETURNING id`,
      [email, d],
    );
    if (r.length) bag.items.freeze--;
  }
  return s.streak;
}

/** פתיחת התיבה הבאה. מה שיצא נקבע בשרת ונרשם ביומן, ולכן אי אפשר לפתוח שוב עד שיוצא משהו טוב */
export async function openChest(email: string): Promise<{ loot: Loot; bag: Bag }> {
  const bag = await bagOf(email);
  if (!bag.chests) throw new LionelError(400, "אין תיבות לפתוח");
  const [o] = await q<{ n: number }>(`SELECT count(*)::int AS n FROM lionel_game_ledger WHERE email = $1 AND kind = 'chest'`, [email]);
  const n = (o?.n ?? 0) + 1;
  const loot = rollChest(n % GOLD_EVERY === 0);
  // תיבת זהב: פעם בשלוש בערך, אביזר אגדי שיוצא רק מתיבות (כתר, הילה), אם עוד אין לך
  if (loot.gold && Math.random() < 0.34) {
    const have = new Set((await q<{ item_id: string }>(`SELECT item_id FROM lionel_game_owned WHERE email = $1 AND kind = 'prop'`, [email])).map((r) => r.item_id));
    const pool = PROPS.filter((x) => x.chest && !have.has(x.id));
    if (pool.length) loot.prop = pool[Math.floor(Math.random() * pool.length)].id;
  }
  // תיבת זהב: גם משפט שעוד אין לך (אם נשאר כזה)
  if (loot.gold) {
    const owned = new Set((await q<{ item_id: string }>(`SELECT item_id FROM lionel_game_owned WHERE email = $1 AND kind = 'title'`, [email])).map((r) => r.item_id));
    const pool = TITLES.filter((t) => t.rare !== "legend" && !owned.has(t.id));
    if (pool.length) loot.title = pool[Math.floor(Math.random() * pool.length)].id;
  }
  const ins = await q(
    `INSERT INTO lionel_game_ledger (email, kind, ref, xp, diamonds, gems, meta) VALUES ($1, 'chest', $2, $3, $4, $5, $6)
     ON CONFLICT (email, ref) DO NOTHING RETURNING id`,
    [email, `chest:${n}`, loot.xp, loot.diamonds, loot.gems, JSON.stringify({ title: loot.gold ? "תיבת זהב" : "תיבה", ...loot })],
  );
  if (!ins.length) throw new LionelError(400, "התיבה כבר נפתחה");
  for (const item of loot.items) await q(`INSERT INTO lionel_game_items (email, item, source) VALUES ($1, $2, $3)`, [email, item, `chest:${n}`]);
  if (loot.prop)
    await q(`INSERT INTO lionel_game_owned (email, kind, item_id, source) VALUES ($1, 'prop', $2, $3) ON CONFLICT DO NOTHING`, [email, loot.prop, `chest:${n}`]);
  if (loot.title)
    await q(`INSERT INTO lionel_game_owned (email, kind, item_id, source) VALUES ($1, 'title', $2, $3) ON CONFLICT DO NOTHING`, [email, loot.title, `chest:${n}`]);
  return { loot, bag: await bagOf(email) };
}

/** שתיית שיקוי מהתיק */
export async function usePotion(email: string, item: ItemId): Promise<Bag> {
  if (!ITEMS[item]?.mult) throw new LionelError(400, "זה לא שיקוי");
  const w = potionWindow(item, new Date().toISOString());
  if (!w) throw new LionelError(400, "השיקוי הזה עובד רק עד 17:00");
  const r = await q(
    `UPDATE lionel_game_items SET used_at = now(), active_from = $3, active_until = $4
     WHERE id = (SELECT id FROM lionel_game_items WHERE email = $1 AND item = $2 AND used_at IS NULL ORDER BY id LIMIT 1)
     RETURNING id`,
    [email, item, w.from, w.until],
  );
  if (!r.length) throw new LionelError(400, "אין לך שיקוי כזה");
  return bagOf(email);
}

// ---------- חנות ----------

export type Owned = { kind: LookKind; item_id: string }[];

export async function ownedOf(email: string): Promise<Owned> {
  return q<{ kind: LookKind; item_id: string }>(`SELECT kind, item_id FROM lionel_game_owned WHERE email = $1`, [email]);
}

/** קנייה: המחיר יוצא מהיומן כשורה שלילית, פעם אחת לכל פריט. מה שנקנה נלבש מיד */
export async function buyItem(email: string, kind: LookKind, id: string) {
  const item = lookItem(kind, id);
  if (!item) throw new LionelError(400, "אין פריט כזה");
  if (item.chest) throw new LionelError(400, "את זה משיגים רק בתיבת זהב");
  if (isFree(item)) return equip(email, kind, id).then(async () => ({ owned: await ownedOf(email) }));
  const [has] = await q(`SELECT 1 FROM lionel_game_owned WHERE email = $1 AND kind = $2 AND item_id = $3`, [email, kind, id]);
  if (has) throw new LionelError(400, "כבר יש לך את זה");
  const t = await totals(email);
  const d = item.price.diamonds ?? 0;
  const g = item.price.gems ?? 0;
  if (t.diamonds < d) throw new LionelError(400, `חסרים ${d - t.diamonds} יהלומים`);
  if (t.gems < g) throw new LionelError(400, `חסרות ${g - t.gems} אבני חן`);
  const ins = await q(
    `INSERT INTO lionel_game_ledger (email, kind, ref, xp, diamonds, gems, meta) VALUES ($1, 'buy', $2, 0, $3, $4, $5)
     ON CONFLICT (email, ref) DO NOTHING RETURNING id`,
    [email, `buy:${kind}:${id}`, -d, -g, JSON.stringify({ title: item.name, kind })],
  );
  if (!ins.length) throw new LionelError(400, "כבר יש לך את זה");
  await q(`INSERT INTO lionel_game_owned (email, kind, item_id, source) VALUES ($1, $2, $3, 'shop') ON CONFLICT DO NOTHING`, [email, kind, id]);
  await equip(email, kind, id);
  return { owned: await ownedOf(email) };
}

/** לבישה (או הסרה, עם null). רק מה שיש לך */
export async function equip(email: string, kind: LookKind, id: string | null) {
  if (!["frame", "badge", "title", "avatar", "bg", "prop"].includes(kind)) throw new LionelError(400, "סוג לא מוכר");
  const item = id ? lookItem(kind, id) : null;
  if (id && !item) throw new LionelError(400, "אין פריט כזה");
  if (item && !isFree(item)) {
    const [has] = await q(`SELECT 1 FROM lionel_game_owned WHERE email = $1 AND kind = $2 AND item_id = $3`, [email, kind, id]);
    if (!has) throw new LionelError(400, "עוד אין לך את זה");
  }
  if (kind === "prop") {
    // אביזר: לובשים או מורידים. אחד לכל מקום, ולכן חדש מחליף את מי שיושב באותו מקום
    if (!item) throw new LionelError(400, "חסר אביזר");
    const [p] = await q<{ props: string | null }>(`SELECT props FROM lionel_game_profiles WHERE email = $1`, [email]);
    const cur = splitProps(p?.props);
    const next = cur.includes(item.id) ? cur.filter((x) => x !== item.id) : [...cur.filter((x) => lookItem("prop", x)?.slot !== item.slot), item.id];
    await q(`UPDATE lionel_game_profiles SET props = $2, updated_at = now() WHERE email = $1`, [email, next.join(",") || null]);
    return { ok: true };
  }
  await q(`UPDATE lionel_game_profiles SET ${kind} = $2, updated_at = now() WHERE email = $1`, [email, id]);
  return { ok: true };
}

export type BoardRow = { email: string; name: string | null; week: number; total: number; me: boolean } & Look;
export type GameProfile = {
  done: number;
  challenges: number;
  crits: number;
  weekXp: number;
  bestDay: number;
  since: string | null;
  recent: { title: string; xp: number; diamonds: number; gems: number; at: string }[];
};

/**
 * האזור האישי וטבלת הדירוג. נטען רק כשפותחים את המגירה, לא בכל סנכרון.
 * בטבלה רק מי שבגיימינג, ורק שם ו-XP: בלי משימות ובלי מה פרטי ומה עבודה.
 */
/** scope: מי בטבלה (האנשים בארגון שלי). בלי ארגון: רק אני */
export async function gameBoard(email: string, namesFor: (e: string[]) => Promise<Map<string, string | null>>, scope: string[] = [email]) {
  const week = weekStart(jlm(new Date()).date);
  const rows = await q<{ email: string; week: number; total: number } & LookRow>(
    `SELECT p.email, p.frame, p.badge, p.title, p.avatar, p.bg, p.props,
            COALESCE(SUM(l.xp) FILTER (WHERE (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= $1::date), 0)::int AS week,
            COALESCE(SUM(l.xp), 0)::int AS total
     FROM lionel_game_profiles p LEFT JOIN lionel_game_ledger l ON l.email = p.email
     WHERE p.enabled AND p.email = ANY($2) GROUP BY p.email, p.frame, p.badge, p.title, p.avatar, p.bg, p.props ORDER BY week DESC, total DESC LIMIT 100`,
    [week, scope],
  );
  const names = await namesFor(rows.map((r) => r.email.toLowerCase()));
  const board: BoardRow[] = rows.map((r) => ({
    email: r.email,
    name: names.get(r.email.toLowerCase()) ?? null,
    week: r.week,
    total: r.total,
    me: r.email === email,
    ...lookOf(r),
  }));

  const [st] = await q<{ done: number; challenges: number; crits: number; week_xp: number; since: string | null }>(
    `SELECT count(*) FILTER (WHERE kind = 'done' AND NOT COALESCE((meta->>'junk')::boolean, false))::int AS done,
            count(*) FILTER (WHERE kind = 'challenge')::int AS challenges,
            count(*) FILTER (WHERE (meta->>'crit')::boolean)::int AS crits,
            COALESCE(SUM(xp) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Jerusalem')::date >= $2::date), 0)::int AS week_xp,
            MIN(created_at)::text AS since
     FROM lionel_game_ledger WHERE email = $1`,
    [email, week],
  );
  const [best] = await q<{ n: number }>(
    `SELECT COALESCE(MAX(n), 0)::int AS n FROM (
       SELECT count(*) AS n FROM lionel_game_ledger WHERE email = $1 AND kind = 'done' AND NOT COALESCE((meta->>'junk')::boolean, false)
       GROUP BY (created_at AT TIME ZONE 'Asia/Jerusalem')::date) x`,
    [email],
  );
  // הפרסים האחרונים: אתגרים בשמם, וסימונים בלי כותרת המשימה (גם פה, שום תוכן של משימה)
  const recent = await q<{ kind: string; meta: { title?: string; crit?: boolean } | null; xp: number; diamonds: number; gems: number; at: string }>(
    `SELECT kind, meta, xp, diamonds, gems, created_at::text AS at FROM lionel_game_ledger
     WHERE email = $1 AND (xp > 0 OR diamonds > 0) ORDER BY id DESC LIMIT 12`,
    [email],
  );
  const me: GameProfile = {
    done: st?.done ?? 0,
    challenges: st?.challenges ?? 0,
    crits: st?.crits ?? 0,
    weekXp: st?.week_xp ?? 0,
    bestDay: best?.n ?? 0,
    since: st?.since ?? null,
    recent: recent.map((r) => ({
      title: r.kind === "challenge" ? `אתגר: ${r.meta?.title ?? ""}` : r.kind === "chest" ? `פתחת ${r.meta?.title ?? "תיבה"}` : r.kind === "buy" ? `קנית: ${r.meta?.title ?? ""}` : r.meta?.crit ? "משימה (קריטי ×2)" : "משימה",
      xp: r.xp,
      diamonds: r.diamonds,
      gems: r.gems,
      at: new Date(r.at).toISOString(),
    })),
  };
  return { board, me };
}
