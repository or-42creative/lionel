"use client";

import { useEffect, useMemo, useState } from "react";
import type { LionelList, LionelPerson } from "@/lib/lionel/types";
import { useStore } from "./store";
import { IX } from "./icons";
import { Avatar } from "./TaskRow";

/** שיתוף רשימה עם אנשים מהארגון: מחפשים שם ולוחצים */
export function ShareDialog({ list, onClose }: { list: LionelList; onClose: () => void }) {
  const { data, op, toast } = useStore();
  const [people, setPeople] = useState<LionelPerson[] | null>(null);
  const [query, setQuery] = useState("");
  const isOwner = list.role === "owner";
  const me = data.me.email;

  useEffect(() => {
    fetch("/api/lionel?people=1")
      .then((r) => r.json())
      .then((d: { people?: LionelPerson[] }) => setPeople(d.people ?? []))
      .catch(() => setPeople([]));
  }, []);

  const memberSet = new Set(list.members.map((m) => m.email));
  const matches = useMemo(() => {
    const qq = query.trim().toLowerCase();
    if (!qq || !people) return [];
    return people.filter((p) => !memberSet.has(p.email) && ((p.name ?? "").toLowerCase().includes(qq) || p.email.includes(qq))).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, people, list.members]);

  const add = async (p: LionelPerson) => {
    setQuery("");
    const ok = await op("addMember", { id: list.id, email: p.email });
    if (ok) toast(`${p.name ?? p.email} נוסף/ה לרשימה`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 md:items-center md:p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="card w-full max-w-md rounded-b-none p-5 md:rounded-b-[1.25rem]">
        <div className="mb-4 flex items-center">
          <h2 className="flex-1 text-lg font-extrabold">שיתוף &quot;{list.name}&quot;</h2>
          <button className="btn btn-ghost px-2" onClick={onClose} aria-label="סגירה">
            <IX />
          </button>
        </div>

        <div className="relative mb-4">
          <input className="field" autoFocus placeholder="הוספת אדם מהמשרד: מקלידים שם" value={query} onChange={(e) => setQuery(e.target.value)} />
          {matches.length > 0 && (
            <div className="card absolute inset-x-0 top-full z-10 mt-1 overflow-hidden p-1">
              {matches.map((p) => (
                <button key={p.email} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2" onClick={() => add(p)}>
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

        <div className="space-y-2">
          {list.members.map((m) => (
            <div key={m.email} className="flex items-center gap-3">
              <Avatar name={m.name} email={m.email} size={32} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">
                  {m.name ?? m.email}
                  {m.email === me ? " (את/ה)" : ""}
                </div>
                <div className="truncate text-xs text-fg-muted" dir="ltr">
                  {m.email}
                </div>
              </div>
              {m.email === list.owner_email ? (
                <span className="text-xs text-fg-faint">יצר/ה</span>
              ) : isOwner || m.email === me ? (
                <button
                  className="text-xs font-semibold text-coral hover:underline"
                  onClick={async () => {
                    await op("removeMember", { id: list.id, email: m.email });
                    if (m.email === me) onClose();
                  }}
                >
                  {m.email === me ? "לעזוב" : "הסרה"}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
