/* ליונל: service worker. מאפשר להתקין את ליונל כאפליקציה, ולהציג התראות של המערכת.
   כפתורים בהתראה ("בוצע", "תזכיר לי עוד שעה") פועלים בלי לפתוח את ליונל.
   לחיצה על ההתראה עצמה פותחת את ליונל (או מביאה לחזית חלון פתוח) עם כרטיס התזכורת. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

/** היום בישראל, כמו todayStr באתר: משימה חוזרת עוברת למופע הבא אחרי היום */
function todayIL() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
}

function actionOp(action, id) {
  if (action === "done") return { op: "completeTask", id, today: todayIL() };
  if (action === "wont") return { op: "wontTask", id, today: todayIL() };
  if (action === "hour") return { op: "updateTask", id, patch: { snoozed_until: new Date(Date.now() + 36e5).toISOString() } };
  return null;
}

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const op = data.taskId && actionOp(e.action, data.taskId);
  if (op) {
    e.waitUntil(
      fetch("/api/lionel", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(op),
      })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
        })
        .catch(() => self.clients.openWindow(data.url || "/lionel")),
    );
    return;
  }
  const url = data.url || "/lionel";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).pathname.startsWith("/lionel")) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
