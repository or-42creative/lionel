import type { Reward } from "@/lib/lionel/game";

export const GAMER_LOGO = "/lionel/game/lionel-gamer-avatar.png";

/** האיורים של מצב גיימינג (public/lionel/game) */
export const ART = {
  diamond: "/lionel/game/diamond.png",
  gem: "/lionel/game/gem.png",
  xp: "/lionel/game/xp.png",
  streak: "/lionel/game/streak.png",
  mascot: "/lionel/game/lionel-gamer.png",
  logo: "/icons/lionel.png",
  gamerLogo: GAMER_LOGO,
  arena: (id: string) => `/lionel/game/arena-${id}.webp`,
  chest: "/lionel/game/chest.png",
  chestOpen: "/lionel/game/chest-open.png",
  chestGold: "/lionel/game/chest-gold.png",
  chestGoldOpen: "/lionel/game/chest-gold-open.png",
  freeze: "/lionel/game/freeze.png",
  potion: (id: string) => `/lionel/game/potion-${id}.png`,
  badge: (id: string) => `/lionel/game/badge-${id}.png`,
};

/** "+12 💎" שעף מהנקודה שסימנו */
export function floatReward(origin: { x: number; y: number } | undefined, r: Reward) {
  if (typeof document === "undefined" || r.junk || (!r.diamonds && !r.xp)) return;
  const el = document.createElement("div");
  el.className = "game-float";
  el.innerHTML =
    (r.crit ? `<b class="game-crit">קריטי! ×2</b>` : "") +
    (r.mult ? `<b class="game-crit">שיקוי ×${r.mult}</b>` : "") +
    (r.diamonds ? `<span>+${r.diamonds}<img src="${ART.diamond}" alt="" width="18" height="18"></span>` : "") +
    `<span class="game-float-xp">+${r.xp} XP</span>`;
  el.style.left = `${origin?.x ?? innerWidth / 2}px`;
  el.style.top = `${(origin?.y ?? innerHeight / 2) - 10}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1600);
}

