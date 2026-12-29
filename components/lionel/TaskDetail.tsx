"use client";

import { useEffect, useState } from "react";
import type { Recur, LionelTask } from "@/lib/lionel/types";
import { addDays } from "@/lib/lionel/dates";
import { useStore } from "./store";
import { dateTimeLabel, dayLabel, todayStr } from "@/lib/lionel/format";
import { IX, ITrash, IBell, IEye, ICopy, IArchive, IRestore } from "./icons";
import { isSnoozed, wontLabel } from "@/lib/lionel/views";
import { OPT, OPT_ON } from "./ui";
import { FollowUpDialog } from "./FollowUpDialog";
import { EnteredBy, HandlersPicker, TaskSource } from "./TaskSource";
import { TaskLog } from "./TaskLog";
import { SnoozePicker } from "./SnoozePicker";
import { parseQuickAdd } from "@/lib/lionel/quickadd";
import { listName } from "@/lib/lionel/emoji";

const DAY_SHORT = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];


export function TaskDetail({ taskId, onClose, onOpen }: { taskId: string; onClose: () => void; onOpen?: (id: string) => void }) {
  const { data, updateTask, deleteTask, completeTask, wontTask, uncompleteTask, duplicateTask, archiveTask } = useStore();
  const task = data?.tasks.find((t) => t.id === taskId);
  const [title, setTitle] = useState(task?.title ?? "");
  const [snoozeEdit, setSnoozeEdit] = useState(false);
  const [followOpen, setFollowOpen] = useState(false);
  const [nextStep, setNextStep] = useState(false);

  useEffect(() => {
    setTitle(task?.title ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!data || !task) return null;
  const list = data.lists.find((l) => l.id === task.list_id);
  const set = (patch: Partial<LionelTask>) => updateTask(task.id, patch);
  const t = todayStr();
  const isShopping = list?.kind === "shopping";

  const setRecur = (r: Recur | null) => set({ recur: r, ...(r && !task.due_date ? { due_date: t } : {}) });

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/20">
      <aside
        onClick={(e) => e.stopPropagation()}
        className="anim-pop mt-auto flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface-solid shadow-2xl md:mt-0 md:h-full md:max-h-none md:w-[420px] md:rounded-none"
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <button
            className={task.wont ? "btn-ghost text-fg-muted" : task.done_at ? "btn-ghost text-emerald-600" : "btn-ghost"}
            title={task.done_at ? "לחיצה מחזירה את המשימה" : undefined}
            onClick={() => (task.done_at ? uncompleteTask(task) : completeTask(task))}
          >
            {task.wont ? "לא קרתה ✕" : task.done_at ? "בוצע ✓" : "סימון כבוצע"}
          </button>
          {!task.done_at && (
            <button className="btn-ghost text-[13px] text-emerald-700" onClick={() => setNextStep(true)} title="מסמנים כבוצע ופותחים מיד את הצעד הבא">
              + המשך
            </button>
          )}
          {!task.done_at && !isShopping && (
            <button className="btn-ghost text-[13px] text-fg-muted" onClick={() => (void wontTask(task), onClose())} title="נסגרת בלי להיספר כבוצעה. משימה חוזרת תחזור בפעם הבאה">
              {wontLabel(task)}
            </button>
          )}
          <div className="flex-1" />
          <button className="btn-ghost" aria-label="שכפול" title="שכפול" onClick={() => (duplicateTask(task), onClose())}>
            <ICopy />
          </button>
          <button
            className="btn-ghost"
            aria-label={task.archived_at ? "החזרה מהארכיון" : "ארכוב"}
            title={task.archived_at ? "החזרה מהארכיון" : "ארכוב"}
            onClick={() => (archiveTask(task, !task.archived_at), onClose())}
          >
            {task.archived_at ? <IRestore /> : <IArchive />}
          </button>
          <button className="btn-ghost text-coral" aria-label="מחיקה" title="מחיקה" onClick={() => (deleteTask(task), onClose())}>
            <ITrash />
          </button>
          <button className="btn-ghost" aria-label="סגירה" onClick={onClose}>
            <IX />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-8">
          <textarea
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== task.title && set({ title: title.trim() })}
            rows={2}
            className="w-full resize-none text-lg font-semibold outline-none"
            placeholder="כותרת"
          />

          <EnteredBy task={task} />
          {!isShopping && <TaskLog key={`log-${task.id}`} task={task} onOpen={onOpen} />}
          {!isShopping && <Subtasks task={task} onOpen={onOpen} />}

          <div>
            <label className="label">רשימה</label>
            <select className="field" value={task.list_id} onChange={(e) => set({ list_id: e.target.value })}>
              {data.lists
                .filter((l) => l.space === list?.space && (!l.archived || l.id === task.list_id))
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {listName(l)}
                  </option>
                ))}
            </select>
          </div>

          {!isShopping && (
            <>
              <div>
                <label className="label">תאריך יעד</label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {[
                    ["היום", t],
                    ["מחר", addDays(t, 1)],
                    ["בעוד שבוע", addDays(t, 7)],
                  ].map(([l, d]) => (
                    <button key={l} className={`${OPT} ${task.due_date === d ? OPT_ON : ""}`} onClick={() => set({ due_date: d })}>
                      {l}
                    </button>
                  ))}
                  {task.due_date && (
                    <button className={`${OPT} text-fg-muted`} onClick={() => set({ due_date: null, due_time: null, recur: null })}>
                      בלי תאריך
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <input type="date" className="field" value={task.due_date ?? ""} onChange={(e) => set({ due_date: e.target.value || null })} />
                  <input
                    type="time"
                    className="field w-32"
                    value={task.due_time ?? ""}
                    onChange={(e) => set({ due_time: e.target.value || null, ...(!task.due_date && e.target.value ? { due_date: t } : {}) })}
                  />
                </div>
              </div>

              <div>
                <label className="label">חוזרת</label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      [null, "לא"],
                      ["daily", "כל יום"],
                      ["weekly", "כל שבוע"],
                      ["monthly", "כל חודש"],
                      ["yearly", "כל שנה"],
                    ] as const
                  ).map(([f, l]) => (
                    <button
                      key={l}
                      className={`${OPT} ${(task.recur?.freq ?? null) === f ? OPT_ON : ""}`}
                      onClick={() => setRecur(f ? { freq: f, interval: 1, ...(task.recur?.missed ? { missed: task.recur.missed } : {}), ...(f === "weekly" && task.due_date ? { days: [new Date(task.due_date + "T00:00:00Z").getUTCDay()] } : {}) } : null)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                {task.recur && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-fg-muted">כל</span>
                    <input
                      type="number"
                      min={1}
                      className="field w-16 py-1"
                      value={task.recur.interval}
                      onChange={(e) => setRecur({ ...task.recur!, interval: Math.max(1, Number(e.target.value) || 1) })}
                    />
                    <span className="text-fg-muted">
                      {{ daily: "ימים", weekly: "שבועות", monthly: "חודשים", yearly: "שנים" }[task.recur.freq]}
                    </span>
                    <span className="text-fg-muted">בשעה</span>
                    <input
                      type="time"
                      className="field w-28 py-1"
                      value={task.due_time ?? ""}
                      onChange={(e) => set({ due_time: e.target.value || null })}
                      title="באיזו שעה התזכורת קופצת בכל פעם"
                    />
                    {task.recur.freq === "weekly" && (
                      <div className="flex gap-1">
                        {DAY_SHORT.map((d, i) => {
                          const on = task.recur!.days?.includes(i);
                          return (
                            <button
                              key={i}
                              className={`h-7 w-7 rounded-full text-xs font-medium ${on ? "bg-(--la) text-white" : "bg-surface-2 text-fg-muted"}`}
                              onClick={() => {
                                const days = new Set(task.recur!.days ?? []);
                                if (on) days.delete(i);
                                else days.add(i);
                                setRecur({ ...task.recur!, days: [...days].sort() });
                              }}
                            >
                              {d}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                {task.recur && (
                  <div className="mt-3">
                    <div className="mb-1.5 text-[12.5px] font-semibold text-fg-muted">יום שפספסתי</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ["stack", "משלימים אותו", "כל יום עומד בפני עצמו: מה שלא נעשה אתמול מחכה, ונעשה גם היום"],
                          ["skip", "מה שעבר עבר", "מופע שלא סומן נעלם, והמשימה קופצת ליום הבא שלה"],
                        ] as const
                      ).map(([m, l, hint]) => (
                        <button
                          key={m}
                          title={hint}
                          className={`${OPT} ${task.recur!.missed === m ? OPT_ON : ""}`}
                          onClick={() => setRecur({ ...task.recur!, missed: m })}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    <div className="mt-1 text-[12px] text-fg-faint">
                      {task.recur.missed === "stack"
                        ? "מה שלא נעשה אתמול מחכה ברשימה, וכל סימון מעביר ליום הבא שלו"
                        : task.recur.missed === "skip"
                          ? "יום שעבר בלי סימון נעלם, והמשימה מופיעה רק ביום הבא שלה"
                          : "עכשיו: יום שפוספס נשאר באיחור עד שמסמנים, וסימון קופץ ליום הבא"}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="label">עדיפות</label>
                <div className="flex gap-1.5">
                  {["רגיל", "חשוב", "דחוף"].map((l, i) => (
                    <button key={l} className={`${OPT} ${task.priority === i ? OPT_ON : ""}`} onClick={() => set({ priority: i })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              {isSnoozed(task) && (
                <div className="rounded-xl bg-orange/10 px-3 py-2.5 text-sm text-orange">
                  <div className="flex items-center gap-2">
                    <IBell width={16} height={16} />
                    <span className="flex-1 font-semibold">אזכיר שוב {dateTimeLabel(task.snoozed_until!)}</span>
                    <button className="text-xs font-semibold underline" onClick={() => setSnoozeEdit((v) => !v)}>
                      שינוי
                    </button>
                    <button className="text-xs font-semibold underline" onClick={() => set({ snoozed_until: null })}>
                      ביטול
                    </button>
                  </div>
                  {snoozeEdit && (
                    <div className="text-fg">
                      <SnoozePicker
                        initial={task.snoozed_until!}
                        onPick={(iso) => (set({ snoozed_until: iso }), setSnoozeEdit(false))}
                        onCancel={() => setSnoozeEdit(false)}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-line p-3">
                <button
                  className={`${OPT} ${task.follow_up ? OPT_ON : ""}`}
                  onClick={() =>
                    task.follow_up
                      ? (set({ follow_up: false, waiting_on: null, follow_up_date: null }), setFollowOpen(false))
                      : set({ follow_up: true })
                  }
                >
                  <IEye width={14} height={14} className="inline align-[-2px]" /> פולואו אפ
                </button>
                <div className="mt-1 text-[12px] text-fg-faint">
                  {task.follow_up ? "לא מופיעה בהיום ובבקרוב, רק בפולואו אפ וברשימה שלה" : "לעשות מתישהו, לא היום, ולעקוב שלא תתפספס"}
                </div>
                {(task.follow_up || task.waiting_on) && (
                <div className="mt-3 border-t border-line pt-3">
                <label className="label">מחכה לתשובה ממישהו?</label>
                {!task.waiting_on && !followOpen ? (
                  <button className={OPT} onClick={() => setFollowOpen(true)}>
                    + כן, אני מחכה לתשובה
                  </button>
                ) : (
                  <>
                    <input
                      className="field"
                      autoFocus={!task.waiting_on}
                      placeholder="ממי מחכים? שם או חברה"
                      defaultValue={task.waiting_on ?? ""}
                      key={`w-${task.id}-${task.waiting_on}`}
                      onBlur={(e) => {
                        const v = e.target.value.trim() || null;
                        if (!v) setFollowOpen(false);
                        if (v !== task.waiting_on) set({ waiting_on: v, ...(v && !task.follow_up_date ? { follow_up_date: addDays(t, 2) } : {}), ...(!v ? { follow_up_date: null } : {}) });
                      }}
                    />
                    {task.waiting_on && (
                      <div className="mt-3">
                        <div className="mb-1.5 text-[13px] text-fg-muted">אם אין תשובה, מתי להזכיר לך להציק ל{task.waiting_on}?</div>
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {[
                            ["מחר", addDays(t, 1)],
                            ["בעוד יומיים", addDays(t, 2)],
                            ["בעוד שבוע", addDays(t, 7)],
                          ].map(([l, d]) => (
                            <button key={l} className={`${OPT} ${task.follow_up_date === d ? OPT_ON : ""}`} onClick={() => set({ follow_up_date: d })}>
                              {l}
                            </button>
                          ))}
                        </div>
                        <label className="flex items-center gap-2 text-[13px] text-fg-muted">
                          או בתאריך:
                          <input type="date" className="field flex-1 py-1.5" value={task.follow_up_date ?? ""} onChange={(e) => set({ follow_up_date: e.target.value || null })} />
                        </label>
                        {task.follow_up_date && (
                          <div className="mt-2 text-[13px] font-semibold text-orchid">
                            ליונל יזכיר לך להציק ל{task.waiting_on} {dayLabel(task.follow_up_date)}
                          </div>
                        )}
                        <button className={`${OPT} mt-3`} onClick={() => (set({ waiting_on: null, follow_up_date: null }), setFollowOpen(false))}>
                          ✓ התשובה הגיעה
                        </button>
                      </div>
                    )}
                  </>
                )}
                </div>
                )}
              </div>
            </>
          )}

          {!isShopping && <HandlersPicker task={task} />}

          {list && list.members.length > 1 && (
            <div>
              <label className="label">אחראי</label>
              <select className="field" value={task.assignee_email ?? ""} onChange={(e) => set({ assignee_email: e.target.value || null })}>
                <option value="">לא משויך</option>
                {list.members.map((m) => (
                  <option key={m.email} value={m.email}>
                    {m.name ?? m.email}
                  </option>
                ))}
              </select>
            </div>
          )}

          <TaskSource key={`src-${task.id}`} task={task} />
          {isShopping && <TaskLog key={`log-${task.id}`} task={task} onOpen={onOpen} />}
        </div>
      </aside>
      {nextStep && <FollowUpDialog task={task} onClose={() => (setNextStep(false), onClose())} />}
    </div>
  );
}

/** תתי משימות: כל אחת עם תאריך ושעה משלה. בתת משימה מוצג במקום זה קישור לאבא */
function Subtasks({ task, onOpen }: { task: LionelTask; onOpen?: (id: string) => void }) {
  const { data, addTask, completeTask, uncompleteTask } = useStore();
  const [text, setText] = useState("");
  if (task.parent_id) {
    const parent = data.tasks.find((x) => x.id === task.parent_id);
    if (!parent) return null;
    return (
      <button className="-mt-3 text-[13px] font-semibold text-(--la) hover:underline" onClick={() => onOpen?.(parent.id)}>
        ↳ חלק מ: {parent.title}
      </button>
    );
  }
  const subs = data.tasks
    .filter((x) => x.parent_id === task.id && !x.archived_at)
    .sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.sort - b.sort);
  const p = text.trim() ? parseQuickAdd(text) : null;
  const add = async () => {
    if (!p?.title) return;
    setText("");
    await addTask({ list_id: task.list_id, parent_id: task.id, title: p.title, due_date: p.due_date, due_time: p.due_time, priority: p.priority });
  };
  const t = todayStr();
  return (
    <div>
      <label className="label">
        תתי משימות{subs.length ? ` (${subs.filter((x) => x.done_at && !x.wont).length}/${subs.filter((x) => !x.wont).length})` : ""}
      </label>
      {subs.length > 0 && (
        <div className="mb-2 overflow-hidden rounded-xl border border-line">
          {subs.map((x) => (
            <div key={x.id} className="flex items-center gap-2.5 border-b border-line px-2.5 py-2 last:border-b-0">
              <button
                aria-label={x.done_at ? "החזרה" : "סימון כבוצע"}
                onClick={(e) => (x.done_at ? uncompleteTask(x) : completeTask(x, { x: e.clientX, y: e.clientY }))}
                className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 text-[10px] text-white ${x.wont ? "border-fg-faint bg-fg-faint" : x.done_at ? "border-emerald-600 bg-emerald-600" : "border-fg-faint hover:border-(--la)"}`}
              >
                {x.done_at && (x.wont ? "✕" : "✓")}
              </button>
              <button
                className={`min-w-0 flex-1 truncate text-start text-[14px] ${x.done_at ? "text-fg-faint line-through" : ""}`}
                onClick={() => !x.id.startsWith("tmp-") && onOpen?.(x.id)}
              >
                {x.title}
              </button>
              {x.due_date && !x.done_at && (
                <span className={`chip shrink-0 ${x.due_date < t ? "bg-coral/10 text-coral" : x.due_date === t ? "bg-(--la)/10 text-(--la)" : "bg-surface-2 text-fg-muted"}`}>
                  {dayLabel(x.due_date)}
                  {x.due_time ? ` ${x.due_time}` : ""}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <input
        className="field"
        placeholder="+ תת משימה (למשל: לשלוח טיוטה מחר 10:00)"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && add()}
        onBlur={add}
      />
      {p && (p.due_date || p.due_time) && (
        <div className="mt-1 text-[12px] text-fg-muted">
          {p.title} · {p.due_date ? dayLabel(p.due_date) : ""} {p.due_time ?? ""}
        </div>
      )}
    </div>
  );
}
