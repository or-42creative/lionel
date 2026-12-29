"use client";

import { useEffect, useRef, useState } from "react";
import type { LionelNotification } from "@/lib/lionel/types";
import { dayLabel, dateTimeLabel } from "@/lib/lionel/format";
import { useStore } from "./store";
import { IBell, IX } from "./icons";
import { Avatar } from "./TaskRow";

const SEEN_KEY = "lionel-inbox-seen";

const who = (n: LionelNotification) => n.actor?.name ?? n.actor?.email ?? "מישהו";

function line(n: LionelNotification) {
  switch (n.kind) {
    case "handoff_request":
      return `${who(n)} רוצה להעביר אליך משימה`;
    case "handoff_accepted":
      return `${who(n)} קיבל/ה את המשימה`;
    case "handoff_declined":
      return `${who(n)} החזיר/ה את המשימה`;
    case "handoff_cancelled":
      return `${who(n)} ביטל/ה את ההעברה`;
  }
}

/** פעמון ההתראות: בקשות להעביר אליי משימה (אישור או דחייה, עם הודעה), ותשובות על מה ששלחתי */
export function InboxBell() {
  const { data, markRead, toast } = useStore();
  const [open, setOpen] = useState(false);
  const items = data.inbox?.notifications ?? [];
  const unread = items.filter((n) => !n.read).length;
  const first = useRef(true);

  // משהו חדש הגיע: הודעה קטנה, והתראת מערכת אם ההתראות פעילות
  useEffect(() => {
    const top = items.reduce((m, n) => Math.max(m, Number(n.id)), 0);
    const seen = Number(localStorage.getItem(SEEN_KEY) ?? 0);
    if (top <= seen) return;
    localStorage.setItem(SEEN_KEY, String(top));
    if (first.current && !seen) return void (first.current = false);
    first.current = false;
    const fresh = items.filter((n) => Number(n.id) > seen && !n.read);
    if (!fresh.length) return;
    const n = fresh[0];
    toast(fresh.length > 1 ? `${fresh.length} התראות חדשות` : `${line(n)}: ${n.title ?? ""}`);
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem("lionel-notify") !== "off")
      navigator.serviceWorker
        ?.getRegistration("/lionel")
        .then((reg) => {
          const opts = { body: n.title ?? "", icon: "/lionel/icon-192.png", tag: `inbox-${n.id}`, data: { url: "/lionel?inbox=1" } };
          if (reg) reg.showNotification(line(n), opts);
          else new Notification(line(n), opts);
        })
        .catch(() => {});
  }, [items, toast]);

  // הגעה מלחיצה על התראה: ?inbox=1 פותח את החלון
  useEffect(() => {
    const u = new URL(location.href);
    if (u.searchParams.get("inbox")) {
      setOpen(true);
      u.searchParams.delete("inbox");
      history.replaceState(null, "", u.pathname + u.search);
    }
  }, []);

  const close = () => {
    setOpen(false);
    if (items.some((n) => !n.read && n.kind !== "handoff_request")) markRead();
  };

  return (
    <>
      <button className="btn btn-ghost relative px-2.5" onClick={() => setOpen(true)} aria-label="התראות" title="התראות">
        <IBell width={17} height={17} />
        {unread > 0 && (
          <span className="absolute -top-1 -start-1 min-w-[18px] rounded-full bg-coral px-1 text-center text-[11px] font-bold leading-[18px] text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/20" onClick={close}>
          <aside onClick={(e) => e.stopPropagation()} className="anim-pop flex h-full w-full max-w-md flex-col bg-surface-solid shadow-2xl">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <h2 className="flex-1 text-lg font-extrabold">התראות</h2>
              <button className="btn-ghost px-1.5" aria-label="סגירה" onClick={close}>
                <IX />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {items.length === 0 && <div className="py-16 text-center text-fg-muted">אין התראות. שקט פה 🌿</div>}
              {items.map((n) => (
                <Item key={n.id} n={n} />
              ))}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

function Item({ n }: { n: LionelNotification }) {
  const { respondHandoff } = useStore();
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = n.kind === "handoff_request" && n.status === "pending";
  const answer = async (accept: boolean) => {
    setBusy(true);
    await respondHandoff(n, accept, reply);
    setBusy(false);
  };
  const tone =
    n.kind === "handoff_accepted" ? "text-emerald-600" : n.kind === "handoff_declined" ? "text-coral" : n.kind === "handoff_cancelled" ? "text-fg-muted" : "text-(--la)";
  return (
    <div className={`rounded-xl border p-3 ${pending ? "border-(--la)/40 bg-(--la)/5" : n.read ? "border-line" : "border-(--la)/25 bg-surface-2/40"}`}>
      <div className="flex items-start gap-2.5">
        {n.actor && <Avatar name={n.actor.name} email={n.actor.email} size={30} />}
        <div className="min-w-0 flex-1">
          <div className={`text-[12.5px] font-semibold ${tone}`}>{line(n)}</div>
          <div className="text-[15px] font-bold leading-snug">{n.title}</div>
          {n.due_date && <div className="text-[12.5px] text-fg-muted">לתאריך {dayLabel(n.due_date)}</div>}
          {n.message && <div className="mt-1.5 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13.5px]">{n.message}</div>}
          {n.kind === "handoff_request" && n.status && n.status !== "pending" && (
            <div className="mt-1 text-[12.5px] text-fg-muted">
              {n.status === "accepted" ? "קיבלת ✓ (ברשימה \"המשימות שלי\")" : n.status === "declined" ? "החזרת" : "בוטלה"}
            </div>
          )}
          <div className="mt-1 text-[11.5px] text-fg-faint">{dateTimeLabel(n.created_at)}</div>
        </div>
      </div>
      {pending && (
        <div className="mt-2.5">
          <input className="field" placeholder="הודעה חזרה (לא חובה)" value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="mt-2 flex gap-2">
            <button
              className="flex-1 rounded-xl bg-emerald-600 py-2 text-[14px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              disabled={busy}
              onClick={() => answer(true)}
            >
              קיבלתי ✓
            </button>
            <button className="btn btn-ghost px-4 text-coral" disabled={busy} onClick={() => answer(false)}>
              להחזיר
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
