"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { CSSProperties } from "react";
import type { LionelDone, LionelList, LionelSpace, LionelSync, LionelTask } from "@/lib/lionel/types";
import { addDays } from "@/lib/lionel/dates";
import { dayLabel, todayStr } from "@/lib/lionel/format";
import { filterView, isActive, isSnoozed, sortTasks, VIEW_TITLES, type ViewId } from "@/lib/lionel/views";
import { StoreProvider, useStore } from "./store";
import { IArchive, IBell, IEye, ICal, ICart, ICheck, IChevron, ICopy, IList, IMerge, IPlus, IRestore, ISelect, IShare, ISun, ITrash, IWait, IX } from "./icons";
import { TodayBoard, localDay, todayProgress } from "./TodayBoard";
import { Avatar, LooksContext, PhotosContext, TaskRow } from "./TaskRow";
import type { Look } from "@/lib/lionel/game";
import { TaskDetail } from "./TaskDetail";
import { QuickAdd } from "./QuickAdd";
import { ShareDialog } from "./ShareDialog";
import { SpaceToggle } from "./SpaceToggle";
import { useDragOrder } from "./useDragOrder";
import { listName } from "@/lib/lionel/emoji";
import { ListMenu } from "./ListMenu";
import { Reminders } from "./Reminders";
import { InboxBell } from "./Inbox";
import { SPACE_LABEL, SPACE_THEME } from "./ui";
import { GameHud, ModeSwitch, useChallengeCelebration } from "./Game";

export function LionelApp({
  initial,
  initialSpace,
  photos = {},
  looks = {},
}: {
  initial: LionelSync;
  initialSpace: LionelSpace;
  photos?: Record<string, string>;
  looks?: Record<string, Look>;
}) {
  return (
    <PhotosContext.Provider value={photos}>
      <StoreProvider initial={initial} initialSpace={initialSpace}>
        <LooksBridge looks={looks}>
          <Shell />
        </LooksBridge>
      </StoreProvider>
    </PhotosContext.Provider>
  );
}

/** האווטאר שלי מתעדכן מיד כשמחליפים, והשאר כמו שנטענו עם הדף. מחוץ לגיימינג: בלי אווטאר שלי */
function LooksBridge({ looks, children }: { looks: Record<string, Look>; children: ReactNode }) {
  const { data } = useStore();
  const me = data.me.email.toLowerCase();
  const mine = data.game?.enabled ? data.game.look : undefined;
  const merged = { ...looks };
  if (mine?.avatar) merged[me] = mine;
  else delete merged[me];
  return <LooksContext.Provider value={merged}>{children}</LooksContext.Provider>;
}

/** מצב בחירה של כמה משימות (מיזוג, שכפול, ארכוב, מחיקה, העברה) */
type Selection = { on: boolean; ids: string[]; toggle: (id: string) => void };

