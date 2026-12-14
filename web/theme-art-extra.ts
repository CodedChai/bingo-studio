// Four playful poster themes. Same card geometry as the other poster themes:
// every function here only decorates; text placement is done by theme-art.js.
import { n, rect, line, circle, star, seeded, type ArtTheme } from './theme-art-shapes.ts';

const PLUM = '#4a1450', INK_NAVY = '#1d1d3b';

export const EXTRA_PALETTES = Object.freeze({
  bubblegum: { paper:'#ff5fa2', text:PLUM, accent:'#ffe14d', muted:'#ffd3e8' },
  space: { paper:'#0b1033', text:'#f1f5ff', accent:'#7ef0ff', muted:'#8fa6ff' },
  diner: { paper:'#2bb3a3', text:'#3a1d1d', accent:'#ffd23f', muted:'#fff6e0' },
  pixel: { paper:'#4fb3ff', text:INK_NAVY, accent:'#ffd23f', muted:INK_NAVY },
  beach: { paper:'#ffe3a3', text:'#0b4f5c', accent:'#ff6b4a', muted:'#0b4f5c' },
  spooky: { paper:'#1d1030', text:'#fff1dc', accent:'#ff8a1f', muted:'#b99be0' },
  western: { paper:'#e8c98a', text:'#3b1f0e', accent:'#a3281a', muted:'#6b4423' },
  sweater: { paper:'#c8323c', text:'#5a1620', accent:'#ffd166', muted:'#ffd9d9' },
  torii: { paper:'#2b2a6b', text:'#2b1a2e', accent:'#d6342c', muted:'#ffd9a0' },
  deepsea: { paper:'#073a63', text:'#eaffff', accent:'#ffd166', muted:'#7fe3ff' },
  crayon: { paper:'#fffaf0', text:'#2b2b3a', accent:'#e8483a', muted:'#2faa5b' },
  casino: { paper:'#14633d', text:'#1a1a1a', accent:'#f4d27a', muted:'#f4d27a' },
});

const notch = (x: number, y: number, w: number, k: number) => `<polygon points="${[[k,0],[w-k,0],[w-k,k],[w,k],[w,w-k],[w-k,w-k],[w-k,w],[k,w],[k,w-k],[0,w-k],[0,k],[k,k]].map(([a,b])=>n(x+a)+','+n(y+b)).join(' ')}"`;
function pixels(map: string[], x: number, y: number, s: number, colors: Record<string, string>) {
  const out: string[]=[];
  map.forEach((row,r)=>[...row].forEach((ch,c)=>{ if(colors[ch]) out.push(rect(x+c*s,y+r*s,s,s,colors[ch])); }));
  return out.join('');
}
function squiggle(x1: number, x2: number, y: number, color: string, width=7, wave=9, step=36) {
  let d=`M${x1} ${y}`, up=true;
  for(let x=x1;x<x2;x+=step) { d+=`q${step/4} ${up?-wave:wave} ${step/2} 0`; up=!up; }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
}

const bubblegum: ArtTheme = {
  title:{ face:'arcade', base:129, end:155, color:'#ffffff', last:'#ffe14d', shadow:{dx:8,dy:8,color:PLUM} },
  gap:8,
  labelBold:true,
  backdrop(t) {
    const a=[`<defs><pattern id="bubblegum-dots" width="160" height="160" patternUnits="userSpaceOnUse"><circle cx="40" cy="40" r="17" fill="#fff" fill-opacity=".16"/><circle cx="120" cy="120" r="17" fill="#fff" fill-opacity=".16"/><circle cx="120" cy="40" r="6" fill="#fff" fill-opacity=".14"/><circle cx="40" cy="120" r="6" fill="#fff" fill-opacity=".14"/></pattern></defs>`,
      rect(0,0,1600,1900,'#ff5fa2'), rect(0,0,1600,1900,'url(#bubblegum-dots)')];
    const rnd=seeded(7), colors=['#ffe14d','#3ee6c1','#ffffff','#7a5cff'];
    // Confetti in the margins only, clear of the title, grid and sticker.
    const spots=[[1190,40],[1260,92],[1500,60],[1555,150],[1190,360],[1250,395],[1540,380],[56,1872],[200,1880],[700,1876],[1000,1880],[1400,1874],[1560,1862],[44,418],[1565,420],[1210,60]];
    spots.forEach(([x,y],i)=>{ const c=colors[i%4], r=8+rnd()*8, rot=Math.round(rnd()*180);
      a.push(i%3===0?circle(x,y,r*.9,c,`stroke="${PLUM}" stroke-width="3"`):i%3===1?rect(x-r,y-r/2,r*2.2,r,c,`rx="${n(r/2)}" transform="rotate(${rot} ${n(x)} ${n(y)})" stroke="${PLUM}" stroke-width="3"`):star(x,y,r*1.4,c,4,.3,`stroke="${PLUM}" stroke-width="3"`)); });
    a.push(rect(80,40,560,46,'#ffffff',`rx="23" stroke="${PLUM}" stroke-width="5"`),t.draw('POP QUIZ  /  CALL YOUR SHOTS',111,53,20,'bold',PLUM,{tracking:3}));
    a.push(squiggle(94,1100,398,'#ffffff'));
    a.push('<g transform="rotate(-9 1355 238)">',star(1368,252,168,PLUM,14,.8),star(1355,238,168,'#ffe14d',14,.8,`stroke="${PLUM}" stroke-width="6" stroke-linejoin="round"`),
      t.draw('BIG',1355,150,40,'bold',PLUM,{anchor:'center',tracking:6}),t.draw('POP!',1355,190,78,'arcade',PLUM,{anchor:'center'}),'</g>');
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    const fill=free?'#ffe14d':(row+col)%2?'#fff0f7':'#ffffff', bubble=['#3ee6c1','#ffe14d','#a7a0ff'][i%3];
    return [rect(x+5,y+7,w,w,PLUM,'rx="28"'),rect(x,y,w,w,fill,`rx="28" stroke="${PLUM}" stroke-width="5"`),
      circle(x+34,y+34,18,bubble,`stroke="${PLUM}" stroke-width="3"`),t.draw(String(i+1),x+34,y+28,14,'bold',PLUM,{anchor:'center'})].join('');
  },
  footer(t) {
    return [t.draw('BLOW A BIG ONE. POP IT LOUD.',94,1869,16,'bold','#ffffff',{tracking:3}),star(1490,1878,14,'#ffe14d',4,.3,`stroke="${PLUM}" stroke-width="3"`),star(1448,1884,8,'#3ee6c1',4,.3)].join('');
  },
};

