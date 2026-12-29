"use client";

import { createContext, useContext, useRef, useState, type PointerEvent, type MouseEvent } from "react";
import { AvatarArt } from "./AvatarArt";
import type { Look } from "@/lib/lionel/game";
import type { LionelList, LionelTask } from "@/lib/lionel/types";
import { describeRecur } from "@/lib/lionel/dates";
import { dateTimeLabel, dayLabel, initials, todayStr } from "@/lib/lionel/format";
import { IBell, IFlag, IEye, INote, IRepeat, IWait, ICheck, ISend, ISwap, IX } from "./icons";
import { MoveDialog } from "./MoveDialog";
import { TaskMenu } from "./TaskMenu";
import { backFromSnooze, followUpDue, isSnoozed, waitingFor } from "@/lib/lionel/views";
import { useStore } from "./store";
import { handlersText } from "@/lib/lionel/agents";
import { listName } from "@/lib/lionel/emoji";

/** תמונות הפרופיל לפי מייל. בלי תמונה, או כשהיא לא נטענת: ראשי תיבות */
export const PhotosContext = createContext<Record<string, string>>({});
/** האווטארים של מי שבגיימינג ובחר אווטאר (מייל באותיות קטנות) */
export const LooksContext = createContext<Record<string, Look>>({});

export function Avatar({ name, email, size = 20, art }: { name: string | null; email: string; size?: number; art?: Look | null }) {
  const photo = useContext(PhotosContext)[email.toLowerCase()];
  const looks = useContext(LooksContext);
  const look = art ?? looks[email.toLowerCase()];
  const [broken, setBroken] = useState(false);
  if (look?.avatar)
    return (
      <span title={name ?? email} className="inline-block shrink-0 rounded-full" style={{ width: size, height: size }}>
        <AvatarArt look={look} size={size} />
      </span>
    );
  if (photo && !broken)
    return (
      <img
        src={photo}
        alt=""
        title={name ?? email}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="inline-block shrink-0 rounded-full bg-(--la)/10 object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      title={name ?? email}
      className="inline-flex items-center justify-center rounded-full bg-(--la)/10 font-semibold text-(--la)"
      style={{ width: size, height: size, fontSize: size * 0.5 }}
    >
      {initials(name, email)}
    </span>
  );
}

type RowProps = {
  task: LionelTask;
  list?: LionelList;
  showList?: boolean;
  onOpen: () => void;
  /** מצב בחירה: עיגול הסימון הופך לתיבת בחירה */
  selecting?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  /** תת משימה שמוצגת מתחת לאבא שלה (בלי שורת "חלק מ...") */
  nested?: boolean;
};

