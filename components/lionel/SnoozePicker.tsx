"use client";

import { useState } from "react";
import { addDays } from "@/lib/lionel/dates";
import { dateTimeLabel, localIso, sameTimeIn, todayStr } from "@/lib/lionel/format";
import { IChevron } from "./icons";

const DAY_SHORT = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];
const QUICK_TIMES = ["08:00", "10:00", "12:00", "14:00", "17:00", "19:00", "21:00"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** ISO לתאריך ושעה מקומיים */
function split(iso: string): { ymd: string; hhmm: string } {
  const d = new Date(iso);
  return { ymd: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, hhmm: `${p2(d.getHours())}:${p2(d.getMinutes())}` };
}

/**
 * בחירת תאריך ושעה לנודניק: לוח חודשי (ראשון מימין), שעות מוכנות ושדה שעה מדויק.
 * ברירת המחדל: מחר באותה שעה.
 */
export function SnoozePicker({ initial, onPick, onCancel, label = "אזכיר" }: { initial?: string; onPick: (iso: string) => void; onCancel?: () => void; label?: string }) {
  const start = split(initial && Date.parse(initial) > Date.now() ? initial : sameTimeIn(1));
  const [ymd, setYmd] = useState(start.ymd);
  const [hhmm, setHhmm] = useState(start.hhmm);
  const [month, setMonth] = useState(start.ymd.slice(0, 7)); // YYYY-MM
  const today = todayStr();

  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = Array(first.getDay()).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${month}-${p2(d)}`);
  const shift = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${p2(d.getMonth() + 1)}`);
  };
  const canBack = month > today.slice(0, 7);
  const title = first.toLocaleDateString("he-IL", { month: "long", year: "numeric" });

  const iso = hhmm ? localIso(ymd, hhmm) : "";
  const past = !iso || Date.parse(iso) <= Date.now();
  const pickDay = (d: string) => setYmd(d);
  const DAYQ: [string, string][] = [
    ["היום", today],
    ["מחר", addDays(today, 1)],
    ["בעוד שבוע", addDays(today, 7)],
  ];

  return (
    <div className="mt-2 rounded-xl border border-line bg-surface p-3" dir="rtl">
      <div className="mb-2 flex flex-wrap gap-1.5">
        {DAYQ.map(([l, d]) => (
          <button
            key={l}
            className={`rounded-lg border px-2.5 py-1 text-[13px] font-semibold ${ymd === d ? "border-(--la) bg-(--la) text-white" : "border-line hover:border-(--la)"}`}
            onClick={() => (pickDay(d), setMonth(d.slice(0, 7)))}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="mb-1 flex items-center justify-between">
        <button className="btn-ghost p-1 disabled:opacity-30" disabled={!canBack} onClick={() => shift(-1)} aria-label="החודש הקודם">
          <IChevron width={18} height={18} className="rotate-180" />
        </button>
        <span className="text-[14px] font-bold">{title}</span>
        <button className="btn-ghost p-1" onClick={() => shift(1)} aria-label="החודש הבא">
          <IChevron width={18} height={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {DAY_SHORT.map((d) => (
          <div key={d} className="py-1 text-[11.5px] font-semibold text-fg-faint">
            {d}
          </div>
        ))}
        {cells.map((d, i) =>
          d ? (
            <button
              key={d}
              disabled={d < today}
              onClick={() => pickDay(d)}
              className={`h-9 rounded-lg text-[14px] font-semibold disabled:text-fg-faint/50 ${
                d === ymd ? "bg-(--la) text-white" : d === today ? "ring-1 ring-(--la) text-(--la)" : "hover:bg-(--la)/10"
              }`}
            >
              {Number(d.slice(8))}
            </button>
          ) : (
            <div key={`e${i}`} />
          ),
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {QUICK_TIMES.map((t) => (
          <button
            key={t}
            className={`rounded-lg border px-2 py-1 text-[13px] font-semibold tabular-nums ${hhmm === t ? "border-(--la) bg-(--la) text-white" : "border-line hover:border-(--la)"}`}
            onClick={() => setHhmm(t)}
          >
            {t}
          </button>
        ))}
        <input type="time" className="field w-28 py-1 tabular-nums" value={hhmm} onChange={(e) => setHhmm(e.target.value)} aria-label="שעה מדויקת" />
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button className="btn btn-primary flex-1" disabled={past} onClick={() => onPick(iso)}>
          {past ? "בחרו זמן עתידי" : `${label} ${dateTimeLabel(iso)}`}
        </button>
        {onCancel && (
          <button className="btn" onClick={onCancel}>
            ביטול
          </button>
        )}
      </div>
    </div>
  );
}
