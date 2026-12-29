"use client";

import { listName } from "@/lib/lionel/emoji";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LionelDone, LionelList, LionelNotification, LionelPerson, LionelSpace, LionelSync, LionelTask } from "@/lib/lionel/types";
import { dayLabel, todayStr } from "@/lib/lionel/format";
import { backFromSnooze, dateDropsSnooze, filterView } from "@/lib/lionel/views";
import { dateInTz } from "@/lib/lionel/dates";
import { cheer, confetti } from "./celebrate";
import { floatReward } from "./gameArt";
import type { Reward } from "@/lib/lionel/game";

type Toast = { id: number; text: string; undo?: () => void };

type Store = {
  data: LionelSync;
  /** הסביבה הפעילה: עבודה או פרטי */
  space: LionelSpace;
  setSpace: (s: LionelSpace) => void;
  /** הרשימות של הסביבה הפעילה, בלי מה שבארכיון */
  lists: LionelList[];
  /** המשימות ברשימות האלה */
  tasks: LionelTask[];
  refresh: (force?: boolean) => Promise<void>;
  addTask: (t: Partial<LionelTask> & { list_id: string; title: string; log_from?: string }) => Promise<LionelTask | undefined>;
  updateTask: (id: string, patch: Partial<LionelTask>) => Promise<void>;
  /** סימון כבוצע, עם קונפטי מהנקודה שסימנו (origin) */
  completeTask: (t: LionelTask, origin?: { x: number; y: number }) => Promise<void>;
  /** "לא יקרה": נסגרת בלי להיספר כבוצעה. חוזרת תחזור במופע הבא */
  wontTask: (t: LionelTask) => Promise<void>;
  /** ביטול סימון מתוך רשימת "בוצעו" */
  undoDone: (d: LionelDone) => Promise<void>;
  /** העברת משימה לרשימה אחרת (גם בסביבה השנייה), עם כל מה שיש בה */
  moveTask: (t: LionelTask, listId: string) => Promise<void>;
  uncompleteTask: (t: LionelTask) => Promise<void>;
  deleteTask: (t: LionelTask) => Promise<void>;
  op: <T = { ok: true }>(op: string, args?: Record<string, unknown>) => Promise<T | undefined>;
  addList: (name: string, kind: LionelList["kind"]) => Promise<string | undefined>;
  /** פעולה על רשימה, עם רענון מלא אחריה (שינוי שם, ארכוב, מיזוג...) */
  listOp: (op: string, args: Record<string, unknown>, done?: string, undo?: { op: string; args: Record<string, unknown> }) => Promise<boolean>;
  /** סדר חדש לרשימות של הסביבה (אחרי גרירה) */
  reorderLists: (ids: string[]) => Promise<void>;
  duplicateTask: (t: LionelTask) => Promise<void>;
  archiveTask: (t: LionelTask, archived?: boolean) => Promise<void>;
  mergeTasks: (ids: string[]) => Promise<void>;
  /** העברה למישהו בארגון: נשארת אצלי עד שהוא מאשר */
  handoffTask: (t: LionelTask, to: LionelPerson, message?: string) => Promise<void>;
  cancelHandoff: (handoffId: string) => Promise<void>;
  respondHandoff: (n: LionelNotification, accept: boolean, reply?: string) => Promise<void>;
  markRead: (ids?: string[]) => Promise<void>;
  toast: (text: string, undo?: () => void) => void;
  /** הדלקה וכיבוי של מצב גיימינג */
  setGame: (on: boolean) => Promise<void>;
  toasts: Toast[];
  dismissToast: (id: number) => void;
};

const Ctx = createContext<Store | null>(null);

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("no store");
  return s;
}

export async function lionelPost<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/lionel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "שגיאה");
  return data as T;
}

/**
 * המצב של ליונל. הנתונים הראשונים מגיעים מהשרת עם הדף (בלי מסך טעינה),
 * כל שינוי מופיע מיד על המסך ואז נשלח, וכל 20 שניות נבדקת גרסה זעירה:
 * רק אם משהו השתנה (למשל עמית סימן משהו ברשימה משותפת) נמשך המצב המלא.
 */
