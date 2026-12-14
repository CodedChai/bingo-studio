import { parseDraft, type Draft } from './draft-model.ts';
import { limitText } from './editor.ts';
export const SAVED_CARDS_KEY='bingo-studio.cards.v1';
export const MAX_SAVED_CARDS=100;
const clone=<T,>(value: T): T=>JSON.parse(JSON.stringify(value));
export interface SavedCard {id: string; name: string; createdAt: string; updatedAt: string; draft: Draft}
export interface SavedCardStoreOptions {storage?: () => Pick<Storage, 'getItem' | 'setItem'>; newId?: () => string; now?: () => string}

export class SavedCardStore {
  storage: NonNullable<SavedCardStoreOptions['storage']>;
  newId: () => string;
  now: () => string;
  constructor({storage=()=>globalThis.localStorage,newId=()=>globalThis.crypto.randomUUID(),now=()=>new Date().toISOString()}: SavedCardStoreOptions={}) {
    this.storage=storage;this.newId=newId;this.now=now;
  }
  list(): SavedCard[] {
    const raw=this.storage().getItem(SAVED_CARDS_KEY);
    if(raw===null) return [];
    let value;
    try {value=JSON.parse(raw);}catch{throw new Error('Saved cards could not be read. Nothing has been overwritten.');}
    const valid=value?.version===1 && Array.isArray(value.cards) && value.cards.length<=MAX_SAVED_CARDS && value.cards.every((card: Record<string, any>)=>
      card && typeof card.id==='string' && card.id.length>0 && typeof card.name==='string' &&
      typeof card.createdAt==='string' && typeof card.updatedAt==='string' &&
      card.draft && typeof card.draft.title==='string' && [3,4,5].includes(card.draft.size) &&
      typeof card.draft.theme==='string' && typeof card.draft.free==='boolean' && Array.isArray(card.draft.cells) &&
      card.draft.cells.length===card.draft.size**2 && card.draft.cells.every((cell: unknown)=>typeof cell==='string'));
    if(!valid || new Set(value.cards.map((card: SavedCard)=>card.id)).size!==value.cards.length)
      throw new Error('Saved cards use an unreadable format. Nothing has been overwritten.');
    return value.cards.map((card: SavedCard)=>({id:card.id,name:limitText(card.name,100),createdAt:card.createdAt,updatedAt:card.updatedAt,draft:parseDraft(card.draft)}));
  }
  save(value: unknown, name?: string | null): SavedCard {
    const cards=this.list(),draft=parseDraft(value),fingerprint=JSON.stringify(draft);
    const existing=cards.find(card=>JSON.stringify(card.draft)===fingerprint);
    if(!existing && cards.length>=MAX_SAVED_CARDS) throw new Error('Saved cards are full. Delete a saved copy before adding another.');
    const time=this.now(),label=limitText(String(name??existing?.name??draft.title).trim(),100)||'Untitled card';
    const card: SavedCard={id:existing?.id??this.newId(),name:label,createdAt:existing?.createdAt??time,updatedAt:time,draft};
    this.storage().setItem(SAVED_CARDS_KEY,JSON.stringify({version:1,cards:[card,...cards.filter(item=>item.id!==card.id)]}));
    return clone(card);
  }
  remove(id: string): void {
    const cards=this.list();
    this.storage().setItem(SAVED_CARDS_KEY,JSON.stringify({version:1,cards:cards.filter(card=>card.id!==id)}));
  }
}
