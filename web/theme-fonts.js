// Theme fonts load on demand from ./fonts/*.ttf (same origin, immutable cache).
// The page never waits for them: until a face arrives, getThemeFont() returns a
// placeholder with no glyphs, so artwork uses its existing system-font
// fallback, and onThemeFontsChange() listeners repaint once the real face is in.
// Exports call ensureThemeFonts() first so saved images always use real outlines.
import { FONT_MANIFEST } from './theme-font-manifest.js';
export { FONT_MANIFEST };

const byId = new Map(FONT_MANIFEST.map(item => [item.id, item]));
const parsed = new Map();
const loading = new Map();
const listeners = new Set();
let generation = 0;
const isNode = typeof globalThis.process?.versions?.node === 'string' && typeof globalThis.document === 'undefined';

const PLACEHOLDER = Object.freeze({
  unitsPerEm: 1000, ascender: 800, descender: -200, loaded: false,
  glyph: () => null,
  kerning: () => 0,
});

export function themeFontURL(id) {
  const item = byId.get(id);
  if (!item) throw new RangeError('Unknown theme font.');
  return new URL(`./fonts/${item.file}`, import.meta.url);
}

async function readBytes(id) {
  const url = themeFontURL(id);
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const buf = await readFile(url);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Theme font ${id} failed to load (${response.status}).`);
  return response.arrayBuffer();
}

// The parser (~170 KB) is only fetched once a themed card needs real outlines.
let parserModule;
function parser() {
  parserModule ??= import('./vendor/opentype.js').then(m => m.default);
  return parserModule;
}

function wrap(font) {
  const cache = new Map();
  return {
    unitsPerEm: font.unitsPerEm,
    ascender: font.ascender,
    descender: font.descender,
    loaded: true,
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
  };
}

function loadFont(id) {
  if (parsed.has(id)) return Promise.resolve(parsed.get(id));
  if (!byId.has(id)) return Promise.reject(new RangeError('Unknown theme font.'));
  if (!loading.has(id)) {
    loading.set(id, Promise.all([readBytes(id), parser()]).then(([buffer, opentype]) => {
      registerCssFace(id, buffer);
      const face = wrap(opentype.parse(buffer));
      parsed.set(id, face);
      generation++;
      for (const fn of listeners) {
        try { fn(id); } catch (error) { console.error(error); }
      }
      return face;
    }).finally(() => loading.delete(id)));
  }
  return loading.get(id);
}

// Synchronous for the renderer. A miss starts the download and returns a
// glyph-less placeholder; the caller's fallback text keeps layout stable.
export function getThemeFont(id = 'sans') {
  const face = parsed.get(id);
  if (face) return face;
  if (!byId.has(id)) throw new RangeError('Unknown theme font.');
  loadFont(id).catch(() => {});
  return PLACEHOLDER;
}

// Resolves when the given faces (default: all) are parsed. Never rejects, so
// callers like exports can await it and still fall back to system fonts.
export async function ensureThemeFonts(ids = FONT_MANIFEST.map(item => item.id)) {
  await Promise.all(ids.map(id => loadFont(id).catch(error => console.warn(error.message))));
}

export function themeFontsGeneration() {
  return generation;
}

export function onThemeFontsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Warm every face after first paint so theme switches and room cards are
// instant, but only once the faces the current card needs have landed, so the
// prefetch never competes with them for bandwidth.
export function prefetchThemeFonts() {
  const idle = fn => typeof globalThis.requestIdleCallback === 'function'
    ? globalThis.requestIdleCallback(fn, { timeout: 4000 })
    : globalThis.setTimeout(fn, 1500);
  idle(async () => {
    await Promise.allSettled([...loading.values()]);
    ensureThemeFonts();
  });
}

// Editable HTML fields use the same faces through CSS. They are registered
// from the bytes this module already fetched, so the browser never downloads
// a font twice.
let cssEnabled = false;
const cssFaces = new Map();
function registerCssFace(id, buffer) {
  if (!cssEnabled || cssFaces.has(id)) return;
  const item = byId.get(id);
  try {
    const face = new globalThis.FontFace(item.family, buffer.slice(0), {
      style: item.style, weight: item.weight, display: 'swap',
    });
    globalThis.document.fonts.add(face);
    cssFaces.set(id, face);
    face.load?.().catch(() => {});
  } catch (error) {
    console.warn(error.message);
  }
}
export function loadThemeFonts() {
  if (typeof globalThis.FontFace !== 'function' || !globalThis.document?.fonts) return [];
  cssEnabled = true;
  return [...cssFaces.values()];
}

// Node (tests, static generation) gets every face up front so rendering is
// deterministic. Browsers never take this branch.
if (isNode) await ensureThemeFonts();
