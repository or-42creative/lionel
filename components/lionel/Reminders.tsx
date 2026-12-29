"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LionelTask } from "@/lib/lionel/types";
import { occursOn, timeInTz } from "@/lib/lionel/dates";
import { SnoozePicker } from "./SnoozePicker";
import { dateTimeLabel, snoozeOptions, todayStr } from "@/lib/lionel/format";
import { wontLabel } from "@/lib/lionel/views";
import { useStore } from "./store";
import { IBell } from "./icons";
import { FollowUpDialog } from "./FollowUpDialog";

/**
 * התראות של ליונל, בלי שרת ובלי עלות למסד: הנתונים כבר בדפדפן, ופעם בחצי דקה בודקים
 * איזו משימה הגיע הזמן שלה (שעה שנקבעה למשימה, כולל תזכורות קבועות, או "תזכיר לי שוב").
 * ההתראה מופיעה כהתראת מערכת (עם כפתורי "בוצע" ו"תזכיר לי עוד שעה") וגם ככרטיס בתוך ליונל:
 * בוצע, או תזכיר לי שוב. הנודניק נולד כאן, מתוך תזכורת, ולא בתוך המשימה.
 */
const SEEN_KEY = "lionel-notified";
const PREF_KEY = "lionel-notify";
const WINDOW_MIN = 15; // התראה שפוספסה (מחשב כבוי) נשלחת עד רבע שעה באיחור, לא יותר
const AGAIN = "תזכורת חוזרת";

function minutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function loadSeen(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, number>;
    const cutoff = Date.now() - 3 * 864e5;
    return Object.fromEntries(Object.entries(raw).filter(([, t]) => t > cutoff));
  } catch {
    return {};
  }
}

/** מה צריך להתריע עליו עכשיו: [מפתח ייחודי, משימה, סיבה] */
export function dueReminders(tasks: LionelTask[], now = new Date()): [string, LionelTask, string][] {
  const day = todayStr();
  const nowMin = minutes(timeInTz(now));
  const out: [string, LionelTask, string][] = [];
  for (const t of tasks) {
    if (t.done_at || t.archived_at) continue;
    const snoozedLater = t.snoozed_until && Date.parse(t.snoozed_until) > now.getTime();
    if (t.due_time && !snoozedLater && occursOn(t.due_date, t.recur, day)) {
      const diff = nowMin - minutes(t.due_time);
      if (diff >= 0 && diff <= WINDOW_MIN) out.push([`${t.id}@${day}T${t.due_time}`, t, t.due_time]);
    }
    if (t.snoozed_until) {
      const at = Date.parse(t.snoozed_until);
      if (at <= now.getTime() && now.getTime() - at <= WINDOW_MIN * 60000) out.push([`${t.id}@snooze${t.snoozed_until}`, t, AGAIN]);
    }
  }
  return out;
}

/** תזכורת שקפצה ומחכה לתשובה: בוצע, או "תזכיר לי שוב" */
type Ring = { key: string; taskId: string; why: string };

