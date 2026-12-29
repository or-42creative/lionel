"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LionelList } from "@/lib/lionel/types";
import { useStore } from "./store";
import { IArchive, ICopy, IEdit, IMerge, IMore, ISwap, ITrash, ILogout } from "./icons";
import { SPACE_LABEL } from "./ui";
import { EMOJI_CHOICES, listName } from "@/lib/lionel/emoji";

/** חלון קטן במרכז המסך (שינוי שם, מיזוג, אישור מחיקה) */
export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center" onClick={onClose}>
      <div className="anim-pop w-full max-w-sm rounded-2xl bg-surface-solid p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-3 text-lg font-extrabold">{title}</h3>
        {children}
      </div>
    </div>
  );
}

type Mode = null | "rename" | "duplicate" | "merge" | "delete" | "emoji";

/** תפריט ⋯ של רשימה: שינוי שם, שכפול, מיזוג, העברה לסביבה, ארכוב, מחיקה */
export function ListMenu({ list, go }: { list: LionelList; go: (r: string) => void }) {
  const { data, listOp, refresh } = useStore();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState(list.name);
  const [into, setInto] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const owner = list.role === "owner";
  const other = list.space === "work" ? "private" : "work";
  const targets = data.lists.filter((l) => l.id !== list.id && !l.archived && l.kind === list.kind);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const run = async (op: string, args: Record<string, unknown>, done: string, undo?: { op: string; args: Record<string, unknown> }) => {
    setOpen(false);
    setMode(null);
    const ok = await listOp(op, args, done, undo);
    await refresh(true);
    return ok;
  };

  const submitName = async () => {
    if (!name.trim()) return;
    if (mode === "rename") await run("renameList", { id: list.id, name: name.trim() }, "השם עודכן");
    else await run("duplicateList", { id: list.id, name: name.trim() }, "הרשימה שוכפלה");
  };

  const item = (icon: ReactNode, label: string, onClick: () => void, danger = false) => (
    <button
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-[14px] hover:bg-surface-2 ${danger ? "text-coral" : ""}`}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost px-2" aria-label="פעולות על הרשימה" onClick={() => setOpen((o) => !o)}>
        <IMore />
      </button>
      {open && (
        <div className="anim-pop absolute end-0 top-full z-30 mt-1 w-56 rounded-xl border border-line bg-surface-solid p-1.5 shadow-xl">
          {item(<IEdit width={16} height={16} />, "שינוי שם", () => (setName(list.name), setMode("rename"), setOpen(false)))}
          {item(<span className="w-4 text-center text-[14px] leading-none">{list.emoji ?? "🙂"}</span>, "אימוג'י", () => (setMode("emoji"), setOpen(false)))}
          {item(<ICopy width={16} height={16} />, "שכפול", () => (setName(`${list.name} (עותק)`), setMode("duplicate"), setOpen(false)))}
          {targets.length > 0 && owner && item(<IMerge width={16} height={16} />, "מיזוג לרשימה אחרת", () => (setInto(targets[0].id), setMode("merge"), setOpen(false)))}
          {item(<ISwap width={16} height={16} />, `העברה ל${SPACE_LABEL[other]}`, () =>
            run("setListSpace", { id: list.id, space: other }, `הרשימה עברה ל${SPACE_LABEL[other]}`, { op: "setListSpace", args: { id: list.id, space: list.space } }).then(() => go("today")),
          )}
          {item(<IArchive width={16} height={16} />, "ארכוב", () =>
            run("archiveList", { id: list.id }, "הרשימה בארכיון", { op: "archiveList", args: { id: list.id, archived: false } }).then(() => go("today")),
          )}
          <div className="my-1 border-t border-line" />
          {owner
            ? item(<ITrash width={16} height={16} />, "מחיקה", () => (setMode("delete"), setOpen(false)), true)
            : item(<ILogout width={16} height={16} />, "יציאה מהרשימה", () => (setMode("delete"), setOpen(false)), true)}
        </div>
      )}

      {mode === "emoji" && (
        <Dialog title={`אימוג'י ל"${list.name}"`} onClose={() => setMode(null)}>
          <div className="grid grid-cols-8 gap-1">
            {EMOJI_CHOICES.map((e) => (
              <button
                key={e}
                className={`rounded-lg py-1.5 text-[20px] leading-none hover:bg-surface-2 ${list.emoji === e ? "bg-(--la)/15 ring-2 ring-(--la)/40" : ""}`}
                onClick={() => run("setListEmoji", { id: list.id, emoji: e }, "האימוג'י עודכן")}
              >
                {e}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input
              className="field flex-1"
              placeholder="או אימוג'י אחר מהמקלדת"
              maxLength={16}
              onKeyDown={(ev) => {
                const v = (ev.target as HTMLInputElement).value.trim();
                if (ev.key === "Enter" && v) run("setListEmoji", { id: list.id, emoji: v }, "האימוג'י עודכן");
              }}
            />
            {list.emoji && (
              <button className="btn btn-ghost text-fg-muted" onClick={() => run("setListEmoji", { id: list.id, emoji: "" }, "האימוג'י הוסר")}>
                בלי
              </button>
            )}
          </div>
        </Dialog>
      )}

      {(mode === "rename" || mode === "duplicate") && (
        <Dialog title={mode === "rename" ? "שינוי שם" : "שכפול רשימה"} onClose={() => setMode(null)}>
          <input
            autoFocus
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && submitName()}
          />
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary flex-1 !border-(--la) !bg-(--la)" onClick={submitName}>
              {mode === "rename" ? "שמירה" : "שכפול"}
            </button>
            <button className="btn btn-ghost" onClick={() => setMode(null)}>
              ביטול
            </button>
          </div>
          {mode === "duplicate" && <p className="mt-2 text-xs text-fg-faint">המשימות הפתוחות מועתקות לרשימה חדשה שלך, בלי שיתוף ובלי מה שבוצע.</p>}
        </Dialog>
      )}

      {mode === "merge" && (
        <Dialog title={`מיזוג "${list.name}"`} onClose={() => setMode(null)}>
          <label className="label">כל המשימות יעברו אל</label>
          <select className="field" value={into} onChange={(e) => setInto(e.target.value)}>
            {targets.map((l) => (
              <option key={l.id} value={l.id}>
                {listName(l)} · {SPACE_LABEL[l.space]}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-fg-faint">אחרי המיזוג הרשימה &quot;{list.name}&quot; נמחקת.</p>
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary flex-1 !border-(--la) !bg-(--la)" onClick={async () => (await run("mergeLists", { id: list.id, into }, "הרשימות מוזגו")) && go(into)}>
              מיזוג
            </button>
            <button className="btn btn-ghost" onClick={() => setMode(null)}>
              ביטול
            </button>
          </div>
        </Dialog>
      )}

      {mode === "delete" && (
        <Dialog title={owner ? `למחוק את "${list.name}"?` : `לצאת מ"${list.name}"?`} onClose={() => setMode(null)}>
          <p className="text-sm text-fg-muted">
            {owner
              ? list.members.length > 1
                ? "הרשימה וכל המשימות שבה יימחקו לכולם, ואי אפשר לשחזר. אם רק רוצים להעלים אותה: ארכוב."
                : "הרשימה וכל המשימות שבה יימחקו, ואי אפשר לשחזר. אם רק רוצים להעלים אותה: ארכוב."
              : "הרשימה תיעלם אצלך, ותישאר אצל השאר."}
          </p>
          <div className="mt-4 flex gap-2">
            <button
              className="btn flex-1 border-coral bg-coral text-white"
              onClick={async () =>
                (await run(owner ? "deleteList" : "removeMember", owner ? { id: list.id } : { id: list.id, email: data.me.email }, owner ? "הרשימה נמחקה" : "יצאת מהרשימה")) &&
                go("today")
              }
            >
              {owner ? "מחיקה" : "יציאה"}
            </button>
            <button className="btn btn-ghost" onClick={() => setMode(null)}>
              ביטול
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
