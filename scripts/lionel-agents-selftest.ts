/**
 * בדיקה עצמית לעוזרים של ליונל: מקור, מי מטפל, טקסט מקור ויומן, דרך ה-MCP. רק מול מסד מקומי:
 *   npx pglite-server -p 54329 -m 10
 *   DATABASE_URL="postgres://postgres@127.0.0.1:54329/postgres?sslmode=disable" npm run lionel-agents:selftest
 */
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "")) {
  console.error("רק מול מסד מקומי. DATABASE_URL צריך להצביע על localhost");
  process.exit(1);
}
let fails = 0;
const check = (ok: boolean, label: string) => {
  console.log(ok ? "PASS" : "FAIL", label);
  if (!ok) fails++;
};
const throws = async (fn: () => Promise<unknown>, label: string) => check(await fn().then(() => false, () => true), label);

async function main() {
  const { q } = await import("../lib/db");
  const s = await import("../lib/lionel/service");
  const { runOp } = await import("../lib/lionel/ops");
  const { handleRpc } = await import("../lib/lionel/mcp");
  const { handlersOf, viaOfClient } = await import("../lib/lionel/agents");
  const { sha256, oauthClientName } = await import("../lib/lionel/auth");
  const A = "agents-a@example.com";
  const B = "agents-b@example.com";
  const BOT = "הסנג'ר (העוזר בווטסאפ)";
  type Out = Record<string, unknown> & { tasks: Record<string, unknown>[] };
  const call = async (name: string, args: object, client: string | null = "Claude", who = A) => {
    const r = (await handleRpc(who, { id: 1, method: "tools/call", params: { name, arguments: args } } as never, client)) as {
      result: { isError?: boolean; content: { text: string }[] };
    };
    if (r.result.isError) throw new Error(r.result.content[0].text);
    return JSON.parse(r.result.content[0].text) as Out;
  };

  const first = await s.sync({ email: A, name: null });
  const list = first.lists[0].id;
  check(first.agents.length === 0, "בלי חיבור: אין בחירת מטפל");
  await q(`INSERT INTO lionel_oauth_clients (client_id, name, redirect_uris) VALUES ('t-bot', $1, '[]'), ('t-cl', 'Claude', '[]') ON CONFLICT DO NOTHING`, [BOT]);
  await q(`INSERT INTO lionel_oauth_tokens (token_hash, kind, client_id, email, expires_at) VALUES ($1, 'access', 't-bot', $3, now() + interval '1 day'), ($2, 'access', 't-cl', $3, now() + interval '1 day') ON CONFLICT DO NOTHING`, [sha256("x1"), sha256("x2"), A]);
  check((await s.sync({ email: A, name: null })).agents.join() === "duet,code,muse,messenger", "אחרי חיבור: כל העוזרים");
  check(handlersOf(["Muse"]).join() === "muse" && handlersOf([BOT]).join() === "messenger", "חיבור של מיוז בלבד או של הסנג'ר בלבד: רק הוא");
  check((await oauthClientName("x1")) === BOT, "שם החיבור לפי האסימון");

  const long = "תמליל ".repeat(3000).trim();
  const t = await call("lionel_add_task", { title: "לשאול את דנה", list_id: list, handler: "messenger", agent: "duet", source_url: "https://example.com/d", source_text: long });
  const id = t.id as string;
  check(t.via === "duet" && t.handler === "messenger" && t.has_source_text === true, "הוספה דרך דואט, עם מטפל ומקור");
  check((await call("lionel_add_task", { title: "מהבוט", list_id: list, agent: "duet" }, BOT)).via === "messenger", "הסנג'ר מזוהה לפי החיבור ולא לפי ההצהרה");
  check((await call("lionel_add_task", { title: "סתם", list_id: list })).via === "claude", "Claude בלי הצהרה");
  const byName = await call("lionel_add_task", { title: "ממיוז", list_id: list, agent: "code" }, "Muse");
  const declared = await call("lionel_add_task", { title: "ממיוז בהצהרה", list_id: list, agent: "muse", handler: "muse" });
  check(byName.via === "muse" && declared.via === "muse" && declared.handler === "muse", "מיוז: לפי שם החיבור או לפי ההצהרה, וגם כמטפל");
  check(viaOfClient("Museum bot", null) === "claude", "שם שרק מתחיל ב-muse לא נחשב מיוז");
  check((await call("lionel_get_tasks", { handler: "muse", space: "private" })).tasks.map((x) => x.id).join() === declared.id, "סינון: רק מה שמחכה למיוז");
  for (const x of [byName, declared]) await runOp(A, { op: "deleteTask", id: x.id as string });
  check(!JSON.stringify(await s.sync({ email: A, name: null })).includes("תמליל תמליל"), "הטקסט הארוך לא בסנכרון");
  check((await call("lionel_get_source", { id })).text === long, "הטקסט המלא נשמר מילה במילה");

  const ids = async (handler: string) => (await call("lionel_get_tasks", { handler, space: "private" })).tasks.map((x) => x.id);
  check((await ids("messenger")).join() === id, "סינון: רק מה שמחכה לסנג'ר, גם בלי תאריך");
  check(!(await ids("me")).includes(id) && (await ids("me")).length === 2, "סינון: מה שאצלי");
  await throws(() => call("lionel_get_tasks", { handler: "nobody" }), "עוזר לא מוכר נדחה");
  await s.updateTask(A, id, { snoozed_until: new Date(Date.now() + 864e5).toISOString() });
  check((await ids("messenger")).length === 0, "מה שבנודניק לא מחכה לעוזר");
  await s.updateTask(A, id, { snoozed_until: null });

  await throws(() => s.updateTask(A, id, { source_url: "javascript:alert(1)" }), "קישור מסוכן נדחה");
  await throws(() => s.updateTask(A, id, { source_text: "א".repeat(200_001) }), "טקסט ארוך מדי נדחה ולא נחתך בשקט");

  // רשימה משותפת: השותף לא רואה את הטקסט ולא את העוזר, ולא יכול לקחת את הטקסט
  await q(`INSERT INTO lionel_members (list_id, email, role) VALUES ($1, $2, 'editor')`, [list, B]);
  await throws(() => s.getSource(B, id), "שותף לא פותח טקסט מקור");
  const seen = (await call("lionel_get_tasks", { list_id: list, view: "all" }, "Claude", B)).tasks.find((x) => x.id === id)!;
  check(!seen.has_source_text && !seen.handler, "שותף לא רואה עוזר או טקסט של מישהו אחר ב-MCP");
  check((await s.createTask(B, { list_id: list, title: "גניבה", source_id: (await s.sync({ email: A, name: null })).tasks.find((x) => x.id === id)!.source_id })).source_id === null, "אי אפשר לצרף טקסט של אחר");
  await throws(() => s.updateTask(B, id, { source_text: "דריסה" }), "שותף לא דורס טקסט מקור");

  // שכפול, מחיקה עם ביטול, מיזוג
  const dup = await s.duplicateTask(A, id);
  check(dup.source_id !== null && dup.handler === "messenger", "שכפול שומר מקור ומטפל");
  const other = await s.createTask(A, { list_id: list, title: "שנייה", source_text: "טקסט שני" });
  await s.mergeTasks(A, [dup.id, other.id]);
  const merged = (await s.getSource(A, dup.id)).text;
  check(merged.includes(long) && merged.includes("טקסט שני"), "מיזוג שומר את שני הטקסטים");
  await q(`UPDATE lionel_sources SET created_at = now() - interval '30 days' WHERE body = $1`, [long]);
  await s.createTask(A, { list_id: list, title: "ניקוי", source_text: "עוד" });
  check((await s.getSource(A, id)).text === long, "ניקוי לא מוחק טקסט שבשימוש");
  await runOp(A, { op: "deleteTask", id: dup.id });
  await throws(() => s.getSource(A, dup.id), "משימה שנמחקה: אין גישה");

  await call("lionel_update_task", { id, priority: 2, agent: "code" });
  await call("lionel_complete_task", { id, result: "דנה אישרה" }, BOT);
  const log = await s.taskHistory(A, id);
  check(log[0].action === "done" && log[0].via === "messenger" && log[0].note === "דנה אישרה", "יומן: מי סגר ומה יצא");
  check(log.some((e) => e.action === "update" && e.via === "code" && e.note === "עדיפות") && log.at(-1)!.action === "create", "יומן: עדכון ויצירה");
  const ui = await runOp(A, { op: "createTask", task: { list_id: list, title: "ידני" } }) as { via: string; id: string };
  check(ui.via === "manual", "מהאתר: ידני");
  check((await runOp(A, { op: "createTask", task: { list_id: list, title: "מייל" } }, "gmail") as { via: string }).via === "gmail", "מהתוסף: ג'ימייל");
  await q(`UPDATE lionel_tasks SET via = NULL WHERE id = $1`, [ui.id]);
  check((await s.sync({ email: A, name: null })).tasks.find((x) => x.id === ui.id)!.via === null, "משימה ישנה: לא ידוע");
  console.log(fails ? `${fails} נכשלו` : "הכול עבר");
  process.exit(fails ? 1 : 0);
}
main().catch((e) => (console.error(e), process.exit(1)));
export {}; // מודול נפרד, כדי ששמות לא יתנגשו עם הבדיקות האחרות
