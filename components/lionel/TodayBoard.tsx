"use client";

import type { LionelDone, LionelSpace, LionelSync } from "@/lib/lionel/types";
import { todayStr } from "@/lib/lionel/format";
import { filterView } from "@/lib/lionel/views";
import { useStore } from "./store";

/** היום המקומי של סימון (YYYY-MM-DD) */
export const localDay = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");

/** כמה בוצע היום וכמה נשאר, לכל סביבה */
export function todayProgress(data: LionelSync, space: LionelSpace) {
  const ids = new Set(data.lists.filter((l) => l.space === space && !l.archived).map((l) => l.id));
  const t = todayStr();
  const tasks = data.tasks.filter((x) => ids.has(x.list_id));
  const left = filterView(tasks, "today").length;
  const done = (data.done ?? []).filter((d: LionelDone) => {
    if (d.wont || localDay(d.done_at) !== t) return false;
    const task = data.tasks.find((x) => x.id === d.task_id);
    return task && ids.has(task.list_id);
  }).length;
  return { done, left, total: done + left };
}

/** מיקרוקופי לפי ההתקדמות */
export function progressLine(done: number, left: number): string {
  const total = done + left;
  if (total === 0) return "אין משימות להיום. יום חופשי? 🌴";
  if (left === 0) return "סיימת הכול להיום! 🎉 זמן לחגוג";
  if (done === 0) return "יאללה, מתחילים. הראשונה הכי קשה 💪";
  if (left === 1) return "עוד אחת וסיימת! 🏁";
  if (done / total >= 0.5) return "יאללה תותח, עוד רגע מסתיים 🔥";
  return "יופי, זה מתגלגל 🚀";
}

function Ring({ value, size = 54 }: { value: number; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="-rotate-90 shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth="6" className="text-(--la)/15" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value)}
        className="text-(--la) transition-[stroke-dashoffset] duration-700"
      />
    </svg>
  );
}

/** הדשבורד של היום, לסביבה הפעילה בלבד: כמה בוצע, כמה נשאר, ומשפט עידוד */
export function TodayBoard() {
  const { data, space } = useStore();
  const { done, left, total } = todayProgress(data, space);
  return (
    <div className="card mb-5 flex items-center gap-4 bg-(--lt) p-4 transition-colors duration-500">
      <div className="relative">
        <Ring value={total ? done / total : 0} size={64} />
        <span className="absolute inset-0 grid place-items-center text-[14px] font-extrabold">{total ? Math.round((done / total) * 100) : 0}%</span>
      </div>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-baseline gap-2">
          <span className="text-[24px] font-extrabold tabular-nums">
            {done}
            <span className="text-[16px] font-semibold text-fg-faint">/{total}</span>
          </span>
          <span className="text-[13px] text-fg-muted">{left ? `בוצעו היום · נשארו ${left}` : total ? "הכול בוצע ✔" : "אין משימות להיום"}</span>
        </div>
        <div className="mt-1 text-[14px] font-semibold text-(--la)">{progressLine(done, left)}</div>
      </div>
    </div>
  );
}
