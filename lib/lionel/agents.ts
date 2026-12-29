/**
 * העוזרים: דרך מי הגיעה משימה (via), ומי מהעוזרים מטפל בה (handler).
 * לוגיקה טהורה, גם לדפדפן. הסנג'ר ומיוז מזוהים לפי החיבור שלהם, ודואט וקלוד קוד מצהירים מי הם (agent),
 * כי הם יכולים להשתמש באותו חיבור. לכן via הוא תיעוד ולא הרשאה.
 */
export type Handler = "duet" | "code" | "muse" | "messenger";
export type Via = "manual" | "gmail" | "claude" | Handler;

export const HANDLERS: Handler[] = ["duet", "code", "muse", "messenger"];
export const VIA_LABEL: Record<Via, string> = {
  manual: "ידני",
  gmail: "ג'ימייל",
  claude: "Claude",
  duet: "דואט",
  code: "קלוד קוד",
  muse: "מיוז",
  messenger: "הסנג'ר",
};
export const ACTION_LABEL: Record<string, string> = {
  create: "נוצרה",
  note: "",
  next: "",
  update: "עודכנה",
  done: "בוצעה",
  wont: "לא קרתה",
  reopen: "נפתחה מחדש",
  archive: "הועברה לארכיון",
  restore: "הוחזרה מהארכיון",
  delete: "נמחקה",
};

/** מי יכול לטפל: האדם עצמו (me), או אחד העוזרים. רשימה ריקה: פתוחה לכולם */
export type Who = "me" | Handler;
export const WHO: Who[] = ["me", ...HANDLERS];
export const WHO_LABEL: Record<Who, string> = { me: "אני", duet: VIA_LABEL.duet, code: VIA_LABEL.code, muse: VIA_LABEL.muse, messenger: VIA_LABEL.messenger };
export const isWho = (v: unknown): v is Who => WHO.includes(v as Who);
/** "מיוז", "מיוז ודואט", "אני, מיוז ודואט" */
export function handlersText(list: Who[], me: string = WHO_LABEL.me): string {
  const n = list.map((h) => (h === "me" ? me : WHO_LABEL[h]));
  return n.length < 2 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} ו${n[n.length - 1]}`;
}

export const isHandler = (v: unknown): v is Handler => HANDLERS.includes(v as Handler);
export const viaLabel = (v: string | null | undefined) => (v && v in VIA_LABEL ? VIA_LABEL[v as Via] : "לא ידוע");

const isMessenger = (clientName: string | null) => (clientName ?? "").includes("סנג'ר");
const isMuse = (clientName: string | null) => /\bmuse\b|מיוז/i.test(clientName ?? "");

/** מי פונה דרך ה-MCP: לפי שם החיבור, ואם השם לא מזהה עוזר, לפי מה שהצהיר */
export function viaOfClient(clientName: string | null, declared: unknown): Via {
  if (isMessenger(clientName)) return "messenger";
  if (isMuse(clientName)) return "muse";
  return declared === "duet" || declared === "code" || declared === "muse" ? declared : "claude";
}

/** אילו עוזרים אפשר לבחור, לפי מה שהאדם חיבר לליונל */
export function handlersOf(clientNames: (string | null)[]): Handler[] {
  const out: Handler[] = [];
  if (clientNames.some((n) => !isMessenger(n) && !isMuse(n))) out.push("duet", "code");
  if (clientNames.some((n) => !isMessenger(n))) out.push("muse");
  if (clientNames.some(isMessenger)) out.push("messenger");
  return out;
}
