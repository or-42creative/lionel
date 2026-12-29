"use client";

import type { CSSProperties } from "react";
import type { LionelSpace, LionelTask } from "@/lib/lionel/types";
import { SPACES } from "@/lib/lionel/types";
import { useStore } from "./store";
import { ICart, ICheck, IList, IX } from "./icons";
import { SPACE_LABEL, SPACE_THEME } from "./ui";

const SPACE_EMOJI: Record<LionelSpace, string> = { work: "💼", private: "🏡" };

/** העברת משימה לרשימה אחרת באותה סביבה (בין עבודה לפרטי עוברים בכפתור הייעודי). התאריך, הנודניק, החזרה והמעקב עוברים איתה */
export function MoveDialog({ task, onClose }: { task: LionelTask; onClose: () => void }) {
  const { data, moveTask } = useStore();
  const mySpace = data.lists.find((l) => l.id === task.list_id)?.space ?? "work";
  const lists = data.lists.filter((l) => !l.archived && l.space === mySpace);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-3 sm:items-center" onClick={onClose}>
      <div className="anim-pop w-full max-w-sm overflow-hidden rounded-2xl bg-surface-solid shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-fg-faint">העברה של</div>
            <div className="truncate text-[15px] font-bold">{task.title}</div>
          </div>
          <button className="btn btn-ghost px-2" onClick={onClose} aria-label="סגירה">
            <IX />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {SPACES.filter((sp) => sp === mySpace).map((sp) => (
            <div key={sp} style={SPACE_THEME[sp] as CSSProperties} className="mb-2 rounded-xl bg-(--lt) p-1.5">
              <div className="px-2 py-1 text-[12px] font-bold text-(--la)">
                {SPACE_EMOJI[sp]} {SPACE_LABEL[sp]}
              </div>
              {lists
                .filter((l) => l.space === sp)
                .map((l) => {
                  const here = l.id === task.list_id;
                  const Icon = l.kind === "shopping" ? ICart : IList;
                  return (
                    <button
                      key={l.id}
                      disabled={here}
                      onClick={() => (moveTask(task, l.id), onClose())}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-[14px] ${here ? "font-bold text-(--la)" : "hover:bg-surface"}`}
                    >
                      {l.emoji ? <span className="w-4 text-center text-[15px] leading-none">{l.emoji}</span> : <Icon width={16} height={16} className="text-fg-muted" />}
                      <span className="flex-1 truncate">{l.name}</span>
                      {here && <ICheck width={15} height={15} />}
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
