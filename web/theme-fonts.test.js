import test from 'node:test';
import assert from 'node:assert/strict';
import {loadThemeFonts, getThemeFont, FONT_MANIFEST} from './theme-fonts.js';

test('font parser caches glyphs and rejects unknown font ids', () => {
  const font=getThemeFont('sans');
  assert.equal(font, getThemeFont('sans'));
  assert.equal(font.glyph('A'), font.glyph('A'));
  assert.equal(font.glyph('😀'), null);
  assert.throws(()=>getThemeFont('__proto__'),RangeError);
  assert.ok(Number.isFinite(font.kerning(font.glyph('A'),font.glyph('V'))));
});
test('HTML FontFace registration is idempotent and uses bundled bytes, not URLs', async () => {
  const beforeFace=Object.getOwnPropertyDescriptor(globalThis,'FontFace');
  const beforeDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  const registered=[];
  class Face {
    constructor(family,source,options) { this.family=family; this.source=source; this.options=options; }
    async load() { assert.ok(this.source instanceof ArrayBuffer); return this; }
  }
  try {
    Object.defineProperty(globalThis,'FontFace',{configurable:true,value:Face});
    Object.defineProperty(globalThis,'document',{configurable:true,value:{fonts:{add(face){registered.push(face);}}}});
    const a=loadThemeFonts(), b=loadThemeFonts();
    assert.equal(a,b);
    const faces=await a;
    assert.equal(registered.length,FONT_MANIFEST.length);
    assert.deepEqual(faces,registered);
    faces.forEach((face,i)=>{
      const item=FONT_MANIFEST[i];
      assert.equal(face.family,item.family);
      assert.equal(face.source.byteLength,item.bytes);
      assert.equal(face.options.weight,item.weight);
      assert.equal(face.options.style,item.style);
    });
    assert.equal(await loadThemeFonts(),faces);
  } finally {
    if(beforeFace) Object.defineProperty(globalThis,'FontFace',beforeFace); else delete globalThis.FontFace;
    if(beforeDocument) Object.defineProperty(globalThis,'document',beforeDocument); else delete globalThis.document;
  }
});