/** המיקום נשמר בכתובת (?r=today / ?r=<רשימה>) בלי טעינה מחדש של הדף */
function useRoute(): [string, (r: string) => void] {
  const [route, setRoute] = useState("today");
  useEffect(() => {
    const read = () => setRoute(new URLSearchParams(location.search).get("r") || "today");
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const go = (r: string) => {
    const url = r === "today" ? location.pathname : `${location.pathname}?r=${r}`;
    history.pushState(null, "", url);
    setRoute(r);
  };
  return [route, go];
}

const VIEW_ICONS: Record<ViewId, typeof ISun> = { today: ISun, upcoming: ICal, followup: IEye, waiting: IWait, snoozed: IBell };

function Shell() {
  const { data, lists, space, setSpace, toasts, dismissToast } = useStore();
  const [route, go] = useRoute();
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [selOn, setSelOn] = useState(false);
  const [selIds, setSelIds] = useState<string[]>([]);

  const isDone = route === "done";
  const isArchive = route === "archive" || isDone;
  const view = (route in VIEW_TITLES ? route : null) as ViewId | null;
  const list = view || isArchive ? undefined : data.lists.find((l) => l.id === route);
  const current: ViewId | null = !view && !list && !isArchive ? "today" : view;
  const sharingList = sharing ? data.lists.find((l) => l.id === sharing) : undefined;

  // רשימה מהסביבה השנייה (למשל מקישור): עוברים לסביבה שלה, כדי שהצבע והניווט יתאימו
  useEffect(() => {
    if (list && !list.archived && list.space !== space) setSpace(list.space);
  }, [list, space, setSpace]);

  // יציאה ממצב בחירה כשעוברים מסך
  useEffect(() => {
    setSelOn(false);
    setSelIds([]);
  }, [route, space]);

  const sel: Selection = {
    on: selOn,
    ids: selIds,
    toggle: (id) => setSelIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])),
  };

  const switchSpace = (s: LionelSpace) => {
    setSpace(s);
    if (list) go("today");
  };
  useChallengeCelebration();
  const game = !!data.game?.enabled;

  return (
    <div style={SPACE_THEME[space] as CSSProperties} className={`min-h-[calc(100vh-64px)] bg-(--lt) transition-colors duration-500 ${game ? "lionel-game" : ""}`}>
    <div className="mx-auto flex max-w-[1100px] gap-5 px-4 py-5 lg:px-6">
      <nav className="hidden w-60 shrink-0 md:block">
        <div className="sticky top-20 space-y-3">
          <div className="flex justify-center">
            {data.org ? <SpaceToggle space={space} onChange={switchSpace} /> : null}
          </div>
          <div className="flex justify-center">
            <ModeSwitch />
          </div>
          <Nav current={current} listId={list?.id} archive={isArchive && !isDone} doneView={isDone} go={go} />
        </div>
      </nav>

      <main className="min-w-0 flex-1 pb-28">
        {/* בטלפון: המתג למעלה, ופסים לגלילה במקום תפריט צד */}
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2 md:hidden">
          {data.org ? <SpaceToggle space={space} onChange={switchSpace} compact /> : null}
          <ModeSwitch compact />
        </div>
        <GameHud />
        <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 md:hidden">
          <MobileTabs current={current} listId={list?.id} archive={isArchive && !isDone} doneView={isDone} go={go} />
        </div>

        <div className="mb-4 flex items-center gap-2">
          <h2 className="flex-1 truncate text-2xl font-extrabold tracking-tight">
            {list ? listName(list) : isDone ? `בוצעו · ${SPACE_LABEL[space]}` : isArchive ? `ארכיון · ${SPACE_LABEL[space]}` : VIEW_TITLES[current!]}
          </h2>
          <InboxBell />
          {!isArchive && (
            <button
              className={`btn px-2.5 ${selOn ? "!border-(--la) !bg-(--la) !text-white" : "btn-ghost"}`}
              onClick={() => (setSelOn((v) => !v), setSelIds([]))}
              title="בחירה של כמה משימות: מיזוג, שכפול, העברה, ארכוב, מחיקה"
            >
              <ISelect width={16} height={16} />
              <span className="hidden sm:inline">{selOn ? "סיום בחירה" : "בחירה"}</span>
            </button>
          )}
          {list && (
            <button className="btn" onClick={() => setSharing(list.id)}>
              {list.members.length > 1 ? (
                <span className="flex -space-x-1.5 space-x-reverse">
                  {list.members.slice(0, 3).map((m) => (
                    <Avatar key={m.email} name={m.name} email={m.email} size={22} />
                  ))}
                </span>
              ) : (
                <IShare width={16} height={16} />
              )}
              <span className="hidden sm:inline">שיתוף</span>
            </button>
          )}
          {list && <ListMenu list={list} go={go} />}
        </div>

        {isDone ? (
          <DoneView onOpen={setOpenTask} />
        ) : isArchive ? (
          <ArchiveView onOpen={setOpenTask} go={go} />
        ) : list ? (
          list.kind === "shopping" && !selOn ? (
            <ShoppingView list={list} onOpen={setOpenTask} />
          ) : (
            <ListView list={list} onOpen={setOpenTask} sel={sel} />
          )
        ) : (
          <SmartView view={current!} onOpen={setOpenTask} sel={sel} />
        )}
        {lists.length === 0 && !isArchive && <Empty text="אין רשימות בסביבה הזאת" />}
        <div className="mt-10 max-w-xs">
          <Reminders />
        </div>
      </main>

      {openTask && <TaskDetail key={openTask} taskId={openTask} onClose={() => setOpenTask(null)} onOpen={setOpenTask} />}
      {sharingList && <ShareDialog list={sharingList} onClose={() => setSharing(null)} />}
      {selOn && <BulkBar ids={selIds} clear={() => setSelIds([])} done={() => (setSelOn(false), setSelIds([]))} />}

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex animate-fade-up items-center gap-3 rounded-xl bg-(--lx) px-4 py-2.5 text-sm text-white shadow-lg">
            <span>{t.text}</span>
            {t.undo && (
              <button className="font-bold text-gold" onClick={() => (t.undo!(), dismissToast(t.id))}>
                ביטול
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
    </div>
  );
}

/** סרגל הפעולות במצב בחירה */
function BulkBar({ ids, clear, done }: { ids: string[]; clear: () => void; done: () => void }) {
  const { data, lists, mergeTasks, duplicateTask, archiveTask, deleteTask, updateTask, toast } = useStore();
  const tasks = ids.map((id) => data.tasks.find((t) => t.id === id)).filter(Boolean) as LionelTask[];
  const n = tasks.length;
  const btn = "flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-white/90 hover:bg-white/10 disabled:opacity-35";
  const each = async (fn: (t: LionelTask) => Promise<void>, msg: string) => {
    done();
    for (const t of tasks) await fn(t);
    if (msg) toast(msg);
  };
  return (
    <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-3">
      <div className="anim-pop flex items-center gap-1 rounded-2xl bg-(--lx) p-1.5 shadow-2xl">
        <span className="px-2 text-sm font-bold text-white">{n ? `${n} נבחרו` : "בוחרים משימות"}</span>
        <button className={btn} disabled={n < 2} onClick={() => (mergeTasks(ids), done())} title="הראשונה שנבחרה נשארת, והשאר נכנסות להערות שלה">
          <IMerge width={18} height={18} />
          מיזוג
        </button>
        <button className={btn} disabled={!n} onClick={() => each((t) => duplicateTask(t), "")}>
          <ICopy width={18} height={18} />
          שכפול
        </button>
        <label className={`${btn} relative cursor-pointer ${!n ? "pointer-events-none opacity-35" : ""}`}>
          <IList width={18} height={18} />
          העברה
          <select
            className="absolute inset-0 cursor-pointer opacity-0"
            value=""
            onChange={(e) => e.target.value && each((t) => updateTask(t.id, { list_id: e.target.value }), "המשימות הועברו")}
          >
            <option value="">העברה לרשימה...</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {listName(l)}
              </option>
            ))}
          </select>
        </label>
        <button className={btn} disabled={!n} onClick={() => each((t) => archiveTask(t), "")}>
          <IArchive width={18} height={18} />
          ארכוב
        </button>
        <button className={btn} disabled={!n} onClick={() => each((t) => deleteTask(t), "")}>
          <ITrash width={18} height={18} />
          מחיקה
        </button>
        <button className={btn} onClick={n ? clear : done} aria-label="ביטול">
          <IX width={18} height={18} />
          {n ? "ניקוי" : "סגירה"}
        </button>
      </div>
    </div>
  );
}

