"use client";

import { useCallback, useEffect, useState } from "react";
import type { LionelLogEntry, LionelTask, LionelTaskLog } from "@/lib/lionel/types";
import { ACTION_LABEL, viaLabel } from "@/lib/lionel/agents";
import { dateTimeLabel } from "@/lib/lionel/format";
import { lionelPost, useStore } from "./store";
import { IEdit, IPin, ITrash } from "./icons";
import { OPT, OPT_ON } from "./ui";

/** טקסט עם קישורים לחיצים */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>"]+)/g).map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" dir="ltr" className="break-all text-(--la) underline">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

const byLine = (e: LionelLogEntry) => (e.via === "manual" ? e.who : e.mine ? viaLabel(e.via) : `${viaLabel(e.via)} של ${e.who}`);

function Entry({ e, onChange }: { e: LionelLogEntry; onChange?: (op: string, args: Record<string, unknown>) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const what = [ACTION_LABEL[e.action] && e.action !== "update" ? ACTION_LABEL[e.action] : null, e.note].filter(Boolean).join(" · ");
  const icon = "rounded-md p-1 text-fg-faint hover:bg-surface-2 hover:text-(--la)";
  return (
    <div className={`px-3 py-2 ${e.pinned ? "rounded-xl bg-(--la)/7" : "border-b border-line last:border-b-0"}`} data-log={e.id}>
      <div className="flex items-center gap-1 text-[12px] text-fg-muted">
        <span className="min-w-0 flex-1">
          <b className="font-semibold text-fg">{byLine(e)}</b> · {dateTimeLabel(e.at)}
          {e.edited ? " · תוקן" : ""}
        </span>
        {onChange && e.body && edit === null && (
          <>
            <button className={`${icon} ${e.pinned ? "text-(--la)" : ""}`} aria-label={e.pinned ? "ביטול נעיצה" : "נעיצה למעלה"} title={e.pinned ? "ביטול נעיצה" : "נעיצה למעלה"} onClick={() => onChange("pinLog", { id: e.id, pinned: !e.pinned })}>
              <IPin width={14} height={14} />
            </button>
            {e.mine && (
              <>
                <button className={icon} aria-label="תיקון השורה" title="תיקון" onClick={() => setEdit(e.body)}>
                  <IEdit width={14} height={14} />
                </button>
                <button className={icon} aria-label="מחיקת השורה" title="מחיקה" onClick={() => window.confirm("למחוק את מה שכתוב בשורה הזאת?") && onChange("editLog", { id: e.id, text: "" })}>
                  <ITrash width={14} height={14} />
                </button>
              </>
            )}
          </>
        )}
      </div>
      {what && <div className="mt-0.5 text-[13.5px] font-semibold">{what}</div>}
      {edit !== null ? (
        <div className="mt-1.5">
          <textarea autoFocus aria-label="תיקון השורה" className="field min-h-20 text-[14px]" value={edit} onChange={(ev) => setEdit(ev.target.value)} />
          <div className="mt-1.5 flex gap-1.5">
            <button
              className={`${OPT} ${OPT_ON}`}
              disabled={!edit.trim()}
              onClick={() => {
                if (edit.trim() !== e.body) onChange?.("editLog", { id: e.id, text: edit });
                setEdit(null);
              }}
            >
              שמירה
            </button>
            <button className={OPT} onClick={() => setEdit(null)}>
              ביטול
            </button>
          </div>
        </div>
      ) : (
        e.body && (
          <div className="mt-0.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed">
            <Linked text={e.body} />
          </div>
        )
      )}
    </div>
  );
}

/** כמה שורות פתוחות מיד */
const SHOWN = 3;

function Entries({ log, onChange }: { log: LionelLogEntry[]; onChange?: (op: string, args: Record<string, unknown>) => void }) {
  const [all, setAll] = useState(false);
  const pinned = log.filter((e) => e.pinned).reverse();
  const small = log.filter((e) => e.tech && !e.pinned).length;
  const [more, setMore] = useState(false);
  const full = log.filter((e) => !e.pinned && (all || !e.tech));
  // החלון נפתח על מה שקרה לאחרונה, והתאריך נשאר קרוב
  const rest = more || all || full.length <= SHOWN + 1 ? full : full.slice(0, SHOWN);
  return (
    <>
      {pinned.length > 0 && (
        <div className="mb-2 space-y-1.5">
          {pinned.map((e) => (
            <Entry key={e.id} e={e} onChange={onChange} />
          ))}
        </div>
      )}
      {rest.length > 0 && (
        <div className="rounded-xl border border-line">
          {rest.map((e) => (
            <Entry key={e.id} e={e} onChange={onChange} />
          ))}
        </div>
      )}
      {full.length > rest.length && (
        <button className="me-3 mt-1.5 text-[12.5px] font-semibold text-(--la)" onClick={() => setMore(true)}>
          עוד {full.length - rest.length} שורות
        </button>
      )}
      {small > 0 && (
        <button className="mt-1.5 text-[12.5px] font-semibold text-fg-muted hover:text-(--la)" onClick={() => setAll((v) => !v)}>
          {all ? "הסתרת השינויים הקטנים" : small === 1 ? "+ שינוי קטן אחד" : `+ ${small} שינויים קטנים`}
        </button>
      )}
    </>
  );
}

/** היומן של המשימה: מה קרה ולמה, של האדם ושל כל העוזרים יחד. מחליף את ההערות */
export function TaskLog({ task, onOpen }: { task: LionelTask; onOpen?: (id: string) => void }) {
  const { data, refresh, toast } = useStore();
  const [res, setRes] = useState<LionelTaskLog | null>(null);
  const [text, setText] = useState("");
  const [pin, setPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prevOpen, setPrevOpen] = useState(false);
  const temp = task.id.startsWith("tmp-");

  const load = useCallback(async () => {
    try {
      setRes(await lionelPost<LionelTaskLog>({ op: "taskHistory", id: task.id }));
    } catch {
      // המשימה נמחקה או שאין רשת: נשאר מה שיש
    }
  }, [task.id]);
  // כל שינוי, גם של עוזר ברקע, מעלה את הגרסה, והיומן מתעדכן
  useEffect(() => {
    if (!temp) void load();
  }, [load, temp, data.v]);

  if (temp) return null;
  const run = async (op: string, args: Record<string, unknown>) => {
    try {
      await lionelPost({ op, ...args });
      await Promise.all([load(), refresh(true)]);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "שגיאה");
      return false;
    }
  };
  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await run("addLog", { id: task.id, text, pinned: pin })) {
      setText("");
      setPin(false);
    }
    setBusy(false);
  };
  const known = (id: string) => data.tasks.some((x) => x.id === id);
  return (
    <section aria-label="יומן המשימה">
      <label className="label" htmlFor="lionel-log">
        יומן המשימה
      </label>
      <div className="mb-3">
        <textarea
          id="lionel-log"
          className="field min-h-16 text-[14px]"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && void add()}
          placeholder="מה קרה? מה חשוב לזכור?"
        />
        {text.trim() && (
          <div className="mt-1.5 flex gap-1.5">
            <button className="btn btn-primary px-4 py-1.5 text-[13px]" disabled={busy} onClick={add}>
              הוספה ליומן
            </button>
            <button className={`${OPT} ${pin ? OPT_ON : ""}`} aria-pressed={pin} onClick={() => setPin((v) => !v)}>
              <IPin width={13} height={13} className="inline align-[-2px]" /> לנעוץ למעלה
            </button>
          </div>
        )}
      </div>
      {res?.prev && (
        <div className="mb-2 rounded-xl border border-line px-3 py-2">
          <button className="flex w-full items-center gap-2 text-start text-[13.5px]" aria-expanded={prevOpen} onClick={() => setPrevOpen((v) => !v)}>
            <span className="min-w-0 flex-1">
              המשך של: <b>{res.prev.title}</b>
            </span>
            <span className="shrink-0 text-[12.5px] font-semibold text-(--la)">{prevOpen ? "סגירה" : "היומן שלה"}</span>
          </button>
          {prevOpen && (
            <div className="mt-2">
              <Entries log={res.prev.log} />
              {onOpen && known(res.prev.id) && (
                <button className="mt-1.5 block text-[12.5px] font-semibold text-(--la) hover:underline" onClick={() => onOpen(res.prev!.id)}>
                  פתיחת המשימה
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {res?.next.map((n) => (
        <button key={n.id} className="mb-2 block w-full rounded-xl border border-line px-3 py-2 text-start text-[13.5px] disabled:cursor-default" disabled={!onOpen || !known(n.id)} onClick={() => onOpen?.(n.id)}>
          ממשיכה ב: <b>{n.title}</b>
          {n.done_at && !n.wont ? " ✓" : ""}
        </button>
      ))}
      {res ? <Entries log={res.log} onChange={run} /> : <div className="text-[13px] text-fg-faint">טוען...</div>}
    </section>
  );
}
