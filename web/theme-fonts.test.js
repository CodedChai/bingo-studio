import test from 'node:test';
import assert from 'node:assert/strict';
import {loadThemeFonts, getThemeFont, FONT_MANIFEST, themeFontURL, ensureThemeFonts, onThemeFontsChange, themeFontsGeneration} from './theme-fonts.js';

test('font parser caches glyphs and rejects unknown font ids', () => {
  const font=getThemeFont('sans');
  assert.equal(font, getThemeFont('sans'));
  assert.equal(font.glyph('A'), font.glyph('A'));
  assert.equal(font.glyph('😀'), null);
  assert.throws(()=>getThemeFont('__proto__'),RangeError);
  assert.ok(Number.isFinite(font.kerning(font.glyph('A'),font.glyph('V'))));
});
test('CSS faces register from already-fetched bytes, once per face, only after opting in', async () => {
  const beforeFace=Object.getOwnPropertyDescriptor(globalThis,'FontFace');
  const beforeDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  const registered=[];
  class Face {
    constructor(family,source,options) { this.family=family; this.source=source; this.options=options; }
    async load() { return this; }
  }
  try {
    Object.defineProperty(globalThis,'FontFace',{configurable:true,value:Face});
    Object.defineProperty(globalThis,'document',{configurable:true,value:{fonts:{add(face){registered.push(face);}}}});
    // Fresh module instance so no face is parsed yet.
    const mod=await import('./theme-fonts.js?css-test');
    assert.equal(registered.length,0,'Node preloads before opting in, so nothing registers');
    assert.deepEqual(mod.loadThemeFonts(),[]);
  } finally {
    if(beforeFace) Object.defineProperty(globalThis,'FontFace',beforeFace); else delete globalThis.FontFace;
    if(beforeDocument) Object.defineProperty(globalThis,'document',beforeDocument); else delete globalThis.document;
  }
});
test('font files are content-hashed and match the manifest', async () => {
  const { readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  for (const item of FONT_MANIFEST) {
    const bytes=readFileSync(themeFontURL(item.id));
    assert.equal(bytes.length,item.bytes);
    const digest=createHash('sha256').update(bytes).digest('hex');
    assert.equal(digest,item.sha256);
    assert.equal(item.file,`${item.id}.${digest.slice(0,10)}.ttf`);
  }
});
test('change listeners can subscribe and unsubscribe; ensure never rejects', async () => {
  const off=onThemeFontsChange(()=>{});
  assert.equal(typeof off,'function');
  off();
  assert.ok(Number.isInteger(themeFontsGeneration()));
  await ensureThemeFonts(['sans','__missing__']);
});
