import test from 'node:test';
import assert from 'node:assert/strict';
import { markedCardSVG, markGeometry, namespaceSVG } from './room-art.js';
import { cardSVG, getCardLayout } from './core.js';
for (const theme of ['ink','sea','rose','neon','manga','afterhours','blueprint','bubblegum','space','diner','pixel','beach','spooky','western','sweater','torii','deepsea','crayon','casino']) for(const size of [3,4,5]) {
  test(`marked ${theme} ${size} artwork uses real layout, static outlines, safe isolated ids`,()=>{
    const draft={title:'<script>alert("x")</script>',size,theme,free:true,cells:Array(size*size).fill('a < b & "yes"')};
    const marks=Array(size*size).fill(true), svg=markedCardSVG({draft,marks,winningLines:[[0,1,2]]},{prefix:`card-${theme}-${size}`});
    const boxes=markGeometry(draft,marks); const grid=getCardLayout(draft).grid;
    assert.equal(boxes.length,size*size); assert.equal(boxes[0].x,grid.x+8); assert.equal(boxes[0].width,grid.width/size-16);
    assert.match(svg,/data-room-mark="0"/); assert.match(svg,/data-winning-cell="0"/); assert.doesNotMatch(svg,/<script|<animate|confetti|onload=/);
    assert.equal(new Set([...svg.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1])).size,[...svg.matchAll(/\bid="([^"]+)"/g)].length);
    for(const ref of svg.matchAll(/(?:href="#|url\(#)([^)" ]+)/g)) assert.ok(svg.includes(`id="${ref[1]}"`),ref[1]);
  });
}
for (const theme of ['ink','sea','rose','neon','manga','afterhours','blueprint','bubblegum','space','diner','pixel','beach','spooky','western','sweater','torii','deepsea','crayon','casino']) for (const size of [3,4,5]) {
  test(`style B stamp and supplied winning accent fit ${theme} ${size} cells`,()=>{
    const draft={size,theme,free:false,cells:Array(size*size).fill('Long prediction 🐈 & <friends>')};
    const marks=Array(size*size).fill(false); marks[0]=marks[1]=true;
    const input={draft,marks,winningLines:[[0]]}, snapshot=structuredClone(input);
    const svg=markedCardSVG(input,{prefix:`b-${theme}-${size}`});
    const grid=getCardLayout(draft).grid, w=grid.width/size, h=grid.height/size;
    const groups=[...svg.matchAll(/<g data-room-mark="(\d+)"([^>]*)>(.*?)<\/g>/g)];
    assert.equal(groups.length,2);
    for (const [i,group] of groups.entries()) {
      const body=group[3];
      assert.match(body,/<rect [^>]*fill-opacity="0\.1"/);
      assert.match(body,/<circle [^>]*fill="none"/);
      assert.match(body,/<path [^>]*stroke-linecap="round"/);
      assert.ok(body.includes(`fill="${['neon','blueprint','space','spooky','deepsea'].includes(theme)?'#f9d56b':'#9b582d'}"`));
      assert.ok(body.includes(`stroke="${['neon','blueprint','space','spooky','deepsea'].includes(theme)?'#ffe99b':'#714020'}"`));
      assert.doesNotMatch(body,/#257351/);
      const circle=body.match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/);
      assert.ok(circle); const [,cx,cy,r]=circle.map(Number);
      assert.ok(cx-r>=grid.x+i*w && cx+r<=grid.x+(i+1)*w);
      assert.ok(cy-r>=grid.y && cy+r<=grid.y+h);
      assert.equal(r,size===5?22:27);
      assert.match(body,/<circle [^>]*stroke-width="6"/);
      assert.ok(cx-r-3>=grid.x+i*w && cx+r+3<=grid.x+(i+1)*w);
      assert.ok(cy-r-3>=grid.y && cy+r+3<=grid.y+h);
    }
    assert.match(groups[0][2],/data-winning-cell="0"/);
    assert.match(groups[0][3],/data-winning-accent="true"/);
    assert.doesNotMatch(groups[1][2]+groups[1][3],/data-winning/);
    assert.deepEqual(input,snapshot);
    for(const token of ['🐈','&amp;','&lt;friends&gt;']) assert.ok(svg.includes(token));
    assert.doesNotMatch(svg,/<(?:script|animate|set|foreignObject)\b|\bon\w+=|(?:href|src)="(?:https?:)?\/\//i);
    const empty=markedCardSVG({draft,marks:[]},{prefix:'empty'});
    assert.equal(empty,namespaceSVG(cardSVG(draft),'empty'));
  });
}
test('winning cells receive a static warm accent only when supplied',()=>{
  const draft={size:3,theme:'ink',free:false,cells:Array(9).fill('prediction')};
  const svg=markedCardSVG({draft,marks:[true,true],winningLines:[[0]]});
  assert.match(svg,/<g data-room-mark="0" data-winning-cell="0">[^]*?data-winning-accent="true"/);
  assert.doesNotMatch(svg,/<g data-room-mark="1"[^>]*>[^]*?data-winning-accent="true"/);
});
test('free center automatic, blanks never marked, caller marks unmodified',()=>{
  const draft={size:3,theme:'ink',free:true,cells:Array(9).fill('')}, marks=Array(9).fill(true);
  assert.deepEqual(markGeometry(draft,marks).map(b=>b.index),[4]); assert.ok(marks.every(Boolean));
  const svg=markedCardSVG({draft,marks,winningLines:[]});
  assert.deepEqual([...svg.matchAll(/data-room-mark="(\d+)"/g)].map(m=>m[1]),['4']);
});
test('namespacing never rewrites user labels that resemble references',()=>{
  const svg='<svg><defs><path id="glyph"/></defs><use href="#glyph"/><text>id="glyph" url(#glyph)</text></svg>';
  assert.equal(namespaceSVG(svg,'safe'),'<svg><defs><path id="safe-glyph"/></defs><use href="#safe-glyph"/><text>id="glyph" url(#glyph)</text></svg>');
  assert.throws(()=>namespaceSVG(svg,'<unsafe>'),/prefix/i);
  const labeled='<svg><defs><filter id="glow"/></defs><g aria-label="Look at url(#glow)" data-id="keep" filter="url(#glow)"><text>url(#glow)</text></g></svg>';
  assert.equal(namespaceSVG(labeled,'safe'),'<svg><defs><filter id="safe-glow"/></defs><g aria-label="Look at url(#glow)" data-id="keep" filter="url(#safe-glow)"><text>url(#glow)</text></g></svg>');
});
test('independent artwork uses distinct ids for each presentation',()=>{
  const draft={size:3,theme:'neon',free:false,cells:Array(9).fill('url(#neon-glow) 🐈')};
  const outputs=['preview','gallery','full','print','export'].map(prefix=>markedCardSVG({draft,marks:[true]},{prefix}));
  const allIds=outputs.flatMap(svg=>[...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  assert.equal(new Set(allIds).size,allIds.length);
  for(const svg of outputs) assert.ok(svg.includes('url(#neon-glow) 🐈'));
});
test('concealed cards cover filled squares with stable, text-free covers and leave blanks bare',()=>{
  const occupied=[true,false,true,true,false,true,true,true,false],draft={size:3,theme:'ink',free:false,title:'',cells:Array(9).fill('')};
  const card={redacted:true,occupied,draft,marks:[]};
  const a=markedCardSVG(card,{prefix:'a',seed:'p1'}),b=markedCardSVG(card,{prefix:'a',seed:'p1'});
  assert.equal(a,b);
  assert.equal((a.match(/data-cover="/g)||[]).length,occupied.filter(Boolean).length);
  assert.doesNotMatch(a,/>Empty<|>Hidden<|•/);
  assert.notEqual(a,markedCardSVG(card,{prefix:'a',seed:'p2'}));
  assert.doesNotMatch(a,/<(?:script|foreignObject)\b|\bon\w+=/i);
});