function useCounts() {
  const { tasks } = useStore();
  return {
    today: filterView(tasks, "today").length,
    upcoming: filterView(tasks, "upcoming").length,
    followup: filterView(tasks, "followup").length,
    waiting: filterView(tasks, "waiting").length,
    snoozed: filterView(tasks, "snoozed").length,
  } as Record<ViewId, number>;
}

function NewList({ onDone }: { onDone: (id?: string) => void }) {
  const { addList, refresh } = useStore();
  const [kind, setKind] = useState<null | LionelList["kind"]>(null);
  const [name, setName] = useState("");
  const create = async () => {
    if (!name.trim() || !kind) return;
    const id = await addList(name.trim(), kind);
    setName("");
    setKind(null);
    await refresh(true);
    onDone(id);
  };
  if (!kind)
    return (
      <div className="mt-1 flex gap-1">
        <button className="btn btn-ghost flex-1 justify-start px-2 text-[12.5px]" onClick={() => setKind("tasks")}>
          <IPlus width={15} height={15} /> רשימה
        </button>
        <button className="btn btn-ghost flex-1 justify-start px-2 text-[12.5px]" onClick={() => setKind("shopping")}>
          <IPlus width={15} height={15} /> קניות
        </button>
      </div>
    );
  return (
    <div className="mt-2 space-y-2 rounded-xl border border-line p-2">
      <input autoFocus className="field" placeholder={kind === "shopping" ? "שם רשימת הקניות" : "שם הרשימה"} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} />
      <div className="flex gap-2">
        <button className="btn btn-primary flex-1" onClick={create}>
          יצירה
        </button>
        <button className="btn btn-ghost px-2" onClick={() => setKind(null)} aria-label="ביטול">
          <IX />
        </button>
      </div>
    </div>
  );
}

