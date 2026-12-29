"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ARENAS, AVATARS, BADGES, BGS, CHEST_EVERY, FRAMES, ITEMS, PROPS, TITLES, arenaFor, isFree, lookItem, type Bag, type Look, type ChallengeState, type ItemId, type LookItem, type LookKind, type Loot, type Reward } from "@/lib/lionel/game";
import { lionelPost, useStore } from "./store";
import type { BoardRow, GameProfile } from "@/lib/lionel/gameServer";

type Tab = "quests" | "bag" | "shop" | "me" | "board" | "arenas";
const TAB_TITLE: Record<Tab, [string, string]> = {
  quests: ["אתגרים", "מוגרלים מחדש כל יום וכל שבוע"],
  bag: ["התיק", `תיבה על כל ${CHEST_EVERY} יהלומים שנצברו`],
  shop: ["החנות", "אווטאר, רקעים, אביזרים ועוד. כולם רואים אותם"],
  me: ["האזור שלי", "כל מה שצברת עד עכשיו"],
  board: ["טבלת הדירוג", "XP של השבוע. מתאפס בכל ראשון"],
  arenas: ["הארנות", "מתקדמים עם XP. אי אפשר לרדת."],
};
import { confetti } from "./celebrate";
import { Avatar } from "./TaskRow";
import { AvatarArt } from "./AvatarArt";
import { IX } from "./icons";
import { ART } from "./gameArt";
export { ART };

const THEME_KEY = "lionel-theme";
export type Mode = "light" | "dark" | "game";

function applyTheme(t: "light" | "dark") {
  document.documentElement.setAttribute("data-theme", t);
}

/**
 * שלושה מצבים: בהיר, כהה וגיימינג. בהיר וכהה הם של כל האתר (כמו הכפתור בכותרת),
 * גיימינג נשמר למשתמש בשרת, כדי שיהיה זהה בטלפון ובמחשב, וצובע רק את ליונל (על בסיס כהה).
 */
const MODE_EVENT = "lionel-mode";

