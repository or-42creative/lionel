import type { SVGProps } from "react";

const base = (d: string | string[], props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
    {(Array.isArray(d) ? d : [d]).map((p, i) => (
      <path key={i} d={p} />
    ))}
  </svg>
);

type P = SVGProps<SVGSVGElement>;
export const ISun = (p: P) => base(["M12 4V2", "M12 22v-2", "M4.9 4.9 3.5 3.5", "M20.5 20.5l-1.4-1.4", "M4 12H2", "M22 12h-2", "M4.9 19.1l-1.4 1.4", "M20.5 3.5l-1.4 1.4", "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z"], p);
export const ICal = (p: P) => base(["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"], p);
export const IWait = (p: P) => base(["M12 7v5l3 2", "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z"], p);
export const IBell = (p: P) => base(["M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.9 1.9 0 0 0 3.4 0"], p);
export const IList = (p: P) => base(["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"], p);
export const ICart = (p: P) => base(["M3 3h2l2.4 12.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.5L22 7H6", "M9 21h.01", "M18 21h.01"], p);
export const IPlus = (p: P) => base(["M12 5v14", "M5 12h14"], p);
export const IX = (p: P) => base(["M18 6 6 18", "M6 6l12 12"], p);
export const ISend = (p: P) => base(["M22 2 11 13", "M22 2l-7 20-4-9-9-4 20-7z"], p);
export const IMenu = (p: P) => base(["M12 5h.01", "M12 12h.01", "M12 19h.01"], { strokeWidth: 3.4, ...p });
export const IRepeat = (p: P) => base(["M17 2l4 4-4 4", "M3 11V9a3 3 0 0 1 3-3h15", "M7 22l-4-4 4-4", "M21 13v2a3 3 0 0 1-3 3H3"], p);
export const IFlag = (p: P) => base(["M4 22V4", "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1"], p);
export const IEye = (p: P) => base(["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"], p);
export const IShare = (p: P) => base(["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M19 8v6", "M22 11h-6"], p);
export const ITrash = (p: P) => base(["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"], p);
export const INote = (p: P) => base(["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M8 13h8", "M8 17h5"], p);
export const IPin = (p: P) => base(["M12 17v5", "M9 3h6l-1 7 3 3v2H7v-2l3-3z"], p);
export const ICheck = (p: P) => base("M20 6 9 17l-5-5", p);
export const IChevron = (p: P) => base("M15 18l-6-6 6-6", p);
export const ILogout = (p: P) => base(["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5", "M21 12H9"], p);
export const ICopy = (p: P) => base(["M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2z", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"], p);
export const IArchive = (p: P) => base(["M3 4h18v4H3z", "M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8", "M10 12h4"], p);
export const IEdit = (p: P) => base(["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"], p);
export const IMerge = (p: P) => base(["M8 3v5a4 4 0 0 0 4 4h0a4 4 0 0 1 4 4v5", "M16 3v5a4 4 0 0 1-4 4", "M13 18l3 3 3-3"], p);
export const IMore = (p: P) => base(["M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z", "M19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z", "M5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"], p);
export const ISwap = (p: P) => base(["M16 3l4 4-4 4", "M20 7H4", "M8 21l-4-4 4-4", "M4 17h16"], p);
export const ISelect = (p: P) => base(["M9 11l3 3 8-8", "M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"], p);
export const IRestore = (p: P) => base(["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"], p);
