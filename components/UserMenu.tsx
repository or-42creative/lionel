"use client";

import { useEffect, useRef, useState } from "react";

export interface ViewerProps {
  email: string;
  name: string | null;
  image: string | null;
}

export function UserMenu({ viewer }: { viewer: ViewerProps }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initial = (viewer.name ?? viewer.email ?? "?").trim().charAt(0);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn btn-ghost h-9 gap-2 !px-1.5"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {viewer.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={viewer.image}
            alt=""
            className="size-7 rounded-full object-cover ring-1 ring-line-strong"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="grid size-7 place-items-center rounded-full bg-gradient-to-br from-magenta to-coral text-[13px] font-bold text-white">
            {initial}
          </span>
        )}
        <span className="hidden max-w-28 truncate text-[13px] font-semibold sm:block">
          {viewer.name}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute end-0 top-11 z-50 w-60 overflow-hidden rounded-2xl border border-line-strong bg-surface-solid shadow-2xl"
        >
          <div className="border-b border-line px-3.5 py-3">
            <div className="truncate text-[13px] font-bold">{viewer.name}</div>
            <div className="truncate text-[11.5px] text-fg-muted">{viewer.email}</div>
          </div>
          <div className="p-1.5">
            <a
              href="/lionel/org"
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition hover:bg-surface-2"
              onClick={() => setOpen(false)}
            >
              <span>👥</span> ארגון
            </a>
            <form action="/api/lionel/auth/logout" method="post">
              <button
                type="submit"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[13px] font-semibold text-fg-muted transition hover:bg-surface-2 hover:text-coral"
              >
                <span>↩</span> התנתקות
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