const space: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#ffffff', last:'#7ef0ff' },
  gap:7,
  labelBold:false,
  backdrop(t) {
    const a=['<defs><linearGradient id="space-nebula" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1033"/><stop offset=".55" stop-color="#1a1450"/><stop offset="1" stop-color="#2d1a6e"/></linearGradient><radialGradient id="space-glow-a"><stop offset="0" stop-color="#6d3fd1" stop-opacity=".55"/><stop offset="1" stop-color="#6d3fd1" stop-opacity="0"/></radialGradient><radialGradient id="space-glow-b"><stop offset="0" stop-color="#2fa8e0" stop-opacity=".45"/><stop offset="1" stop-color="#2fa8e0" stop-opacity="0"/></radialGradient><clipPath id="space-planet"><circle cx="1365" cy="238" r="104"/></clipPath></defs>',
      rect(0,0,1600,1900,'url(#space-nebula)'),circle(250,1250,700,'url(#space-glow-a)'),circle(1380,330,560,'url(#space-glow-b)')];
    const rnd=seeded(42);
    for(let i=0;i<130;i++) { const x=rnd()*1600,y=rnd()*1900,r=.8+rnd()*2.4; a.push(circle(x,y,r,'#fff',`opacity="${n(.35+rnd()*.6)}"`)); }
    for(const [x,y,r,c] of [[1120,70,15,'#ffd166'],[60,380,12,'#7ef0ff'],[1545,420,14,'#ff9ad5'],[740,40,11,'#fff'],[1500,1872,13,'#ffd166'],[70,1872,11,'#7ef0ff']] as const) a.push(star(x,y,r,c,4,.25));
    a.push('<g transform="rotate(-18 1365 238)"><ellipse cx="1365" cy="238" rx="196" ry="46" fill="none" stroke="#ffd9a0" stroke-width="13" stroke-opacity=".55"/></g>',
      circle(1365,238,104,'#ff9f5a'),
      `<g clip-path="url(#space-planet)">${([[170,26,'#ff8a4a'],[222,18,'#ffc18a'],[262,30,'#e8703a'],[318,12,'#ffb47a']] as const).map(([yy,h,c])=>rect(1250,yy,230,h,c,'opacity=".85"')).join('')}${circle(1318,190,34,'#fff','opacity=".14"')}</g>`,
      '<g transform="rotate(-18 1365 238)"><path d="M1169 238A196 46 0 0 0 1561 238" fill="none" stroke="#ffe3b3" stroke-width="13"/></g>',
      circle(1160,150,24,'#cfd8ff'),circle(1152,142,6,'#aab6f0'),circle(1170,160,4,'#aab6f0'),
      t.draw('MISSION CONTROL  /  PREDICTION LAUNCH',94,44,20,'mono','#7ef0ff',{tracking:4}),
      line(95,398,1100,398,'#7ef0ff',4,'stroke-opacity=".55" stroke-dasharray="2 14" stroke-linecap="round"'));
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    return [rect(x,y,w,w,free?'#3b2a9c':(row+col)%2?'#171d5c':'#12174f','rx="20" stroke="#5ad7ff" stroke-width="2" stroke-opacity=".6"'),
      t.draw(String(i+1).padStart(2,'0'),x+20,y+18,16,'mono','#7ea0ff'),star(x+w-30,y+28,10,'#ffd166',4,.28)].join('');
  },
  footer(t) {
    const a=[t.draw('T-MINUS BINGO  /  ALL SYSTEMS GO',94,1873,16,'mono','#7ef0ff',{tracking:3})];
    for(let k=0;k<9;k++) a.push(rect(1290+k*24,1873,14,14,k<4?'#ffd166':'#2b3380','rx="3"'));
    return a.join('');
  },
};

