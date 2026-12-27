/** כפתור בחירה קטן (תאריך, חזרה, עדיפות) ומצב נבחר */
export const OPT =
  "rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2";
export const OPT_ON = "!border-(--la) !bg-(--la)/10 !text-(--la)";

export const LIONEL_AVATAR = "/icons/lionel.png";

/** הצבעים של כל סביבה. עבודה: סגול ומג'נטה. פרטי: טורקיז */
export const SPACE_THEME = {
  work: { "--lx": "#3f0d45", "--la": "#ed1e79", "--lt": "rgb(237 30 121 / 0.045)" },
  private: { "--lx": "#0b4f4a", "--la": "#0d9488", "--lt": "rgb(13 148 136 / 0.08)" },
} as const;

export const SPACE_LABEL = { work: "עבודה", private: "פרטי" } as const;
