// נוצר אוטומטית מ-output/lionel-avatar/set/build.py. לא לערוך ביד.
// עוגנים כשבר מגודל תמונת הדמות: top = קודקוד הראש, headW = רוחב הראש, ear/eye/mouth/chin/neck = גובה.
export type AvatarMeta = { top: number; cx: number; headW: number; eye: number; ear: number; mouth: number; chin: number; neck: number };
export type PropMeta = { anchor: "top" | "eye" | "ear" | "mouth" | "neck" | "side"; w: number; dy: number; aspect: number; dx?: number; x?: number; y?: number };
export const AVATAR_META: Record<string, AvatarMeta> = {
 "a01": {
  "top": 0.1,
  "cx": 0.5,
  "headW": 0.42,
  "eye": 0.39,
  "ear": 0.455,
  "mouth": 0.52,
  "chin": 0.6,
  "neck": 0.68
 },
 "a02": {
  "top": 0.09,
  "cx": 0.505,
  "headW": 0.38,
  "eye": 0.4,
  "ear": 0.47500000000000003,
  "mouth": 0.55,
  "chin": 0.62,
  "neck": 0.7
 },
 "a03": {
  "top": 0.2,
  "cx": 0.5,
  "headW": 0.44,
  "eye": 0.42,
  "ear": 0.48,
  "mouth": 0.54,
  "chin": 0.63,
  "neck": 0.72
 },
 "a04": {
  "top": 0.16,
  "cx": 0.5,
  "headW": 0.42,
  "eye": 0.46,
  "ear": 0.53,
  "mouth": 0.6,
  "chin": 0.66,
  "neck": 0.73
 },
 "a05": {
  "top": 0.11,
  "cx": 0.5,
  "headW": 0.34,
  "eye": 0.43,
  "ear": 0.5,
  "mouth": 0.57,
  "chin": 0.64,
  "neck": 0.74
 },
 "a06": {
  "top": 0.13,
  "cx": 0.5,
  "headW": 0.36,
  "eye": 0.37,
  "ear": 0.435,
  "mouth": 0.5,
  "chin": 0.62,
  "neck": 0.7
 },
 "a07": {
  "top": 0.11,
  "cx": 0.5,
  "headW": 0.36,
  "eye": 0.37,
  "ear": 0.435,
  "mouth": 0.5,
  "chin": 0.58,
  "neck": 0.66
 },
 "a08": {
  "top": 0.11,
  "cx": 0.505,
  "headW": 0.4,
  "eye": 0.38,
  "ear": 0.45,
  "mouth": 0.52,
  "chin": 0.6,
  "neck": 0.7
 },
 "a09": {
  "top": 0.1,
  "cx": 0.5,
  "headW": 0.38,
  "eye": 0.48,
  "ear": 0.55,
  "mouth": 0.62,
  "chin": 0.68,
  "neck": 0.75
 },
 "a10": {
  "top": 0.1,
  "cx": 0.505,
  "headW": 0.38,
  "eye": 0.43,
  "ear": 0.5,
  "mouth": 0.57,
  "chin": 0.64,
  "neck": 0.72
 },
 "a11": {
  "top": 0.1,
  "cx": 0.5,
  "headW": 0.36,
  "eye": 0.38,
  "ear": 0.44,
  "mouth": 0.5,
  "chin": 0.57,
  "neck": 0.62
 },
 "a12": {
  "top": 0.1,
  "cx": 0.51,
  "headW": 0.38,
  "eye": 0.43,
  "ear": 0.505,
  "mouth": 0.58,
  "chin": 0.66,
  "neck": 0.73
 },
 "a13": {
  "top": 0.2,
  "cx": 0.5,
  "headW": 0.48,
  "eye": 0.47,
  "ear": 0.5249999999999999,
  "mouth": 0.58,
  "chin": 0.65,
  "neck": 0.72
 },
 "a14": {
  "top": 0.15,
  "cx": 0.5,
  "headW": 0.52,
  "eye": 0.47,
  "ear": 0.5249999999999999,
  "mouth": 0.58,
  "chin": 0.66,
  "neck": 0.73
 },
 "a15": {
  "top": 0.22,
  "cx": 0.5,
  "headW": 0.5,
  "eye": 0.48,
  "ear": 0.55,
  "mouth": 0.62,
  "chin": 0.67,
  "neck": 0.74
 },
 "a16": {
  "top": 0.13,
  "cx": 0.5,
  "headW": 0.56,
  "eye": 0.42,
  "ear": 0.52,
  "mouth": 0.62,
  "chin": 0.7,
  "neck": 0.75
 },
 "a17": {
  "top": 0.15,
  "cx": 0.51,
  "headW": 0.54,
  "eye": 0.4,
  "ear": 0.455,
  "mouth": 0.51,
  "chin": 0.57,
  "neck": 0.62
 },
 "a18": {
  "top": 0.24,
  "cx": 0.5,
  "headW": 0.44,
  "eye": 0.44,
  "ear": 0.51,
  "mouth": 0.58,
  "chin": 0.64,
  "neck": 0.72
 },
 "a19": {
  "top": 0.1,
  "cx": 0.5,
  "headW": 0.4,
  "eye": 0.44,
  "ear": 0.51,
  "mouth": 0.58,
  "chin": 0.66,
  "neck": 0.74
 },
 "a20": {
  "top": 0.1,
  "cx": 0.51,
  "headW": 0.36,
  "eye": 0.4,
  "ear": 0.455,
  "mouth": 0.51,
  "chin": 0.6,
  "neck": 0.68
 }
};
export const PROP_META: Record<string, PropMeta> = {
 "crown": {
  "anchor": "top",
  "w": 0.88,
  "dy": 0.62,
  "aspect": 0.7525
 },
 "cap": {
  "anchor": "top",
  "w": 1.05,
  "dy": 0.55,
  "aspect": 0.905
 },
 "partyhat": {
  "anchor": "top",
  "w": 0.72,
  "dy": 0.88,
  "aspect": 1.2308
 },
 "wizard": {
  "anchor": "top",
  "w": 1.05,
  "dy": 0.85,
  "aspect": 0.8125
 },
 "flowers": {
  "anchor": "top",
  "w": 0.98,
  "dy": 0.48,
  "aspect": 0.8375
 },
 "halo": {
  "anchor": "top",
  "w": 0.8,
  "dy": 1.45,
  "aspect": 0.5975
 },
 "pirate": {
  "anchor": "top",
  "w": 1.15,
  "dy": 0.72,
  "aspect": 0.625
 },
 "headphones": {
  "anchor": "ear",
  "w": 1.9408,
  "dy": 0.62,
  "aspect": 0.9725
 },
 "sunglasses": {
  "anchor": "eye",
  "w": 0.98,
  "dy": 0.5,
  "aspect": 0.3975
 },
 "mustache": {
  "anchor": "mouth",
  "w": 0.55,
  "dy": 0.8,
  "aspect": 0.41
 },
 "bowtie": {
  "anchor": "neck",
  "w": 0.42,
  "dy": 0.55,
  "aspect": 0.5975
 },
 "scarf": {
  "anchor": "neck",
  "w": 1.0,
  "dy": 0.12,
  "aspect": 0.9375
 },
 "cat": {
  "anchor": "side",
  "w": 0.3,
  "dy": 1.0,
  "aspect": 1.4337,
  "x": 0.76,
  "y": 0.8
 },
 "coffee": {
  "anchor": "side",
  "w": 0.2,
  "dy": 1.0,
  "aspect": 1.2346,
  "x": 0.33,
  "y": 0.93
 }
};