const diner: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#fff6e0', last:'#ffd23f', shadow:{dx:7,dy:7,color:'#7a0d1a'} },
  gap:7,
  labelBold:true,
  backdrop(t) {
    const a=['<defs><pattern id="diner-checker" width="120" height="120" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="#fff" fill-opacity=".07"/><rect x="60" y="60" width="60" height="60" fill="#fff" fill-opacity=".07"/></pattern></defs>',
      rect(0,0,1600,1900,'#2bb3a3'),rect(0,0,1600,1900,'url(#diner-checker)'),rect(0,0,1600,32,'#fff6e0')];
    for(let r=0;r<2;r++) for(let c=0;c<67;c++) if((r+c)%2===0) a.push(rect(c*24,r*16,24,16,'#d62839'));
    a.push(rect(0,1886,1600,14,'#fff6e0'));
    for(let c=0;c<115;c++) if(c%2===0) a.push(rect(c*14,1886,14,14,'#d62839'));
    a.push(rect(80,52,520,42,'#d62839','rx="21"'),t.draw("TODAY'S SPECIAL  /  PREDICTIONS",108,63,19,'bold','#fff6e0',{tracking:3}));
    // A spinning record as the hero sticker.
    a.push(circle(1362,252,152,'rgba(0,0,0,.25)'),circle(1355,240,150,'#1b1b1f'));
    for(const r of [132,114,98,82]) a.push(circle(1355,240,r,'none','stroke="#3a3a42" stroke-width="2"'));
    a.push(`<path d="M1355 240L1470 140A152 152 0 0 1 1500 200Z" fill="#fff" fill-opacity=".1"/>`,circle(1355,240,58,'#d62839','stroke="#fff6e0" stroke-width="4"'),
      t.draw('NO. 1',1355,206,32,'display','#fff6e0',{anchor:'center'}),t.draw('HIT SINGLE',1355,252,14,'bold','#fff6e0',{anchor:'center',tracking:2}),circle(1355,240,7,'#2bb3a3'));
    a.push(line(95,398,1100,398,'#fff6e0',6,'stroke-linecap="round"'),circle(95,398,9,'#d62839'),circle(1100,398,9,'#d62839'));
    return a.join('');
  },
  cell(t,{x,y,w,i,free}) {
    return [rect(x+4,y+6,w,w,'#116b61','rx="12"'),rect(x,y,w,w,free?'#ffd23f':'#fff6e0','rx="12" stroke="#d62839" stroke-width="4"'),
      rect(x+9,y+9,w-18,w-18,'none','rx="6" stroke="#d62839" stroke-opacity=".3" stroke-width="2" stroke-dasharray="7 7"'),
      rect(x+16,y+14,60,27,'#d62839','rx="13.5"'),t.draw(String(i+1),x+46,y+22,15,'bold','#fff6e0',{anchor:'center'})].join('');
  },
  footer(t) {
    return [t.draw('SERVED FRESH. NO REFUNDS ON WRONG GUESSES.',94,1861,16,'bold','#fff6e0',{tracking:2}),star(1486,1868,13,'#ffd23f',5,.45),star(1444,1868,9,'#fff6e0',5,.45)].join('');
  },
};

const HEART=['0110110','1111111','1111111','0111110','0011100','0001000'];
const COIN=['00111100','01111110','11122111','11122111','11122111','11122111','01111110','00111100'];
const cloud=(x: number, y: number, s: number)=>[[1,0,4,1],[0,1,6,1],[0,2,6,1]].map(([cx,cy,cw,ch])=>rect(x+cx*s,y+cy*s,cw*s,ch*s,'#fff')).join('');
const pixel: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#ffffff', last:'#ffd23f', shadow:{dx:8,dy:8,color:INK_NAVY} },
  gap:9,
  labelBold:true,
  backdrop(t) {
    const a=['<defs><linearGradient id="pixel-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a9cf5"/><stop offset="1" stop-color="#a5e4ff"/></linearGradient></defs>',rect(0,0,1600,1900,'url(#pixel-sky)')];
    a.push(cloud(1090,330,18),cloud(1450,96,14),cloud(1160,60,12),cloud(30,1880-70,0));
    for(let k=0;k<3;k++) a.push(pixels(HEART,90+k*58,44,6,{1:'#ff3d5a'}),rect(96+k*58,50,6,6,'#fff'));
    a.push(t.draw('QUEST: PREDICT IT ALL',300,52,20,'bold',INK_NAVY,{tracking:3}));
    const x0=1380-104,y0=128;
    a.push(pixels(COIN,x0-8,y0-8,26,{1:INK_NAVY,2:INK_NAVY}).replace(/<rect /g,'<rect stroke="'+INK_NAVY+'" stroke-width="16" stroke-linejoin="miter" '),
      pixels(COIN,x0,y0,26,{1:'#ffd23f',2:'#e08a00'}),rect(x0+26,y0+26,26,26,'#fff','opacity=".85"'),
      t.draw('x25',1380,356,28,'display',INK_NAVY,{anchor:'center',tracking:2}));
    a.push(line(94,398,1100,398,INK_NAVY,8,'stroke-dasharray="16 8"'));
    // Grass and bricks along the bottom edge.
    a.push(rect(0,1876,1600,24,'#4cc35a'),rect(0,1876,1600,6,'#2f9a40'));
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    return [`${notch(x+8,y+8,w,12)} fill="${INK_NAVY}" fill-opacity=".3"/>`,`${notch(x,y,w,12)} fill="${INK_NAVY}"/>`,
      `${notch(x+6,y+6,w-12,8)} fill="${free?'#ffd23f':(row+col)%2?'#fff1c1':'#fff8dc'}"/>`,
      rect(x+18,y+16,50,26,INK_NAVY),t.draw(String(i+1).padStart(2,'0'),x+43,y+21,16,'mono','#fff8dc',{anchor:'center'}),
      rect(w+x-58,y+18,10,10,'#ff3d5a'),rect(w+x-44,y+18,10,10,'#ffd23f'),rect(w+x-30,y+18,10,10,'#4cc35a')].join('');
  },
  footer(t) {
    const a=[t.draw('PRESS START TO PREDICT',1506,1849+9,16,'bold',INK_NAVY,{anchor:'right',tracking:3})];
    a.push(t.draw('PROGRESS',94,1858,16,'bold',INK_NAVY,{tracking:3}));
    for(let k=0;k<10;k++) a.push(rect(230+k*30,1856,24,16,k<3?'#ffd23f':'#ffffff',`stroke="${INK_NAVY}" stroke-width="3"`));
    return a.join('');
  },
};


const bat=(x: number, y: number, s: number, c='#0d0618')=>`<path transform="translate(${x} ${y}) scale(${s})" fill="${c}" d="M0 0Q-20-22-50-14Q-38-4-34 10Q-24 0-14 6Q-8-2 0 6Q8-2 14 6Q24 0 34 10Q38-4 50-14Q20-22 0 0Z"/>`;
const ghost=(x: number, y: number, s: number)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-30 32V-4A30 30 0 0 1 30-4V32L20 23L10 32L0 23L-10 32L-20 23Z" fill="#f4f0ff" stroke="#0d0618" stroke-width="4"/><circle cx="-10" cy="-6" r="4.5" fill="#0d0618"/><circle cx="10" cy="-6" r="4.5" fill="#0d0618"/><ellipse cx="0" cy="8" rx="5" ry="6" fill="#0d0618"/></g>`;
const gull=(x: number, y: number, s: number)=>`<path d="M${x-22*s} ${y}Q${x-11*s} ${y-16*s} ${x} ${y}Q${x+11*s} ${y-16*s} ${x+22*s} ${y}" fill="none" stroke="#0b4f5c" stroke-width="${4*s}" stroke-linecap="round"/>`;

