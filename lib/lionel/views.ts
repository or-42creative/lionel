import type { LionelTask } from "./types";
import { todayStr } from "./format";

export type ViewId = "today" | "upcoming" | "followup" | "waiting" | "snoozed";

export const VIEW_TITLES: Record<ViewId, string> = {
  today: "היום",
  upcoming: "בקרוב",
  followup: "פולואו אפ",
  waiting: "מחכה לתשובה",
  snoozed: "בנודניק",
};

const nowIso = () => new Date().toISOString();

export const isSnoozed = (t: LionelTask) => !!t.snoozed_until && t.snoozed_until > nowIso();
/** חזרה מנודניק: הזמן שנקבע הגיע, והמשימה חזרה להיום (גם אם תאריך היעד שלה מאוחר יותר) */
export const backFromSnooze = (t: LionelTask) => !!t.snoozed_until && !isSnoozed(t);
export const isActive = (t: LionelTask) => !t.done_at && !t.archived_at && !isSnoozed(t);

export function sortTasks(a: LionelTask, b: LionelTask): number {
  const ad = a.due_date ?? "9999";
  const bd = b.due_date ?? "9999";
  if (ad !== bd) return ad < bd ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  const at = a.due_time ?? "99";
  const bt = b.due_time ?? "99";
  if (at !== bt) return at < bt ? -1 : 1;
  return a.sort - b.sort;
}

export function filterView(tasks: LionelTask[], view: ViewId): LionelTask[] {
  const t = todayStr();
  const now = nowIso();
  switch (view) {
    case "today":
      return tasks
        .filter(
          (x) =>
            isActive(x) &&
            !x.follow_up &&
            ((x.due_date && x.due_date <= t) || (x.follow_up_date && x.follow_up_date <= t) || (x.snoozed_until && x.snoozed_until <= now)),
        )
        .sort(sortTasks);
    case "upcoming":
      return tasks.filter((x) => isActive(x) && !x.follow_up && x.due_date && x.due_date > t).sort(sortTasks);
    case "followup":
      return tasks.filter((x) => isActive(x) && x.follow_up).sort(sortTasks);
    case "waiting":
      return tasks
        .filter((x) => !x.done_at && !x.archived_at && x.waiting_on)
        .sort((a, b) => (a.follow_up_date ?? "9999").localeCompare(b.follow_up_date ?? "9999"));
    case "snoozed":
      return tasks.filter((x) => !x.done_at && !x.archived_at && isSnoozed(x)).sort((a, b) => a.snoozed_until!.localeCompare(b.snoozed_until!));
  }
}

export const followUpDue = (t: LionelTask) => !!t.waiting_on && !!t.follow_up_date && t.follow_up_date <= todayStr();
