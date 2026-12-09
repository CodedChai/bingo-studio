import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import opentype from './vendor/opentype.js';
import { FONT_DATA } from './theme-font-data.js';
import * as core from './core.js';
import { getThemeFont } from './theme-fonts.js';

// Inspect the drawn lines, not the outer aria-label (which cannot prove wrapping).
function cellLines(svg, value) {
  const cell = svg.split('<g data-cell="0">')[1].split('<g data-cell="1">')[0];
  const block = cell.slice(cell.indexOf('<g aria-label='));
  const decode = text => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, key) =>
    ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[key]);
  const lines = [...block.matchAll(/<g fill="[^"]+" aria-hidden="true">([\s\S]*?)<\/g>|<text\b[^>]*data-font-fallback="true"[^>]*>([\s\S]*?)<\/text>/g)].map(match => {
    if (match[2] !== undefined) return decode(match[2]).replace(/\s/gu, '');
    return [...match[1].matchAll(/href="#glyph-([a-z]+)-(\d+)"/g)].map(([,face,index]) => {
      const ch = [...value].find(ch => getThemeFont(face).glyph(ch)?.index === Number(index));
      assert.notEqual(ch, undefined, `unknown drawn glyph ${face}-${index}`);
      return ch;
    }).join('');
  });
  return { block, lines };
}
function assertWholeWords(lines, value, label) {
  const words = value.trim().split(/\s+/u);
  assert.equal(lines.join(''), words.join(''), `${label}: all drawn characters preserved`);
  const ends = new Set();
  let end = 0;
  for (const word of words) { end += [...word].length; ends.add(end); }
  end = 0;
  for (const line of lines) {
    end += [...line].length;
    assert.ok(ends.has(end), `${label}: line ends midword: ${line}`);
  }
}

test('Neon 5×5 keeps unexpected intact in the actual outlined square text', () => {
  const value = 'An unexpected crossover';
  const { lines } = cellLines(core.cardSVG({theme:'neon',size:5,cells:[value]}), value);
  assertWholeWords(lines, value, 'neon screenshot regression');
  assert.ok(lines.includes('unexpected'), `unexpected must occupy one intact line: ${lines}`);
});
test('poster square lines shrink to preserve complete words, even 200-code-point tokens', () => {
  for (const theme of ['neon','manga','afterhours','blueprint','bubblegum','space','diner','pixel', 'beach','spooky','western','sweater', 'torii','deepsea','crayon','casino']) for (const size of [3,4,5]) {
    for (const value of ['An unexpected crossover', 'W'.repeat(200), '😀'.repeat(200),
      'Before '+ 'W'.repeat(150) +' after', '東京👩‍🚀 & <tag> "quoted" café', 'word '.repeat(40)]) {
      const { block, lines } = cellLines(core.cardSVG({theme,size,cells:[value]}), value);
      assertWholeWords(lines, value, `${theme}/${size}`);
      const [,w,h,bw,bh] = block.match(/data-fit-width="([\d.]+)" data-fit-height="([\d.]+)" data-box-width="([\d.]+)" data-box-height="([\d.]+)"/);
      assert.ok(Number(w) <= Number(bw)+.01 && Number(h) <= Number(bh)+.01, `${theme}/${size}: fitted dimensions`);
      if (!/\s/u.test(value)) assert.equal(lines.length, 1, 'single token stays on one line');
    }
  }
});