const beach: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#ffffff', last:'#ff6b4a', shadow:{dx:7,dy:7,color:'#0e7c8f'} },
  gap:8, labelBold:true,
  backdrop(t) {
    const a=['<defs><linearGradient id="beach-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4cc9ea"/><stop offset=".2" stop-color="#9eeaf5"/><stop offset=".215" stop-color="#ffe3a3"/><stop offset="1" stop-color="#ffd98a"/></linearGradient></defs>',rect(0,0,1600,1900,'url(#beach-sky)')];
    const rnd=seeded(11);
    for(let i=0;i<60;i++) a.push(circle(rnd()*1600,440+rnd()*1440,2+rnd()*3,'#e0b668','opacity=".5"'));
    a.push(star(1360,236,190,'#ffe680',16,.82,'opacity=".7"'),circle(1360,236,112,'#ffd23f','stroke="#ff9f1c" stroke-width="6"'),
      gull(1130,90,1.1),gull(1210,140,.8),gull(1500,70,.9),gull(1060,300,.7));
    a.push(rect(80,40,500,44,'#ffffff','rx="22"'),t.draw('BEACH DAY  /  SPF PREDICTION',108,52,20,'bold','#0b4f5c',{tracking:3}));
    a.push(squiggle(0,1600,404,'#ffffff',12,10,60),squiggle(0,1600,416,'#2ab7d0',8,10,60));
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    return [rect(x+4,y+6,w,w,'#d9a74f','rx="10" opacity=".6"'),rect(x,y,w,w,free?'#ffe680':(row+col)%2?'#fff7e0':'#ffffff','rx="10"'),
      rect(x+8,y+w-20,w-16,6,'#ff6b4a','rx="3"'),rect(x+8,y+w-11,w-16,4,'#2ab7d0','rx="2"'),
      circle(x+33,y+33,17,'#ffd23f','stroke="#ff6b4a" stroke-width="3"'),t.draw(String(i+1),x+33,y+27,14,'bold','#0b4f5c',{anchor:'center'})].join('');
  },
  footer(t) { return [t.draw('SAND IN EVERY SQUARE.',94,1869,16,'bold','#0b4f5c',{tracking:3}),star(1488,1878,16,'#ff6b4a',5,.45),star(1440,1884,10,'#2ab7d0',5,.45)].join(''); },
};

const spooky: ArtTheme = {
  title:{ face:'arcade', base:129, end:155, color:'#ff8a1f', last:'#b8ff5a', shadow:{dx:7,dy:7,color:'#000000'} },
  gap:7, labelBold:false,
  backdrop(t) {
    const a=['<defs><linearGradient id="spooky-night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d1030"/><stop offset="1" stop-color="#40185a"/></linearGradient></defs>',rect(0,0,1600,1900,'url(#spooky-night)')];
    const rnd=seeded(31);
    for(let i=0;i<45;i++) a.push(circle(rnd()*1600,rnd()*1900,1+rnd()*2,'#fff','opacity=".5"'));
    a.push(circle(1360,240,125,'#ffe9a8'),circle(1318,200,22,'#f0d58a'),circle(1405,280,16,'#f0d58a'),circle(1380,190,10,'#f0d58a'),
      bat(1300,235,1.1),bat(1450,130,.8),bat(1180,110,.7),bat(1500,340,.6),bat(1120,330,.55),ghost(1130,205,.9));
    for(let k=1;k<=5;k++) a.push(`<path d="M${1600-k*60} 0Q${1600-k*40} ${k*40} 1600 ${k*60}" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>`);
    for(const ang of [0,.3,.6,.9,1.2,1.5]) a.push(line(1600,0,1600-Math.cos(ang)*320,Math.sin(ang)*320,'#fff',2,'stroke-opacity=".3"'));
    a.push(rect(80,40,470,44,'#ff8a1f','rx="22"'),t.draw('TRICK OR PREDICT',111,52,20,'bold','#1d1030',{tracking:5}));
    a.push(line(95,398,1000,398,'#b8ff5a',6,'stroke-linecap="round" stroke-dasharray="1 16"'));
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    return [rect(x,y,w,w,free?'#5a2a7a':(row+col)%2?'#321b4d':'#2a1740','rx="22" stroke="#ff8a1f" stroke-width="3"'),
      circle(x+33,y+33,17,'#ff8a1f'),t.draw(String(i+1),x+33,y+27,14,'bold','#1d1030',{anchor:'center'}),
      star(x+w-30,y+30,10,'#b8ff5a',4,.28)].join('');
  },
  footer(t) { return [t.draw('THE PREDICTIONS ARE COMING FROM INSIDE THE HOUSE.',94,1869,16,'bold','#d6b8ff',{tracking:2}),ghost(1500,1865,.55)].join(''); },
};