function Nav({ current, listId, archive, doneView, go }: { current: ViewId | null; listId?: string; archive: boolean; doneView: boolean; go: (r: string) => void }) {
  const { data, lists, tasks, space, reorderLists } = useStore();
  const counts = useCounts();
  const drag = useDragOrder(lists.map((l) => l.id), "y", reorderLists);
  const byId = new Map(lists.map((l) => [l.id, l]));
  const doneToday = todayProgress(data, space).done;
  const recDone = recurDoneToday(tasks, data.done);
  const archivedCount = data.lists.filter((l) => l.archived && l.space === space).length + tasks.filter((t) => t.archived_at).length;
  const item = (active: boolean) =>
    `flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start text-[14px] transition-colors duration-300 ${active ? "bg-(--lx) font-bold text-white" : "text-fg hover:bg-surface-2"}`;
  return (
    <div className="card p-2">
      {(Object.keys(VIEW_TITLES) as ViewId[]).map((v) => {
        const Icon = VIEW_ICONS[v];
        const active = current === v && !listId && !archive;
        return (
          <button key={v} className={item(active)} onClick={() => go(v)}>
            <Icon width={17} height={17} className={active ? "" : "text-fg-muted"} />
            <span className="flex-1">{VIEW_TITLES[v]}</span>
            {counts[v] > 0 && <span className={`text-xs ${active ? "text-white/80" : "text-fg-faint"}`}>{counts[v]}</span>}
          </button>
        );
      })}
      <button className={item(doneView)} onClick={() => go("done")}>
        <ICheck width={17} height={17} className={doneView ? "" : "text-fg-muted"} />
        <span className="flex-1">בוצעו</span>
        {doneToday > 0 && <span className={`text-xs ${doneView ? "text-white/80" : "text-emerald-600"}`}>{doneToday} היום</span>}
      </button>
      <div className="mx-3 mb-1 mt-4 text-[11px] font-bold text-fg-faint">רשימות</div>
      <div ref={drag.boxRef}>
      {drag.order.map((lid) => {
        const l = byId.get(lid);
        if (!l) return null;
        const n = tasks.filter((t) => t.list_id === l.id && isActive(t) && !recDone.has(t.id)).length;
        const Icon = l.kind === "shopping" ? ICart : IList;
        const active = listId === l.id;
        const dragging = drag.dragId === l.id;
        return (
          <button
            key={l.id}
            {...drag.item(l.id)}
            title="אפשר לגרור כדי לשנות את הסדר"
            className={`${item(active)} select-none ${dragging ? "relative z-10 cursor-grabbing shadow-lg ring-2 ring-(--la)/40 bg-surface-solid" : ""}`}
            onClick={() => go(l.id)}
          >
            {l.emoji ? (
              <span className="w-[17px] text-center text-[15px] leading-none">{l.emoji}</span>
            ) : (
              <Icon width={17} height={17} className={active ? "" : "text-fg-muted"} />
            )}
            <span className="flex-1 truncate">{l.name}</span>
            {l.members.length > 1 && <IShare width={13} height={13} className={active ? "text-white/70" : "text-fg-faint"} />}
            {n > 0 && <span className={`text-xs ${active ? "text-white/80" : "text-fg-faint"}`}>{n}</span>}
          </button>
        );
      })}
      </div>
      <NewList onDone={(id) => id && go(id)} />
      {archivedCount > 0 && (
        <button className={`${item(archive)} mt-2`} onClick={() => go("archive")}>
          <IArchive width={17} height={17} className={archive ? "" : "text-fg-muted"} />
          <span className="flex-1">ארכיון</span>
          <span className={`text-xs ${archive ? "text-white/80" : "text-fg-faint"}`}>{archivedCount}</span>
        </button>
      )}
    </div>
  );
}