export function useMode(): [Mode, (m: Mode) => void] {
  const { data, setGame } = useStore();
  const game = !!data.game?.enabled;
  const [base, setBase] = useState<"light" | "dark">("light");
  useEffect(() => {
    // המתג מופיע בכמה מקומות בעמוד: כולם קוראים מאותו מקום ומתעדכנים יחד
    const read = () => setBase(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");
    read();
    window.addEventListener(MODE_EVENT, read);
    return () => window.removeEventListener(MODE_EVENT, read);
  }, []);
  useEffect(() => {
    if (game) applyTheme("dark");
    else applyTheme(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");
    // הלוגו בכותרת: ליונל עם אוזניות במצב גיימינג (בטעינה הוא כבר נכון מהשרת, זה למעבר בלי רענון)
    const img = document.querySelector<HTMLImageElement>('header a[aria-label="ליונל"] img');
    if (img && decodeURIComponent(img.src).includes(game ? ART.logo : ART.gamerLogo)) {
      img.srcset = "";
      img.src = game ? ART.gamerLogo : ART.logo;
    }
  }, [game, base]);
  const set = (m: Mode) => {
    if (m === "game") return void setGame(true);
    localStorage.setItem(THEME_KEY, m);
    setBase(m);
    applyTheme(m);
    window.dispatchEvent(new Event(MODE_EVENT));
    if (game) setGame(false);
  };
  return [game ? "game" : base, set];
}

export function ModeSwitch({ compact }: { compact?: boolean }) {
  const [mode, setMode] = useMode();
  const opts: { id: Mode; icon: string; label: string }[] = [
    { id: "light", icon: "☀️", label: "בהיר" },
    { id: "dark", icon: "🌙", label: "כהה" },
    { id: "game", icon: "🎮", label: "גיימינג" },
  ];
  return (
    <div role="radiogroup" aria-label="מצב תצוגה" className={`flex rounded-full border border-line bg-surface p-0.5 ${compact ? "text-[11px]" : "text-[12px]"}`}>
      {opts.map((o) => {
        const on = mode === o.id;
        return (
          <button
            key={o.id}
            role="radio"
            aria-checked={on}
            onClick={() => setMode(o.id)}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-bold transition-all duration-300 ${
              on ? (o.id === "game" ? "game-chip-on text-white" : "bg-(--lx) text-white") : "text-fg-muted hover:text-fg"
            }`}
          >
            <span>{o.icon}</span>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString("he-IL");

function Coin({ src, alt, value, title }: { src: string; alt: string; value: number | string; title: string }) {
  return (
    <span className="game-pill" title={title}>
      <img src={src} alt={alt} width={22} height={22} className="-my-1 drop-shadow" />
      <span className="tabular-nums">{value}</span>
    </span>
  );
}

/** הכרטיס בראש המסך: ארנה, XP, יהלומים, אבני חן ורצף */
export function GameHud() {
  const { data } = useStore();
  const g = data.game;
  const [open, setOpen] = useState<Tab | null>(null);
  if (!g?.enabled) return null;
  const a = arenaFor(g.xp);
  const all = [...g.daily, ...g.weekly];
  const doneN = all.filter((c) => c.done).length;
  return (
    <>
      <button
        data-game-toggle
        onClick={() => setOpen((o) => (o ? null : "quests"))}
        aria-expanded={!!open}
        className="game-hud group mb-4 block w-full overflow-hidden rounded-2xl text-start"
        title="אתגרים וארנות"
      >
        <img src={ART.arena(a.arena.id)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70 transition-transform duration-700 group-hover:scale-105" />
        <div className="absolute inset-0 bg-gradient-to-l from-[#12031a]/95 via-[#12031a]/70 to-[#12031a]/20" />
        <div className="relative flex items-center gap-3 p-3.5 sm:gap-4 sm:p-4">
          <div className="relative shrink-0">
            <GameAvatar name={data.me.name} email={data.me.email} size={52} color={a.arena.color} frame={g.look?.frame} badge={g.look?.badge} art={g.look} />
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#12031a] px-1.5 text-[10px] font-black text-gold ring-1 ring-gold/50">
              {a.index + 1}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-extrabold text-white">{data.me.name ?? data.me.email}</div>
            <div className="truncate text-[12px] font-semibold text-white/70">
              🏟️ {a.arena.name} · <span className="italic">{lookItem("title", g.look?.title)?.name ?? a.arena.line}</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="game-bar h-2.5 flex-1">
                <span style={{ width: `${Math.max(3, a.progress * 100)}%`, background: a.arena.color }} />
              </div>
              <span dir="ltr" className="shrink-0 text-[11px] font-bold tabular-nums text-white/80">
                {a.next ? `${fmt(g.xp)} / ${fmt(a.next.xp)} XP` : `${fmt(g.xp)} XP`}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
            <Coin src={ART.diamond} alt="יהלומים" value={fmt(g.diamonds)} title="יהלומים" />
            <Coin src={ART.gem} alt="אבני חן" value={fmt(g.gems)} title="אבני חן: רק מאתגרים שבועיים" />
            {g.streak > 0 && <Coin src={ART.streak} alt="רצף" value={g.streak} title={`${g.streak} ימים ברצף עם משימה`} />}
            {!!g.bag?.mult && g.bag.mult > 1 && (
              <span className="game-pill game-pill-hot" title="שיקוי פעיל">
                <img src={ART.potion("double")} alt="" width={18} height={18} />
                <span dir="ltr">×{g.bag.mult}</span>
                <span className="text-[11px] font-bold text-white/70">{minsLeft(g.bag)}</span>
              </span>
            )}
            {!!g.bag?.chests && (
              <span
                role="button"
                tabIndex={0}
                className="game-pill game-pill-chest"
                title="יש תיבות לפתוח"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen("bag");
                }}
              >
                <img src={g.bag.openGold ? ART.chestGold : ART.chest} alt="" width={22} height={22} />
                {g.bag.chests}
              </span>
            )}
            {all.length > 0 && (
              <span className="game-pill" title="אתגרים שהושלמו">
                🎯 <span dir="ltr" className="tabular-nums">{doneN}/{all.length}</span>
              </span>
            )}
          </div>
        </div>
      </button>
      <GameDrawer tab={open} setTab={setOpen} />
    </>
  );
}

function left(ends: string) {
  // התקופה נגמרת בחצות שעון ישראל בסוף היום ends
  const end = new Date(`${ends}T23:59:59+02:00`).getTime();
  const ms = Math.max(0, end - Date.now());
  const h = Math.floor(ms / 36e5);
  if (h >= 48) return `עוד ${Math.floor(h / 24)} ימים`;
  if (h >= 24) return "עד מחר בלילה";
  if (h >= 2) return `עוד ${h} שעות`;
  if (h === 1) return "עוד שעה";
  return `עוד ${Math.max(1, Math.floor(ms / 6e4))} דק׳`;
}

function RewardLine({ r }: { r: Reward }) {
  return (
    <span className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
      <span className="flex items-center gap-0.5 text-sky-200">
        +{r.diamonds}
        <img src={ART.diamond} alt="יהלומים" width={14} height={14} />
      </span>
      <span className="text-gold">+{r.xp} XP</span>
      {r.gems > 0 && (
        <span className="flex items-center gap-0.5 text-fuchsia-300">
          +{r.gems}
          <img src={ART.gem} alt="אבני חן" width={14} height={14} />
        </span>
      )}
    </span>
  );
}

function ChallengeCard({ c }: { c: ChallengeState }) {
  const pct = (c.progress / c.target) * 100;
  // אתגר שהושלם מתקפל לשורה אחת, כדי שהמשימות לא ייגררו למטה
  if (c.done)
    return (
      <div className="game-quest is-done flex items-center gap-2.5 !py-2" data-tier={c.tier}>
        <span className="game-quest-icon !h-7 !w-7 !text-sm">✓</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-extrabold text-white">{c.title}</span>
        <RewardLine r={c.reward} />
      </div>
    );
  return (
    <div className={`game-quest ${c.done ? "is-done" : ""}`} data-tier={c.tier}>
      <div className="flex items-start gap-2.5">
        <span className="game-quest-icon">{c.done ? "✓" : c.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13.5px] font-extrabold text-white">{c.title}</span>
            <span className="shrink-0 text-[10px] tracking-tight text-gold/90">{"★".repeat(c.tier)}</span>
          </div>
          <div className="text-[12px] leading-snug text-white/65">{c.desc}</div>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <div className="game-bar h-2 flex-1">
          <span style={{ width: `${Math.max(c.progress ? 4 : 0, pct)}%` }} />
        </div>
        <span className="text-[11px] font-bold tabular-nums text-white/75">
          {c.progress}/{c.target}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <RewardLine r={c.reward} />
        <span className="text-[10.5px] font-semibold text-white/45">{c.done ? "הושלם" : left(c.ends)}</span>
      </div>
    </div>
  );
}

/** האתגרים של היום ושל השבוע. מוגרלים מחדש לכל אחד, כל יום וכל שבוע */
function QuestList() {
  const { data } = useStore();
  const g = data.game!;
  const col = (title: string, list: ChallengeState[]) => (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-[12px] font-black tracking-wide text-white/60">
        {title}
        <span dir="ltr" className="text-white/35">
          {list.filter((c) => c.done).length}/{list.length}
        </span>
      </h3>
      <div className="grid gap-2">
        {list.map((c) => (
          <ChallengeCard key={c.id} c={c} />
        ))}
      </div>
    </section>
  );
  return (
    <div className="space-y-5">
      {col("אתגרי היום", g.daily)}
      {col("אתגרי השבוע", g.weekly)}
    </div>
  );
}

function ArenaList({ xp }: { xp: number }) {
  const cur = arenaFor(xp).index;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector("[data-current]")?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div ref={ref} className="space-y-2.5">
          {[...ARENAS].reverse().map((a) => {
        const i = ARENAS.indexOf(a);
        const locked = i > cur;
        return (
          <div
            key={a.id}
            data-current={i === cur || undefined}
            className={`relative h-28 overflow-hidden rounded-2xl ring-1 ${i === cur ? "ring-2 ring-gold" : "ring-white/10"}`}
          >
            <img src={ART.arena(a.id)} alt="" className={`absolute inset-0 h-full w-full object-cover ${locked ? "grayscale brightness-[.35]" : ""}`} />
            <div className="absolute inset-0 bg-gradient-to-l from-black/80 via-black/30 to-transparent" />
            <div className="relative flex h-full flex-col justify-end p-3">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-black/50 px-1.5 text-[11px] font-black text-gold">{i + 1}</span>
                <span className="text-[16px] font-black text-white">{a.name}</span>
                {locked && <span className="text-[13px]">🔒</span>}
                {i === cur && <span className="rounded-full bg-gold px-2 text-[10px] font-black text-[#12031a]">אתם כאן</span>}
              </div>
              <div className="text-[12px] text-white/75">{locked ? (
                  <>
                    נפתח ב-<bdi dir="ltr">{fmt(a.xp)} XP</bdi>
                  </>
                ) : (
                  a.line
                )}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * מגירה מהצד עם האתגרים והארנות. בלי מסך כהה מאחור: לוחצים בכל מקום אחר, המגירה נסגרת
 * והלחיצה ממשיכה לעבוד כרגיל (סימון משימה, ניווט). גם Esc סוגר.
 */
function GameDrawer({ tab, setTab }: { tab: Tab | null; setTab: (t: Tab | null) => void }) {
  const { data } = useStore();
  const ref = useRef<HTMLElement>(null);
  const open = !!tab;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (ref.current?.contains(t) || t?.closest?.("[data-game-toggle]")) return;
      setTab(null);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setTab(null);
    document.addEventListener("pointerdown", down, true);
    addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      removeEventListener("keydown", key);
    };
  }, [open, setTab]);
  const g = data.game;
  if (!g?.enabled) return null;
  const t = (id: Tab, label: string) => (
    <button
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`flex-1 whitespace-nowrap rounded-full px-0.5 py-1.5 text-[11px] font-extrabold transition-colors ${tab === id ? "game-chip-on text-white" : "text-white/60 hover:text-white"}`}
    >
      {label}
    </button>
  );
  return (
    <aside
      ref={ref}
      aria-hidden={!open}
      inert={!open}
      className={`game-panel game-drawer fixed bottom-3 left-3 top-[76px] z-40 flex w-[min(390px,calc(100vw-24px))] flex-col overflow-hidden rounded-3xl ${open ? "is-open" : ""}`}
    >
      <div className="flex items-center gap-3 p-4 pb-3">
        <img src={ART.mascot} alt="" width={42} height={42} />
        <div className="min-w-0 flex-1">
          <div className="text-[17px] font-black text-white">{TAB_TITLE[tab ?? "quests"][0]}</div>
          <div className="truncate text-[12px] text-white/55">{TAB_TITLE[tab ?? "quests"][1]}</div>
        </div>
        <button className="rounded-full p-1.5 text-white/70 hover:bg-white/10" onClick={() => setTab(null)} aria-label="סגירה">
          <IX />
        </button>
      </div>
      <div role="tablist" className="mx-4 mb-3 flex rounded-full bg-black/30 p-1">
        {t("quests", "🎯 אתגרים")}
        {t("bag", "🎒 תיק")}
        {t("shop", "🛍️ חנות")}
        {t("me", "👤 אני")}
        {t("board", "🏆 דירוג")}
        {t("arenas", "🏟️ ארנות")}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">
        {tab === "bag" ? <BagPanel /> : tab === "shop" ? <ShopPanel /> : tab === "arenas" ? <ArenaList xp={g.xp} /> : tab === "me" || tab === "board" ? <BoardTabs tab={tab} /> : <QuestList />}
      </div>
    </aside>
  );
}

/** האזור האישי וטבלת הדירוג: נטענים מהשרת כשפותחים אותם */
function useBoard(active: boolean) {
  const { data } = useStore();
  const [res, setRes] = useState<{ board: BoardRow[]; me: GameProfile } | null>(null);
  const xp = data.game?.xp;
  useEffect(() => {
    if (!active) return;
    let live = true;
    lionelPost<{ board: BoardRow[]; me: GameProfile }>({ op: "gameBoard" })
      .then((r) => live && setRes(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [active, xp]);
  return res;
}

function BoardTabs({ tab }: { tab: "me" | "board" }) {
  const res = useBoard(true);
  if (!res) return <div className="py-10 text-center text-[13px] text-white/50">טוען...</div>;
  return tab === "me" ? <MePanel p={res.me} rank={res.board.findIndex((r) => r.me) + 1} of={res.board.length} /> : <Board rows={res.board} />;
}

function Stat({ label, value, icon }: { label: string; value: string | number; icon: string }) {
  return (
    <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
      <div className="text-[11px] font-bold text-white/50">
        {icon} {label}
      </div>
      <div className="mt-0.5 text-[20px] font-black tabular-nums text-white">{value}</div>
    </div>
  );
}

function MePanel({ p, rank, of }: { p: GameProfile; rank: number; of: number }) {
  const { data } = useStore();
  const g = data.game!;
  const a = arenaFor(g.xp);
  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl ring-1 ring-white/10">
        <img src={ART.arena(a.arena.id)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#12031a] via-[#12031a]/60 to-transparent" />
        <div className="relative flex flex-col items-center gap-1.5 px-4 pb-4 pt-6 text-center">
          <GameAvatar name={data.me.name} email={data.me.email} size={64} color={a.arena.color} frame={g.look?.frame} badge={g.look?.badge} art={g.look} />
          <div className="text-[17px] font-black text-white">{data.me.name ?? data.me.email}</div>
          {g.look?.title && <div className="text-[12.5px] font-bold italic text-gold">״{lookItem("title", g.look.title)?.name}״</div>}
          <div className="text-[12px] font-semibold text-white/70">
            🏟️ ארנה {a.index + 1} · {a.arena.name}
          </div>
          {rank > 0 && (
            <div className="rounded-full bg-gold px-2.5 py-0.5 text-[11px] font-black text-[#12031a]">
              מקום {rank} מתוך {of} השבוע
            </div>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat icon="⭐" label="XP" value={fmt(g.xp)} />
        <Stat icon="📅" label="XP השבוע" value={fmt(p.weekXp)} />
        <Stat icon="💎" label="יהלומים" value={fmt(g.diamonds)} />
        <Stat icon="🔮" label="אבני חן" value={fmt(g.gems)} />
        <Stat icon="✅" label="משימות" value={fmt(p.done)} />
        <Stat icon="🎯" label="אתגרים" value={fmt(p.challenges)} />
        <Stat icon="🔥" label="רצף" value={`${g.streak} ימים`} />
        <Stat icon="🤯" label="השיא ביום" value={fmt(p.bestDay)} />
        <Stat icon="💥" label="קריטיים" value={fmt(p.crits)} />
        <Stat icon="⏭️" label="לארנה הבאה" value={a.next ? `${fmt(a.next.xp - g.xp)} XP` : "הגעת לגג"} />
      </div>
      {p.recent.length > 0 && (
        <section>
          <h3 className="mb-2 text-[12px] font-black text-white/60">פרסים אחרונים</h3>
          <div className="divide-y divide-white/5 rounded-2xl bg-white/5 ring-1 ring-white/10">
            {p.recent.map((r, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white/85">{r.title}</span>
                <RewardLine r={r} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Board({ rows }: { rows: BoardRow[] }) {
  if (!rows.length) return <div className="py-10 text-center text-[13px] text-white/50">עוד אין אף אחד בטבלה</div>;
  const medal = ["🥇", "🥈", "🥉"];
  return (
    <div className="space-y-1.5">
      {rows.map((r, i) => {
        const a = arenaFor(r.total);
        return (
          <div key={r.email} className={`flex items-center gap-2.5 rounded-2xl px-3 py-2 ${r.me ? "bg-gold/15 ring-1 ring-gold/60" : "bg-white/5 ring-1 ring-white/10"}`}>
            <span className="w-6 text-center text-[15px] font-black tabular-nums text-white/80">{medal[i] ?? i + 1}</span>
            <GameAvatar name={r.name} email={r.email} size={30} color={a.arena.color} frame={r.frame} badge={r.badge} art={r} thin />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-extrabold text-white">
                {r.name ?? r.email.split("@")[0]}
                {r.me && <span className="text-gold"> · אני</span>}
              </div>
              <div className="truncate text-[11px] text-white/50">
                {r.title ? <span className="italic text-gold/90">״{lookItem("title", r.title)?.name}״</span> : <>🏟️ {a.arena.name}</>}
              </div>
            </div>
            <div className="text-end">
              <div dir="ltr" className="text-[14px] font-black tabular-nums text-gold">
                {fmt(r.week)} XP
              </div>
              <div className="text-[10px] text-white/40">השבוע</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function minsLeft(bag: Bag) {
  const now = Date.now();
  const until = Math.max(0, ...bag.active.filter((p) => Date.parse(p.from) <= now).map((p) => Date.parse(p.until)));
  const m = Math.ceil((until - now) / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${m} דק׳`;
}

/** התיק: התיבה הבאה, תיבות לפתיחה, שיקויים והקפאות */
function BagPanel() {
  const { data, refresh, toast } = useStore();
  const bag = data.game?.bag;
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<{ gold: boolean; loot: Loot | null } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(iv);
  }, []);
  if (!bag) return null;

  const open = async () => {
    if (busy) return;
    setBusy(true);
    setOpening({ gold: bag.openGold, loot: null });
    try {
      const [res] = await Promise.all([lionelPost<{ loot: Loot }>({ op: "openChest" }), new Promise((r) => setTimeout(r, 1100))]);
      setOpening({ gold: res.loot.gold, loot: res.loot });
      confetti(undefined, true);
      refresh(true);
    } catch (e) {
      setOpening(null);
      toast(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
    }
  };
  const drink = async (item: ItemId) => {
    try {
      await lionelPost({ op: "usePotion", item });
      confetti();
      toast(`${ITEMS[item].emoji} ${ITEMS[item].name}: ${ITEMS[item].desc}`);
      refresh(true);
    } catch (e) {
      toast(e instanceof Error ? e.message : "שגיאה");
    }
  };

  const now = Date.now();
  const potions: ItemId[] = ["double", "focus", "afternoon"];
  return (
    <div className="space-y-4">
      {/* מעל כל המגירה, לא בתוך הגלילה */}
      {opening &&
        typeof document !== "undefined" &&
        document.querySelector(".game-drawer") &&
        createPortal(<ChestOpening state={opening} onClose={() => setOpening(null)} />, document.querySelector(".game-drawer")!)}

      {bag.chests > 0 ? (
        <section className="game-chest-card relative overflow-hidden rounded-3xl p-4 text-center">
          <img
            src={bag.openGold ? ART.chestGold : ART.chest}
            alt=""
            className="game-chest-idle mx-auto h-32 w-32 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,.5)]"
          />
          <div className="mt-1 text-[16px] font-black text-white">
            {bag.chests === 1 ? "תיבה אחת מחכה לך" : `${bag.chests} תיבות מחכות לך`}
          </div>
          {bag.gold > 0 && <div className="text-[12px] font-bold text-gold">{bag.gold === 1 ? "אחת מהן זהב ✨" : `${bag.gold} מהן זהב ✨`}</div>}
          <button onClick={open} disabled={busy} className="game-chip-on mt-3 rounded-full px-6 py-2 text-[15px] font-black text-white shadow-lg disabled:opacity-60">
            פתיחה
          </button>
        </section>
      ) : null}

      <section className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
        <div className="flex items-center gap-3">
          <img src={bag.nextGold ? ART.chestGold : ART.chest} alt="" width={48} height={48} className={bag.chests ? "opacity-60" : ""} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-extrabold text-white">{bag.nextGold ? "התיבה הבאה: זהב" : "התיבה הבאה"}</div>
            <div className="text-[11.5px] text-white/55">עוד {CHEST_EVERY - bag.progress} יהלומים מסימונים ואתגרים</div>
            <div className="game-bar mt-1.5 h-2">
              <span style={{ width: `${Math.max(3, (bag.progress / CHEST_EVERY) * 100)}%`, background: "linear-gradient(90deg,#38bdf8,#a78bfa)" }} />
            </div>
          </div>
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[12px] font-black text-white/60">שיקויים</h3>
        <div className="grid gap-2">
          {potions.map((id) => {
            const live = bag.active.find((p) => p.item === id && Date.parse(p.until) > now);
            const n = bag.items[id];
            return (
              <div key={id} className={`flex items-center gap-3 rounded-2xl p-2.5 ring-1 ${live ? "bg-gold/10 ring-gold/50" : "bg-white/5 ring-white/10"}`}>
                <img src={ART.potion(id)} alt="" width={44} height={44} className={n || live ? "" : "opacity-35 grayscale"} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-extrabold text-white">
                    {ITEMS[id].name} <span className="text-white/45">×{n}</span>
                  </div>
                  <div className="text-[11.5px] text-white/55">
                    {live
                      ? Date.parse(live.from) > now
                        ? `מחכה ל-14:00, ואז ×${live.mult} עד 17:00`
                        : `פעיל: ×${live.mult} עוד ${Math.ceil((Date.parse(live.until) - now) / 60_000)} דק׳`
                      : ITEMS[id].desc}
                  </div>
                </div>
                <button
                  onClick={() => drink(id)}
                  disabled={!n}
                  className="rounded-full bg-white/10 px-3 py-1.5 text-[12px] font-black text-white hover:bg-white/20 disabled:opacity-30"
                >
                  שתייה
                </button>
              </div>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-white/40">כמה שיקויים ביחד נערמים, עד פי 3. יוצאים רק מתיבות.</p>
      </section>

      <section className="flex items-center gap-3 rounded-2xl bg-white/5 p-2.5 ring-1 ring-white/10">
        <img src={ART.freeze} alt="" width={44} height={44} className={bag.items.freeze ? "" : "opacity-35 grayscale"} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-extrabold text-white">
            {ITEMS.freeze.name} <span className="text-white/45">×{bag.items.freeze}</span>
          </div>
          <div className="text-[11.5px] text-white/55">{ITEMS.freeze.desc}</div>
        </div>
      </section>
    </div>
  );
}

/** פתיחת תיבה: רעידה, פיצוץ, ואז מה שיצא, אחד אחרי השני */
function ChestOpening({ state, onClose }: { state: { gold: boolean; loot: Loot | null }; onClose: () => void }) {
  const l = state.loot;
  const cards: { img: string; label: string }[] = l
    ? [
        { img: ART.diamond, label: `+${l.diamonds} יהלומים` },
        ...(l.gems ? [{ img: ART.gem, label: `+${l.gems} ${l.gems === 1 ? "אבן חן" : "אבני חן"}` }] : []),
        ...(l.xp ? [{ img: ART.xp, label: `+${l.xp} XP` }] : []),
        ...l.items.map((i) => ({ img: i === "freeze" ? ART.freeze : ART.potion(i), label: ITEMS[i].name })),
        ...(l.prop ? [{ img: `/lionel/avatar/prop-${l.prop}.webp`, label: `אביזר אגדי: ${lookItem("prop", l.prop)?.name}` }] : []),
        ...(l.title ? [{ img: ART.mascot, label: `משפט חדש: ״${lookItem("title", l.title)?.name}״` }] : []),
      ]
    : [];
  return (
    <div className="game-open absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 rounded-3xl p-5 text-center">
      <div className="relative">
        {l && <div className="game-burst" />}
        <img
          src={l ? (state.gold ? ART.chestGoldOpen : ART.chestOpen) : state.gold ? ART.chestGold : ART.chest}
          alt=""
          className={`relative h-40 w-40 object-contain ${l ? "game-chest-pop" : "game-chest-shake"}`}
        />
      </div>
      {l ? (
        <>
          <div className="text-[18px] font-black text-white">{l.gold ? "תיבת זהב!" : "מה יצא"}</div>
          <div className="flex flex-wrap justify-center gap-2">
            {cards.map((c, i) => (
              <div key={i} className="game-loot flex items-center gap-2 rounded-2xl bg-white/10 px-3 py-2 ring-1 ring-white/15" style={{ animationDelay: `${0.15 + i * 0.18}s` }}>
                <img src={c.img} alt="" width={30} height={30} />
                <span className="text-[13px] font-black text-white">{c.label}</span>
              </div>
            ))}
          </div>
          <button onClick={onClose} className="game-chip-on mt-1 rounded-full px-6 py-2 text-[14px] font-black text-white">
            יופי
          </button>
        </>
      ) : (
        <div className="text-[14px] font-bold text-white/70">פותחים...</div>
      )}
    </div>
  );
}

/** האווטאר עם המסגרת והתג שבחרו. בלי מסגרת: טבעת בצבע הארנה */
export function GameAvatar(p: {
  name: string | null;
  email: string;
  size: number;
  color: string;
  frame?: string | null;
  badge?: string | null;
  thin?: boolean;
  art?: Look | null;
}) {
  const b = Math.round(p.size * 0.46);
  return (
    <div className="relative shrink-0" style={{ width: p.size + (p.thin ? 4 : 6), height: p.size + (p.thin ? 4 : 6) }}>
      <div
        className={`game-ring rounded-full ${p.thin ? "p-[2px]" : "p-[3px]"} ${p.frame ? `game-frame game-frame-${p.frame}` : ""}`}
        style={{ ["--ring" as string]: p.color }}
      >
        <Avatar name={p.name} email={p.email} size={p.size} art={p.art} />
      </div>
      {p.badge && (
        <img
          src={ART.badge(p.badge)}
          alt=""
          width={b}
          height={b}
          className="absolute -bottom-1 -left-1 drop-shadow-[0_2px_3px_rgba(0,0,0,.6)]"
          style={{ width: b, height: b }}
        />
      )}
    </div>
  );
}

function PriceTag({ i }: { i: LookItem }) {
  return i.price.gems ? (
    <span className="inline-flex items-center gap-1">
      <img src={ART.gem} alt="" width={16} height={16} />
      {i.price.gems}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1">
      <img src={ART.diamond} alt="" width={16} height={16} />
      {fmt(i.price.diamonds ?? 0)}
    </span>
  );
}

/** החנות: קונים ביהלומים (האגדיים באבני חן), ולובשים במקום */
function ShopPanel() {
  const { data, refresh, toast } = useStore();
  const g = data.game!;
  const [owned, setOwned] = useState<Set<string> | null>(null);
  const [sec, setSec] = useState<LookKind>(g.look?.avatar ? "prop" : "avatar");
  const [ask, setAsk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () =>
    lionelPost<{ owned: { kind: string; item_id: string }[] }>({ op: "shop" })
      .then((r) => setOwned(new Set(r.owned.map((o) => `${o.kind}:${o.item_id}`))))
      .catch(() => setOwned(new Set()));
  useEffect(() => {
    load();
  }, []);
  const a = arenaFor(g.xp);
  const worn = (i: LookItem) => (i.kind === "prop" ? !!g.look?.props.includes(i.id) : g.look?.[i.kind] === i.id);
  const act = async (body: Record<string, unknown>, ok?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await lionelPost(body);
      if (ok) {
        confetti(undefined, true);
        toast(ok);
      }
      await Promise.all([load(), refresh(true)]);
    } catch (e) {
      toast(e instanceof Error ? e.message : "שגיאה");
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };
  const list = { frame: FRAMES, badge: BADGES, title: TITLES, avatar: AVATARS, bg: BGS, prop: PROPS }[sec];
  const base: Look = g.look ?? { frame: null, badge: null, title: null, avatar: null, bg: null, props: [] };
  /** איך זה ייראה עליי: האווטאר שלי (או הראשון) עם הפריט הזה */
  const preview = (i: LookItem): Look => {
    const av = base.avatar ?? "a01";
    if (i.kind === "avatar") return { ...base, avatar: i.id, props: [] };
    if (i.kind === "bg") return { ...base, avatar: av, bg: i.id };
    const slot = i.slot;
    return { ...base, avatar: av, props: [...base.props.filter((x) => lookItem("prop", x)?.slot !== slot), i.id] };
  };
  const sections: [LookKind, string][] = [
    ["avatar", "אווטאר"],
    ["bg", "רקעים"],
    ["prop", "אביזרים"],
    ["frame", "מסגרות"],
    ["badge", "תגים"],
    ["title", "משפטים"],
  ];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/5 p-2.5 ring-1 ring-white/10">
        <GameAvatar name={data.me.name} email={data.me.email} size={44} color={a.arena.color} frame={g.look?.frame} badge={g.look?.badge} art={g.look} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-extrabold text-white">{data.me.name ?? data.me.email}</div>
          <div className="truncate text-[11.5px] italic text-gold/90">{g.look?.title ? `״${lookItem("title", g.look.title)?.name}״` : "עוד בלי משפט"}</div>
        </div>
        <div className="flex flex-col items-end gap-1 text-[12px] font-black text-white">
          <span className="inline-flex items-center gap-1">
            <img src={ART.diamond} alt="" width={16} height={16} />
            {fmt(g.diamonds)}
          </span>
          <span className="inline-flex items-center gap-1">
            <img src={ART.gem} alt="" width={16} height={16} />
            {fmt(g.gems)}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {sections.map(([k, label]) => (
          <button
            key={k}
            onClick={() => setSec(k)}
            className={`rounded-full py-1.5 text-[12.5px] font-extrabold ring-1 ${sec === k ? "bg-white/15 text-white ring-white/30" : "text-white/55 ring-white/10 hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {!owned ? (
        <div className="py-10 text-center text-[13px] text-white/50">טוען...</div>
      ) : (
        <div className={sec === "title" ? "grid gap-2" : "grid grid-cols-2 gap-2"}>
          {list.map((i) => {
            const key = `${i.kind}:${i.id}`;
            const free = isFree(i);
            const has = free || owned.has(key);
            const on = worn(i);
            const cant = !has && !!i.chest ? true : !has && ((i.price.diamonds ?? 0) > g.diamonds || (i.price.gems ?? 0) > g.gems);
            const btn = on ? (
              <button
                onClick={() => act({ op: "equip", kind: i.kind, id: i.kind === "prop" ? i.id : "" })}
                className="rounded-full bg-gold px-3 py-1 text-[11.5px] font-black text-[#12031a]"
              >
                {free ? "נבחר ✓" : "לבוש ✓"}
              </button>
            ) : has ? (
              <button onClick={() => act({ op: "equip", kind: i.kind, id: i.id })} className="rounded-full bg-white/15 px-3 py-1 text-[11.5px] font-black text-white hover:bg-white/25">
                {free ? "לבחור" : "ללבוש"}
              </button>
            ) : i.chest ? (
              <span className="rounded-full px-3 py-1 text-[11px] font-black text-gold ring-1 ring-gold/40">רק בתיבת זהב</span>
            ) : ask === key ? (
              <button
                onClick={() => act({ op: "buyItem", kind: i.kind, id: i.id }, `🛍️ ${i.name}: שלך`)}
                className="game-chip-on rounded-full px-3 py-1 text-[11.5px] font-black text-white"
              >
                לקנות?
              </button>
            ) : (
              <button
                onClick={() => (cant ? toast("עוד לא מספיק. עוד כמה וי וזה שלך") : setAsk(key))}
                className={`rounded-full px-3 py-1 text-[11.5px] font-black ring-1 ${cant ? "text-white/35 ring-white/10" : "text-white ring-white/25 hover:bg-white/10"}`}
              >
                <PriceTag i={i} />
              </button>
            );
            const rare = i.rare === "legend" ? "ring-gold/60 bg-gold/10" : i.rare === "rare" ? "ring-fuchsia-400/40 bg-fuchsia-400/5" : "ring-white/10 bg-white/5";
            if (i.kind === "title")
              return (
                <div key={key} className={`flex items-center gap-2 rounded-2xl px-3 py-2.5 ring-1 ${rare} ${on ? "ring-2 ring-gold" : ""}`}>
                  <span className={`min-w-0 flex-1 text-[13px] font-bold italic ${has ? "text-white" : "text-white/80"}`}>״{i.name}״</span>
                  {btn}
                </div>
              );
            return (
              <div key={key} className={`flex flex-col items-center gap-1.5 rounded-2xl p-3 ring-1 ${rare} ${on ? "ring-2 ring-gold" : ""}`}>
                {i.kind === "avatar" || i.kind === "bg" || i.kind === "prop" ? (
                  <AvatarArt look={preview(i)} size={64} />
                ) : i.kind === "frame" ? (
                  <GameAvatar name={data.me.name} email={data.me.email} size={52} color={a.arena.color} frame={i.id} art={g.look} />
                ) : (
                  <img src={ART.badge(i.id)} alt="" width={58} height={58} className={has ? "" : "opacity-90"} />
                )}
                <div className="text-[12.5px] font-extrabold text-white">
                  {i.name}
                  {i.rare === "legend" && <span className="text-gold"> ✦</span>}
                </div>
                {btn}
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-white/40">{sec === "avatar" ? "האווטאר והרקעים הבסיסיים בחינם, ואפשר להחליף מתי שרוצים." : sec === "prop" ? "אביזר אחד לכל מקום: חדש על הראש מחליף את מה שהיה שם." : "קונים פעם אחת ונשאר לתמיד. תיבת זהב נותנת גם משפטים ואביזרים אגדיים."}</p>
    </div>
  );
}

/** אתגר שהושלם עכשיו: חגיגה גדולה והודעה */
export function useChallengeCelebration() {
  const { data, toast } = useStore();
  const seen = useRef<string>("");
  const just = data.game?.justDone ?? [];
  const key = just.map((c) => c.kind + c.id).join(",");
  useEffect(() => {
    if (!key || key === seen.current) return;
    seen.current = key;
    confetti(undefined, true);
    for (const c of just) toast(`${c.emoji} אתגר הושלם: ${c.title} · +${c.reward.diamonds} יהלומים${c.reward.gems ? ` · +${c.reward.gems} אבני חן` : ""}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
