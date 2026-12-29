"use client";

import { FREE_BGS, lookItem, type Look } from "@/lib/lionel/game";
import { AVATAR_META, PROP_META } from "./avatarMeta";

const DIR = "/lionel/avatar";

/** הרקעים החינמיים מצוירים ב-CSS, בלי תמונה */
const FREE_BG_CSS: Record<string, string> = {
  violet: "radial-gradient(circle at 50% 35%, #a78bfa, #6d28d9 70%, #4c1d95)",
  teal: "radial-gradient(circle at 50% 35%, #5eead4, #0d9488 70%, #115e59)",
  sunset: "linear-gradient(180deg, #fde68a, #fb923c 55%, #db2777)",
};

/** סדר השכבות: מה שקרוב לפנים מצויר אחרון */
const ORDER = ["neck", "mouth", "eyes", "head", "side"] as const;

/** האווטאר שנבחר: דמות על רקע, ואביזרים שמתמקמים לפי הראש של אותה דמות */
export function AvatarArt({ look, size }: { look: Pick<Look, "avatar" | "bg" | "props">; size: number }) {
  const a = look.avatar ? AVATAR_META[look.avatar] : undefined;
  if (!a) return null;
  // הדמות: 74% מהגובה, צמודה לתחתית ובמרכז (כמו בבדיקה)
  const BOX = 74;
  const L = (100 - BOX) / 2;
  const T = 100 - BOX;
  const props = look.props
    .map((id) => ({ id, slot: lookItem("prop", id)?.slot, m: PROP_META[id] }))
    .filter((p) => p.slot && p.m)
    .sort((x, y) => ORDER.indexOf(x.slot!) - ORDER.indexOf(y.slot!));
  const bg = look.bg ?? "violet";
  return (
    <div
      className="relative overflow-hidden rounded-full"
      style={{ width: size, height: size, background: FREE_BGS.includes(bg) ? FREE_BG_CSS[bg] : `center / cover url(${DIR}/bg-${bg}.webp)` }}
      aria-hidden
    >
      <img src={`${DIR}/${look.avatar}.webp`} alt="" className="absolute" style={{ left: `${L}%`, top: `${T}%`, width: `${BOX}%`, height: `${BOX}%` }} />
      {props.map(({ id, m }) => {
        let w: number, cx: number, y: number;
        if (m.anchor === "side") {
          // צד: ביחס לעיגול, לא לראש
          w = m.w * 100;
          cx = m.x! * 100;
          y = m.y! * 100;
        } else {
          w = BOX * a.headW * m.w;
          cx = L + BOX * (a.cx + (m.dx ?? 0) * a.headW);
          y = T + BOX * a[m.anchor];
        }
        const h = w * m.aspect;
        return (
          <img
            key={id}
            src={`${DIR}/prop-${id}.webp`}
            alt=""
            className="absolute max-w-none"
            style={{ width: `${w}%`, height: `${h}%`, left: `${cx - w / 2}%`, top: `${y - h * m.dy}%` }}
          />
        );
      })}
    </div>
  );
}