const themes = ['neon', 'manga', 'afterhours', 'blueprint', 'bubblegum','space','diner','pixel', 'beach','spooky','western','sweater', 'torii','deepsea','crayon','casino'];
test('approved themes persist alongside all original themes without changing defaults', () => {
  for (const theme of [...themes, 'ink', 'sea', 'rose']) {
    const value = core.parseDraft(JSON.stringify({ theme, title: 'My predictions', cells: ['A'] }));
    assert.equal(value.theme, theme);
    assert.equal(value.cells[0], 'A');
  }
  assert.equal(core.emptyDraft().theme, 'ink');
  assert.equal(core.parseDraft({ theme: '__proto__' }).theme, 'ink');
});
test('layout contract supplies actual SVG editing coordinates and fresh objects', () => {
  assert.equal(typeof core.getCardLayout, 'function');
  assert.deepEqual(core.getCardLayout('ink'), { title: { x:135,y:176,width:1330,height:154 }, grid: { x:105,y:390,width:1390,height:1390 } });
  for (const theme of themes) {
    const a = core.getCardLayout({theme});
    assert.deepEqual(a.grid, { x:90,y:430,width:1420,height:1420 });
    assert.ok(a.title.y >= 90 && a.title.y + a.title.height <= 400);
    assert.ok(a.title.x + a.title.width <= 1200);
    a.grid.x = 0;
    assert.equal(core.getCardLayout(theme).grid.x, 90);
  }
});
test('layout accepts serialized drafts; XML-only control content still produces valid finite SVG', () => {
  assert.deepEqual(core.getCardLayout(JSON.stringify({theme:'neon'})), core.getCardLayout('neon'));
  for (const theme of themes) {
    const svg=core.cardSVG({theme,title:'\u0001\ud800',cells:['\u0000\ud800']});
    assert.doesNotMatch(svg,/NaN|Infinity|undefined|\u0000|\u0001|\ud800/u);
  }
});
test('each approved theme is a distinct self-contained vector composition', () => {
  const signatures = { neon: /neon-glow/, manga: /manga-halftone/, afterhours: /afterhours-sunset/, blueprint: /blueprint-paper/, bubblegum: /bubblegum-dots/, space: /space-nebula/, diner: /diner-checker/, pixel: /pixel-sky/, beach: /beach-sky/, spooky: /spooky-night/, western: /western-paper/, sweater: /sweater-knit/, torii: /torii-dusk/, deepsea: /deepsea-water/, crayon: /fffaf0/, casino: /casino-felt/ };
  for (const theme of themes) {
    const svg = core.cardSVG({theme, title: 'Showcase Bingo', cells: ['A surprise sequel']});
    assert.match(svg, signatures[theme]);
    assert.match(svg, /width="1600" height="1900"/);
    assert.match(svg, /data-theme="/);
    assert.match(svg, /<path[^>]*data-glyph/);
    assert.match(svg, /<title>Showcase Bingo<\/title>/);
    assert.doesNotMatch(svg, /foreignObject|<image|@font-face|data:|<script|<use[^>]*https?:/);
    assert.match(svg, /aria-label="A surprise sequel"/);
  }
});
test('every themed grid exposes all cells, preserves supplied text and reserves only odd free centers', () => {
  for (const theme of themes) for (const size of [3,4,5]) for (const free of [true,false]) {
    const svg = core.cardSVG({theme,size,free,title:'My title',cells:Array.from({length:size*size},(_,i)=>'Phrase '+i)}, {marked:true});
    const indices = [...svg.matchAll(/<g data-cell="(\d+)"/g)].map(m=>Number(m[1]));
    assert.deepEqual(indices, Array.from({length:size*size},(_,i)=>i));
    assert.equal(svg.includes('aria-label="FREE"'), free && size !== 4);
    assert.match(svg, /<title>My title<\/title>/);
    assert.doesNotMatch(svg, /SHOWCASE/);
    assert.match(svg, /aria-label="Phrase 0"/);
  }
});
test('unknown Unicode stays visible in escaped fallback text; markup cannot become SVG', () => {
  for (const theme of themes) {
    const svg = core.cardSVG({theme,title:'你好 🌟 <script>',cells:['東京 😀 & <img onerror="x">\u0000\ud800']});
    assert.match(svg, /data-font-fallback="true"/);
    assert.match(svg, /你好/);
    assert.match(svg, /東京/);
    assert.match(svg, /😀/);
    assert.match(svg, /&lt;img onerror=&quot;x&quot;&gt;/);
    assert.doesNotMatch(svg, /<script>|<img|\u0000|\ud800/u);
  }
});
test('long custom headlines keep the secondary strapline clear without moving the approved short-title composition', () => {
  for (const [theme,normalY] of [['neon',338],['blueprint',352]]) {
    const normal=core.cardSVG({theme,title:'Showcase Bingo'});
    assert.match(normal,new RegExp(`data-subtitle-y="${normalY}"`));
    const long=core.cardSVG({theme,title:'W'.repeat(100)});
    const titleHeight=Number(long.match(/data-title="true"[^>]*data-fit-height="([\d.]+)"/)[1]);
    const subtitleY=Number(long.match(/data-subtitle-y="([\d.]+)"/)[1]);
    assert.ok(subtitleY>=104+titleHeight+10);
    assert.ok(subtitleY+20<414);
  }
});
test('100-character title and 200-character cells fit without clipping or dropping glyphs', () => {
  for (const theme of themes) for (const size of [3,4,5]) {
    for (const content of ['W'.repeat(200), 'word '.repeat(40), '😀'.repeat(200)]) {
      const svg = core.cardSVG({theme,size,title:'W'.repeat(100),cells:[content]});
      assert.match(svg, /aria-label="W{100}"/);
      assert.match(svg, new RegExp('aria-label="'+content+'"'));
      assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
      const blocks = [...svg.matchAll(/data-fit-width="([\d.]+)" data-fit-height="([\d.]+)" data-box-width="([\d.]+)" data-box-height="([\d.]+)"/g)];
      assert.ok(blocks.length >= 2);
      for (const [,w,h,bw,bh] of blocks) {
        assert.ok(Number(w) <= Number(bw)+0.05, `${theme}: width ${w}/${bw}`);
        assert.ok(Number(h) <= Number(bh)+0.05, `${theme}: height ${h}/${bh}`);
      }
    }
  }
});
test('font manifest is licensed, renamed, complete and Node-safe; HTML registration is optional', async () => {
  const { loadThemeFonts, FONT_MANIFEST, getThemeFont } = await import('./theme-fonts.js');
  assert.equal(typeof loadThemeFonts, 'function');
  await loadThemeFonts();
  const contracts = ['Bingo Sans','Bingo Display','Bingo Arcade','Bingo Serif','Bingo Mono'];
  for (const family of contracts) assert.ok(FONT_MANIFEST.some(f=>f.family===family));
  assert.ok(FONT_MANIFEST.some(f=>f.family==='Bingo Serif' && f.weight==='700'));
  for (const item of FONT_MANIFEST) {
    assert.ok(item.source && item.license && item.bytes > 1000);
    assert.ok(!item.family.match(/Lato|DejaVu|Bitstream|Vera/));
    const bytes = Buffer.from(FONT_DATA[item.id], 'base64');
    assert.equal(bytes.length, item.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
    const parsed = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    assert.equal(parsed.names.fontFamily.en, item.family);
    assert.doesNotMatch(parsed.names.postScriptName.en, /Lato|DejaVu|Bitstream|Vera/);
    assert.ok(parsed.names.copyright.en.length > 30);
    assert.ok(readFileSync(new URL('./vendor/'+item.license,import.meta.url),'utf8').length > 1500);
    const font = getThemeFont(item.id);
    assert.ok(font.glyph('A').commands.length > 0);
    assert.ok(font.glyph('é').commands.length > 0);
    assert.equal(font.glyph('😀'), null);
  }
});
