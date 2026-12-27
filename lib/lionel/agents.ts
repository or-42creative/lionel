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
  update: "עודכנה",
  done: "בוצעה",
  reopen: "נפתחה מחדש",
  archive: "הועברה לארכיון",
  restore: "הוחזרה מהארכיון",
  delete: "נמחקה",
};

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
