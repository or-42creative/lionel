"use client";

import { useState } from "react";
import type { LionelOrg, LionelPerson } from "@/lib/lionel/types";

type Member = LionelPerson & { role: "owner" | "admin" | "member" };

async function op<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/lionel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "משהו השתבש. נסו שוב");
  return data as T;
}

const ROLE: Record<Member["role"], string> = { owner: "בעלים", admin: "מנהל", member: "" };

/** דף הארגון: בלי ארגון, יצירה. עם ארגון: חברים, קישור הזמנה ודומיין */
export function OrgPanel({ me, org, members, domain }: { me: string; org: LionelOrg | null; members: Member[]; domain: string | null }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [dom, setDom] = useState(domain ?? "");
  const run = async (fn: () => Promise<unknown>, reload = true) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      if (reload) location.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const admin = org && org.role !== "member";

  return (
    <main className="mx-auto mt-6 max-w-[640px] space-y-4 px-4 pb-16">
      {err ? <p className="rounded-xl bg-coral/10 px-3 py-2 text-[13px] text-coral">{err}</p> : null}

      {!org ? (
        <section className="card p-5">
          <h2 className="mb-1 text-lg font-extrabold">ארגון</h2>
          <p className="mb-4 text-[13px] text-fg-muted">
            בלי ארגון ליונל הוא רק שלך: מרחב פרטי. עם ארגון יש גם מרחב עבודה, ואפשר לשתף רשימות, להעביר משימות ולהתחרות בדירוג. הצטרפות לארגון קיים: בקישור הזמנה ממנהל הארגון.
          </p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => op({ op: "createOrg", name }));
            }}
          >
            <input className="field h-10 flex-1" placeholder="שם הארגון" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            <button className="btn btn-primary h-10" disabled={busy || !name.trim()}>
              יצירת ארגון
            </button>
          </form>
        </section>
      ) : (
        <>
          <section className="card p-5">
            <h2 className="text-lg font-extrabold">{org.name}</h2>
            <p className="text-[12.5px] text-fg-muted">
              {members.length} אנשים
            </p>
            <ul className="mt-4 divide-y divide-line">
              {members.map((m) => (
                <li key={m.email} className="flex items-center gap-2 py-2 text-[13.5px]">
                  <span className="min-w-0 flex-1 truncate">
                    <b className="font-semibold">{m.name ?? m.email}</b>
                    {m.name ? <span className="ms-2 text-[12px] text-fg-muted">{m.email}</span> : null}
                  </span>
                  {ROLE[m.role] ? <span className="chip">{ROLE[m.role]}</span> : null}
                  {admin && m.role !== "owner" && m.email !== me ? (
                    <button className="btn btn-ghost h-8 text-[12px]" disabled={busy} onClick={() => run(() => op({ op: "removeFromOrg", email: m.email }))}>
                      הוצאה
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          {admin ? (
            <section className="card space-y-3 p-5">
              <h3 className="font-bold">צירוף אנשים</h3>
              <div>
                <button className="btn h-10" disabled={busy} onClick={() => run(async () => setLink(`${location.origin}/lionel/join/${(await op<{ token: string }>({ op: "createInvite" })).token}`), false)}>
                  קישור הזמנה חדש (14 יום)
                </button>
                {link ? (
                  <div className="mt-2 flex gap-2">
                    <input readOnly className="field h-10 flex-1 text-[12px]" dir="ltr" value={link} onFocus={(e) => e.target.select()} />
                    <button className="btn h-10" onClick={() => navigator.clipboard.writeText(link)}>
                      העתקה
                    </button>
                  </div>
                ) : null}
              </div>
              {org.role === "owner" ? (
                <form
                  className="space-y-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => op({ op: "setOrgDomain", domain: dom }));
                  }}
                >
                  <label className="block text-[13px] text-fg-muted">כל מי שנכנס עם אימייל בדומיין הזה מצטרף לבד (ריק: אף אחד)</label>
                  <div className="flex gap-2">
                    <input className="field h-10 flex-1" dir="ltr" placeholder="company.com" value={dom} onChange={(e) => setDom(e.target.value)} />
                    <button className="btn h-10" disabled={busy}>
                      שמירה
                    </button>
                  </div>
                </form>
              ) : null}
            </section>
          ) : null}

          {org.role !== "owner" ? (
            <button
              className="btn btn-ghost h-9 text-[12.5px] text-fg-muted"
              disabled={busy}
              onClick={() => confirm("לעזוב את הארגון? הרשימות הפרטיות נשארות שלך") && run(() => op({ op: "leaveOrg" }))}
            >
              עזיבת הארגון
            </button>
          ) : null}
        </>
      )}
      <a href="/lionel" className="block text-center text-[13px] font-semibold text-fg-muted hover:underline">
        חזרה לליונל
      </a>
    </main>
  );
}

/** כפתור ההצטרפות בדף ההזמנה */
export function JoinButton({ token }: { token: string }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      {err ? <p className="mb-3 text-[13px] text-coral">{err}</p> : null}
      <button
        className="btn btn-primary h-11 w-full justify-center"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await op({ op: "acceptInvite", token });
            location.href = "/lionel";
          } catch (e) {
            setErr((e as Error).message);
            setBusy(false);
          }
        }}
      >
        הצטרפות
      </button>
    </>
  );
}