export const SPACE_COOKIE = "lionel_space";

export function saveSpace(s: LionelSpace) {
  document.cookie = `${SPACE_COOKIE}=${s}; path=/; max-age=31536000; samesite=lax`;
}

export function StoreProvider({ initial, initialSpace, children }: { initial: LionelSync; initialSpace: LionelSpace; children: ReactNode }) {
  const [data, setData] = useState<LionelSync>(initial);
  const [space, setSpaceState] = useState<LionelSpace>(initialSpace);
  const setSpace = useCallback((s: LionelSpace) => {
    setSpaceState(s);
    saveSpace(s);
  }, []);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pending = useRef(0);
  const version = useRef(initial.v);

  const toast = useCallback((text: string, undo?: () => void) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, undo }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const refresh = useCallback(async (force = false) => {
    try {
      const res = await fetch(force ? "/api/lionel" : `/api/lionel?v=${encodeURIComponent(version.current)}`, { cache: "no-store" });
      if (!res.ok) return;
      const d = (await res.json()) as LionelSync | { same: true };
      if ("same" in d) return;
      version.current = d.v;
      if (pending.current === 0) setData(d);
    } catch {
      // בלי רשת: מנסים שוב בפעם הבאה
    }
  }, []);

  useEffect(() => {
    const iv = setInterval(() => document.visibilityState === "visible" && refresh(), 20000);
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  const mutate = useCallback(
    async <T,>(local: (d: LionelSync) => LionelSync, remote: () => Promise<T>): Promise<T | undefined> => {
      pending.current++;
      setData(local);
      try {
        return await remote();
      } catch (e) {
        toast(e instanceof Error ? e.message : "שגיאה");
        return undefined;
      } finally {
        pending.current--;
        if (pending.current === 0) refresh(true);
      }
    },
    [refresh, toast],
  );

  const store: Store = useMemo(() => {
    const setTask = (id: string, patch: Partial<LionelTask>) => (d: LionelSync) => ({
      ...d,
      tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
    const lists = data.lists.filter((l) => l.space === space && !l.archived);
    const ids = new Set(lists.map((l) => l.id));
    const tasks = data.tasks.filter((t) => ids.has(t.list_id));
    const s: Store = {
      data,
      space,
      setSpace,
      lists,
      tasks,
      refresh,
      toasts,
      toast,
      dismissToast,
      op: (op, args = {}) => mutate((d) => d, () => lionelPost({ op, ...args })),
      setGame: async (on) => {
        await mutate(
          (d) => ({ ...d, game: d.game ? { ...d.game, enabled: on } : { enabled: on, xp: 0, diamonds: 0, gems: 0, streak: 0, today: 0, daily: [], weekly: [], justDone: [] } }),
          () => lionelPost({ op: "setGameMode", enabled: on }),
        );
      },
      addTask: async (t) => {
        const temp: LionelTask = {
          id: `tmp-${Date.now()}`,
          notes: null,
          last_log: null,
          due_date: null,
          due_time: null,
          priority: 0,
          recur: null,
          snoozed_until: null,
          waiting_on: null,
          waiting_since: null,
          follow_up_date: null,
          follow_up: false,
          assignee_email: null,
          done_at: null,
          wont: false,
          archived_at: null,
          parent_id: null,
          sort: Date.now(),
          via: "manual",
          handlers: null,
          continues_id: null,
          handler_email: null,
          source_url: null,
          source_id: null,
          source_email: null,
          created_by: data.me.email,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...t,
        };
        const task = {
          list_id: temp.list_id,
          title: temp.title,
          notes: temp.notes,
          due_date: temp.due_date,
          due_time: temp.due_time,
          priority: temp.priority,
          recur: temp.recur,
          waiting_on: temp.waiting_on,
          follow_up_date: temp.follow_up_date,
          follow_up: temp.follow_up,
          assignee_email: temp.assignee_email,
          parent_id: temp.parent_id,
          // בביטול מחיקה: חוזרים גם המטפל והמקור
          ...(temp.handlers && temp.handler_email === data.me.email ? { handlers: temp.handlers } : {}),
          continues_id: temp.continues_id,
          ...(t.log_from ? { log_from: t.log_from } : {}),
          source_url: temp.source_url,
          source_id: temp.source_id,
        };
        return mutate((d) => ({ ...d, tasks: [...d.tasks, temp] }), () => lionelPost<LionelTask>({ op: "createTask", task }));
      },
      updateTask: async (id, change) => {
        const cur = data.tasks.find((x) => x.id === id);
        const patch = cur && dateDropsSnooze(cur, change) ? { ...change, snoozed_until: null } : change;
        await mutate(setTask(id, patch), () => lionelPost({ op: "updateTask", id, patch }));
      },
      completeTask: async (t, origin) => {
        // משימה חוזרת שכבר סומנה היום ועברה למופע הבא: לא מקפיצים אותה עוד מופע (גם השרת לא)
        const today = todayStr();
        if (t.recur && t.due_date && t.due_date > today && (data.done ?? []).some((d) => d.task_id === t.id && !d.wont && dateInTz(new Date(d.done_at)) === today)) {
          toast(`כבר סומנה היום. הפעם הבאה: ${dayLabel(t.due_date)}`);
          return;
        }
        // חוזרת שעברה כבר למופע עתידי וחזרה להיום מנודניק: "בוצע" סוגר את הנודניק ולא מדלג על המופע הבא (גם בשרת)
        if (t.recur && t.due_date && t.due_date > today && backFromSnooze(t)) {
          confetti(origin, false);
          await s.updateTask(t.id, { snoozed_until: null });
          toast(`סגרתי את הנודניק. הפעם הבאה: ${dayLabel(t.due_date)}`);
          return;
        }
        // האם זו האחרונה של היום בסביבה שלה? אז חוגגים בגדול
        const spaceOf = data.lists.find((l) => l.id === t.list_id)?.space ?? space;
        const ids = new Set(data.lists.filter((l) => l.space === spaceOf && !l.archived).map((l) => l.id));
        const left = filterView(
          data.tasks.filter((x) => ids.has(x.list_id) && x.id !== t.id),
          "today",
        ).length;
        const wasToday = filterView([t], "today").length > 0;
        const last = wasToday && left === 0;
        confetti(origin, last);
        const entry: LionelDone = { id: `tmp-${Date.now()}`, task_id: t.id, done_at: new Date().toISOString() };
        const addDone = (d: LionelSync) => ({ ...d, done: [entry, ...(d.done ?? [])] });
        const msg = last ? "סיימת את כל המשימות של היום! 🎉" : cheer();
        type Res = { task: LionelTask; previous: LionelTask; log_id?: string; reward?: Reward | null };
        // במצב גיימינג: הפרס שהשרת נתן עף מהנקודה שסימנו
        const showReward = (res?: Res) => res?.reward && data.game?.enabled && floatReward(origin, res.reward);
        if (t.recur) {
          const res = await mutate(addDone, () => lionelPost<Res>({ op: "completeTask", id: t.id, today: todayStr() }));
          showReward(res);
          if (res)
            toast(res.task.due_date ? `${msg} הפעם הבאה: ${dayLabel(res.task.due_date)}` : msg, () =>
              // ביטול דרך היומן: מחזיר את התאריך, ומוריד גם את הפרס
              res.log_id
                ? s.undoDone({ id: res.log_id, task_id: t.id, done_at: new Date().toISOString() })
                : s.updateTask(t.id, { due_date: res.previous.due_date, follow_up_date: res.previous.follow_up_date, snoozed_until: res.previous.snoozed_until }),
            );
          return;
        }
        const now = new Date().toISOString();
        const res = await mutate(
          // אבא שנסגר סוגר גם את תתי המשימות הפתוחות
          (d) => addDone({ ...d, tasks: d.tasks.map((x) => (x.id === t.id || (x.parent_id === t.id && !x.done_at) ? { ...x, done_at: now } : x)) }),
          () => lionelPost<Res>({ op: "completeTask", id: t.id, today: todayStr() }),
        );
        showReward(res);
        toast(msg, () => s.uncompleteTask(t));
      },
      wontTask: async (t) => {
        const today = todayStr();
        const future = !!t.recur && !!t.due_date && t.due_date > today;
        if (future && backFromSnooze(t)) {
          await s.updateTask(t.id, { snoozed_until: null });
          toast(`ירדה מהיום. הפעם הבאה: ${dayLabel(t.due_date!)}`);
          return;
        }
        if (future && (data.done ?? []).some((d) => d.task_id === t.id && dateInTz(new Date(d.done_at)) === today)) {
          toast(`כבר סומנה היום. הפעם הבאה: ${dayLabel(t.due_date!)}`);
          return;
        }
        const now = new Date().toISOString();
        const entry: LionelDone = { id: `tmp-${Date.now()}`, task_id: t.id, done_at: now, wont: true };
        const res = await mutate(
          (d) => ({
            ...d,
            done: [entry, ...(d.done ?? [])],
            tasks: t.recur ? d.tasks : d.tasks.map((x) => (x.id === t.id || (x.parent_id === t.id && !x.done_at) ? { ...x, done_at: now, wont: true } : x)),
          }),
          () => lionelPost<{ task: LionelTask; log_id?: string }>({ op: "wontTask", id: t.id, today }),
        );
        if (!res) return;
        const undo = () => (res.log_id ? s.undoDone({ id: res.log_id, task_id: t.id, done_at: now, wont: true }) : s.uncompleteTask(t));
        toast(t.recur && res.task.due_date ? `סומן שלא יקרה. הפעם הבאה: ${dayLabel(res.task.due_date)}` : "סומן שלא יקרה", () => void undo());
      },
      uncompleteTask: async (t) => {
        const dropLast = (d: LionelSync) => {
          const i = (d.done ?? []).findIndex((x) => x.task_id === t.id);
          return i < 0 ? d : { ...d, done: d.done.filter((_, j) => j !== i) };
        };
        await mutate((d) => dropLast(setTask(t.id, { done_at: null, wont: false })(d)), () => lionelPost({ op: "uncompleteTask", id: t.id }));
      },
      undoDone: async (entry) => {
        const t = data.tasks.find((x) => x.id === entry.task_id);
        // סימון ישן בלי רישום ביומן, או שעוד לא נשמר: ביטול רגיל
        if (!t) return;
        if (entry.id.startsWith("tmp-") || entry.id.startsWith("task:")) {
          if (!t.recur) await s.uncompleteTask(t);
          return;
        }
        await mutate(
          (d) => ({
            ...d,
            done: d.done.filter((x) => x.id !== entry.id),
            tasks: t.recur ? d.tasks : d.tasks.map((x) => (x.id === t.id ? { ...x, done_at: null, wont: false } : x)),
          }),
          () => lionelPost({ op: "undoDone", id: entry.id }),
        );
        toast(`"${t.title}" חזרה לרשימה`);
      },
      moveTask: async (t, listId) => {
        if (listId === t.list_id) return;
        const from = data.lists.find((l) => l.id === t.list_id);
        const to = data.lists.find((l) => l.id === listId);
        await mutate(setTask(t.id, { list_id: listId }), () => lionelPost({ op: "updateTask", id: t.id, patch: { list_id: listId } }));
        const other = to && from && to.space !== from.space ? ` · ${to.space === "private" ? "פרטי" : "עבודה"}` : "";
        toast(`הועבר ל${to ? listName(to) : "רשימה"}${other}`, () => void s.moveTask({ ...t, list_id: listId }, t.list_id));
      },
      deleteTask: async (t) => {
        const subs = data.tasks.filter((x) => x.parent_id === t.id);
        await mutate(
          (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== t.id && x.parent_id !== t.id) }),
          () => lionelPost({ op: "deleteTask", id: t.id }),
        );
        toast("המשימה נמחקה", async () => {
          const back = await s.addTask({ ...t, log_from: t.id });
          if (back) for (const x of subs) await s.addTask({ ...x, parent_id: back.id, log_from: x.id });
        });
      },
      addList: async (name, kind) => (await mutate((d) => d, () => lionelPost<{ id: string }>({ op: "createList", name, kind, space })))?.id,
      listOp: async (op, args, done, undo) => {
        const res = await mutate((d) => d, () => lionelPost({ op, ...args }));
        if (res && done) toast(done, undo ? () => void s.listOp(undo.op, undo.args) : undefined);
        return !!res;
      },
      reorderLists: async (ids) => {
        await mutate(
          (d) => {
            // הרשימות של הסביבה מתחלפות במקומות שלהן, וכל השאר נשאר במקום
            const set = new Set(ids);
            const byId = new Map(d.lists.map((l) => [l.id, l]));
            let k = 0;
            return { ...d, lists: d.lists.map((l) => (set.has(l.id) ? byId.get(ids[k++]) ?? l : l)) };
          },
          () => lionelPost({ op: "reorderLists", ids }),
        );
      },
      duplicateTask: async (t) => {
        const res = await mutate((d) => d, () => lionelPost<LionelTask>({ op: "duplicateTask", id: t.id }));
        if (res) toast("המשימה שוכפלה", () => void s.deleteTask(res));
      },
      archiveTask: async (t, archived = true) => {
        await mutate(setTask(t.id, { archived_at: archived ? new Date().toISOString() : null }), () =>
          lionelPost({ op: "archiveTask", id: t.id, archived }),
        );
        if (archived) toast("הועבר לארכיון", () => void s.archiveTask(t, false));
      },
      mergeTasks: async (ids) => {
        const res = await mutate(
          (d) => ({ ...d, tasks: d.tasks.filter((x) => !ids.slice(1).includes(x.id)) }),
          () => lionelPost<LionelTask>({ op: "mergeTasks", ids }),
        );
        if (res) toast(`${ids.length} משימות מוזגו לאחת`);
      },
      handoffTask: async (t, to, message) => {
        const name = to.name ?? to.email;
        const res = await mutate(
          (d) => ({
            ...d,
            inbox: {
              ...d.inbox,
              outgoing: [...d.inbox.outgoing.filter((o) => o.task_id !== t.id), { id: `tmp-${Date.now()}`, task_id: t.id, to }],
            },
          }),
          () => lionelPost<{ id: string }>({ op: "handoffTask", id: t.id, to: to.email, message: message ?? "" }),
        );
        if (res) toast(`נשלח ל${name}. המשימה נשארת אצלך עד שיאשר/תאשר`, () => void s.cancelHandoff(res.id));
      },
      cancelHandoff: async (handoffId) => {
        const res = await mutate(
          (d) => ({ ...d, inbox: { ...d.inbox, outgoing: d.inbox.outgoing.filter((o) => o.id !== handoffId) } }),
          () => lionelPost({ op: "cancelHandoff", id: handoffId }),
        );
        if (res) toast("ההעברה בוטלה");
      },
      respondHandoff: async (n, accept, reply) => {
        const res = await mutate(
          (d) => ({
            ...d,
            inbox: {
              ...d.inbox,
              notifications: d.inbox.notifications.map((x) =>
                x.id === n.id ? { ...x, read: true, status: accept ? "accepted" : "declined" } : x,
              ),
            },
          }),
          () => lionelPost({ op: "respondHandoff", id: n.handoff_id, accept, reply: reply ?? "" }),
        );
        if (res) {
          if (accept) confetti(undefined, false);
          toast(accept ? `"${n.title}" עברה אליך, לרשימה "המשימות שלי"` : `החזרת את "${n.title}" ל${n.actor?.name ?? "השולח/ת"}`);
        }
      },
      markRead: async (ids) => {
        await mutate(
          (d) => ({
            ...d,
            inbox: {
              ...d.inbox,
              notifications: d.inbox.notifications.map((x) =>
                (ids ? ids.includes(x.id) : !(x.kind === "handoff_request" && x.status === "pending")) ? { ...x, read: true } : x,
              ),
            },
          }),
          () => lionelPost({ op: "markRead", ...(ids ? { ids } : {}) }),
        );
      },
    };
    return s;
  }, [data, space, setSpace, toasts, mutate, refresh, toast, dismissToast]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