const BROWN='#3b1f0e';
const western: ArtTheme = {
  title:{ face:'serifbold', base:112, end:134, color:BROWN, last:'#a3281a' },
  gap:8, labelBold:false,
  backdrop(t) {
    const a=['<defs><radialGradient id="western-paper" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="#f3dda5"/><stop offset="1" stop-color="#c99a5a"/></radialGradient></defs>',rect(0,0,1600,1900,'url(#western-paper)')];
    a.push(rect(24,24,1552,1864,'none','rx="14" stroke="#8a5a2b" stroke-width="12" stroke-dasharray="16 5" stroke-linecap="round"'));
    const rnd=seeded(5);
    for(let i=0;i<50;i++) a.push(circle(60+rnd()*1480,60+rnd()*1780,1+rnd()*3,'#8a5a2b','opacity=".12"'));
    a.push(rect(80,50,560,36,BROWN,'rx="4"'),t.draw('WANTED  /  DEAD OR ALIVE',110,59,17,'mono','#f3dda5',{tracking:4}));
    a.push('<g transform="rotate(8 1355 250)">',star(1355,250,150,'#e0a526',6,.62,`stroke="${BROWN}" stroke-width="6" stroke-linejoin="round"`));
    for(let k=0;k<6;k++){const ang=Math.PI*k/3-Math.PI/2; a.push(circle(1355+Math.cos(ang)*150,250+Math.sin(ang)*150,13,'#f3dda5',`stroke="${BROWN}" stroke-width="4"`));}
    a.push(circle(1355,250,70,'#f3dda5',`stroke="${BROWN}" stroke-width="4"`),t.draw("SHERIFF'S",1355,213,24,'bold',BROWN,{anchor:'center',tracking:2}),t.draw('PICK',1355,247,46,'display','#a3281a',{anchor:'center'}),'</g>');
    a.push(line(95,398,1100,398,BROWN,5),line(95,410,1100,410,BROWN,2));
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    const a=[rect(x+4,y+5,w,w,'#5a3a1a','rx="4" opacity=".35"'),rect(x,y,w,w,free?'#f0c45a':(row+col)%2?'#f5e2b4':'#f9ecc9',`rx="4" stroke="${BROWN}" stroke-width="3"`)];
    for(const [cx,cy] of [[x+10,y+10],[x+w-10,y+10],[x+10,y+w-10],[x+w-10,y+w-10]]) a.push(circle(cx,cy,4,'#8a5a2b'));
    a.push(t.draw('NO. '+String(i+1),x+24,y+20,15,'mono','#6b4423',{tracking:1}));
    return a.join('');
  },
  footer(t) { return [t.draw('NO REFUNDS. NO REGRETS. YEE-HAW.',94,1862,16,'bold',BROWN,{tracking:3}),star(1490,1870,15,'#a3281a',5,.45)].join(''); },
};

const sweater: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#fff4e0', last:'#ffd166', shadow:{dx:7,dy:7,color:'#6e1620'} },
  gap:8, labelBold:true,
  backdrop(t) {
    const a=['<defs><pattern id="sweater-knit" width="40" height="48" patternUnits="userSpaceOnUse"><path d="M0 12L10 0L20 12L30 0L40 12M0 36L10 24L20 36L30 24L40 36" fill="none" stroke="#6e1620" stroke-opacity=".18" stroke-width="5" stroke-linecap="round"/></pattern></defs>',rect(0,0,1600,1900,'#c8323c'),rect(0,0,1600,1900,'url(#sweater-knit)')];
    const band=(y: number)=>{ for(let c=0;c<40;c++){ const x=c*40; a.push(rect(x,y,40,32,'#fff4e0','opacity=".9"'),star(x+20,y+16,13,c%2?'#c8323c':'#2f9e5a',4,.5)); } a.push(rect(0,y-5,1600,5,'#2f9e5a'),rect(0,y+32,1600,5,'#2f9e5a')); };
    band(8);
    a.push(rect(0,1862,1600,38,'#c8323c'));
    const rnd=seeded(77);
    for(let i=0;i<22;i++){const x=rnd()*1600,y=70+rnd()*340; if(x>80&&x<1150&&y>95) continue; a.push(star(x,y,8+rnd()*8,'#fff',8,.35,'opacity=".7"'));}
    a.push(rect(80,62,500,42,'#2f9e5a','rx="21"'),t.draw('COZY SEASON  /  PREDICTIONS',108,73,19,'bold','#fff4e0',{tracking:3}));
    a.push('<g>',`<polygon points="1355,110 1465,230 1245,230" fill="#2f9e5a" stroke="#14552f" stroke-width="5" stroke-linejoin="round"/>`,`<polygon points="1355,170 1490,300 1220,300" fill="#38b068" stroke="#14552f" stroke-width="5" stroke-linejoin="round"/>`,`<polygon points="1355,235 1515,372 1195,372" fill="#2f9e5a" stroke="#14552f" stroke-width="5" stroke-linejoin="round"/>`,rect(1335,372,40,26,'#8a5a2b'),
      star(1355,100,26,'#ffd166',5,.45,'stroke="#b88400" stroke-width="3"'),circle(1320,215,10,'#ff5a6a'),circle(1395,265,10,'#ffd166'),circle(1310,330,11,'#7fd0ff'),circle(1415,340,10,'#ff5a6a'),circle(1355,300,9,'#fff4e0'),'</g>');
    a.push(line(95,398,1100,398,'#fff4e0',6,'stroke-dasharray="14 10" stroke-linecap="round"'));
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    return [rect(x+4,y+6,w,w,'#6e1620','rx="14" opacity=".45"'),rect(x,y,w,w,free?'#ffd166':(row+col)%2?'#e6f6e0':'#fff4e0','rx="14"'),
      circle(x+w/2,y+20,8,'#c8323c','stroke="#6e1620" stroke-width="3"'),
      circle(x+33,y+33,17,'#2f9e5a'),t.draw(String(i+1),x+33,y+27,14,'bold','#fff4e0',{anchor:'center'})].join('');
  },
  footer(t) { return [t.draw('KNIT ONE, PREDICT ONE.',94,1869,16,'bold','#fff4e0',{tracking:3}),star(1488,1880,13,'#fff',8,.35)].join(''); },
};

