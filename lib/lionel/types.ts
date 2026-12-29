import type { ChallengeState, GameState } from "./game";
import type { Handler, Via, Who } from "./agents";
export type Recur = {
  freq: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  /** לשבועי: ימים בשבוע, 0 = ראשון */
  days?: number[];
  /** יום שפוספס: stack = כל מופע עומד בפני עצמו (משלימים אותו), skip = מה שעבר מת (קופצת למופע של היום או הבא) */
  missed?: "stack" | "skip";
};

export type LionelPerson = { email: string; name: string | null };

/** הארגון של המשתמש. בלי ארגון: רק מרחב פרטי, בלי שיתוף, העברה ודירוג */
export type LionelOrg = { id: string; name: string; role: "owner" | "admin" | "member" };

/** שתי סביבות: עבודה ופרטי. כל אחד מחליט לעצמו לאיזו סביבה שייכת כל רשימה */
export type LionelSpace = "work" | "private";
export const SPACES: LionelSpace[] = ["work", "private"];

export type LionelList = {
  id: string;
  name: string;
  /** אימוג'י שמוצג ליד השם */
  emoji: string | null;
  kind: "tasks" | "shopping";
  owner_email: string;
  role: "owner" | "editor";
  space: LionelSpace;
  /** בארכיון (אצלי). לא מופיעה בניווט ובתצוגות */
  archived: boolean;
  members: LionelPerson[];
};

export type LionelTask = {
  id: string;
  list_id: string;
  title: string;
  /** מה שנעוץ ביומן (מחליף את ההערות). בשליחה: פרטים שייכנסו ליומן */
  notes: string | null;
  /** השורה המשמעותית האחרונה ביומן */
  last_log: LionelLastLog | null;
  due_date: string | null;
  due_time: string | null;
  priority: number;
  recur: Recur | null;
  snoozed_until: string | null;
  waiting_on: string | null;
  /** ממתי מחכים. null: לא ידוע */
  waiting_since: string | null;
  follow_up_date: string | null;
  /** פולואו אפ: לא היום, אבל לעקוב שלא תתפספס. מוצגת במדור "פולואו אפ" ולא ב"היום" וב"בקרוב" */
  follow_up: boolean;
  assignee_email: string | null;
  done_at: string | null;
  /** נסגרה כ"לא יקרה": done_at מלא, אבל היא לא בוצעה ולא נספרת */
  wont: boolean;
  archived_at: string | null;
  /** תת משימה: המשימה שהיא שייכת אליה (רמה אחת בלבד) */
  parent_id: string | null;
  sort: number;
  /** דרך מי נוצרה. null: לפני שהתחלנו לרשום */
  via: Via | null;
  /** מי מטפל, לפי הבחירה של handler_email. null: פתוחה לכולם */
  handlers: Who[] | null;
  handler_email: string | null;
  /** משימת המשך של המשימה הזאת */
  continues_id: string | null;
  source_url: string | null;
  /** טקסט מקור ארוך. נפתח רק למי ששמר אותו (source_email) */
  source_id: string | null;
  source_email: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/** שורה ביומן של משימה */
export type LionelLogEntry = {
  id: string;
  who: string;
  /** שורה שלי: אפשר לתקן ולמחוק את מה שכתוב בה */
  mine: boolean;
  via: string;
  action: string;
  /** מה השתנה (נכתב לבד) */
  note: string | null;
  /** מה שכתבו */
  body: string | null;
  pinned: boolean;
  tech: boolean;
  at: string;
  edited: boolean;
};
export type LionelLastLog = { via: string; email: string; at: string; action: string; note: string | null; body: string | null };
export type LionelTaskLog = {
  log: LionelLogEntry[];
  /** המשימה שממנה המשכנו, עם היומן שלה */
  prev: { id: string; title: string; done_at: string | null; wont: boolean; log: LionelLogEntry[] } | null;
  /** משימות ההמשך של המשימה הזאת */
  next: { id: string; title: string; done_at: string | null; wont: boolean }[];
};

export type LionelExamples = Record<LionelSpace, string[]>;

/** סימון אחד כבוצע (מהיומן). משימה חוזרת יכולה להופיע כמה פעמים */
export type LionelDone = { id: string; task_id: string; done_at: string; /** "לא יקרה": לא נספר כבוצע */ wont?: boolean };

export type LionelSync = {
  me: LionelPerson;
  /** הארגון שלי, או null (רק פרטי) */
  org: LionelOrg | null;
  lists: LionelList[];
  tasks: LionelTask[];
  v: string;
  examples: LionelExamples;
  /** העוזרים שחיברתי לליונל. ריק: לא מציגים בחירה */
  agents: Handler[];
  /** מה שסימנתי כבוצע ב-14 הימים האחרונים, האחרון ראשון */
  done: LionelDone[];
  /** חלון ההתראות, והעברות שלי שעוד מחכות לאישור */
  inbox: LionelInbox;
  /** מצב גיימינג. null אם המסד לא החזיר */
  game?: (GameState & { justDone: ChallengeState[] }) | null;
};

export type HandoffStatus = "pending" | "accepted" | "declined" | "cancelled";

/** התראה: בקשה להעביר אליי משימה, או תשובה על בקשה ששלחתי */
export type LionelNotification = {
  id: string;
  kind: "handoff_request" | "handoff_accepted" | "handoff_declined" | "handoff_cancelled";
  actor: LionelPerson | null;
  handoff_id: string | null;
  /** מצב הבקשה עכשיו (לבקשה אליי: האם עוד אפשר לאשר או לדחות) */
  status: HandoffStatus | null;
  title: string | null;
  /** ההודעה שצורפה (לבקשה) או התשובה (לאישור / דחייה) */
  message: string | null;
  notes: string | null;
  due_date: string | null;
  created_at: string;
  read: boolean;
};

/** העברה ששלחתי ועוד לא קיבלה תשובה, לפי משימה */
export type LionelOutgoing = { id: string; task_id: string; to: LionelPerson };

export type LionelInbox = { notifications: LionelNotification[]; outgoing: LionelOutgoing[] };