function MobileTabs({ current, listId, archive, doneView, go }: { current: ViewId | null; listId?: string; archive: boolean; doneView: boolean; go: (r: string) => void }) {
  const { lists, reorderLists } = useStore();
  const counts = useCounts();
  const drag = useDragOrder(lists.map((l) => l.id), "x", reorderLists);
  const byId = new Map(lists.map((l) => [l.id, l]));
  const pill = (active: boolean) =>
    `flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors duration-300 ${active ? "border-(--lx) bg-(--lx) text-white" : "border-line bg-surface text-fg"}`;
  return (
    <>
      {(Object.keys(VIEW_TITLES) as ViewId[]).map((v) => (
        <button key={v} className={pill(current === v && !listId && !archive)} onClick={() => go(v)}>
          {VIEW_TITLES[v]}
          {counts[v] > 0 && <span className="opacity-70">{counts[v]}</span>}
        </button>
      ))}
      <button className={pill(doneView)} onClick={() => go("done")}>
        ✔ בוצעו
      </button>
      <div ref={drag.boxRef} className="contents">
        {drag.order.map((lid) => {
          const l = byId.get(lid);
          if (!l) return null;
          return (
            <button
              key={l.id}
              {...drag.item(l.id)}
              className={`${pill(listId === l.id)} select-none [-webkit-touch-callout:none] ${drag.dragId === l.id ? "scale-105 shadow-lg ring-2 ring-(--la)/40" : ""}`}
              onClick={() => go(l.id)}
            >
              {l.emoji ? `${l.emoji} ` : l.kind === "shopping" ? "🛒 " : ""}
              {l.name}
            </button>
          );
        })}
      </div>
      <button className={pill(archive)} onClick={() => go("archive")}>
        ארכיון
      </button>
    </>
  );
}

// ---------- תצוגות ----------

function Empty({ text }: { text: string }) {
  return <div className="py-12 text-center text-sm text-fg-faint">{text}</div>;
}

function Card({ children }: { children: ReactNode }) {
  return <div className="card overflow-hidden">{children}</div>;
}

