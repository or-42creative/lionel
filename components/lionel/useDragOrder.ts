"use client";

import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent as RPointerEvent } from "react";

/**
 * גרירה לשינוי סדר, בעכבר ובמגע.
 * עכבר: לוחצים וגוררים. מגע: לחיצה ארוכה ואז גוררים (גלילה רגילה לא מפעילה גרירה).
 * בזמן הגרירה הסדר מתעדכן על המסך, ובסוף נשלח פעם אחת ל-onCommit.
 */
export function useDragOrder(ids: string[], axis: "x" | "y", onCommit: (ids: string[]) => void) {
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const box = useRef<HTMLElement | null>(null);
  const suppressClick = useRef(false);
  const live = useRef<string[] | null>(null);
  const stop = useRef<(() => void) | null>(null);

  const active = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const shown = order ?? ids;

  // מאזין מגע קבוע על כל פריט: בלי מאזין שקיים כבר בתחילת המגע, הדפדפן מתחיל לגלול ומבטל את הגרירה
  const key = shown.join();
  useEffect(() => {
    const block = (ev: TouchEvent) => active.current && ev.cancelable && ev.preventDefault();
    const nodes = [...(box.current?.querySelectorAll<HTMLElement>("[data-drag-id]") ?? [])];
    nodes.forEach((n) => n.addEventListener("touchmove", block, { passive: false }));
    return () => nodes.forEach((n) => n.removeEventListener("touchmove", block));
  }, [key]);

  const start = (e: RPointerEvent, id: string) => {
    if (e.button !== 0 || ids.length < 2) return;
    const touch = e.pointerType !== "mouse";
    const sx = e.clientX,
      sy = e.clientY;
    let dragging = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const begin = () => {
      dragging = true;
      active.current = true;
      live.current = ids.slice();
      setOrder(live.current);
      setDragId(id);
      if (touch) navigator.vibrate?.(15);
    };

    const move = (ev: { clientX: number; clientY: number }) => {
      const dx = ev.clientX - sx,
        dy = ev.clientY - sy;
      if (!dragging) {
        if (Math.hypot(dx, dy) > 8) {
          if (touch) return cleanup(); // תזוזה לפני הלחיצה הארוכה: זו גלילה
          begin();
        } else return;
      }
      const el = box.current;
      if (!el || !live.current) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      const p = axis === "y" ? ev.clientY : ev.clientX;
      // המקום החדש: כמה פריטים אחרים נמצאים "לפני" הסמן
      let idx = 0;
      el.querySelectorAll<HTMLElement>("[data-drag-id]").forEach((n) => {
        if (n.dataset.dragId === id) return;
        const r = n.getBoundingClientRect();
        const c = axis === "y" ? r.top + r.height / 2 : r.left + r.width / 2;
        if (axis === "y" ? c < p : rtl ? c > p : c < p) idx++;
      });
      const next = live.current.filter((x) => x !== id);
      next.splice(idx, 0, id);
      if (next.join() !== live.current.join()) {
        live.current = next;
        setOrder(next);
      }
    };

    // במגע עוקבים אחרי אירועי touch: אירועי pointer נעצרים ברגע שהדפדפן חושב שזו גלילה
    const tmove = (ev: TouchEvent) => {
      if (dragging && ev.cancelable) ev.preventDefault();
      if (ev.touches[0]) move(ev.touches[0]);
    };

    const up = () => {
      const final = live.current;
      const wasDragging = dragging;
      cleanup();
      if (wasDragging) {
        suppressClick.current = true;
        setTimeout(() => (suppressClick.current = false), 50);
        if (final && final.join() !== ids.join()) onCommit(final);
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("touchmove", tmove);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
      window.removeEventListener("contextmenu", noMenu, true);
      stop.current = null;
      active.current = false;
      live.current = null;
      setOrder(null);
      setDragId(null);
    };
    const noMenu = (ev: Event) => ev.preventDefault();

    stop.current?.();
    stop.current = cleanup;
    if (touch) {
      timer = setTimeout(begin, 380);
      window.addEventListener("contextmenu", noMenu, true);
      window.addEventListener("touchmove", tmove, { passive: false });
      window.addEventListener("touchend", up);
      window.addEventListener("touchcancel", up);
    } else {
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    }
  };

  return {
    order: shown,
    dragId,
    boxRef: (el: HTMLElement | null) => void (box.current = el),
    item: (id: string) => ({
      "data-drag-id": id,
      onPointerDown: (e: RPointerEvent) => start(e, id),
      onClickCapture: (e: MouseEvent) => {
        if (suppressClick.current) (e.preventDefault(), e.stopPropagation());
      },
      onDragStart: (e: DragEvent) => e.preventDefault(),
    }),
  };
}