export function TaskRow({ task, list, showList, onOpen, selecting, selected, onSelect, nested }: RowProps) {
  const { data, completeTask, uncompleteTask, updateTask } = useStore();
  const [moving, setMoving] = useState(false);
  // החלקה בטלפון: שמאלה = בוצע, ימינה = העברה לרשימה אחרת
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const drag = useRef<{ x: number; y: number; lock: "h" | "v" | null } | null>(null);
  const swiped = useRef(false);
  const TH = 80;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || selecting || editing) return;
    drag.current = { x: e.clientX, y: e.clientY, lock: null };
    swiped.current = false;
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (!d.lock && (Math.abs(mx) > 10 || Math.abs(my) > 10)) d.lock = Math.abs(mx) > Math.abs(my) * 1.2 ? "h" : "v";
    if (d.lock === "h") {
      swiped.current = true;
      // משימה שבוצעה: אפשר רק להעביר
      setDx(done ? Math.max(0, mx) : mx);
    }
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.lock !== "h") return setDx(0);
    if (dx < -TH && !done) {
      setLeaving(true);
      setDx(-window.innerWidth);
      const origin = { x: e.clientX, y: e.clientY };
      setTimeout(() => {
        completeTask(task, origin);
        setLeaving(false);
        setDx(0);
      }, 220);
    } else {
      if (dx > TH) setMoving(true);
      setDx(0);
    }
  };
  const swallowClick = (e: MouseEvent) => {
    if (swiped.current) {
      e.preventDefault();
      e.stopPropagation();
      swiped.current = false;
    }
  };
  // שינוי שם מהיר: לחיצה כפולה על הכותרת
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const saveTitle = () => {
    setEditing(false);
    const v = title.trim();
    if (v && v !== task.title) updateTask(task.id, { title: v });
    else setTitle(task.title);
  };
  const t = todayStr();
  const done = !!task.done_at;
  const overdue = !done && task.due_date && task.due_date < t;
  const isToday = task.due_date === t;
  const assignee = list?.members.find((m) => m.email === task.assignee_email);
  const handoff = data.inbox?.outgoing.find((o) => o.task_id === task.id);
  const shared = (list?.members.length ?? 0) > 1;
  const parent = task.parent_id && !nested ? data.tasks.find((x) => x.id === task.parent_id) : undefined;
  const subs = task.parent_id ? [] : data.tasks.filter((x) => x.parent_id === task.id && !x.archived_at);
  const subsAll = subs.filter((x) => !x.wont).length;
  const subsDone = subs.filter((x) => x.done_at && !x.wont).length;

  const pull = Math.min(1, Math.abs(dx) / TH);
  return (
    <div className="relative overflow-hidden border-b border-line last:border-b-0" onClickCapture={swallowClick}>
      {dx !== 0 && (
        <div
          className={`absolute inset-0 flex items-center px-5 text-white ${dx < 0 ? "justify-start bg-emerald-500" : "justify-end bg-(--la)"}`}
          style={{ opacity: 0.35 + pull * 0.65 }}
        >
          {dx < 0 ? (
            <span className="flex items-center gap-2 text-[15px] font-bold" style={{ transform: `scale(${0.8 + pull * 0.4})` }}>
              <ICheck width={22} height={22} strokeWidth={3} /> בוצע!
            </span>
          ) : (
            <span className="flex items-center gap-2 text-[15px] font-bold" style={{ transform: `scale(${0.8 + pull * 0.4})` }}>
              העברה <ISwap width={20} height={20} />
            </span>
          )}
        </div>
      )}
    <div
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => ((drag.current = null), setDx(0))}
      style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: drag.current && !leaving ? "none" : "transform 220ms ease", touchAction: "pan-y" }}
      className={`group relative flex items-start gap-3 bg-surface px-3 ${nested ? "py-2 ps-10" : "py-2.5"} hover:bg-surface-2/60 ${selected ? "!bg-(--la)/8" : ""}`}
    >
      {selecting ? (
        <button
          aria-label={selected ? "ביטול בחירה" : "בחירה"}
          onClick={onSelect}
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${selected ? "border-(--la) bg-(--la) text-white" : "border-fg-faint"}`}
        >
          {selected && <ICheck width={12} height={12} strokeWidth={3} />}
        </button>
      ) : (
      <button
        aria-label={done ? "החזרה" : "סימון כבוצע"}
        onClick={(e) => (done ? uncompleteTask(task) : completeTask(task, { x: e.clientX, y: e.clientY }))}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
          task.wont
            ? "border-fg-faint bg-fg-faint text-white"
            : done
            ? "border-emerald-600 bg-emerald-600 text-white"
            : task.priority === 2
              ? "border-coral hover:bg-coral/10"
              : task.priority === 1
                ? "border-orange hover:bg-orange/10"
                : "border-fg-faint hover:border-(--la) hover:bg-(--la)/10"
        }`}
      >
        {done && (task.wont ? <IX width={12} height={12} strokeWidth={3} /> : <ICheck width={12} height={12} strokeWidth={3} />)}
      </button>
      )}
      {editing ? (
        <input
          autoFocus
          className="field min-w-0 flex-1 py-1"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) saveTitle();
            if (e.key === "Escape") (setTitle(task.title), setEditing(false));
          }}
        />
      ) : (
      <button
        onClick={selecting ? onSelect : onOpen}
        onDoubleClick={(e) => {
          if (selecting) return;
          e.preventDefault();
          setTitle(task.title);
          setEditing(true);
        }}
        className="min-w-0 flex-1 text-start"
      >
        {parent && <div className="truncate text-[11.5px] font-semibold text-fg-faint">↳ {parent.title}</div>}
        <div className={`${nested ? "text-[14px]" : "text-[15px]"} leading-snug ${done ? "text-fg-faint line-through" : ""}`}>{task.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
          {task.wont && <span className="chip bg-surface-2 text-fg-muted">לא קרתה</span>}
          {task.due_date && !done && (
            <span className={`chip ${overdue ? "bg-coral/10 text-coral" : isToday ? "bg-(--la)/10 text-(--la)" : "bg-surface-2 text-fg-muted"}`}>
              {dayLabel(task.due_date)}
              {task.due_time ? ` ${task.due_time}` : ""}
            </span>
          )}
          {subsAll > 0 && (
            <span className={`chip ${subsDone === subsAll ? "bg-emerald-500/10 text-emerald-600" : "bg-surface-2 text-fg-muted"}`} title="תתי משימות">
              <ICheck width={12} height={12} />
              {subsDone}/{subsAll}
            </span>
          )}
          {task.recur && (
            <span className="chip bg-surface-2 text-fg-muted" title={describeRecur(task.recur)}>
              <IRepeat width={12} height={12} />
              {describeRecur(task.recur)}
            </span>
          )}
          {task.follow_up && !done && (
            <span className="chip bg-teal-500/10 text-teal-700 dark:text-teal-300" title="פולואו אפ: לא מופיעה בהיום ובבקרוב">
              <IEye width={12} height={12} />
              פולואו אפ
            </span>
          )}
          {task.waiting_on && !done && (
            <span
              className={`chip ${followUpDue(task) ? "bg-orchid text-white" : "bg-orchid/10 text-orchid"}`}
              title={task.follow_up_date ? `תזכורת להציק: ${dayLabel(task.follow_up_date)}` : undefined}
            >
              <IWait width={12} height={12} />
              {followUpDue(task) ? `להציק ל${task.waiting_on}` : `מחכה ל${task.waiting_on}`}
              {waitingFor(task) ? ` · ${waitingFor(task)}` : ""}
            </span>
          )}
          {handoff && !done && (
            <span className="chip bg-(--la)/10 text-(--la)" title="המשימה נשארת אצלך עד שיאשרו אותה">
              <ISend width={12} height={12} />
              ממתין לאישור של {handoff.to.name ?? handoff.to.email}
            </span>
          )}
          {isSnoozed(task) && !done && (
            <span className="chip bg-orange/10 text-orange">
              <IBell width={12} height={12} />
              {dateTimeLabel(task.snoozed_until!)}
            </span>
          )}
          {backFromSnooze(task) && !done && (
            <span className="chip bg-orange text-white" title="ביקשת שאזכיר לך שוב">
              <IBell width={12} height={12} />
              נודניק · {dateTimeLabel(task.snoozed_until!)}
            </span>
          )}
          {task.priority > 0 && !done && (
            <span className={`chip ${task.priority === 2 ? "text-coral" : "text-orange"}`}>
              <IFlag width={12} height={12} />
              {task.priority === 2 ? "דחוף" : "חשוב"}
            </span>
          )}
          {task.handlers && task.handler_email === data.me.email && !done && (
            <span className="chip bg-(--la)/10 text-(--la)" title="מי מטפל במשימה. כל השאר לא נוגעים בה">
              {task.handlers.join() === "me" ? "רק אני" : `${task.handlers.includes("me") ? "אצלי ו" : ""}אצל ${handlersText(task.handlers.filter((h) => h !== "me"))}`}
            </span>
          )}
          {(task.notes || task.last_log?.body) && <INote width={14} height={14} className="text-fg-faint" aria-label="יש מה לקרוא ביומן" />}
          {showList && list && <span className="text-xs text-fg-faint">{listName(list)}</span>}
          {assignee && shared && <Avatar {...assignee} size={18} />}
        </div>
      </button>
      )}
      {!selecting && !editing && !task.id.startsWith("tmp-") && <TaskMenu task={task} onOpen={onOpen} />}
    </div>
      {moving && <MoveDialog task={task} onClose={() => setMoving(false)} />}
    </div>
  );
}