const petal=(x: number, y: number, r: number, rot: number)=>`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(r)}" ry="${n(r*.55)}" fill="#ffc2d6" transform="rotate(${rot} ${n(x)} ${n(y)})" opacity=".9"/>`;
const lantern=(x: number, y: number)=>[line(x,y-28,x,y-14,'#150d2b',3),rect(x-14,y-16,28,7,'#150d2b'),`<ellipse cx="${x}" cy="${y+10}" rx="25" ry="31" fill="#e8403a" stroke="#150d2b" stroke-width="3"/>`,line(x-14,y-18,x-18,y+34,'#b3241f',3),line(x+14,y-18,x+18,y+34,'#b3241f',3),rect(x-14,y+36,28,7,'#150d2b'),rect(x-3,y+43,6,12,'#ffd166')].join('');
// Top beams run straight across and sweep upward only at the outer ends.
const sweepBand = (a: number, b: number, fill: string, extra='') => `<path d="M-10 ${a-22}Q110 ${a} 260 ${a}L1340 ${a}Q1490 ${a} 1610 ${a-22}L1610 ${b-22}Q1490 ${b} 1340 ${b}L260 ${b}Q110 ${b} -10 ${b-22}Z" fill="${fill}" ${extra}/>`;
const torii: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#fff1dc', last:'#ffd27a', shadow:{dx:6,dy:6,color:'#150d2b'} },
  gap:8, labelBold:true,
  backdrop(t) {
    const RED='#d6342c', LIGHT='#ef5a42', SHADE='#a8221d', CAP='#3a1a1c';
    const a=['<defs><linearGradient id="torii-dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e1d55"/><stop offset=".08" stop-color="#4a2777"/><stop offset=".165" stop-color="#b8436b"/><stop offset=".205" stop-color="#ff9a5a"/><stop offset=".2051" stop-color="#1f1a3d"/><stop offset="1" stop-color="#140c29"/></linearGradient></defs>',rect(0,0,1600,1900,'url(#torii-dusk)')];
    const rnd=seeded(88);
    for(let k=0;k<30;k++) a.push(circle(90+rnd()*1420,110+rnd()*120,1+rnd()*1.6,'#fff',`opacity="${n(.3+rnd()*.5)}"`));
    // Fuji: flat summit, concave flanks, jagged snow line; the sun sets behind it.
    a.push(circle(1345,226,128,'#ffd9a0','opacity=".18"'),circle(1345,226,96,'#ffd9a0'),
      '<polygon points="80,384 260,344 420,364 640,326 880,362 1140,384" fill="#2e2363" opacity=".8"/>',
      '<path d="M1130 384Q1286 372 1318 262L1372 262Q1404 372 1560 384Z" fill="#3b2a73"/>',
      '<path d="M1318 262L1372 262L1391 300L1378 296L1366 312L1355 298L1345 316L1335 298L1324 312L1312 296L1299 300Z" fill="#f4e9ff"/>',
      '<path d="M1318 262L1345 262L1335 298L1324 312L1312 296L1299 300Z" fill="#d9ccf2"/>');
    for(let k=0;k<22;k++){ const x=rnd()*1600,y=rnd()*1900; if((x>60&&x<1540&&y>380&&y<1860)||(x>60&&x<1150&&y>95&&y<380)||x<84||x>1516) continue; a.push(petal(x,y,7+rnd()*7,Math.round(rnd()*180))); }
    // Lower beam first, so it reads as passing through the pillars.
    a.push(rect(0,382,1600,38,RED),rect(0,382,1600,6,LIGHT),rect(0,414,1600,6,SHADE));
    for(const [l,r] of [[18,72],[1528,1582]]) {
      const top=40, collar=57;
      a.push(`<polygon points="${l},${n(top)} ${r},${n(top)} ${r+6},1900 ${l-6},1900" fill="${RED}"/>`,rect(l+8,top,7,1900-top,LIGHT,'opacity=".55"'),rect(r-12,top,6,1900-top,SHADE,'opacity=".6"'),
        rect(l-5,collar,r-l+10,14,SHADE),rect(l-12,1852,r-l+24,48,CAP),rect(l-12,1852,r-l+24,5,'#5a2a2c'));
    }
    a.push(t.draw('SHRINE FESTIVAL  /  PREDICTIONS',800,394,18,'bold','#fff1dc',{anchor:'center',tracking:5}));
    // Upper tie beam, a shadow seam, the main top beam, and its dark roof cap.
    a.push(sweepBand(49,70,RED),sweepBand(49,53,LIGHT,'opacity=".6"'),sweepBand(45,49,SHADE),sweepBand(18,45,RED),sweepBand(18,24,LIGHT,'opacity=".7"'),sweepBand(4,18,CAP),sweepBand(4,7,'#5a2a2c'));
    // Lanterns hang from the upper tie beam on either side of Fuji.
    for(const lx of [1195,1495]) { const sy=70; a.push(line(lx,sy,lx,140,'#2a1418',3),rect(lx-14,138,28,8,'#2a1418'),`<ellipse cx="${lx}" cy="170" rx="27" ry="33" fill="#e8403a" stroke="#2a1418" stroke-width="3"/>`,`<ellipse cx="${lx}" cy="170" rx="13" ry="33" fill="none" stroke="#b3241f" stroke-width="3"/>`,rect(lx-14,198,28,8,'#2a1418'),rect(lx-3,206,6,14,'#ffd166'),circle(lx,170,40,'#ffb36b','opacity=".14"')); }
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    return [rect(x+4,y+6,w,w,'#150d2b','rx="6" opacity=".5"'),rect(x,y,w,w,free?'#ffd9a0':(row+col)%2?'#f6e8cf':'#fbf1de','rx="6" stroke="#d6342c" stroke-width="3"'),
      rect(x+8,y+8,w-16,w-16,'none','rx="3" stroke="#d6342c" stroke-opacity=".25" stroke-width="2"'),
      rect(x+14,y+12,36,34,'#d6342c','rx="5"'),t.draw(String(i+1),x+32,y+22,16,'bold','#fff1dc',{anchor:'center'})].join('');
  },
  footer(t) { return [t.draw('MAKE A WISH. WRITE IT DOWN.',94,1869,16,'bold','#ffd9a0',{tracking:3}),petal(1490,1878,12,20),petal(1450,1884,9,-30)].join(''); },
};