export function Reminders() {
  const { data } = useStore();
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const [on, setOn] = useState(false);
  const [rings, setRings] = useState<Ring[]>([]);
  const tasksRef = useRef(data.tasks);
  tasksRef.current = data.tasks;

  useEffect(() => {
    if (typeof Notification === "undefined") setPerm("unsupported");
    else setPerm(Notification.permission);
    setOn(localStorage.getItem(PREF_KEY) !== "off");
    // service worker: גם להתקנה כאפליקציה, וגם כדי שלחיצה על התראה תפתח את ליונל
    navigator.serviceWorker?.register("/lionel-sw.js", { scope: "/lionel" }).catch(() => {});
    // הגעה מלחיצה על התראה: ?remind=<משימה> פותח את כרטיס התזכורת
    const id = new URLSearchParams(location.search).get("remind");
    if (id) {
      setRings((r) => [...r, { key: `open-${id}`, taskId: id, why: "תזכורת" }]);
      const u = new URL(location.href);
      u.searchParams.delete("remind");
      history.replaceState(null, "", u.pathname + u.search);
    }
  }, []);

  const check = useCallback(async () => {
    if (localStorage.getItem(PREF_KEY) === "off") return;
    const seen = loadSeen();
    const due = dueReminders(tasksRef.current).filter(([k]) => !seen[k]);
    if (!due.length) return;
    const reg = await navigator.serviceWorker?.getRegistration("/lionel").catch(() => undefined);
    for (const [key, t, why] of due) {
      seen[key] = Date.now();
      setRings((r) => (r.some((x) => x.taskId === t.id) ? r : [...r, { key, taskId: t.id, why }]));
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        // שני כפתורים בהתראה עצמה, בלי לפתוח את ליונל (מטופלים ב-lionel-sw.js)
        const options: NotificationOptions & { actions?: { action: string; title: string }[] } = {
          body: why === AGAIN ? AGAIN : `${why} · ליונל`,
          icon: "/lionel/icon-192.png",
          badge: "/lionel/badge-96.png", // צללית לבנה על שקוף: אנדרואיד מצייר בשורת הסטטוס רק את הצורה
          tag: key,
          requireInteraction: true,
          actions: [
            { action: "done", title: "בוצע ✓" },
            { action: "hour", title: "תזכיר לי עוד שעה" },
            // רוב הדפדפנים מציגים רק שניים. מי שמציג שלושה מקבל גם את זה, ובשאר הוא בכרטיס שנפתח בלחיצה
            { action: "wont", title: wontLabel(t) },
          ],
          data: { url: `/lionel?remind=${t.id}`, taskId: t.id },
        };
        if (reg) await reg.showNotification(t.title, options).catch(() => new Notification(t.title, options));
        else new Notification(t.title, options);
      }
    }
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  }, []);

  useEffect(() => {
    check();
    const iv = setInterval(check, 30000);
    return () => clearInterval(iv);
  }, [check]);

  const enable = async () => {
    localStorage.setItem(PREF_KEY, "on");
    setOn(true);
    if (typeof Notification !== "undefined" && Notification.permission === "default") setPerm(await Notification.requestPermission());
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const reg = await navigator.serviceWorker?.getRegistration("/lionel").catch(() => undefined);
      const opts = { body: "ככה ייראו התזכורות של ליונל", icon: "/lionel/icon-192.png", tag: "lionel-test" };
      if (reg) reg.showNotification("ההתראות פעילות", opts);
      else new Notification("ההתראות פעילות", opts);
    }
  };

  const disable = () => {
    localStorage.setItem(PREF_KEY, "off");
    setOn(false);
  };

  const ring = rings.find((r) => data.tasks.some((t) => t.id === r.taskId && !t.done_at));
  const dismiss = (key: string) => setRings((r) => r.filter((x) => x.key !== key));
  const active = on && perm === "granted";

  return (
    <>
      {ring && <RingCard key={ring.key} ring={ring} onDone={() => dismiss(ring.key)} more={rings.length - 1} />}
      {perm !== "unsupported" && (
        <button
          onClick={active ? disable : enable}
          className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-[12.5px] transition-colors ${active ? "text-fg-muted hover:bg-surface-2" : "bg-(--la)/10 font-semibold text-(--la) hover:bg-(--la)/15"}`}
          title={perm === "denied" ? "ההתראות חסומות בדפדפן. פותחים את המנעול ליד הכתובת ומאשרים התראות" : undefined}
        >
          <IBell width={15} height={15} />
          <span className="flex-1">
            {perm === "denied" ? "ההתראות חסומות בדפדפן" : active ? "התראות פעילות (לחיצה לכיבוי)" : "הפעלת התראות"}
          </span>
        </button>
      )}
    </>
  );
}

/** הכרטיס שקופץ כשמגיעה תזכורת: בוצע, או תזכיר לי שוב (בערב, מחר, ראשון בצהריים, בעוד שבוע, תאריך ושעה) */
function RingCard({ ring, onDone, more }: { ring: Ring; onDone: () => void; more: number }) {
  const { data, completeTask, wontTask, updateTask, toast } = useStore();
  const [custom, setCustom] = useState(false);
  const [nextStep, setNextStep] = useState(false);
  const task = data.tasks.find((t) => t.id === ring.taskId);
  if (!task) return null;
  if (nextStep) return <FollowUpDialog task={task} onClose={onDone} />;
  const snooze = (until: string) => {
    updateTask(task.id, { snoozed_until: until });
    toast(`אזכיר שוב ${dateTimeLabel(until)}`);
    onDone();
  };
  const OPTB = "rounded-xl border border-line bg-surface px-3 py-2 text-[13.5px] font-semibold hover:border-(--la) hover:text-(--la)";
  const label = ring.why === AGAIN || ring.why === "תזכורת" ? ring.why : `תזכורת · ${ring.why}`;
  return (
    <div className="fixed inset-x-0 top-20 z-50 flex justify-center px-3">
      <div className="anim-pop max-h-[calc(100dvh-6rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-(--la)/30 bg-surface-solid p-4 shadow-2xl">
        <div className="mb-3 flex items-start gap-3">
          <span className="text-2xl">⏰</span>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-(--la)">
              {label}
              {more > 0 ? ` · ועוד ${more}` : ""}
            </div>
            <div className="text-[17px] font-bold leading-snug">{task.title}</div>
          </div>
          <button className="btn-ghost px-1.5 text-fg-faint" aria-label="סגירה" onClick={onDone}>
            ✕
          </button>
        </div>
        <div className="mb-3 flex gap-2">
          <button
            className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-[15px] font-bold text-white hover:bg-emerald-700"
            onClick={(e) => (completeTask(task, { x: e.clientX, y: e.clientY }), onDone())}
          >
            בוצע ✓
          </button>
          <button className="rounded-xl border border-emerald-600 px-3 text-[13.5px] font-bold text-emerald-700 hover:bg-emerald-50" onClick={() => setNextStep(true)}>
            בוצע + המשך
          </button>
          <button className="rounded-xl border border-line px-3 text-[13.5px] font-bold text-fg-muted hover:bg-surface-2" onClick={() => (void wontTask(task), onDone())}>
            {wontLabel(task)}
          </button>
        </div>
        <div className="mb-1.5 text-[12.5px] font-semibold text-fg-muted">תזכיר לי שוב</div>
        <div className="flex flex-wrap gap-1.5">
          {snoozeOptions().map((o) => (
            <button key={o.label} className={OPTB} title={dateTimeLabel(o.until)} onClick={() => snooze(o.until)}>
              {o.label}
            </button>
          ))}
          <button className={`${OPTB} ${custom ? "!border-(--la) !text-(--la)" : ""}`} onClick={() => setCustom((v) => !v)}>
            בתאריך...
          </button>
        </div>
        {custom && <SnoozePicker onPick={snooze} onCancel={() => setCustom(false)} />}
      </div>
    </div>
  );
}
