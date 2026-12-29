"use client";

import { useState } from "react";
import type { LionelTask } from "@/lib/lionel/types";
import { VIA_LABEL, WHO_LABEL, type Who } from "@/lib/lionel/agents";
import { dateTimeLabel } from "@/lib/lionel/format";
import { useStore } from "./store";
import { OPT, OPT_ON } from "./ui";

/** מי הכניס את המשימה: תמיד מופיע, ולא ניתן לשינוי */
export function EnteredBy({ task }: { task: LionelTask }) {
  const { data } = useStore();
  const list = data.lists.find((l) => l.id === task.list_id);
  const person = [data.me, ...(list?.members ?? [])].find((m) => m.email === task.created_by);
  const name = person?.name ?? task.created_by;
  return (
    <div className="-mt-3 text-[13px] text-fg-muted">
      מי הכניס: <b className="text-fg">{task.via && task.via !== "manual" ? VIA_LABEL[task.via] : name}</b>
      {task.via && task.via !== "manual" ? `, בשם ${name}` : ""} · {dateTimeLabel(task.created_at)}
    </div>
  );
}

/** מי מטפל: כמה שרוצים. בלי בחירה המשימה פתוחה לכולם. מופיע רק למי שחיבר עוזר לליונל */
export function HandlersPicker({ task }: { task: LionelTask }) {
  const { data, updateTask } = useStore();
  const mine: Who[] = task.handler_email === data.me.email ? (task.handlers ?? []) : [];
  if (!data.agents.length && !mine.length) return null;
  const options: Who[] = ["me", ...data.agents, ...mine.filter((h) => h !== "me" && !data.agents.includes(h))];
  const save = (next: Who[]) => {
    // כולם מסומנים = פתוחה לכולם
    const h = next.length && next.length < options.length ? next : null;
    updateTask(task.id, { handlers: h, handler_email: h ? data.me.email : null });
  };
  return (
    <div role="group" aria-label="מי מטפל">
      <div className="label">מי מטפל</div>
      <div className="flex flex-wrap gap-1.5">
        <button className={`${OPT} ${mine.length ? "" : OPT_ON}`} aria-pressed={!mine.length} onClick={() => save([])}>
          כולם
        </button>
        {options.map((h) => (
          <button
            key={h}
            className={`${OPT} ${mine.includes(h) ? OPT_ON : ""}`}
            aria-pressed={mine.includes(h)}
            onClick={() => save(mine.includes(h) ? mine.filter((x) => x !== h) : [...mine, h])}
          >
            {WHO_LABEL[h]}
          </button>
        ))}
      </div>
      <div className="mt-1 text-[12px] text-fg-faint">{mine.length ? "מי שלא מסומן לא נוגע במשימה, אלא אם ביקשת ממנו" : "פתוחה לך ולכל העוזרים. אפשר לסמן כמה"}</div>
    </div>
  );
}

/** קישור למקור וטקסט מקור, שנטען רק כשפותחים */
export function TaskSource({ task }: { task: LionelTask }) {
  const { data, op } = useStore();
  const [text, setText] = useState<string | null>(null);
  const hasText = !!task.source_id && task.source_email === data.me.email;
  if (task.id.startsWith("tmp-") || (!task.source_url && !hasText)) return null;
  const toggleText = async () => {
    if (text !== null) return setText(null);
    const r = await op<{ text: string }>("taskSource", { id: task.id });
    if (r) setText(r.text);
  };
  return (
    <div>
      <div className="label">מקור</div>
      <div className="flex flex-wrap gap-1.5">
        {task.source_url && (
          <a className={OPT} href={task.source_url} target="_blank" rel="noopener noreferrer">
            פתיחת המקור
          </a>
        )}
        {hasText && (
          <button className={`${OPT} ${text !== null ? OPT_ON : ""}`} onClick={toggleText}>
            הטקסט המלא
          </button>
        )}
      </div>
      {text !== null && <div className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 text-[13.5px] leading-relaxed">{text}</div>}
    </div>
  );
}