const deepsea: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#ffffff', last:'#ffd166', shadow:{dx:6,dy:6,color:'#04162f'} },
  gap:8, labelBold:false,
  backdrop(t) {
    const a=['<defs><linearGradient id="deepsea-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1383b5"/><stop offset=".35" stop-color="#0a4f7f"/><stop offset="1" stop-color="#04162f"/></linearGradient></defs>',rect(0,0,1600,1900,'url(#deepsea-water)')];
    for(const [x,w] of [[200,120],[520,90],[900,140],[1250,100]]) a.push(`<polygon points="${x},0 ${x+w},0 ${x+w*2.2},1900 ${x-w},1900" fill="#fff" opacity=".045"/>`);
    const rnd=seeded(19);
    for(let i=0;i<46;i++){ const x=rnd()*1600,y=rnd()*1900,r=4+rnd()*14; a.push(circle(x,y,r,'none',`stroke="#bff2ff" stroke-opacity="${n(.25+rnd()*.35)}" stroke-width="2"`),circle(x-r*.3,y-r*.3,r*.2,'#fff','opacity=".5"')); }
    // Jellyfish with wavy tentacles.
    a.push('<path d="M1270 250A90 90 0 0 1 1450 250Q1430 270 1410 252Q1390 272 1360 252Q1330 272 1310 252Q1290 270 1270 250Z" fill="#ff8fd6" opacity=".92" stroke="#ffd1f1" stroke-width="4"/>',circle(1335,200,12,'#fff','opacity=".5"'));
    for(let k=0;k<5;k++){const x=1290+k*35; a.push(`<path d="M${x} 256q-12 24 0 48t0 48t0 40" fill="none" stroke="#ff8fd6" stroke-width="6" stroke-linecap="round" opacity=".8"/>`);}
    const fish=(x: number, y: number, s: number, c: string)=>`<g transform="translate(${x} ${y}) scale(${s})"><ellipse rx="34" ry="19" fill="${c}"/><polygon points="30,0 58,-18 58,18" fill="${c}"/><circle cx="-18" cy="-4" r="4.5" fill="#04162f"/></g>`;
    a.push(fish(1150,330,.9,'#ff9f43'),fish(1500,372,.7,'#ffd166'),fish(1120,150,.6,'#7fe3ff'));
    a.push(rect(80,44,430,42,'#ffd166','rx="21"'),t.draw('DIVE LOG  /  PREDICTIONS',110,56,19,'bold','#04162f',{tracking:3}));
    a.push(line(95,398,1000,398,'#7fe3ff',4,'stroke-opacity=".6" stroke-dasharray="2 14" stroke-linecap="round"'));
    return a.join('');
  },
  cell(t,{x,y,w,i,row,col,free}) {
    const a=[rect(x,y,w,w,free?'#14608f':(row+col)%2?'#0d4573':'#0b3b66','rx="30" stroke="#e0b04a" stroke-width="5"'),rect(x+9,y+9,w-18,w-18,'none','rx="22" stroke="#7fe3ff" stroke-opacity=".3" stroke-width="2"')];
    for(const [cx,cy] of [[x+18,y+18],[x+w-18,y+18],[x+18,y+w-18],[x+w-18,y+w-18]]) a.push(circle(cx,cy,5,'#e0b04a'));
    a.push(t.draw(`${(i+1)*5}M`,x+w/2,y+19,15,'mono','#7fe3ff',{anchor:'center',tracking:2}));
    return a.join('');
  },
  footer(t) { const a=[t.draw('DEEPER THAN YOU THINK.',94,1869,16,'bold','#7fe3ff',{tracking:3})]; for(let k=0;k<10;k++) a.push(line(1300+k*20,1872,1300+k*20,k%5===0?1888:1882,'#7fe3ff',3)); return a.join(''); },
};

