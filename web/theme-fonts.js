// Bundled font bytes: no document access or network requests during module import.
import opentype from './vendor/opentype.js';
import { FONT_DATA, FONT_MANIFEST } from './theme-font-data.js';
export { FONT_MANIFEST };
const bytes = new Map();
const parsed = new Map();
function fontBytes(id) {
  if (!Object.hasOwn(FONT_DATA, id)) throw new RangeError('Unknown theme font.');
  if (!bytes.has(id)) {
    const raw = globalThis.atob(FONT_DATA[id]);
    bytes.set(id, Uint8Array.from(raw, ch => ch.charCodeAt(0)));
  }
  return bytes.get(id);
}
// Parse once on first synchronous export, not once per title or square.
export function getThemeFont(id = 'sans') {
  if (!parsed.has(id)) {
    const font = opentype.parse(fontBytes(id).buffer);
    const cache = new Map();
    parsed.set(id, {
      unitsPerEm: font.unitsPerEm,
      ascender: font.ascender,
      descender: font.descender,
      glyph(ch) {
        if (!cache.has(ch)) {
          const index = font.charToGlyphIndex(ch);
          if (!index) cache.set(ch, null);
          else {
            const glyph = font.glyphs.get(index);
            const bounds = glyph.getBoundingBox();
            cache.set(ch, { index, advance: glyph.advanceWidth, commands: glyph.path.commands, bounds });
          }
        }
        return cache.get(ch);
      },
      kerning(left, right) {
        return left && right ? font.getKerningValue(left.index, right.index) : 0;
      },
    });
  }
  return parsed.get(id);
}
let registration;
// Optional enhancement for editable HTML fields. SVG exports do not depend on it.
// Idempotent, and intentionally resolves harmlessly during Node/static generation.
export function loadThemeFonts() {
  if (typeof globalThis.FontFace !== 'function' || !globalThis.document?.fonts)
    return Promise.resolve([]);
  if (!registration) {
    registration = Promise.all(FONT_MANIFEST.map(async item => {
      const face = new globalThis.FontFace(item.family, fontBytes(item.id).buffer, {
        style: item.style, weight: item.weight, display: 'swap',
      });
      await face.load();
      globalThis.document.fonts.add(face);
      return face;
    })).catch(error => { registration = undefined; throw error; });
  }
  return registration;
}
