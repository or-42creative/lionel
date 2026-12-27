"use client";

import { useState } from "react";
import type { LionelPerson, LionelTask } from "@/lib/lionel/types";
import { addDays } from "@/lib/lionel/dates";
import { todayStr } from "@/lib/lionel/format";
import { parseQuickAdd } from "@/lib/lionel/quickadd";
import { useStore } from "./store";
import { IX } from "./icons";
import { OPT, OPT_ON } from "./ui";
import { PersonPicker } from "./HandoffDialog";

/**
 * "בוצע, וצור משימת המשך": מסמנים את המשימה כבוצעה ופותחים מיד את הצעד הבא,
 * באותה רשימה. אפשר לכתוב תאריך ושעה בתוך הטקסט ("מחר 10:00") או לבחור בכפתור.
 */
export function FollowUpDialog({ task, onClose }: { task: LionelTask; onClose: () => void }) {
  const { completeTask, addTask, handoffTask, toast } = useStore();
  const [assign, setAssign] = useState(false);
  const [to, setTo] = useState<LionelPerson | null>(null);
  const [message, setMessage] = useState("");
  const t = todayStr();
  const [text, setText] = useState("");
  const [due, setDue] = useState<string | null>(addDays(t, 1));
  const choices: [string, string | null][] = [
    ["היום", t],
    ["מחר", addDays(t, 1)],
    ["בעוד יומיים", addDays(t, 2)],
    ["בעוד שבוע", addDays(t, 7)],
    ["בלי תאריך", null],
  ];

  const finish = async (origin: { x: number; y: number }, withNext: boolean) => {
    const p = parseQuickAdd(text);
    onClose();
    if (!task.done_at) await completeTask(task, origin);
    if (!withNext || !p.title) return;
    const created = await addTask({
      list_id: task.list_id,
      title: p.title,
      due_date: p.due_date ?? due,
      due_time: p.due_time,
      priority: p.priority,
      notes: `המשך של: ${task.title}`,
    });
    if (created && assign && to) await handoffTask(created, to, message);
    else toast(`נוספה משימת המשך: ${p.title}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-3 sm:items-center">
      <div className="anim-pop w-full max-w-md rounded-2xl bg-surface p-4 shadow-2xl">
        <div className="mb-3 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-emerald-600">בוצע ✓</div>
            <div className="truncate text-[15px] font-bold">{task.title}</div>
          </div>
          <button className="btn-ghost px-1.5" aria-label="סגירה" onClick={onClose}>
            <IX />
          </button>
        </div>
        <label className="label">מה הצעד הבא?</label>
        <input
          autoFocus
          className="field"
          placeholder="למשל: לשלוח ללקוח את הגרסה המתוקנת"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && text.trim()) {
              const r = (e.target as HTMLElement).getBoundingClientRect();
              finish({ x: r.left + r.width / 2, y: r.top }, true);
            }
          }}
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {choices.map(([l, d]) => (
            <button key={l} className={`${OPT} ${due === d ? OPT_ON : ""}`} onClick={() => setDue(d)}>
              {l}
            </button>
          ))}
        </div>
        {assign ? (
          <div className="mt-3 rounded-xl border border-line p-2.5">
            <div className="mb-1.5 flex items-center text-[12.5px] font-semibold text-fg-muted">
              <span className="flex-1">להעביר את ההמשך ל...</span>
              <button className="hover:text-coral" onClick={() => (setAssign(false), setTo(null))}>
                בלי
              </button>
            </div>
            <PersonPicker value={to} onChange={setTo} />
            {to && <input className="field mt-2" placeholder="הודעה (לא חובה)" value={message} onChange={(e) => setMessage(e.target.value)} />}
            <p className="mt-1.5 text-[12px] text-fg-muted">ההמשך נשאר אצלך עד שיאשרו אותו.</p>
          </div>
        ) : (
          <button className="mt-3 text-[13px] font-semibold text-(--la) hover:underline" onClick={() => setAssign(true)}>
            + להעביר את ההמשך למישהו בארגון
          </button>
        )}
        <div className="mt-4 flex gap-2">
          <button
            className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-[14.5px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
            disabled={!text.trim() || (assign && !to)}
            onClick={(e) => finish({ x: e.clientX, y: e.clientY }, true)}
          >
            {assign && to ? `בוצע + העברה ל${to.name ?? to.email}` : "בוצע + יצירת ההמשך"}
          </button>
          <button className="btn btn-ghost px-3" onClick={(e) => finish({ x: e.clientX, y: e.clientY }, false)}>
            רק בוצע
          </button>
        </div>
      </div>
    </div>
  );
}
