// Approved poster compositions. Everything remains vector and synchronous.
import { getThemeFont, type ThemeGlyph } from './theme-fonts.ts';
import { EXTRA_ART, EXTRA_PALETTES } from './theme-art-extra.ts';
import { n, rect, line, circle, star, type Box, type DrawOptions, type Typography } from './theme-art-shapes.ts';
import type { Draft } from './draft-model.ts';
import type { Palette } from './core.ts';

export const ART_PALETTES: Readonly<Record<string, Palette>> = Object.freeze({
  neon: { paper:'#101022', text:'#f2efff', accent:'#c7ff64', muted:'#aaa6ca' },
  manga: { paper:'#fff9e9', text:'#201f24', accent:'#ef4b3b', muted:'#6f625b' },
  afterhours: { paper:'#2c183d', text:'#492c42', accent:'#fff1dd', muted:'#f0ba99' },
  blueprint: { paper:'#2449d8', text:'#f8f9ff', accent:'#e5ff72', muted:'#bac9ff' },
  ...EXTRA_PALETTES,
});
export function artLayout() {
  return { title:{x:80,y:104,width:1070,height:255}, grid:{x:90,y:430,width:1420,height:1420} };
}
const clean = (value: unknown): string => String(value).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'');
const xml = (value: unknown): string => clean(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'} as Record<string, string>)[ch]);
const normalized = (value: unknown): string => clean(value).replace(/\s+/gu,' ').trim();
// Outline glyphs are reused inside this SVG only. No embedded font, data URI,
// parent-document font, external href, or asynchronous print work is required.
function typography(): Typography {
  const defs = new Map<string, string>();
  let titleBounds: {right: number; bottom: number}[] = [];
  function metrics(value: string, face: string, size: number, tracking=0) {
    const f=getThemeFont(face), scale=size/f.unitsPerEm;
    let cursor=0, minX=0,maxX=0,minY=0,maxY=0,previous: ThemeGlyph | null=null;
    let fallback=false;
    for (const ch of value) {
      const g=f.glyph(ch);
      if (!g) { fallback=true; break; }
      cursor += f.kerning(previous,g)*scale;
      const b=g.bounds;
      minX=Math.min(minX,cursor+b.x1*scale);
      maxX=Math.max(maxX,cursor+b.x2*scale);
      minY=Math.min(minY,b.y1*scale);
      maxY=Math.max(maxY,b.y2*scale);
      cursor += g.advance*scale+tracking;
      previous=g;
    }
    if (fallback) {
      // Keep entire Unicode runs together (including shaping/ZWJ sequences).
      // textLength makes the conservative fallback width deterministic.
      const width=Array.from(value).reduce((s,ch)=>s+(/\s/u.test(ch)?.34:/[^\u0000-\u024f]/u.test(ch)?1:.72),0)*size+Math.max(0,Array.from(value).length-1)*tracking;
      return {width,minX:0,maxY:size*.85,minY:-size*.2,height:size*1.05,fallback:true};
    }
    maxX=Math.max(maxX,cursor-(value?tracking:0));
    return {width:maxX-minX,minX,maxY,minY,height:maxY-minY,fallback:false};
  }
  function draw(value: string, x: number, top: number, size: number, face: string, color: string, {anchor='left',tracking=0}: DrawOptions={}): string {
    const m=metrics(value,face,size,tracking), f=getThemeFont(face), scale=size/f.unitsPerEm;
    let left=x-(anchor==='center'?m.width/2:anchor==='right'?m.width:0);
    const baseline=top+m.maxY;
    if (m.fallback) {
      const family=face.startsWith('serif')?'serif':face==='mono'?'monospace':'sans-serif';
      return `<text data-font-fallback="true" x="${n(left)}" y="${n(baseline)}" font-size="${size}" font-family="${family}" fill="${color}" textLength="${n(Math.max(.001,m.width))}" lengthAdjust="spacingAndGlyphs">${xml(value)}</text>`;
    }
    let cursor=left-m.minX, previous: ThemeGlyph | null=null;
    const output: string[]=[];
    for (const ch of value) {
      // metrics() found a glyph for every character, or we took the fallback above.
      const g=f.glyph(ch) as ThemeGlyph;
      cursor+=f.kerning(previous,g)*scale;
      const id=`glyph-${face}-${g.index}`;
      if (g.commands.length) {
        if (!defs.has(id)) {
          const d=g.commands.map(c=>{
            if (c.type==='Z') return 'Z';
            if (c.type==='M'||c.type==='L') return `${c.type}${n(c.x)} ${n(c.y)}`;
            if (c.type==='Q') return `Q${n(c.x1)} ${n(c.y1)} ${n(c.x)} ${n(c.y)}`;
            if (c.type==='C') return `C${n(c.x1)} ${n(c.y1)} ${n(c.x2)} ${n(c.y2)} ${n(c.x)} ${n(c.y)}`;
            throw new Error('Unsupported outline command.');
          }).join('');
          defs.set(id,`<path id="${id}" data-glyph="${face}-${g.index}" d="${d}"/>`);
        }
        output.push(`<use href="#${id}" transform="translate(${n(cursor)} ${n(baseline)}) scale(${scale.toFixed(8)} ${(-scale).toFixed(8)})"/>`);
      }
      cursor+=g.advance*scale+tracking;
      previous=g;
    }
    return `<g fill="${color}" aria-hidden="true">${output.join('')}</g>`;
  }
  function wrap(value: string, face: string, size: number, width: number, breakWords=true): string[] {
    const lines: string[]=[]; let current='';
    for (const word of normalized(value).split(' ').filter(Boolean)) {
      const trial=current?current+' '+word:word;
      if (metrics(trial,face,size).width<=width) { current=trial; continue; }
      if (current) {lines.push(current); current='';}
      if (!breakWords) { current=word; continue; }
      for (const ch of word) {
        if (current && metrics(current+ch,face,size).width>width) {lines.push(current); current='';}
        current+=ch;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
  function block(value: string, box: Box, face: string, color: string, start=46): string {
    const text=normalized(value);
    if (!text) return '';
    // Fit the longest intact token first. There is deliberately no font-size
    // floor: even a 200-code-point token must stay together inside its square.
    const longest=Math.max(...text.split(' ').map(word=>metrics(word,face,1).width));
    let size=Math.min(start,box.width/longest), lines: string[], height: number, widths: number[], leading: number;
    while (true) {
      lines=wrap(text,face,size,box.width,false);
      const measured=lines.map(s=>metrics(s,face,size));
      widths=measured.map(m=>m.width);
      leading=Math.max(size*1.22,...measured.map(m=>m.height));
      height=lines.length*leading;
      if (height<=box.height && Math.max(...widths)<=box.width) break;
      size-=Math.min(.5,size*.1);
    }
    const top=box.y+(box.height-height)/2;
    return `<g aria-label="${xml(value)}" data-fit-width="${n(Math.max(...widths))}" data-fit-height="${n(height)}" data-box-width="${n(box.width)}" data-box-height="${n(box.height)}">${lines.map((s,i)=>{
      const m=metrics(s,face,size);
      return draw(s,box.x+box.width/2,top+i*leading+(leading-m.height)/2,size,face,color,{anchor:'center'});
    }).join('')}</g>`;
  }
  function title(value: string, theme: string): string {
    const box=artLayout().title;
    const X=EXTRA_ART[theme]?.title;
    const firstFace=X?X.face:theme==='afterhours'?'serif':theme==='blueprint'?'display':'arcade';
    const lastFace=theme==='manga'||theme==='afterhours'?'serifbold':firstFace;
    const base=X?X.base:theme==='manga'?125:theme==='afterhours'?122:theme==='blueprint'?126:129;
    const end=X?X.end:theme==='manga'?157:theme==='afterhours'?140:theme==='blueprint'?158:155;
    const safeTitle=normalized(value)||'Bingo';
    const display=theme==='afterhours'?safeTitle:safeTitle.toUpperCase();
    const words=display.split(' ');
    let factor=1,lines: string[],heights: number[],widths: number[],sizes: number[],faces: string[];
    do {
      lines=words.length===2?words:wrap(display,firstFace,base*factor,box.width);
      faces=lines.map((_,i)=>i===lines.length-1?lastFace:firstFace);
      sizes=lines.map((_,i)=>(i===lines.length-1?end:base)*factor);
      if (theme==='afterhours' && lines.length>1) lines[lines.length-1]=lines[lines.length-1].toUpperCase();
      heights=lines.map((s,i)=>metrics(s,faces[i],sizes[i]).height);
      widths=lines.map((s,i)=>metrics(s,faces[i],sizes[i]).width);
      if (Math.max(...widths)<=box.width && heights.reduce((a,b)=>a+b,0)+(lines.length-1)*27*factor<=box.height) break;
      factor-=.02;
    } while(factor>.05);
    const height=heights.reduce((a,b)=>a+b,0)+(lines.length-1)*27*factor;
    let y=box.y+(theme==='afterhours'?Math.min(9,box.height-height):0);
    let out='';
    titleBounds=[];
    for(let i=0;i<lines.length;i++) {
      titleBounds.push({right:box.x+widths[i],bottom:y+heights[i]});
      const color=X?(i===lines.length-1?X.last:X.color):theme==='manga'&&i===lines.length-1?'#ef4b3b':theme==='manga'?'#201f24':theme==='afterhours'?'#fff0d8':theme==='blueprint'?'#f8f9ff':'#f4f1ff';
      if(X?.shadow) out+=draw(lines[i],box.x+X.shadow.dx,y+X.shadow.dy,sizes[i],faces[i],X.shadow.color);
      if(theme==='neon'&&i===lines.length-1) out+=draw(lines[i],box.x+6,y+6,sizes[i],faces[i],'#ff70cf');
      out+=draw(lines[i],box.x,y,sizes[i],faces[i],color);
      y+=heights[i]+27*factor;
    }
    return `<g data-title="true" aria-label="${xml(value)}" data-fit-width="${n(Math.max(...widths))}" data-fit-height="${n(height)}" data-box-width="1070" data-box-height="255">${out}</g>`;
  }
  return {draw,block,title,defs:()=>[...defs.values()].join(''),
    titleBottomAt:(x: number)=>Math.max(0,...titleBounds.filter(b=>b.right>x).map(b=>b.bottom))};
}

function backdrop(theme: string, t: Typography): string {
  const a: string[]=[];
  if(theme==='neon') {
    a.push('<defs><pattern id="neon-lines" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M0 0L100 100 M-1 99L1 101 M99 -1L101 1" stroke="#5c48a4" stroke-opacity=".095" stroke-width="2"/></pattern><filter id="neon-glow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="21"/></filter></defs>',rect(0,0,1600,1900,'#101022'),rect(0,0,1600,1900,'url(#neon-lines)'),rect(58,398,1484,1474,'none','rx="18" stroke="#7763ff" stroke-width="16" opacity=".6" filter="url(#neon-glow)"'));
    a.push('<polygon points="90,52 108,34 126,52 108,70" fill="#c7ff64"/>',t.draw('THE PREDICTION EDITION',145,39,21,'mono','#c7ff64',{tracking:4}),t.draw('PLAYER 01',1167,41,18,'mono','#9e9cc7',{tracking:3}));
    a.push(rect(1343,124,54,156,'#292542','rx="7" stroke="#a69aff" stroke-width="2"'),rect(1292,175,156,54,'#292542','rx="7" stroke="#a69aff" stroke-width="2"'),star(1466,307,35,'#c7ff64'),star(1260,116,17,'#ff70cf'));
    const subtitleY=Math.max(338,t.titleBottomAt(650)+12);
    a.push(`<g data-subtitle-y="${n(subtitleY)}">${t.draw('INSERT YOUR PREDICTIONS',650,subtitleY,20,'mono','#aaa6ca',{tracking:3})}</g>`,rect(74,414,1452,1452,'#6752b4','rx="14" stroke="#a291ed" stroke-width="2"'));
  } else if(theme==='manga') {
    a.push('<defs><pattern id="manga-halftone" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.5" fill="#201f24" fill-opacity=".137"/></pattern></defs>',rect(0,0,1600,1900,'#fff9e9'),rect(0,0,60,420,'url(#manga-halftone)'),rect(1120,0,480,420,'url(#manga-halftone)'));
    a.push('<polygon points="72,42 668,42 648,83 54,83" fill="#201f24"/>',t.draw('THE PREDICTION ISSUE',87,50,21,'bold','#fff9e9',{tracking:3}),line(94,397,1130,397,'#201f24',5));
    a.push(star(1357,235,145,'#ef4b3b',18,125/145,'stroke="#201f24" stroke-width="5"'),t.draw('YOUR',1357,182,38,'display','#fff9e9',{anchor:'center'}),t.draw('CALL!',1357,229,44,'arcade','#fff9e9',{anchor:'center'}));
  } else if(theme==='afterhours') {
    a.push('<defs><linearGradient id="afterhours-sunset" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c183d"/><stop offset=".410526" stop-color="#7b3146"/><stop offset="1" stop-color="#d56841"/></linearGradient></defs>',rect(0,0,1600,1900,'url(#afterhours-sunset)'),circle(1332.5,274.5,182.5,'#ffae67','fill-opacity=".267"'));
    for(let y=120;y<440;y+=12) a.push(rect(1125,y,415,5,'#451d3e','fill-opacity=".47"'));
    a.push('<path d="M1133.04 235.27A200 200 0 0 1 1526.96 235.27" fill="none" stroke="#efae84" stroke-width="2"/>',t.draw('A NIGHT OF WILD PREDICTIONS',94,44,20,'mono','#f0ba99',{tracking:4}),line(95,398,1504,398,'#ffe5c7',2,'opacity=".392"'));
  } else if(EXTRA_ART[theme]) {
    a.push(EXTRA_ART[theme].backdrop(t));
  } else {
    a.push('<defs><pattern id="blueprint-paper" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M20 0V40 M0 20H40" stroke="#dbeaff" stroke-opacity=".039"/></pattern></defs>',rect(0,0,1600,1900,'#2449d8'),rect(0,0,1600,1900,'url(#blueprint-paper)'),rect(90,40,30,28,'#e5ff72'),t.draw('YOUR PREDICTIONS, ON RECORD.',144,44,20,'mono','#f8f9ff',{tracking:3}));
    const subtitleY=Math.max(352,t.titleBottomAt(730)+12);
    a.push('<g transform="rotate(-12 1365 254)">',circle(1365,254,151,'#e5ff72'),t.draw('I',1365,162,36,'display','#15318e',{anchor:'center'}),t.draw('CALLED',1365,205,45,'display','#15318e',{anchor:'center'}),t.draw('IT.',1365,257,62,'display','#15318e',{anchor:'center'}),'</g>',`<g data-subtitle-y="${n(subtitleY)}">${t.draw('PREDICT / WATCH / REPEAT',730,subtitleY,18,'mono','#d3dcff',{tracking:3})}</g>`);
  }
  return a.join('');
}

export function themedCardSVG(state: Draft, {marked=false}: {marked?: boolean}={}): string {
  const t=typography(), theme=state.theme;
  const title=t.title(state.title||'Bingo',theme);
  const a=[backdrop(theme,t),title];
  const unit=1420/state.size, center=state.free&&state.size%2?Math.floor(state.cells.length/2):-1;
  for(let i=0;i<state.cells.length;i++) {
    const row=Math.floor(i/state.size),col=i%state.size;
    const gap=EXTRA_ART[theme]?.gap ?? (theme==='neon'?3:theme==='manga'?4:theme==='afterhours'?7:0);
    const x=90+col*unit+gap,y=430+row*unit+gap,w=unit-2*gap,free=i===center;
    const label=free?'FREE':state.cells[i];
    a.push(`<g data-cell="${i}">`);
    if(theme==='neon') {
      a.push(rect(x,y,w,w,free?'#302443':(row+col)%2?'#1e1b35':'#17172d'),t.draw(String(i+1).padStart(2,'0'),x+17,y+16,17,'mono','#8d85a8'),`<path d="M${n(x+w-36)} ${n(y+17)}h19v19" stroke="#7d6cae" stroke-width="2" fill="none"/>`);
    } else if(theme==='manga') {
      a.push(rect(x+4,y+5,w,w,'#201f24'),rect(x,y,w,w,free?'#ffe5bd':'#fffdf5','stroke="#201f24" stroke-width="4"'));
      if(col===0||col===state.size-1) for(let yy=9;yy<51;yy+=9) for(let xx=w-57;xx<w-8;xx+=9) if(xx-w+57>yy-9) a.push(circle(x+xx+1,y+yy+1,1,'#ef4b3b','opacity=".314"'));
      a.push(`<polygon points="${n(x+3)},${n(y+3)} ${n(x+52)},${n(y+3)} ${n(x+45)},${n(y+36)} ${n(x+3)},${n(y+36)}" fill="#201f24"/>`,t.draw(String(i+1).padStart(2,'0'),x+12,y+9,17,'mono','#fff9e9'));
    } else if(theme==='afterhours') {
      a.push(rect(x+3,y+7,w,w,'#210e2b','rx="14" fill-opacity=".392"'),rect(x,y,w,w,free?'#ffe2b4':'#fff1dd','rx="14"'),circle(x+33,y+33,17,'none','stroke="#d9a28b" stroke-width="2"'),t.draw(String(i+1),x+33,y+24,14,'bold','#8e5860',{anchor:'center'}));
    } else if(EXTRA_ART[theme]) {
      a.push(EXTRA_ART[theme].cell(t,{x,y,w,i,row,col,free}));
    } else {
      a.push(rect(x,y,w,w,free?'#1e3fbb':'#2449d8','stroke="#ccd8ff" stroke-width="2"'),t.draw(`${row+1}.${col+1}`,x+17,y+17,17,'mono','#bac9ff'));
    }
    const color=ART_PALETTES[theme].text;
    if(free&&marked) a.push(circle(x+w/2,y+w/2,w*.36,'none',`stroke="${color}" stroke-width="3" opacity=".2"`));
    // Real font metrics, not a character-count approximation. Top index labels
    // stay clear even when 200-character content requires many short lines.
    a.push('<g data-cell-label="">',t.block(label,{x:x+22,y:y+45,width:w-44,height:w-82},free?'display':theme==='manga'||theme==='blueprint'||EXTRA_ART[theme]?.labelBold?'bold':'sans',color,theme==='manga'?47:46),'</g></g>');
  }
  if(theme==='neon') {
    a.push(line(89,413,382,413,'#c7ff64',5),line(1222,1867,1526,1867,'#ff70cf',5));
    for(let i=0;i<7;i++) a.push(rect(93+i*25,1877,14,7,i<4?'#c7ff64':'#39304f'));
    a.push(t.draw('GOOD LUCK, PLAYER.',1106,1873,15,'mono','#9d96b8',{tracking:2}));
  } else if(theme==='manga') {
    a.push(star(113,1880,12,'#ef4b3b'),t.draw('VERY SPECIFIC. PROBABLY WRONG.',143,1871,16,'bold','#201f24',{tracking:2}),t.draw('VOL. 01',1505,1872,16,'mono','#201f24',{anchor:'right'}));
  } else if(theme==='afterhours') {
    a.push(t.draw('SIDE A / THE PREDICTION EDITION',95,1873,16,'mono','#ffe0bd',{tracking:3}),star(1485,1882,10,'#ffe0bd'));
  } else if(EXTRA_ART[theme]) {
    a.push(EXTRA_ART[theme].footer(t));
  } else {
    for(const [x,y,sx,sy] of [[90,430,-1,-1],[1510,430,1,-1],[90,1850,-1,1],[1510,1850,1,1]]) a.push(line(x+sx*10,y,x+sx*26,y,'#e5ff72',3),line(x,y+sy*10,x,y+sy*26,'#e5ff72',3));
    [3,2,6,2,3,6,2,4,2,6,3,2,5,2,3,4,2].forEach((w,i)=>a.push(rect(95+i*12,1871,w,18,'#f8f9ff')));
    a.push(t.draw('MAKE YOUR CALL.',1025,1871,17,'mono','#e5ff72',{tracking:3}));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1900" viewBox="0 0 1600 1900" role="img" data-theme="${theme}"><title>${xml(state.title||'Bingo')}</title><defs>${t.defs()}</defs>${a.join('')}</svg>`;
}
