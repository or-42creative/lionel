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

  // נודניק ישן ותאריך חדש
  const { filterView } = await import("../lib/lionel/views");
  const { todayStr } = await import("../lib/lionel/format");
  const { addDays } = await import("../lib/lionel/dates");
  const today = todayStr();
  const past = new Date(Date.now() - 36e5).toISOString();
  const soon = new Date(Date.now() + 36e5).toISOString();
  const inToday = (t: Awaited<ReturnType<typeof s.updateTask>>) => filterView([t], "today").length > 0;
  const sn = await s.createTask(A, { list_id: list, title: "נודניק ישן", due_date: today, snoozed_until: past });
  check(inToday(await s.updateTask(A, sn.id, { due_date: today, title: "אותו תאריך" })), "אותו תאריך: הנודניק נשאר, המשימה בהיום");
  const moved = await s.updateTask(A, sn.id, { due_date: addDays(today, 1) });
  check(moved.snoozed_until === null && !inToday(moved), "הועברה למחר: הנודניק הישן בוטל והיא לא בהיום");
  check(inToday(await s.updateTask(A, sn.id, { snoozed_until: past })), "נודניק להיום על משימה של מחר עדיין מחזיר להיום");
  const both = await s.updateTask(A, sn.id, { due_date: addDays(today, 2), snoozed_until: soon });
  check(both.snoozed_until === soon, "תאריך ונודניק יחד: שניהם נשמרים");
  await q(`DELETE FROM lionel_tasks WHERE id = $1`, [sn.id]);

  const long = "תמליל ".repeat(3000).trim();
  const t = await call("lionel_add_task", { title: "לשאול את דנה", list_id: list, handler: "messenger", agent: "duet", source_url: "https://example.com/d", source_text: long });
  const id = t.id as string;
  check(t.via === "duet" && String(t.handlers) === "messenger" && t.has_source_text === true, "הוספה דרך דואט, עם מטפל ומקור");
  check((await call("lionel_add_task", { title: "מהבוט", list_id: list, agent: "duet" }, BOT)).via === "messenger", "הסנג'ר מזוהה לפי החיבור ולא לפי ההצהרה");
  check((await call("lionel_add_task", { title: "סתם", list_id: list })).via === "claude", "Claude בלי הצהרה");
  const byName = await call("lionel_add_task", { title: "ממיוז", list_id: list, agent: "code" }, "Muse");
  const declared = await call("lionel_add_task", { title: "ממיוז בהצהרה", list_id: list, agent: "muse", handler: "muse" });
  check(byName.via === "muse" && declared.via === "muse" && String(declared.handlers) === "muse", "מיוז: לפי שם החיבור או לפי ההצהרה, וגם כמטפל");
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
  check(!seen.has_source_text && !seen.handlers, "שותף לא רואה עוזר או טקסט של מישהו אחר ב-MCP");
  check((await s.createTask(B, { list_id: list, title: "גניבה", source_id: (await s.sync({ email: A, name: null })).tasks.find((x) => x.id === id)!.source_id })).source_id === null, "אי אפשר לצרף טקסט של אחר");
  await throws(() => s.updateTask(B, id, { source_text: "דריסה" }), "שותף לא דורס טקסט מקור");

  // שכפול, מחיקה עם ביטול, מיזוג
  const dup = await s.duplicateTask(A, id);
  check(dup.source_id !== null && dup.handlers?.join() === "messenger", "שכפול שומר מקור ומטפל");
  const other = await s.createTask(A, { list_id: list, title: "שנייה", source_text: "טקסט שני" });
  await s.mergeTasks(A, [dup.id, other.id]);
  const merged = (await s.getSource(A, dup.id)).text;
  check(merged.includes(long) && merged.includes("טקסט שני"), "מיזוג שומר את שני הטקסטים");
  await q(`UPDATE lionel_sources SET created_at = now() - interval '30 days' WHERE body = $1`, [long]);
  await s.createTask(A, { list_id: list, title: "ניקוי", source_text: "עוד" });
  check((await s.getSource(A, id)).text === long, "ניקוי לא מוחק טקסט שבשימוש");
  await runOp(A, { op: "deleteTask", id: dup.id });
  await throws(() => s.getSource(A, dup.id), "משימה שנמחקה: אין גישה");

  await throws(() => call("lionel_update_task", { id, priority: 2, agent: "code" }), "קלוד קוד לא נוגע במשימה של הסנג'ר");
  await call("lionel_update_task", { id, priority: 2, agent: "code", user_asked: true });
  await call("lionel_complete_task", { id, result: "דנה אישרה" }, BOT);
  const log = await s.taskHistory(A, id);
  check(log[0].action === "done" && log[0].via === "messenger" && log[0].body === "דנה אישרה", "יומן: מי סגר ומה יצא");
  check(log.some((e) => e.action === "update" && e.via === "code" && e.note === "עדיפות: דחוף · בבקשה מפורשת" && e.tech) && log.at(-1)!.action === "create", "יומן: עדכון ויצירה");
  const ui = await runOp(A, { op: "createTask", task: { list_id: list, title: "ידני" } }) as { via: string; id: string };
  check(ui.via === "manual", "מהאתר: ידני");
  check((await runOp(A, { op: "createTask", task: { list_id: list, title: "מייל" } }, "gmail") as { via: string }).via === "gmail", "מהתוסף: ג'ימייל");
  await q(`UPDATE lionel_tasks SET via = NULL WHERE id = $1`, [ui.id]);
  check((await s.sync({ email: A, name: null })).tasks.find((x) => x.id === ui.id)!.via === null, "משימה ישנה: לא ידוע");

  // ---------- מי מטפל, יומן, נעיצה והמשך ----------
  type Log = { log: { by: string; what?: string; text?: string; pinned?: boolean }[]; previous_task?: { title: string; log: unknown[] }; continued_in?: { title: string }[] };
  const hist = async (x: string) => (await call("lionel_get_history", { id: x })) as unknown as Log;
  const { SCHEMA } = await import("../lib/schema");
  const m = await call("lionel_add_task", { title: "רק מיוז", space: "private", handlers: ["muse"], due_date: today, notes: "טלפון 050", agent: "duet" });
  const mid = m.id as string;
  check(m.pinned === "טלפון 050", "פרטים בהוספה: נעוצים");
  const day = async (agent?: string) => (await call("lionel_get_tasks", { space: "private", view: "today", ...(agent ? { agent } : {}) })) as Out & { not_yours?: { id: string }[] };
  const dDay = await day("duet");
  check(!dDay.tasks.some((x) => x.id === mid) && !!dDay.not_yours?.some((x) => x.id === mid), "דואט: המשימה של מיוז בנפרד");
  check((await day("muse")).tasks.some((x) => x.id === mid), "מיוז: המשימה ברשימה שלו");
  for (const [name, args] of [["lionel_update_task", { due_date: addDays(today, 1) }], ["lionel_complete_task", {}], ["lionel_delete_task", {}], ["lionel_add_log", { text: "x" }]] as const)
    await throws(() => call(name, { id: mid, agent: "duet", ...args }), `דואט חסום: ${name}`);
  await throws(() => call("lionel_update_task", { id: mid, handlers: [], agent: "duet" }), "דואט לא משחרר לעצמו");
  const post = await call("lionel_update_task", { id: mid, due_date: "2030-01-06", log: "עידית בחופש", agent: "muse" });
  check(String(post.last_log).includes("מיוז: נדחתה ליום ראשון 6.1.30: עידית בחופש") && !post.hint, "דחייה עם סיבה");
  check(!!(await call("lionel_update_task", { id: mid, due_date: "2030-01-07", agent: "muse" })).hint, "דחייה בלי סיבה: תזכורת לעוזר");
  await call("lionel_add_log", { id: mid, text: "דיברתי, עוד לא סגור", agent: "muse" });
  const open = await call("lionel_update_task", { id: mid, handlers: ["me", "duet", "code", "muse", "messenger"], agent: "muse" });
  check(!open.handlers, "כולם מסומנים: פתוחה לכולם");
  const two = await call("lionel_update_task", { id: mid, handlers: ["muse", "me"], agent: "duet" });
  check(String(two.handlers) === "me,muse", "בחירה מרובה");
  await throws(() => call("lionel_update_task", { id: mid, handlers: ["nobody"], agent: "muse" }), "מטפל לא מוכר נדחה");
  const wait = await call("lionel_update_task", { id: mid, waiting_on: "אבא", agent: "muse" });
  check(wait.waiting_since === new Date().toISOString().slice(0, 10), "ממתי מחכים");
  check((await call("lionel_get_tasks", { search: "עוד לא סגור" }) as unknown as unknown[]).length === 1, "חיפוש בתוך היומן");

  // תיקון ומחיקה: רק של מי שכתב
  await runOp(A, { op: "addLog", id: mid, text: "שורה שלי" });
  const mineLog = (await s.taskHistory(A, mid)).find((e) => e.body === "שורה שלי")!;
  await throws(() => s.editLog(B, mineLog.id, "פריצה"), "אדם אחר לא מתקן יומן");
  await runOp(A, { op: "pinLog", id: mineLog.id, pinned: true });
  await runOp(A, { op: "editLog", id: mineLog.id, text: "תוקן" });
  check((await s.requireTask(A, mid)).notes === "טלפון 050\nתוקן", "נעיצה ותיקון");
  await runOp(A, { op: "editLog", id: mineLog.id, text: "" });
  check((await s.requireTask(A, mid)).notes === "טלפון 050", "מחיקת שורה");
  await throws(() => s.addLog(A, "manual", mid, "א".repeat(10_001)), "שורה ארוכה מדי נדחית");

  // המשך
  const cont = await call("lionel_add_task", { title: "ההמשך", space: "private", continues_id: mid, agent: "muse" });
  const ch = await hist(cont.id as string);
  check(ch.previous_task?.title === "רק מיוז" && ch.previous_task.log.length > 4, "היומן של הקודמת נקרא מההמשך");
  check((await hist(mid)).continued_in?.[0].title === "ההמשך", "הקודמת יודעת איפה ממשיכים");
  const secret = await s.createTask(A, { list_id: (await s.createList(A, "רק שלי", "tasks", "private")).id, title: "סוד", notes: "פרטי" });
  await throws(() => s.taskLog(B, secret.id), "אין גישה למשימה פרטית של אחר");
  await throws(() => s.createTask(B, { list_id: list, title: "x", continues_id: secret.id }), "אי אפשר להמשיך משימה בלי גישה אליה");

  // הקלדת שעה: שורה אחת
  const n0 = (await s.taskHistory(A, mid)).length;
  for (const tt of ["01:00", "10:00", "10:30"]) await runOp(A, { op: "updateTask", id: mid, patch: { due_time: tt } });
  const n1 = await s.taskHistory(A, mid);
  check(n1.length === n0 + 1 && n1[0].note === "השעה: 10:30", "כמה עדכונים ברצף: שורה אחת");
  await runOp(A, { op: "updateTask", id: mid, patch: { due_time: "10:30" } });
  check((await s.taskHistory(A, mid)).length === n1.length, "בלי שינוי: בלי שורה");

  // מחיקה וביטול: היומן חוזר, גם של תת משימה
  const sub = await s.createTask(A, { title: "תת", parent_id: mid, notes: "פרט של תת" });
  const len = (await s.taskHistory(A, mid)).length;
  await runOp(A, { op: "deleteTask", id: mid });
  await throws(() => s.createTask(B, { list_id: list, title: "גניבת יומן", log_from: mid }).then(async (x) => { if ((await s.taskHistory(B, x.id)).length <= 1) throw new Error("ok"); }), "אחר לא מקבל יומן שמחקתי");
  const back = (await runOp(A, { op: "createTask", task: { list_id: m.list_id, title: "רק מיוז", log_from: mid } })) as { id: string; notes: string; via: string };
  const subBack = (await runOp(A, { op: "createTask", task: { title: "תת", parent_id: back.id, log_from: sub.id } })) as { notes: string };
  check((await s.taskHistory(A, back.id)).length === len && back.notes === "טלפון 050" && back.via === "duet", "ביטול מחיקה מחזיר יומן ומקור");
  check(subBack.notes === "פרט של תת", "ביטול מחיקה: גם לתת משימה");

  // שכפול רשימה ומיזוג שומרים את מה שנעוץ
  const dl = await s.duplicateList(A, m.list_id as string);
  check((await s.sync({ email: A, name: null })).tasks.some((x) => x.list_id === dl.id && x.notes === "טלפון 050"), "שכפול רשימה שומר נעוצים");
  const o2 = await s.createTask(A, { list_id: m.list_id as string, title: "לאיחוד", notes: "פרט ב" });
  check((await s.mergeTasks(A, [back.id, o2.id])).notes === "טלפון 050\n• לאיחוד\nפרט ב", "מיזוג שומר נעוצים");

  // מעבר מהגרסה הקודמת: הערות ומטפל, פעם אחת, ומה שנמחק לא חוזר
  const old = await s.createTask(A, { list_id: list, title: "ישנה" });
  await q(`UPDATE lionel_tasks SET notes = $2, handler = 'muse', handler_email = $3 WHERE id = $1`, [old.id, "הערה ישנה\nשורה שנייה", A]);
  await q(SCHEMA);
  await q(SCHEMA);
  const mig = await s.requireTask(A, old.id);
  check(mig.notes === "הערה ישנה\nשורה שנייה" && mig.handlers?.join() === "muse", "הערה ישנה: שורה נעוצה אחת, מילה במילה");
  await s.editLog(A, (await s.taskHistory(A, old.id)).find((e) => e.pinned)!.id, "");
  await s.updateTask(A, old.id, { handlers: null });
  await q(SCHEMA);
  const gone = await s.requireTask(A, old.id);
  check(gone.notes === null && gone.handlers === null, "מה שנמחק לא חוזר");

  // "לא יקרה": לא נמחקת, לא נספרת, ולא שוברת חזרה
  const W = (await s.createList(A, "לא יקרה", "tasks", "private")).id;
  const row = async (id: string) => (await s.sync({ email: A, name: null })).tasks.find((x) => x.id === id)!;
  const marks = async (id: string) => (await s.sync({ email: A, name: null })).done.filter((d) => d.task_id === id);
  const paid = async () => (await q<{ n: number }>(`SELECT count(*)::int AS n FROM lionel_game_ledger WHERE email = $1 AND kind = 'done'`, [A]))[0].n;
  const counted = async () => (await s.todayForWidget(A, "private")).doneToday;
  const [p0, c0] = [await paid(), await counted()];
  const gym = await s.createTask(A, { list_id: W, title: "אימון", due_date: today, recur: { freq: "daily", interval: 1, missed: "skip" } });
  await runOp(A, { op: "wontTask", id: gym.id, today });
  const g1 = await row(gym.id);
  check(g1.due_date === addDays(today, 1) && !g1.done_at && !g1.wont, "חוזרת: לא יקרה היום, חוזרת מחר");
  check(!inToday(g1) && (await marks(gym.id)).length === 1 && (await marks(gym.id))[0].wont === true, "יורדת מהיום ונשארת מסומנת כלא קרתה");
  check((await paid()) === p0 && (await counted()) === c0, "לא נספרת כבוצעה ובלי פרס");
  check((await s.taskHistory(A, gym.id)).some((e) => e.action === "wont" && !e.tech), "נרשם ביומן המשימה");
  await runOp(A, { op: "wontTask", id: gym.id, today });
  check((await row(gym.id)).due_date === addDays(today, 1) && (await marks(gym.id)).length === 1, "סימון כפול לא מדלג על מחר");
  await runOp(A, { op: "completeTask", id: gym.id, today });
  check((await row(gym.id)).due_date === addDays(today, 1) && (await marks(gym.id)).length === 1 && !(await marks(gym.id))[0].wont, "בסוף כן קרה: הסימון מתחלף, ומחר נשאר");
  check((await paid()) === p0 + 1 && (await counted()) === c0 + 1, "ואז הוא כן נספר");
  await runOp(A, { op: "undoDone", id: (await marks(gym.id))[0].id });
  check((await row(gym.id)).due_date === today && !(await marks(gym.id)).length, "ביטול מחזיר להיום");
  const tok = await s.createTask(A, { list_id: W, title: "טיקטוק", due_date: addDays(today, -1), recur: { freq: "daily", interval: 1, missed: "stack" } });
  await runOp(A, { op: "wontTask", id: tok.id, today });
  check((await row(tok.id)).due_date === today, "משלימים אותו: רק המופע של אתמול ירד");
  const one = await s.createTask(A, { list_id: W, title: "פגישה", due_date: today });
  const kidDone = await s.createTask(A, { title: "נעשה", parent_id: one.id });
  const kid = await s.createTask(A, { title: "פתוח", parent_id: one.id });
  await runOp(A, { op: "completeTask", id: kidDone.id, today });
  const c1 = await counted();
  const w = await call("lionel_complete_task", { id: one.id, wont: true, result: "בוטלה", agent: "duet" });
  const wl = (await s.taskHistory(A, one.id))[0];
  check(w.wont === true && !w.done_at && wl.action === "wont" && wl.body === "בוטלה" && wl.via === "duet", "עוזר מסמן לא יקרה עם סיבה");
  check((await row(one.id)).wont && (await row(kid.id)).wont && !(await row(kidDone.id)).wont, "תת משימה פתוחה נסגרת איתה, ומה שבוצע נשאר בוצע");
  check((await counted()) === c1 && !filterView([await row(one.id)], "today").length, "רגילה: לא בפתוחות ולא בספירה");
  await runOp(A, { op: "completeTask", id: one.id, today });
  check(!(await row(one.id)).wont && !!(await row(one.id)).done_at && (await marks(one.id)).length === 1, "רגילה: שינוי דעה לבוצע");
  await runOp(A, { op: "wontTask", id: one.id, today });
  await runOp(A, { op: "uncompleteTask", id: one.id });
  const re = [await row(one.id), await row(kid.id)];
  check(re.every((x) => !x.done_at && !x.wont), "החזרה פותחת גם את תת המשימה שנסגרה איתה");
  await throws(() => runOp(B, { op: "wontTask", id: one.id }), "אדם אחר לא מסמן משימה פרטית");
  console.log(fails ? `${fails} נכשלו` : "הכול עבר");
  process.exit(fails ? 1 : 0);
}
main().catch((e) => (console.error(e), process.exit(1)));
export {}; // מודול נפרד, כדי ששמות לא יתנגשו עם הבדיקות האחרות
