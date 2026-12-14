import { cardSVG, getCardLayout, parseDraft } from './core.ts';
import { coverSVG } from './covers.ts';
import type { Card, RedactedCard } from './room-protocol.ts';
export interface MarkBox {index: number; x: number; y: number; width: number; height: number}

// Only generated tag attributes are rewritten; prediction text is never touched.
export function namespaceSVG(svg: string, prefix: string): string {
  if(!/^[A-Za-z][A-Za-z0-9_-]*$/.test(prefix)) throw new TypeError('Use a safe SVG prefix.');
  const ids=new Map<string, string>(),attrs=/([A-Za-z_:][A-Za-z0-9_:.-]*)="([^"]*)"/g;
  svg.replace(/<[^>]+>/g,tag=>{for(const match of tag.matchAll(attrs)) if(match[1]==='id') ids.set(match[2],`${prefix}-${match[2]}`);return tag;});
  const paints=new Set(['fill','stroke','filter','clip-path','mask','marker-start','marker-mid','marker-end','style']);
  return svg.replace(/<[^>]+>/g,tag=>tag.replace(attrs,(original: string, name: string, value: string)=>{
    if(name==='id') return `id="${ids.get(value)}"`;
    if(name==='href' || name==='xlink:href') return value.startsWith('#') && ids.has(value.slice(1))?`${name}="#${ids.get(value.slice(1))}"`:original;
    if(!paints.has(name)) return original;
    return `${name}="${value.replace(/url\(\s*(['"]?)#([^)\s'"]+)\1\s*\)/g,(match: string, _q: string, id: string)=>ids.has(id)?`url(#${ids.get(id)})`:match)}"`;
  }));
}
export function markGeometry(value: unknown, marks: readonly boolean[]=[]): MarkBox[] {
  const draft=parseDraft(value),grid=getCardLayout(draft).grid,w=grid.width/draft.size,h=grid.height/draft.size;
  const center=draft.free && draft.size%2 ? Math.floor(draft.cells.length/2) : -1;
  return draft.cells.flatMap((text,index)=>((index===center || (marks[index]===true && text.trim())) ? [{index,x:grid.x+index%draft.size*w+8,y:grid.y+Math.floor(index/draft.size)*h+8,width:w-16,height:h-16}] : []));
}
export function markedCardSVG(card: Card | RedactedCard | (Pick<Card, 'draft' | 'marks'> & Partial<Card>), {prefix='room-card',seed=''}: {prefix?: string; seed?: string}={}): string {
  const hidden='redacted' in card && card.redacted ? card : null;
  const display=hidden ? {...card.draft, title:'Hidden until start', cells:hidden.occupied.map(()=>'')} : card.draft;
  const draft=parseDraft(display), boxes=markGeometry(draft,card.marks),winning=new Set((card.winningLines || []).flat());
  // The dark cell backgrounds need the concept's pale-gold ink; the other
  // themes have light cells, including Afterhours' cream squares.
  const dark=draft.theme==='neon' || draft.theme==='blueprint' || draft.theme==='space' || draft.theme==='spooky' || draft.theme==='deepsea';
  const tint=dark?'#f9d56b':'#9b582d', ink=dark?'#ffe99b':'#714020';
  // Keep the stamp in the upper corner and the winning accent in the lower
  // margin; neither uses an opaque backing over prediction text.
  const free=draft.free && draft.size%2 ? Math.floor(draft.cells.length/2) : -1;
  const covers=hidden ? markGeometry({...draft,free:false,cells:hidden.occupied.map(f=>f?'x':'')},hidden.occupied).filter(b=>b.index!==free).map(b=>coverSVG(seed||'room',b)).join('') : '';
  const overlays=covers+boxes.map(({index,x,y,width,height})=>{
    const line=winning.has(index), r=draft.size===5?22:27, cx=x+width-r-2, cy=y+r+2;
    const accent=line?`<path data-winning-accent="true" d="M${x+width*.32} ${y+height-5}H${x+width*.68}" fill="none" stroke="${ink}" stroke-width="4" stroke-opacity="0.75" stroke-linecap="round"/>`:'';
    return `<g data-room-mark="${index}"${line?` data-winning-cell="${index}"`:''}><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" fill="${tint}" fill-opacity="0.1"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ink}" stroke-width="6"/><path d="M${cx-r*.48} ${cy}l${r*.32} ${r*.32} ${r*.68} ${-r*.72}" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>${accent}</g>`;
  }).join('');
  return namespaceSVG(cardSVG(draft).replace('</svg>',`${overlays}</svg>`),prefix);
}