function Collapsible({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (count === 0) return null;
  return (
    <div className="mt-6">
      <button className="mb-2 flex items-center gap-1 text-sm font-semibold text-fg-muted" onClick={() => setOpen((o) => !o)}>
        <IChevron width={16} height={16} className={`transition-transform ${open ? "-rotate-90" : ""}`} />
        {title} ({count})
      </button>
      {open && <Card>{children}</Card>}
    </div>
  );
}

export function defaultListId(lists: LionelList[], me: string): string | undefined {
  return (lists.find((l) => l.kind === "tasks" && l.owner_email === me) ?? lists.find((l) => l.kind === "tasks") ?? lists[0])?.id;
}

function SmartView({ view, onOpen, sel }: { view: ViewId; onOpen: (id: string) => void; sel: Selection }) {
  const { data, lists, tasks: all } = useStore();
  const tasks = filterView(all, view);
  const listOf = (t: LionelTask) => data.lists.find((l) => l.id === t.list_id);
  const t = todayStr();
  const target = defaultListId(lists, data.me.email);
  const row = (x: LionelTask) => (
    <TaskRow key={x.id} task={x} list={listOf(x)} showList onOpen={() => onOpen(x.id)} selecting={sel.on} selected={sel.ids.includes(x.id)} onSelect={() => sel.toggle(x.id)} />
  );
  const defaults: Partial<LionelTask> | undefined =
    view === "today" ? { due_date: t } : view === "upcoming" ? { due_date: addDays(t, 1) } : view === "followup" ? { follow_up: true } : undefined;

  let body: ReactNode;
  if (view === "upcoming") {
    const groups = new Map<string, LionelTask[]>();
    for (const x of tasks) groups.set(x.due_date!, [...(groups.get(x.due_date!) ?? []), x]);
    body = groups.size ? (
      [...groups.entries()].map(([d, items]) => (
        <div key={d} className="mb-4">
          <div className="mb-1.5 px-1 text-sm font-bold text-fg-muted">{dayLabel(d)}</div>
          <Card>
            {items.map((x) => (
              row(x)
            ))}
          </Card>
        </div>
      ))
    ) : (
      <Empty text="אין משימות עם תאריך בהמשך" />
    );
  } else {
    const overdue = view === "today" ? tasks.filter((x) => x.due_date && x.due_date < t) : view === "followup" ? tasks.filter((x) => x.due_date && x.due_date <= t) : [];
    const rest = tasks.filter((x) => !overdue.includes(x));
    body = tasks.length ? (
      <>
        {overdue.length > 0 && (
          <div className="mb-4">
            <div className="mb-1.5 px-1 text-sm font-bold text-coral">{view === "followup" ? "הגיע הזמן לבדוק" : "באיחור"}</div>
            <Card>
              {overdue.map((x) => (
                row(x)
              ))}
            </Card>
          </div>
        )}
        {rest.length > 0 && (
          <Card>
            {rest.map((x) => (
              row(x)
            ))}
          </Card>
        )}
      </>
    ) : (
      <Empty
        text={
          {
            today: "אין משימות להיום",
            followup: "אין משימות בפולואו אפ. משימה שצריך לעשות מתישהו ולא לשכוח: מסמנים אותה \"פולואו אפ\" מהתפריט שלה",
            waiting: "לא מחכים לאף אחד. כדי לעקוב: פותחים משימה וממלאים \"מחכה לתשובה\"",
            snoozed: "אין משימות בנודניק",
            upcoming: "",
          }[view]
        }
      />
    );
  }

  return (
    <>
      {view === "today" && <TodayBoard />}
      {view !== "snoozed" && view !== "waiting" && target && (
        <div className="mb-5">
          <QuickAdd listId={target} defaults={defaults} />
        </div>
      )}
      {body}
    </>
  );
}

/** משימות חוזרות שהמופע של היום שלהן כבר סומן, כבוצע או כ"לא יקרה" (ועברו למופע הבא): לא מוצגות כפתוחות */
function recurDoneToday(tasks: LionelTask[], done: LionelDone[] | undefined): Map<string, LionelDone> {
  const today = todayStr();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out = new Map<string, LionelDone>();
  for (const d of done ?? []) {
    const t = byId.get(d.task_id);
    if (t?.recur && t.due_date && t.due_date > today && localDay(d.done_at) === today && !out.has(t.id)) out.set(t.id, d);
  }
  return out;
}

function ListView({ list, onOpen, sel }: { list: LionelList; onOpen: (id: string) => void; sel: Selection }) {
  const { data } = useStore();
  const all = data.tasks.filter((t) => t.list_id === list.id && !t.archived_at);
  const ids = new Set(all.map((t) => t.id));
  // תתי משימות מוצגות מתחת לאבא שלהן, לא כשורה עצמאית
  const top = all.filter((t) => !t.parent_id || !ids.has(t.parent_id));
  const doneToday = recurDoneToday(all, data.done);
  const open = top.filter((t) => isActive(t) && !doneToday.has(t.id)).sort(sortTasks);
  const snoozed = top.filter((t) => !t.done_at && isSnoozed(t));
  const closed = all.filter((t) => t.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!));
  const done = closed.filter((t) => !t.wont);
  const wont = closed.filter((t) => t.wont);
  const recToday = top.filter((t) => doneToday.has(t.id)).sort(sortTasks);
  const recDone = recToday.filter((t) => !doneToday.get(t.id)!.wont);
  const recWont = recToday.filter((t) => doneToday.get(t.id)!.wont);
  const one = (x: LionelTask, nested = false) => (
    <TaskRow
      key={x.id}
      task={x}
      list={list}
      nested={nested}
      onOpen={() => onOpen(x.id)}
      selecting={sel.on}
      selected={sel.ids.includes(x.id)}
      onSelect={() => sel.toggle(x.id)}
    />
  );
  const row = (x: LionelTask) =>
    x.done_at ? (
      one(x)
    ) : (
      <div key={x.id}>
        {one(x)}
        {all
          .filter((c) => c.parent_id === x.id && !c.done_at)
          .sort(sortTasks)
          .map((c) => one(c, true))}
      </div>
    );
  return (
    <>
      <div className="mb-5">
        <QuickAdd listId={list.id} shopping={list.kind === "shopping"} />
      </div>
      {open.length ? (
        <Card>
          {open.map((x) => (
            row(x)
          ))}
        </Card>
      ) : recToday.length ? null : (
        <Empty text="הרשימה ריקה" />
      )}
      {recDone.length > 0 && (
        <div className="mt-5">
          <div className="mb-1.5 flex items-center px-1 text-sm font-bold text-fg-muted">
            <span className="flex-1">בוצעו היום</span>
            <span className="text-xs font-semibold text-emerald-600">{recDone.length}</span>
          </div>
          <Card>
            {recDone.map((t) => (
              <DoneRow key={t.id} task={t} entry={doneToday.get(t.id)!} sub={`הבא: ${dayLabel(t.due_date!)}`} onOpen={onOpen} />
            ))}
          </Card>
        </div>
      )}
      {recWont.length > 0 && (
        <div className="mt-5">
          <div className="mb-1.5 px-1 text-sm font-bold text-fg-muted">היום לא יקרה</div>
          <Card>
            {recWont.map((t) => (
              <DoneRow key={t.id} task={t} entry={doneToday.get(t.id)!} sub={`הבא: ${dayLabel(t.due_date!)}`} onOpen={onOpen} />
            ))}
          </Card>
        </div>
      )}
      <Collapsible title="בנודניק" count={snoozed.length}>
        {snoozed.map((x) => (
          row(x)
        ))}
      </Collapsible>
      <Collapsible title="בוצעו לאחרונה" count={done.length}>
        {done.map((x) => (
          row(x)
        ))}
      </Collapsible>
      <Collapsible title="לא קרו" count={wont.length}>
        {wont.map((x) => (
          row(x)
        ))}
      </Collapsible>
    </>
  );
}