function wobble(x: number, y: number, w: number, rnd: () => number, j=4) {
  const p=(px: number, py: number)=>[px+(rnd()-.5)*j*2,py+(rnd()-.5)*j*2], c=[p(x,y),p(x+w,y),p(x+w,y+w),p(x,y+w)];
  const mid=(a: number[], b: number[])=>[(a[0]+b[0])/2+(rnd()-.5)*j*2,(a[1]+b[1])/2+(rnd()-.5)*j*2];
  let d=`M${n(c[0][0])} ${n(c[0][1])}`;
  for(let k=0;k<4;k++){ const a=c[k],b=c[(k+1)%4],m=mid(a,b); d+=`Q${n(m[0])} ${n(m[1])} ${n(b[0])} ${n(b[1])}`; }
  return d+'Z';
}
const CRAYON=['#e8483a','#2b6fd6','#2faa5b','#ff9f1c','#8a4fd6'], PASTEL=['#fff3b0','#ffd6e0','#cfeeff','#d9f7c8','#ffe0c2'];
const crayon: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#2b6fd6', last:'#e8483a', shadow:{dx:6,dy:6,color:'#ffd23f'} },
  gap:9, labelBold:true,
  backdrop(t) {
    const a=[rect(0,0,1600,1900,'#fffaf0')];
    for(let y=56;y<1900;y+=56) a.push(line(0,y,1600,y,'#cfe6ff',2));
    a.push(line(44,0,44,1900,'#ffb3b3',3));
    const rnd=seeded(3);
    // Sun doodle with a face, a rainbow and a scribble cloud.
    a.push(star(1370,215,125,'#ffd23f',14,.78,'stroke="#ff9f1c" stroke-width="5" stroke-linejoin="round"'),circle(1370,215,78,'#ffe680','stroke="#ff9f1c" stroke-width="5"'),circle(1345,200,8,'#2b2b3a'),circle(1395,200,8,'#2b2b3a'),'<path d="M1337 232Q1370 262 1403 232" fill="none" stroke="#2b2b3a" stroke-width="6" stroke-linecap="round"/>');
    ['#e8483a','#ff9f1c','#ffd23f','#2faa5b','#2b6fd6'].forEach((c,k)=>a.push(`<path d="M1140 392A${70+k*13} ${70+k*13} 0 0 1 ${1140+2*(70+k*13)} 392" fill="none" stroke="${c}" stroke-width="12" opacity=".85" transform="translate(${-(k*13)} 0)"/>`));
    a.push(`<path d="M470 40q20-30 50-12q20-26 55-4q40-8 38 26q-8 24-45 20q-26 14-52 0q-40 6-46-30Z" fill="none" stroke="#2b6fd6" stroke-width="5" stroke-linejoin="round" transform="translate(300 -4)"/>`);
    a.push(t.draw('ART CLASS  /  PREDICTIONS',90,36,22,'bold','#2faa5b',{tracking:4}),squiggle(90,720,74,'#2faa5b',5,6,30));
    a.push(squiggle(95,1100,398,'#e8483a',6,8,34));
    return a.join('');
  },
  cell(t,{x,y,w,i,free}) {
    const rnd=seeded(i*13+1), c=CRAYON[i%5];
    const d=wobble(x+3,y+3,w-6,rnd);
    return [`<path d="${d}" fill="${free?'#ffe680':PASTEL[(i*3)%5]}" stroke="${c}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`,
      circle(x+32,y+32,16,c,'opacity=".9"'),t.draw(String(i+1),x+32,y+26,14,'bold','#ffffff',{anchor:'center'})].join('');
  },
  footer(t) { return [t.draw('COLOR OUTSIDE THE LINES.',94,1869,16,'bold','#2b2b3a',{tracking:3}),squiggle(1250,1510,1878,'#ff9f1c',6,6,28)].join(''); },
};

const HEART_PATH='M0 30C-50-5-35-35-15-35C-5-35 0-25 0-20C0-25 5-35 15-35C35-35 50-5 0 30Z';
function suit(k: number, x: number, y: number, s: number, c: string) {
  const g=`transform="translate(${n(x)} ${n(y)}) scale(${s})" fill="${c}"`;
  if(k===0) return `<path ${g} d="${HEART_PATH}"/>`;
  if(k===1) return `<polygon ${g} points="0,-34 24,0 0,34 -24,0"/>`;
  if(k===2) return `<g ${g}><path transform="rotate(180)" d="${HEART_PATH}"/><path d="M0 8L-11 36H11Z"/></g>`;
  return `<g ${g}><circle cy="-16" r="13"/><circle cx="-15" cy="6" r="13"/><circle cx="15" cy="6" r="13"/><path d="M0 4L-10 34H10Z"/></g>`;
}
const chip=(x: number, y: number, r: number, c: string)=>[circle(x+6,y+8,r,'#000','opacity=".3"'),circle(x,y,r,c),circle(x,y,r-9,'none','stroke="#fff" stroke-width="14" stroke-dasharray="26 20"'),circle(x,y,r-26,c,'stroke="#fff" stroke-width="4"'),circle(x,y,r-42>6?r-42:6,'none','stroke="#fff" stroke-opacity=".5" stroke-width="2"')].join('');
const casino: ArtTheme = {
  title:{ face:'display', base:126, end:158, color:'#f4d27a', last:'#ffffff', shadow:{dx:6,dy:6,color:'#06210f'} },
  gap:8, labelBold:true,
  backdrop(t) {
    const a=['<defs><radialGradient id="casino-felt" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#1f8a54"/><stop offset="1" stop-color="#0b3a24"/></radialGradient></defs>',rect(0,0,1600,1900,'url(#casino-felt)')];
    a.push(rect(22,22,1556,1856,'none','rx="30" stroke="#e8c25a" stroke-width="7"'));
    a.push(chip(1300,300,70,'#1f5fd6'),chip(1470,320,62,'#161616'),chip(1385,230,96,'#d62839'));
    a.push(suit(0,1180,130,.7,'#d62839'),suit(2,1530,150,.6,'#101010'),suit(1,1210,350,.5,'#d62839'),suit(3,1500,60,.45,'#101010'));
    a.push(rect(80,56,520,40,'#101010','rx="20"'),t.draw('HIGH ROLLERS  /  PREDICTIONS',110,66,18,'bold','#f4d27a',{tracking:3}));
    a.push(line(95,398,1100,398,'#e8c25a',4),suit(1,95,398,.2,'#e8c25a'),suit(1,1100,398,.2,'#e8c25a'));
    return a.join('');
  },
  cell(t,{x,y,w,i,free}) {
    const k=i%4, red=k<2, col=red?'#d62839':'#101010';
    return [rect(x+4,y+6,w,w,'#000','rx="14" opacity=".35"'),rect(x,y,w,w,free?'#f4d27a':'#fffdf6','rx="14" stroke="#d9d2bf" stroke-width="2"'),
      t.draw(String(i+1),x+30,y+16,22,'display',col,{anchor:'center'}),suit(k,x+w-34,y+34,.42,col)].join('');
  },
  footer(t) { return [t.draw('ALL IN ON THE BIG ONE.',94,1857,15,'bold','#f4d27a',{tracking:3}),suit(0,1420,1864,.18,'#d62839'),suit(2,1460,1864,.18,'#f4d27a'),suit(1,1500,1864,.18,'#d62839'),suit(3,1540,1864,.18,'#f4d27a')].join(''); },
};

export const EXTRA_ART: Readonly<Record<string, ArtTheme>> = Object.freeze({ bubblegum, space, diner, pixel, beach, spooky, western, sweater, torii, deepsea, crayon, casino });
