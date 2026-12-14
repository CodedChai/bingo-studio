// The subset of the vendored opentype.js API that theme-fonts.ts uses.
export type PathCommand =
  | { type: "M" | "L"; x: number; y: number }
  | { type: "Q"; x1: number; y1: number; x: number; y: number }
  | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: "Z" };
export interface BoundingBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export interface Glyph {
  advanceWidth: number;
  path: { commands: PathCommand[] };
  getBoundingBox(): BoundingBox;
}
export interface Font {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  charToGlyphIndex(ch: string): number;
  glyphs: { get(index: number): Glyph };
  getKerningValue(left: number, right: number): number;
}
declare const opentype: { parse(buffer: ArrayBuffer): Font };
export default opentype;
