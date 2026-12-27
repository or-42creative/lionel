/**
 * שמחה כשמשימה בוצעה: קונפטי מהנקודה שסימנו, רטט קצר בטלפון ומשפט עידוד.
 * בלי ספריות: קנבס אחד שנוצר לשנייה וחצי ונעלם. מי שביקש פחות תנועה במערכת מקבל רק את המשפט.
 */

const COLORS = ["#ed1e79", "#0d9488", "#f5b400", "#3f0d45", "#ff7a45", "#7c5cff", "#22c55e"];

export const CHEERS = ["בום! 💥", "עוד אחת ירדה ✔", "מכונה 🔥", "ככה עושים את זה", "וי! 🎉", "איזה כיף לסמן", "פחות אחת 👊", "יאללה, הלאה"];

export const cheer = () => CHEERS[Math.floor(Math.random() * CHEERS.length)];

type Particle = { x: number; y: number; vx: number; vy: number; r: number; c: string; rot: number; vr: number; shape: number };

export function confetti(origin?: { x: number; y: number }, big = false) {
  if (typeof window === "undefined") return;
  try {
    navigator.vibrate?.(big ? [30, 40, 60] : 25);
  } catch {
    // לא כל דפדפן מאפשר רטט
  }
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const W = window.innerWidth;
  const H = window.innerHeight;
  const canvas = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", pointerEvents: "none", zIndex: "9999" });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);

  const ox = origin?.x ?? W / 2;
  const oy = origin?.y ?? H / 2;
  const n = big ? 220 : 70;
  const parts: Particle[] = [];
  for (let i = 0; i < n; i++) {
    // בגדול: שני תותחים מהפינות למטה. בקטן: פיצוץ מהנקודה
    const left = i % 2 === 0;
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 7;
    parts.push({
      x: big ? (left ? 0 : W) : ox,
      y: big ? H : oy,
      vx: big ? (left ? 1 : -1) * (3 + Math.random() * 10) : Math.cos(angle) * speed,
      vy: big ? -(13 + Math.random() * 11) : Math.sin(angle) * speed - 3,
      r: 3 + Math.random() * 4,
      c: COLORS[i % COLORS.length],
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      shape: i % 3,
    });
  }

  const start = performance.now();
  const life = big ? 2600 : 1500;
  const frame = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = Math.max(0, 1 - t / life);
    for (const p of parts) {
      p.vy += 0.25;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      if (p.shape === 0) ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      else if (p.shape === 1) {
        ctx.beginPath();
        ctx.arc(0, 0, p.r / 1.4, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(-p.r / 3, -p.r, p.r / 1.5, p.r * 2);
      ctx.restore();
    }
    if (t < life) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
