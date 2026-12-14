import { parseDraft } from './core.ts';
import { validateDraft, type Draft } from './draft-model.ts';
export interface SoloCard {draft: Draft; marks: boolean[]; winningLines: number[][]}
export function createSolo(value: unknown): SoloCard {
  const draft=parseDraft(value);
  const center=draft.free && draft.size%2 ? Math.floor(draft.cells.length/2) : -1;
  return {draft, marks:draft.cells.map((_,i)=>i===center), winningLines:[]};
}
export function soloLines(card: SoloCard): number[][] {
  const n=card.draft.size, lines: number[][]=[];
  for(let i=0;i<n;i++) { lines.push(Array.from({length:n},(_,j)=>i*n+j)); lines.push(Array.from({length:n},(_,j)=>j*n+i)); }
  lines.push(Array.from({length:n},(_,i)=>i*n+i),Array.from({length:n},(_,i)=>i*n+n-1-i));
  const center=card.draft.free && n%2 ? Math.floor(n*n/2) : -1;
  return lines.filter(line=>line.every(i=>card.marks[i] && (i===center || card.draft.cells[i].trim())));
}
export function toggleSolo(card: SoloCard, i: number): void {
  const center=card.draft.free && card.draft.size%2 ? Math.floor(card.marks.length/2) : -1;
  if (!Number.isInteger(i) || i<0 || i>=card.marks.length || i===center || !card.draft.cells[i].trim()) return;
  card.marks[i]=!card.marks[i]; card.winningLines=soloLines(card);
}
export function readSolo(raw: string): {card: SoloCard; active: boolean} {
  const data=JSON.parse(raw);
  if(data.version!==1 || typeof data.active!=='boolean' || !data.card || !Array.isArray(data.card.marks)) throw new Error('Invalid solo data');
  const draft=data.card.draft;
  const validated=validateDraft(draft, draft?.size, draft?.free);
  const center=validated.free && validated.size%2 ? Math.floor(validated.cells.length/2) : -1;
  const card: SoloCard={draft:validated, marks:validated.cells.map((_,i)=>i===center), winningLines:[]};
  if(data.card.marks.length!==card.marks.length || data.card.marks.some((x: unknown)=>typeof x!=='boolean')) throw new Error('Invalid marks');
  if (data.card.marks.some((marked: boolean,i: number) => (card.marks[i] && !marked) || (marked && !card.marks[i] && !card.draft.cells[i].trim()))) throw new Error('Invalid marks');
  data.card.marks.forEach((marked: boolean,i: number)=>{ if(marked && !card.marks[i]) toggleSolo(card,i); });
  return {card,active:data.active};
}
