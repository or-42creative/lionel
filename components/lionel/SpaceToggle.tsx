"use client";

import type { LionelSpace } from "@/lib/lionel/types";

/**
 * המתג בין עבודה לפרטי. כפתור אחד: הידית קופצת לצד השני, והצבע של כל ליונל מתחלף.
 * הצבעים מגיעים מהמשתנים של הסביבה (SPACE_THEME), ולכן גם המתג עצמו משנה צבע.
 */
export function SpaceToggle({ space, onChange, compact }: { space: LionelSpace; onChange: (s: LionelSpace) => void; compact?: boolean }) {
  const priv = space === "private";
  const w = compact ? 148 : 184;
  const knob = (w - 8) / 2;
  return (
    <button
      role="switch"
      aria-checked={priv}
      aria-label={priv ? "סביבה: פרטי. לחיצה למעבר לעבודה" : "סביבה: עבודה. לחיצה למעבר לפרטי"}
      title="מעבר בין עבודה לפרטי"
      onClick={() => onChange(priv ? "work" : "private")}
      className="relative flex shrink-0 select-none items-center rounded-full bg-(--lx) p-1 shadow-[inset_0_2px_6px_rgb(0_0_0/0.35)] transition-colors duration-500"
      style={{ width: w, height: compact ? 34 : 40 }}
    >
      <span
        aria-hidden
        className="absolute bottom-1 top-1 rounded-full bg-white shadow-[0_2px_8px_rgb(0_0_0/0.25)] transition-[inset-inline-start] duration-500 ease-[cubic-bezier(.68,-0.45,.3,1.45)]"
        style={{ width: knob, insetInlineStart: priv ? 4 + knob : 4 }}
      />
      {(["work", "private"] as const).map((s) => {
        const on = space === s;
        return (
          <span
            key={s}
            className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 font-bold transition-colors duration-300 ${compact ? "text-[12px]" : "text-[13px]"} ${on ? "text-(--lx)" : "text-white/75"}`}
          >
            <span className={`inline-block transition-transform duration-500 ${on ? "scale-110 rotate-0" : "scale-90 -rotate-12"}`}>{s === "work" ? "💼" : "🏡"}</span>
            {s === "work" ? "עבודה" : "פרטי"}
          </span>
        );
      })}
    </button>
  );
}
