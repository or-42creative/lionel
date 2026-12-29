/**
 * בדיקה עצמית לאנשים, ארגונים והתחברות של ליונל (identity.ts, viewer.ts, session.ts) מול מסד ריק.
 * רק מול מסד מקומי (localhost), כי היא כותבת נתוני בדיקה. למשל עם PGlite:
 *   npx pglite-server -p 54329 -m 10
 *   DATABASE_URL="postgres://postgres@127.0.0.1:54329/postgres?sslmode=disable" npm run lionel-orgs:selftest
 */
const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error("רק מול מסד מקומי. DATABASE_URL צריך להצביע על localhost");
  process.exit(1);
}

let fails = 0;
const check = (ok: boolean, label: string) => {
  console.log(ok ? "PASS" : "FAIL", label);
  if (!ok) fails++;
};
async function throws(fn: () => Promise<unknown>, label: string) {
  try {
    await fn();
    check(false, label);
  } catch {
    check(true, label);
  }
}

async function main() {
  const { q } = await import("../lib/db");
  const viewer = await import("../lib/lionel/viewer");
  const id = await import("../lib/lionel/identity");
  const s = await import("../lib/lionel/service");
  const sess = await import("../lib/lionel/session");
  const { gameBoard, setEnabled } = await import("../lib/lionel/gameServer");

  await q(`SELECT 1 FROM lionel_orgs`); // יוצר את הסכימה
  // רשימה קיימת מלפני השינוי, משותפת עם מי שכבר לא עובד
  await q(`INSERT INTO lionel_lists (id, name, kind, owner_email) VALUES ('L1', 'קיימת', 'tasks', 'noa@example.com')`);
  await q(`INSERT INTO lionel_members (list_id, email, role) VALUES ('L1', 'noa@example.com', 'owner'), ('L1', 'gone@example.com', 'editor')`);

  // ארגון לדוגמה: בעלים, מנהל, חבר ואורח מדומיין אחר
  await q(`INSERT INTO lionel_users (email, name) VALUES ('noa@example.com', 'נועה'), ('dana@example.com', 'דנה'), ('boss@example.com', 'הבוס'), ('guest@partner.com', 'אורח'), ('gone@example.com', 'לשעבר')`);
  const ORG = (await id.createOrg("noa@example.com", "דוגמה")).id;
  await q(`INSERT INTO lionel_org_members (org_id, email, role, status) VALUES ($1, 'dana@example.com', 'member', 'active'), ($1, 'boss@example.com', 'admin', 'active'), ($1, 'guest@partner.com', 'member', 'active'), ($1, 'gone@example.com', 'member', 'removed')`, [ORG]);
  await id.setOrgDomain("noa@example.com", "example.com");

  const ppl = await s.people("noa@example.com");
  const emails = ppl.map((p) => p.email);
  check(emails.includes("dana@example.com") && emails.includes("boss@example.com") && emails.includes("guest@partner.com"), "בארגון: כל החברים הפעילים");
  check(!emails.includes("gone@example.com"), "מי שהוצא לא בארגון");
  check(ppl.find((p) => p.email === "dana@example.com")?.name === "דנה", "שם לתצוגה");
  check((await id.namesFor(["gone@example.com"])).get("gone@example.com") === "לשעבר", "שם גם למי שהוצא");
  check((await id.orgOf("boss@example.com"))?.role === "admin", "מנהל בארגון");
  check((await id.orgOf("dana@example.com"))?.role === "member", "חבר בארגון");

  // מישהו מבחוץ: רק פרטי
  const out = await s.sync({ email: "solo@gmail.com", name: "סולו" });
  check(out.org === null, "בלי ארגון: org = null");
  check(out.lists.length === 1 && out.lists[0].space === "private", "בלי ארגון: רק רשימה פרטית");
  check((await s.people("solo@gmail.com")).length === 0, "בלי ארגון: אין עם מי לשתף");
  await throws(() => s.addMember("solo@gmail.com", out.lists[0].id, "noa@example.com"), "בלי ארגון: אי אפשר לשתף");

  // חבר בארגון: עבודה ופרטי
  const mine = await s.sync({ email: "noa@example.com", name: "נועה" });
  check(mine.org?.id === ORG, "החבר בארגון שלו");
  check(mine.lists.some((l) => l.space === "work") && mine.lists.some((l) => l.space === "private"), "עובד: עבודה ופרטי");
  check(mine.lists.find((l) => l.id === "L1")?.members.find((m) => m.email === "gone@example.com")?.name === "לשעבר", "חברים ברשימה קיימת עם שמות");
  await s.addMember("noa@example.com", "L1", "dana@example.com");
  check((await s.getLists("dana@example.com")).some((l) => l.id === "L1"), "שיתוף בתוך הארגון עובד");
  await throws(() => s.addMember("noa@example.com", "L1", "solo@gmail.com"), "שיתוף עם מישהו מחוץ לארגון נחסם");
  const t = await s.createTask("noa@example.com", { list_id: "L1", title: "לבדוק" });
  await throws(() => s.handoffTask("noa@example.com", t.id, "solo@gmail.com"), "העברה מחוץ לארגון נחסמת");
  await s.handoffTask("noa@example.com", t.id, "dana@example.com");
  check((await s.inbox("dana@example.com")).notifications.length === 1, "העברה בתוך הארגון עובדת");

  // הצטרפות לפי דומיין
  await id.touchUser("new@example.com", "חדשה");
  check((await id.orgOf("new@example.com"))?.id === ORG, "דומיין של הארגון: מצטרף לבד");
  await id.touchUser("x@other.com", null);
  check((await id.orgOf("x@other.com")) === null, "דומיין אחר: לא מצטרף");

  // דירוג: רק הארגון
  await setEnabled("noa@example.com", true);
  await setEnabled("solo@gmail.com", true);
  const boardOrg = await gameBoard("noa@example.com", id.namesFor, await id.orgEmails("noa@example.com"));
  check(boardOrg.board.some((r) => r.email === "noa@example.com") && !boardOrg.board.some((r) => r.email === "solo@gmail.com"), "דירוג: רק אנשי הארגון");
  const boardSolo = await gameBoard("solo@gmail.com", id.namesFor, await id.orgEmails("solo@gmail.com"));
  check(boardSolo.board.length === 1, "דירוג בלי ארגון: רק אני");

  // סיום עבודה: דנה הוצאה מהארגון ונחסמה
  await id.removeFromOrg("noa@example.com", "dana@example.com");
  await q(`UPDATE lionel_users SET disabled_at = now() WHERE email = 'dana@example.com'`);
  check((await id.orgOf("dana@example.com")) === null, "נחסם: יצא מהארגון");
  check(!(await viewer.tokenAllowed("dana@example.com")), "נחסם: אסימון של Claude לא עובד");
  await id.joinByDomain("dana@example.com");
  check((await id.orgOf("dana@example.com")) === null, "מי שהוצא לא חוזר לבד לפי דומיין");
  check((await s.getLists("dana@example.com")).length > 0, "הרשימות שלו נשארות");

  const st = await s.usageStats(ORG);
  check(st.people.org === 4, `דוח: ${st.people.org} חברים בארגון (נועה, בוס, אורח, חדשה)`);

  // התחברות של ליונל עצמו
  await sess.signInUser("google", { sub: "g1", email: "solo@gmail.com", name: "סולו", image: null });
  const { token } = await sess.createSession("solo@gmail.com");
  check((await sess.sessionEmail(token)) === "solo@gmail.com", "עוגיית התחברות תקפה");
  check((await sess.sessionEmail("לא-נכון")) === null, "עוגייה לא נכונה נדחית");
  await sess.endSession(token);
  check((await sess.sessionEmail(token)) === null, "אחרי התנתקות העוגייה לא עובדת");
  check(sess.safeNext("https://evil.com") === "/lionel" && sess.safeNext("//evil.com") === "/lionel" && sess.safeNext("/lionel/org") === "/lionel/org", "חזרה רק לנתיב בתוך ליונל");
  let blocked = false;
  try {
    await sess.signInUser("google", { sub: "g2", email: "dana@example.com", name: null, image: null });
  } catch {
    blocked = true;
  }
  check(blocked, "חסום לא נכנס עם גוגל");

  // ארגון חדש מבחוץ: יצירה, הזמנה, הצטרפות, דומיין, עזיבה
  const acme = await id.createOrg("solo@gmail.com", "אקמי");
  check(acme.role === "owner", "יוצר הארגון הוא הבעלים");
  await throws(() => id.createOrg("solo@gmail.com", "עוד"), "ארגון אחד לאדם");
  const inv = await id.createInvite("solo@gmail.com");
  await throws(() => id.acceptInvite("noa@example.com", inv.token), "מי שבארגון אחר לא מצטרף בלי לעזוב");
  await id.acceptInvite("friend@gmail.com", inv.token);
  check((await id.orgOf("friend@gmail.com"))?.id === acme.id, "הצטרפות בקישור");
  check((await s.people("solo@gmail.com")).some((p) => p.email === "friend@gmail.com"), "אחרי הצטרפות: אפשר לשתף");
  check(!(await s.people("solo@gmail.com")).some((p) => p.email === "noa@example.com"), "לא רואים אנשים מארגון אחר");
  await throws(() => id.createInvite("friend@gmail.com"), "חבר רגיל לא יוצר הזמנות");
  await throws(() => id.acceptInvite("x@gmail.com", "קוד-שגוי"), "הזמנה שגויה נדחית");
  await throws(() => id.setOrgDomain("solo@gmail.com", "gmail.com"), "דומיין ציבורי נחסם");
  await throws(() => id.removeFromOrg("solo@gmail.com", "solo@gmail.com"), "הבעלים לא עוזב");
  await id.removeFromOrg("friend@gmail.com", "friend@gmail.com");
  check((await id.orgOf("friend@gmail.com")) === null, "עזיבת ארגון");
  const after = await s.sync({ email: "solo@gmail.com", name: "סולו" });
  check(after.org?.id === acme.id && after.lists.some((l) => l.space === "work"), "אחרי יצירת ארגון נוצר גם מרחב עבודה");

  const owner = { email: "noa@example.com" };
  // תמונות: רק בתוך הארגון, ורק https
  await q(`UPDATE lionel_users SET image = 'https://img.example/noa.jpg' WHERE email = $1`, [owner.email]);
  await q(`UPDATE lionel_users SET image = 'javascript:alert(1)' WHERE email = 'boss@example.com'`);
  const pics = await id.orgPhotos(owner.email, null);
  check(pics[owner.email] === "https://img.example/noa.jpg" && Object.keys(pics).length === 1, "תמונה נשמרת, וקישור לא תקין נדחה");
  check((await id.orgPhotos("solo@gmail.com", "https://img.example/solo.jpg"))["solo@gmail.com"] === "https://img.example/solo.jpg", "התמונה שלי מההתחברות");
  check(!(await id.orgPhotos("solo@gmail.com", null))[owner.email], "לא רואים תמונות מארגון אחר");

  console.log(fails ? `\n${fails} נכשלו` : "\nהכול עבר");
  process.exit(fails ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
