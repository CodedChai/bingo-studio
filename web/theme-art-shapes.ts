// Tiny SVG string helpers shared by the poster themes.
export interface Box { x: number; y: number; width: number; height: number }
export interface DrawOptions { anchor?: 'left' | 'center' | 'right'; tracking?: number }
/** Glyph-outline text renderer built per card by theme-art.ts. */
export interface Typography {
  draw(value: string, x: number, top: number, size: number, face: string, color: string, options?: DrawOptions): string;
  block(value: string, box: Box, face: string, color: string, start?: number): string;
  title(value: string, theme: string): string;
  defs(): string;
  titleBottomAt(x: number): number;
}
export interface CellArgs { x: number; y: number; w: number; i: number; row: number; col: number; free: boolean }
/** A poster theme: title style plus backdrop, per-cell and footer artwork. */
export interface ArtTheme {
  title: { face: string; base: number; end: number; color: string; last: string; shadow?: { dx: number; dy: number; color: string } };
  gap: number;
  labelBold: boolean;
  backdrop(t: Typography): string;
  cell(t: Typography, cell: CellArgs): string;
  footer(t: Typography): string;
}
export const n = (value: number): string => String(Math.round(value * 1000) / 1000);
export const rect = (x: number, y: number, w: number, h: number, fill: string, extra = ''): string => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}" ${extra}/>`;
export const line = (x1: number, y1: number, x2: number, y2: number, color: string, width: number | string = 2, extra = ''): string => `<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`;
export const circle = (x: number, y: number, r: number, fill: string, extra = ''): string => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${extra}/>`;
export function star(x: number, y: number, r: number, color: string, points = 4, ratio = .26, extra = ''): string {
  return `<polygon points="${Array.from({length:points*2},(_,k)=>{
    const a=Math.PI*k/points-Math.PI/2, rr=k%2?r*ratio:r;
    return `${n(x+Math.cos(a)*rr)},${n(y+Math.sin(a)*rr)}`;
  }).join(' ')}" fill="${color}" ${extra}/>`;
}
// Deterministic pseudo-random numbers so every export of a theme is identical.
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
