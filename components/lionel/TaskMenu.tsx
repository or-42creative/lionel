"use client";

import { useState, type ReactNode } from "react";
import type { LionelTask } from "@/lib/lionel/types";
import { wontLabel } from "@/lib/lionel/views";
import { useStore } from "./store";
import { IArchive, ICheck, ICopy, IEdit, IEye, IList, IMenu, ISend, ISwap, ITrash, IX } from "./icons";
import { HandoffDialog } from "./HandoffDialog";
import { FollowUpDialog } from "./FollowUpDialog";
import { MoveDialog } from "./MoveDialog";
import { SPACE_LABEL } from "./ui";

/** תפריט קטן לכל משימה: עריכה, שכפול, העברה לרשימה אחרת, העברה לסביבה השנייה, ארכיון ומחיקה */
export function TaskMenu({ task, onOpen }: { task: LionelTask; onOpen: () => void }) {
  const { data, wontTask, duplicateTask, moveTask, archiveTask, deleteTask, cancelHandoff, updateTask, toast } = useStore();
  const [handing, setHanding] = useState(false);
  const out = data.inbox?.outgoing.find((o) => o.task_id === task.id);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const [following, setFollowing] = useState(false);

  const myList = data.lists.find((l) => l.id === task.list_id);
  const shopping = myList?.kind === "shopping";
  const mySpace = myList?.space ?? "work";
  const other = mySpace === "work" ? "private" : "work";
  const candidates = data.lists.filter((l) => l.space === other && !l.archived && l.kind === "tasks");
  const target =
    candidates.find((l) => l.owner_email === data.me.email && l.name === "המשימות שלי") ??
    candidates.find((l) => l.owner_email === data.me.email) ??
    candidates[0];

  const open = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const W = 210;
    const H = 446;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - W - 8);
    const top = r.bottom + H > window.innerHeight ? Math.max(8, r.top - H - 4) : r.bottom + 4;
    setPos({ top, left });
  };
  const close = () => setPos(null);
  const item = (icon: ReactNode, label: string, fn: () => void, danger = false) => (
    <button
      onClick={() => (close(), fn())}
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-[14px] hover:bg-surface-2 ${danger ? "text-coral" : ""}`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <>
      <button
        aria-label="פעולות על המשימה"
        title="פעולות"
        onClick={open}
        className="mt-0.5 shrink-0 rounded-lg p-1 text-fg-faint transition-colors hover:bg-surface-2 hover:text-(--la)"
      >
        <IMenu width={17} height={17} />
      </button>
      {pos && (
        <div className="fixed inset-0 z-50" onClick={close}>
          <div
            className="anim-pop absolute w-[210px] rounded-xl border border-line bg-surface-solid p-1 shadow-2xl"
            style={{ top: pos.top, left: pos.left }}
            onClick={(e) => e.stopPropagation()}
          >
            {!task.done_at && item(<ICheck width={16} height={16} />, "בוצע + משימת המשך", () => setFollowing(true))}
            {!task.done_at && !shopping && item(<IX width={16} height={16} />, wontLabel(task), () => void wontTask(task))}
            {item(<IEdit width={16} height={16} />, "עריכה", onOpen)}
            {!task.done_at &&
              item(<IEye width={16} height={16} />, task.follow_up ? "הסרה מפולואו אפ" : "פולואו אפ", () => {
                void updateTask(task.id, task.follow_up ? { follow_up: false, waiting_on: null, follow_up_date: null } : { follow_up: true });
                toast(task.follow_up ? "חזרה להיום ולבקרוב לפי התאריך" : "עברה לפולואו אפ");
              })}
            {item(<ICopy width={16} height={16} />, "שכפול", () => duplicateTask(task))}
            {item(<IList width={16} height={16} />, "העברה לרשימה אחרת", () => setMoving(true))}
            {target && item(<ISwap width={16} height={16} />, `העברה ל${SPACE_LABEL[other]}`, () => moveTask(task, target.id))}
            {!task.done_at &&
              (out
                ? item(<ISend width={16} height={16} />, `ביטול ההעברה ל${out.to.name ?? out.to.email}`, () => void cancelHandoff(out.id))
                : item(<ISend width={16} height={16} />, "העברה למישהו בארגון", () => setHanding(true)))}
            <div className="my-1 border-t border-line" />
            {item(<IArchive width={16} height={16} />, "ארכיון", () => archiveTask(task))}
            {item(<ITrash width={16} height={16} />, "מחיקה", () => deleteTask(task), true)}
          </div>
        </div>
      )}
      {moving && <MoveDialog task={task} onClose={() => setMoving(false)} />}
      {following && <FollowUpDialog task={task} onClose={() => setFollowing(false)} />}
      {handing && <HandoffDialog task={task} onClose={() => setHanding(false)} />}
    </>
  );
}
