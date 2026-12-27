"use client";

import { useEffect, useState } from "react";
import type { LionelTask } from "@/lib/lionel/types";
import { parseQuickAdd } from "@/lib/lionel/quickadd";
import { dayLabel, localIso, todayStr } from "@/lib/lionel/format";
import { addDays } from "@/lib/lionel/dates";
import { SnoozePicker } from "./SnoozePicker";
import { IPlus } from "./icons";
import { useStore } from "./store";

/** דוגמה אקראית לשורת ההוספה. נבחרת אחרי הטעינה (כדי שהשרת והדפדפן יציגו אותו דבר), ומתחלפת אחרי כל הוספה */
export function useExample(list: string[] | undefined) {
  const [i, setI] = useState(0);
  const n = list?.length ?? 0;
  useEffect(() => {
    if (n) setI(Math.floor(Math.random() * n));
  }, [n, list]);
  return { text: n ? list![i % n] : "", next: () => n > 1 && setI((x) => (x + 1 + Math.floor(Math.random() * (n - 1))) % n) };
}

const p2 = (n: number) => String(n).padStart(2, "0");
const QUICK_TIMES = ["08:00", "12:00", "17:00", "20:00"];
type Rec = "daily" | "weekly" | null;

/**
 * שורת הוספה. מבינה "מחר", "יום שלישי", "17:00", "12.1", "!" (חשוב) ו-"!!" (דחוף),
 * ובזמן ההקלדה מציעה הגדרות מהירות: מתי, באיזו שעה (זו גם התזכורת), עדיפות וחזרה
 */
export function QuickAdd({ listId, defaults, shopping }: { listId: string; defaults?: Partial<LionelTask>; shopping?: boolean }) {
  const { addTask, data, space } = useStore();
  const [text, setText] = useState("");
  // מה שנבחר בכפתורים גובר על מה שנכתב בטקסט. undefined = לא נבחר
  const [oDate, setODate] = useState<string | null | undefined>(undefined);
  const [oTime, setOTime] = useState<string | null | undefined>(undefined);
  const [oPri, setOPri] = useState<number | undefined>(undefined);
  const [rec, setRec] = useState<Rec>(null);
  const [picker, setPicker] = useState(false);
  const example = useExample(data.examples[space]);
  const p = shopping ? null : parseQuickAdd(text);
  const t = todayStr();

  let date = oDate !== undefined ? oDate : (p?.due_date ?? defaults?.due_date ?? null);
  const time = oTime !== undefined ? oTime : (p?.due_time ?? null);
  if (time && !date) date = t;
  if (rec && !date) date = t;
  const pri = oPri ?? p?.priority ?? 0;

  const reset = () => {
    setText("");
    setODate(undefined);
    setOTime(undefined);
    setOPri(undefined);
    setRec(null);
    setPicker(false);
  };

  const submit = async () => {
    if (!text.trim()) return;
    if (shopping) {
      // ברשימת קניות כל שורה היא פריט, ואפשר להדביק כמה שורות בבת אחת
      for (const line of text.split(/\n|,/).map((s) => s.trim()).filter(Boolean)) await addTask({ list_id: listId, title: line });
    } else if (p && p.title) {
      await addTask({
        ...defaults,
        list_id: listId,
        title: p.title,
        due_date: date,
        due_time: time,
        priority: pri,
        ...(rec
          ? { recur: rec === "weekly" ? { freq: "weekly", interval: 1, days: [new Date(date + "T00:00:00Z").getUTCDay()] } : { freq: "daily", interval: 1 } }
          : {}),
      });
    }
    reset();
    example.next();
  };

  const CH = "shrink-0 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold transition-colors";
  const on = (x: boolean) => (x ? "border-(--la) bg-(--la) text-white" : "border-line bg-surface text-fg-muted hover:border-(--la) hover:text-(--la)");
  const DATES: [string, string][] = [
    ["היום", t],
    ["מחר", addDays(t, 1)],
    ["בעוד שבוע", addDays(t, 7)],
  ];
  const customDate = !!date && !DATES.some(([, d]) => d === date);
  const customTime = !!time && !QUICK_TIMES.includes(time);
  const open = !shopping && !!text.trim();

  return (
    <div className="rounded-xl border border-line bg-surface shadow-sm focus-within:border-(--la) focus-within:ring-2 focus-within:ring-(--la)/15">
      <div className="flex items-center gap-2 px-3">
        <IPlus className="shrink-0 text-(--la)" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && submit()}
          placeholder={shopping ? "מה צריך לקנות?" : example.text ? `למשל... ${example.text}` : "משימה חדשה..."}
          className="min-w-0 flex-1 bg-transparent py-3 text-[15px] outline-none"
          enterKeyHint="done"
        />
        {text.trim() && (
          <button className="btn btn-primary shrink-0 !border-(--la) !bg-(--la) px-4 py-1.5" onClick={submit}>
            הוספה
          </button>
        )}
      </div>
      {open && (
        <div className="border-t border-line px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5" onMouseDown={(e) => e.preventDefault()}>
            {DATES.map(([l, d]) => (
              <button key={l} className={`${CH} ${on(date === d)}`} onClick={() => setODate(date === d ? null : d)}>
                {l}
              </button>
            ))}
            <button className={`${CH} ${on(customDate || picker)}`} onClick={() => setPicker((v) => !v)}>
              {customDate ? `${dayLabel(date!)}${time ? ` ${time}` : ""}` : "תאריך ושעה..."}
            </button>
            {QUICK_TIMES.map((x) => (
              <button key={x} className={`${CH} tabular-nums ${on(time === x)}`} onClick={() => setOTime(time === x ? null : x)}>
                {x}
              </button>
            ))}
            {customTime && <span className={`${CH} tabular-nums ${on(true)}`}>{time}</span>}
            <button className={`${CH} ${on(pri === 1)}`} onClick={() => setOPri(pri === 1 ? 0 : 1)}>
              חשוב
            </button>
            <button className={`${CH} ${on(pri === 2)}`} onClick={() => setOPri(pri === 2 ? 0 : 2)}>
              דחוף
            </button>
            <button className={`${CH} ${on(rec === "daily")}`} onClick={() => setRec(rec === "daily" ? null : "daily")}>
              כל יום
            </button>
            <button className={`${CH} ${on(rec === "weekly")}`} onClick={() => setRec(rec === "weekly" ? null : "weekly")}>
              כל שבוע
            </button>
          </div>
          {picker && (
            <SnoozePicker
              initial={date && time ? localIso(date, time) : undefined}
              onPick={(iso) => {
                const d = new Date(iso);
                setODate(`${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`);
                setOTime(`${p2(d.getHours())}:${p2(d.getMinutes())}`);
                setPicker(false);
              }}
              onCancel={() => setPicker(false)}
              label="בחירה:"
            />
          )}
          {(date || time) && (
            <div className="mt-1.5 text-[12px] text-fg-faint">
              {date ? dayLabel(date) : ""}
              {time ? ` ${time}, תזכורת בשעה הזאת` : ", בלי תזכורת"}
              {rec ? ` · ${rec === "daily" ? "כל יום" : "כל שבוע"}` : ""}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