function ShoppingView({ list, onOpen }: { list: LionelList; onOpen: (id: string) => void }) {
  const { data, completeTask, uncompleteTask, op, toast } = useStore();
  const all = data.tasks.filter((t) => t.list_id === list.id && !t.archived_at);
  const need = all.filter((t) => !t.done_at).sort((a, b) => a.sort - b.sort);
  const got = all.filter((t) => t.done_at);

  const item = (t: LionelTask) => (
    <div key={t.id} className="flex items-center gap-3 border-b border-line px-3 py-3 last:border-b-0">
      <button
        aria-label={t.done_at ? "החזרה לרשימה" : "סימון שנקנה"}
        onClick={() => (t.done_at ? uncompleteTask(t) : completeTask(t))}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-sm text-white ${t.done_at ? "border-emerald-600 bg-emerald-600" : "border-fg-faint"}`}
      >
        {t.done_at && "✓"}
      </button>
      <button className={`flex-1 text-start text-base ${t.done_at ? "text-fg-faint line-through" : ""}`} onClick={() => onOpen(t.id)}>
        {t.title}
        {t.notes && <span className="ms-2 text-xs text-fg-muted">{t.notes}</span>}
      </button>
    </div>
  );

  return (
    <>
      <div className="mb-5">
        <QuickAdd listId={list.id} shopping />
      </div>
      {need.length ? <Card>{need.map(item)}</Card> : <Empty text="הכול נקנה" />}
      {got.length > 0 && (
        <div className="mt-6">
          <div className="mb-2 flex items-center px-1">
            <span className="flex-1 text-sm font-semibold text-fg-muted">בעגלה ({got.length})</span>
            <button
              className="text-sm font-semibold text-(--la) hover:underline"
              onClick={async () => {
                if (await op("clearDone", { id: list.id })) toast("הרשימה נוקתה");
              }}
            >
              ניקוי
            </button>
          </div>
          <Card>{got.map(item)}</Card>
        </div>
      )}
    </>
  );
}

/**
 * מה שבוצע בסביבה, האחרון שסומן למעלה, מקובץ לפי יום. כל שורה אפשר לבטל:
 * משימה רגילה חוזרת לרשימה, ומשימה חוזרת חוזרת לתאריך שהיה לה.
 */
function DoneView({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, tasks } = useStore();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const logged = (data.done ?? []).filter((d) => byId.has(d.task_id));
  // סימונים מלפני היומן: משימות סגורות בלי שורה ביומן
  const inLog = new Set(logged.map((d) => d.task_id));
  const old: LionelDone[] = tasks
    .filter((t) => t.done_at && !t.recur && !inLog.has(t.id))
    .map((t) => ({ id: `task:${t.id}`, task_id: t.id, done_at: t.done_at!, wont: t.wont }));
  const items = [...logged, ...old].sort((a, b) => b.done_at.localeCompare(a.done_at));
  if (!items.length) return <Empty text="עוד לא סימנת כלום. יאללה, הראשונה מחכה 💪" />;
  const groups = new Map<string, LionelDone[]>();
  for (const d of items) groups.set(localDay(d.done_at), [...(groups.get(localDay(d.done_at)) ?? []), d]);
  const listOf = (id: string) => data.lists.find((l) => l.id === id);
  return (
    <>
      {[...groups.entries()].map(([day, list]) => (
        <div key={day} className="mb-5">
          <div className="mb-1.5 flex items-center px-1 text-sm font-bold text-fg-muted">
            <span className="flex-1">{dayLabel(day)}</span>
            <DayCount list={list} />
          </div>
          <Card>
            {list.map((d) => {
              const t = byId.get(d.task_id)!;
              return (
                <DoneRow
                  key={d.id}
                  task={t}
                  entry={d}
                  sub={`${listName(listOf(t.list_id))} · ${new Date(d.done_at).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}${t.recur ? " · חוזרת" : ""}${d.wont ? " · לא קרתה" : ""}`}
                  onOpen={onOpen}
                />
              );
            })}
          </Card>
        </div>
      ))}
    </>
  );
}

/** "3 בוצעו · 1 לא קרתה". מה שלא קרה לא נספר עם מה שבוצע */
function DayCount({ list }: { list: LionelDone[] }) {
  const wont = list.filter((d) => d.wont).length;
  const done = list.length - wont;
  return (
    <span className="text-xs font-semibold text-emerald-600">
      {done > 0 && `${done} בוצעו`}
      {wont > 0 && <span className="text-fg-faint">{`${done > 0 ? " · " : ""}${wont === 1 ? "אחת לא קרתה" : `${wont} לא קרו`}`}</span>}
    </span>
  );
}

/** שורה של משימה שבוצעה (או סומנה "לא יקרה"), עם ביטול: רגילה חוזרת לרשימה, חוזרת חוזרת לתאריך שהיה לה */
function DoneRow({ task: t, entry, sub, onOpen }: { task: LionelTask; entry: LionelDone; sub: string; onOpen: (id: string) => void }) {
  const { undoDone } = useStore();
  return (
    <div className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0">
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${entry.wont ? "bg-fg-faint" : "bg-emerald-600"}`}>
        {entry.wont ? <IX width={12} height={12} strokeWidth={3} /> : <ICheck width={12} height={12} strokeWidth={3} />}
      </span>
      <button className="min-w-0 flex-1 text-start" onClick={() => onOpen(t.id)}>
        <div className="truncate text-[15px] text-fg-muted">{t.title}</div>
        <div className="text-xs text-fg-faint">{sub}</div>
      </button>
      <button className="btn btn-ghost h-8 px-2.5 text-[12.5px]" onClick={() => undoDone(entry)} title={t.recur ? "המשימה תחזור לתאריך שהיה לה" : "המשימה תחזור לרשימה"}>
        <IRestore width={15} height={15} /> ביטול
      </button>
    </div>
  );
}

