"use client";

import { useEffect, useMemo, useState } from "react";
import type { LionelPerson, LionelTask } from "@/lib/lionel/types";
import { useStore } from "./store";
import { IX } from "./icons";
import { Avatar } from "./TaskRow";

let peopleCache: Promise<LionelPerson[]> | null = null;
function loadPeople() {
  peopleCache ??= fetch("/api/lionel?people=1")
    .then((r) => r.json())
    .then((d: { people?: LionelPerson[] }) => d.people ?? [])
    .catch(() => ((peopleCache = null), []));
  return peopleCache;
}

/** בחירת אדם מהארגון: מקלידים שם ובוחרים */
export function PersonPicker({ value, onChange, autoFocus }: { value: LionelPerson | null; onChange: (p: LionelPerson | null) => void; autoFocus?: boolean }) {
  const { data } = useStore();
  const [people, setPeople] = useState<LionelPerson[]>([]);
  const [query, setQuery] = useState("");
  useEffect(() => {
    loadPeople().then(setPeople);
  }, []);
  const matches = useMemo(() => {
    const qq = query.trim().toLowerCase();
    if (!qq) return [];
    return people.filter((p) => p.email !== data.me.email && ((p.name ?? "").toLowerCase().includes(qq) || p.email.includes(qq))).slice(0, 6);
  }, [query, people, data.me.email]);

  if (value)
    return (
      <div className="flex items-center gap-2 rounded-xl border border-(--la)/40 bg-(--la)/5 px-2.5 py-2">
        <Avatar name={value.name} email={value.email} size={26} />
        <span className="flex-1 truncate text-[14px] font-semibold">{value.name ?? value.email}</span>
        <button className="text-xs font-semibold text-fg-muted hover:text-coral" onClick={() => onChange(null)}>
          החלפה
        </button>
      </div>
    );
  return (
    <div className="relative">
      <input className="field" autoFocus={autoFocus} placeholder="למי? מקלידים שם" value={query} onChange={(e) => setQuery(e.target.value)} />
      {matches.length > 0 && (
        <div className="card absolute inset-x-0 top-full z-10 mt-1 overflow-hidden p-1">
          {matches.map((p) => (
            <button
              key={p.email}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2"
              onClick={() => (onChange(p), setQuery(""))}
            >
              <Avatar name={p.name} email={p.email} size={26} />
              <span className="flex-1 truncate text-sm font-semibold">{p.name ?? p.email}</span>
              <span className="truncate text-xs text-fg-faint" dir="ltr">
                {p.email}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * העברת משימה למישהו בארגון. המשימה נשארת אצלי עד שהצד השני מאשר,
 * והוא מקבל אותה בחלון ההתראות שלו, עם ההודעה.
 */
export function HandoffDialog({ task, onClose }: { task: LionelTask; onClose: () => void }) {
  const { handoffTask } = useStore();
  const [to, setTo] = useState<LionelPerson | null>(null);
  const [message, setMessage] = useState("");
  const send = async () => {
    if (!to) return;
    onClose();
    await handoffTask(task, to, message);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-3 sm:items-center">
      <div className="anim-pop w-full max-w-md rounded-2xl bg-surface-solid p-4 shadow-2xl">
        <div className="mb-3 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-(--la)">העברה למישהו בארגון</div>
            <div className="truncate text-[15px] font-bold">{task.title}</div>
          </div>
          <button className="btn-ghost px-1.5" aria-label="סגירה" onClick={onClose}>
            <IX />
          </button>
        </div>
        <label className="label">למי להעביר?</label>
        <PersonPicker value={to} onChange={setTo} autoFocus />
        <label className="label mt-3">הודעה (לא חובה)</label>
        <textarea
          className="field min-h-[72px]"
          placeholder="למשל: הלקוח מחכה לזה עד חמישי"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <p className="mt-2 text-[12.5px] text-fg-muted">המשימה נשארת אצלך עד שהצד השני מאשר אותה. היומן שלה עובר איתה.</p>
        <div className="mt-4 flex gap-2">
          <button className="btn btn-primary flex-1 justify-center" disabled={!to} onClick={send}>
            שליחה
          </button>
          <button className="btn btn-ghost px-3" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </div>
  );
}
