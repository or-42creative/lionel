"use client";

import { useState } from "react";
import type { LionelLogEntry, LionelTask } from "@/lib/lionel/types";
import { ACTION_LABEL, VIA_LABEL, viaLabel, type Handler } from "@/lib/lionel/agents";
import { dateTimeLabel } from "@/lib/lionel/format";
import { useStore } from "./store";
import { OPT, OPT_ON } from "./ui";

/** מי מטפל. מופיע רק למי שחיבר עוזר לליונל */
export function HandlerPicker({ task }: { task: LionelTask }) {
  const { data, updateTask } = useStore();
  const mine = task.handler_email === data.me.email ? task.handler : null;
  if (!data.agents.length && !mine) return null;
  const options: (Handler | null)[] = [null, ...data.agents];
  if (mine && !options.includes(mine)) options.push(mine);
  return (
    <div>
      <label className="label" htmlFor="lionel-handler">
        מי מטפל
      </label>
      <select
        id="lionel-handler"
        className="field"
        value={mine ?? ""}
        onChange={(e) => {
          const h = (e.target.value || null) as Handler | null;
          updateTask(task.id, { handler: h, handler_email: h ? data.me.email : null });
        }}
      >
        {options.map((h) => (
          <option key={h ?? "me"} value={h ?? ""}>
            {h ? VIA_LABEL[h] : "אני"}
          </option>
        ))}
      </select>
    </div>
  );
}

/** קישור למקור, טקסט מקור, ויומן שנטען רק כשפותחים. דרך מי המשימה נכנסה (via) רואים רק ביומן */
export function TaskSource({ task }: { task: LionelTask }) {
  const { data, op } = useStore();
  const [text, setText] = useState<string | null>(null);
  const [log, setLog] = useState<LionelLogEntry[] | null>(null);
  if (task.id.startsWith("tmp-")) return null;
  const hasText = !!task.source_id && task.source_email === data.me.email;
  const toggleText = async () => {
    if (text !== null) return setText(null);
    const r = await op<{ text: string }>("taskSource", { id: task.id });
    if (r) setText(r.text);
  };
  const toggleLog = async () => {
    if (log) return setLog(null);
    const r = await op<{ log: LionelLogEntry[] }>("taskHistory", { id: task.id });
    if (r) setLog(r.log);
  };
  return (
    <div>
      {(task.source_url || hasText) && <label className="label">מקור</label>}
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
        <button className={`${OPT} ${log ? OPT_ON : ""}`} onClick={toggleLog}>
          היסטוריה
        </button>
      </div>
      {text !== null && <div className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 text-[13.5px] leading-relaxed">{text}</div>}
      {log && (
        <div className="mt-2 rounded-xl border border-line text-[13px]">
          {!log.length && <div className="px-3 py-2 text-fg-muted">אין עדיין רישומים</div>}
          {log.map((e) => (
            <div key={e.id} className="border-b border-line px-3 py-2 last:border-b-0">
              <div>
                <b>{ACTION_LABEL[e.action] ?? e.action}</b> · {e.who}
                {e.via !== "manual" ? `, דרך ${viaLabel(e.via)}` : ""}
                <span className="text-fg-faint"> · {dateTimeLabel(e.at)}</span>
              </div>
              {e.note && <div className="mt-0.5 whitespace-pre-wrap text-fg-muted">{e.note}</div>}
            </div>
          ))}
          {task.via && !log.some((e) => e.action === "create") && <div className="border-t border-line px-3 py-2 text-fg-muted">מקור: {viaLabel(task.via)}</div>}
        </div>
      )}
    </div>
  );
}