/** הארכיון של הסביבה: רשימות ומשימות שהועברו לארכיון, עם החזרה ומחיקה */
function ArchiveView({ onOpen, go }: { onOpen: (id: string) => void; go: (r: string) => void }) {
  const { data, tasks, space, listOp, refresh, archiveTask, deleteTask } = useStore();
  const lists = data.lists.filter((l) => l.archived && l.space === space);
  const archived = tasks.filter((t) => t.archived_at).sort((a, b) => b.archived_at!.localeCompare(a.archived_at!));
  const listOf = (t: LionelTask) => data.lists.find((l) => l.id === t.list_id);
  if (!lists.length && !archived.length) return <Empty text="הארכיון ריק" />;
  return (
    <>
      {lists.length > 0 && (
        <div className="mb-6">
          <div className="mb-1.5 px-1 text-sm font-bold text-fg-muted">רשימות</div>
          <Card>
            {lists.map((l) => {
              const n = data.tasks.filter((t) => t.list_id === l.id && !t.done_at && !t.archived_at).length;
              return (
                <div key={l.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0">
                  {l.kind === "shopping" ? <ICart width={17} height={17} className="text-fg-muted" /> : <IList width={17} height={17} className="text-fg-muted" />}
                  <span className="flex-1 truncate text-[15px]">{listName(l)}</span>
                  <span className="text-xs text-fg-faint">{n} פתוחות</span>
                  <button
                    className="btn btn-ghost h-8 px-2.5 text-[12.5px]"
                    onClick={async () => {
                      await listOp("archiveList", { id: l.id, archived: false }, "הרשימה חזרה");
                      await refresh(true);
                      go(l.id);
                    }}
                  >
                    <IRestore width={15} height={15} /> החזרה
                  </button>
                </div>
              );
            })}
          </Card>
        </div>
      )}
      {archived.length > 0 && (
        <>
          <div className="mb-1.5 px-1 text-sm font-bold text-fg-muted">משימות</div>
          <Card>
            {archived.map((t) => (
              <div key={t.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0">
                <button className="min-w-0 flex-1 text-start" onClick={() => onOpen(t.id)}>
                  <div className="truncate text-[15px]">{t.title}</div>
                  <div className="text-xs text-fg-faint">{listName(listOf(t))}</div>
                </button>
                <button className="btn btn-ghost h-8 px-2.5 text-[12.5px]" onClick={() => archiveTask(t, false)}>
                  <IRestore width={15} height={15} /> החזרה
                </button>
                <button className="btn btn-ghost h-8 px-2 text-coral" aria-label="מחיקה" onClick={() => deleteTask(t)}>
                  <ITrash width={15} height={15} />
                </button>
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
