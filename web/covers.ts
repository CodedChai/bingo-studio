// Playful covers drawn over filled squares of concealed cards. Choice and tilt come
// from a stable hash of seed+square index, so they never depend on card text.
import type { MarkBox } from './room-art.ts';
type CoverBox = Pick<MarkBox, 'x' | 'y' | 'width' | 'height'>;
export function hashSeed(text: unknown): number {
  let h=2166136261;
  for(const ch of String(text)) {h^=ch.codePointAt(0) as number;h=Math.imul(h,16777619)>>>0;}
  h^=h>>>13;h=Math.imul(h,0x5bd1e995)>>>0;h^=h>>>15;
  return h>>>0;
}
const F='font-family="Impact,\'Arial Black\',sans-serif"', M='font-family="\'Courier New\',monospace"';
const rot=(r: number, b: CoverBox, body: string)=>`<g transform="rotate(${r} ${b.x+b.width/2} ${b.y+b.height/2})">${body}</g>`;
const tile=(b: CoverBox, fill: string, extra='')=>`<rect x="${b.x+4}" y="${b.y+4}" width="${b.width-8}" height="${b.height-8}" rx="8" fill="${fill}" ${extra}/>`;
export const COVERS: Readonly<Record<string, (box: CoverBox, tilt: number) => string>>={
  confidential:(b,t)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return rot(t*16-8,b,`<rect x="${b.x+6}" y="${cy-h*.2}" width="${w-12}" height="${h*.4}" fill="#fff" fill-opacity=".88" stroke="#b3261e" stroke-width="3.5" rx="4"/><text x="${cx}" y="${cy+h*.07}" text-anchor="middle" ${F} font-size="${w*.118}" fill="#b3261e">CONFIDENTIAL</text>`)},
  redacted:(b,t)=>[.8,.62,.9,.5].map((f,k)=>`<rect x="${b.x+10}" y="${b.y+b.height*.2+k*b.height*.17}" width="${(b.width-20)*(f-t*.12)}" height="${b.height*.12}" fill="#111" rx="2"/>`).join(''),
  nopeeking:(b,t)=>{const w=b.width,h=b.height,cx=b.x+w/2;
    return rot(t*12-6,b,`<circle cx="${cx}" cy="${b.y+10}" r="${w*.07}" fill="none" stroke="#6b4a2b" stroke-width="3"/><rect x="${b.x+8}" y="${b.y+h*.22}" width="${w-16}" height="${h*.56}" rx="7" fill="#e24b4b" stroke="#7a1d1d" stroke-width="3"/><text x="${cx}" y="${b.y+h*.45}" text-anchor="middle" ${F} font-size="${w*.15}" fill="#fff">NO</text><text x="${cx}" y="${b.y+h*.65}" text-anchor="middle" ${F} font-size="${w*.15}" fill="#fff">PEEKING</text>`)},
  topsecret:(b)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return tile(b,'#2d3a2e','fill-opacity=".94"')+`<text x="${cx}" y="${cy-h*.04}" text-anchor="middle" ${M} font-weight="900" font-size="${w*.17}" fill="#e8d36a">TOP</text><text x="${cx}" y="${cy+h*.2}" text-anchor="middle" ${M} font-weight="900" font-size="${w*.17}" fill="#e8d36a">SECRET</text>`},
  shhh:(b)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return tile(b,'#fff6d6','fill-opacity=".96"')+`<text x="${cx}" y="${cy+h*.12}" text-anchor="middle" font-size="${w*.42}">🙈</text><text x="${cx}" y="${b.y+h-12}" text-anchor="middle" ${F} font-size="${w*.09}" fill="#6b4a2b">SHHH!</text>`},
  tape:(b,t)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return tile(b,'#ddd','fill-opacity=".7"')+rot(-35+t*20,b,`<rect x="${b.x-10}" y="${cy-h*.1}" width="${w+20}" height="${h*.2}" fill="#f4c20d"/><text x="${cx}" y="${cy+h*.04}" text-anchor="middle" ${F} font-size="${w*.1}" fill="#222">DO NOT OPEN</text>`)},
  padlock:(b)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return tile(b,'#3c4a63','fill-opacity=".95"')+`<path d="M${cx-w*.14} ${cy-h*.02}v-${h*.12}a${w*.14} ${w*.14} 0 0 1 ${w*.28} 0v${h*.12}" fill="none" stroke="#d4d9e4" stroke-width="${w*.05}"/><rect x="${cx-w*.22}" y="${cy-h*.04}" width="${w*.44}" height="${h*.34}" rx="6" fill="#f0b429"/><circle cx="${cx}" cy="${cy+h*.1}" r="${w*.04}" fill="#5a3b00"/>`},
  seal:(b,t)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return tile(b,'#f3e5c0','fill-opacity=".97"')+`<path d="M${b.x+8} ${b.y+10}L${cx} ${cy+h*.06}L${b.x+w-8} ${b.y+10}" fill="none" stroke="#b79a5b" stroke-width="3"/><circle cx="${cx}" cy="${cy+h*.06}" r="${w*.15}" fill="#a31f2e" stroke="#6d1220" stroke-width="3"/><text x="${cx}" y="${cy+h*.06+w*.07}" text-anchor="middle" ${F} font-size="${w*.2}" fill="#6d1220" transform="rotate(${t*30-15} ${cx} ${cy+h*.06})">S</text>`},
  sticky:(b,t)=>{const w=b.width,h=b.height,cx=b.x+w/2;
    return rot(t*10-5,b,`<rect x="${b.x+8}" y="${b.y+10}" width="${w-16}" height="${h-20}" fill="#fff176" stroke="#c9b400" stroke-width="2"/><text x="${cx}" y="${b.y+h*.5}" text-anchor="middle" font-family="'Comic Sans MS','Marker Felt',cursive" font-weight="700" font-size="${w*.16}" fill="#5d4a00">psst...</text><text x="${cx}" y="${b.y+h*.72}" text-anchor="middle" font-family="'Comic Sans MS','Marker Felt',cursive" font-weight="700" font-size="${w*.16}" fill="#5d4a00">no looky!</text>`)},
  scratch:(b,t)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return tile(b,'#b8bcc4')+`<path d="M${b.x+14} ${b.y+h*.3}l${w*.3} ${h*.1}M${b.x+w*.5} ${b.y+h*.75}l${w*.3} -${h*.1}" stroke="#e6e8ec" stroke-width="3" stroke-linecap="round"/><text x="${cx}" y="${cy+h*.14}" text-anchor="middle" ${F} font-size="${w*.38}" fill="#6a707c">?</text><text x="${cx}" y="${b.y+h-12}" text-anchor="middle" ${F} font-size="${w*.075}" fill="#6a707c">SCRATCH ME</text>`},
  classified:(b)=>{const w=b.width,h=b.height,x=b.x+8,y=b.y+h*.16,fw=w-16,top=b.y+h*.26,fh=b.y+h-10-top,cx=b.x+w/2;
    return `<rect x="${x}" y="${y}" width="${fw*.45}" height="${top-y+10}" rx="6" fill="#d9a441" stroke="#8a6420" stroke-width="3"/><rect x="${x}" y="${top}" width="${fw}" height="${fh}" rx="6" fill="#e8bb62" stroke="#8a6420" stroke-width="3"/><rect x="${x+fw*.12}" y="${top+fh*.3}" width="${fw*.76}" height="${fh*.4}" fill="#fff" stroke="#b3261e" stroke-width="2.5" transform="rotate(-4 ${cx} ${top+fh*.5})"/><text x="${cx}" y="${top+fh*.57}" text-anchor="middle" ${M} font-weight="900" font-size="${w*.085}" fill="#b3261e" transform="rotate(-4 ${cx} ${top+fh*.5})">CLASSIFIED</text>`},
  eyes:(b)=>{const w=b.width,h=b.height,cx=b.x+w/2,cy=b.y+h/2;
    return tile(b,'#1d1d2b','fill-opacity=".95"')+`<text x="${cx}" y="${cy+h*.08}" text-anchor="middle" font-size="${w*.34}">👀</text><text x="${cx}" y="${b.y+h-12}" text-anchor="middle" ${F} font-size="${w*.085}" fill="#ffd166">EYES UP HERE</text>`},
};
export const COVER_NAMES=Object.keys(COVERS);
export function coverFor(seed: string, index: number): {name: string; tilt: number} {
  const h=hashSeed(`${seed}:${index}`);
  return {name:COVER_NAMES[h%COVER_NAMES.length],tilt:((h>>>8)&255)/255};
}
export function coverSVG(seed: string, box: MarkBox): string {
  const {name,tilt}=coverFor(seed,box.index);
  return `<g data-cover="${name}">${COVERS[name](box,tilt)}</g>`;
}
