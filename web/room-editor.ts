import { parseDraft } from './core.ts';
import type { Draft } from './draft-model.ts';
import type { PlayerView, Snapshot } from './room-protocol.ts';
import type { CommandOutcome } from './room-client.ts';
const clone=<T,>(value: T): T=>JSON.parse(JSON.stringify(value));
/** Keeps the standalone editor state (type S) safe while a room borrows the editor. */
export class RoomEditorIsolation<S = Draft> {
  read: () => S;
  write: (saved: S) => void;
  writeStandalone: (draft: Draft) => void;
  backup: S | null=null;
  onEdit: ((draft: Draft) => void) | null=null;
  constructor({read,write,persist}: {read: () => S; write: (saved: S) => void; persist: (draft: Draft) => void}) {this.read=read;this.write=write;this.writeStandalone=persist;}
  enter(onEdit: (draft: Draft) => void) {
    if(this.backup) throw new Error('Leave the current room first.');
    this.backup=clone(this.read());this.onEdit=onEdit;
  }
  changed(draft: Draft) {if(!this.backup) return false;this.onEdit?.(clone(draft));return true;}
  persist(draft: Draft) {if(!this.backup) this.writeStandalone(draft);}
  leave() {if(!this.backup) return;const saved=this.backup;this.backup=null;this.onEdit=null;this.write(saved);}
  get active() {return !!this.backup;}
}
// No truncation or hidden prediction loss when copying into fixed room rules.
export function fitRoomDraft(value: unknown, size: number, free: boolean): Draft {
  const source=parseDraft(value);free=!!free && size%2===1;
  if(source.size===size && source.free===free) return clone(source);
  const entries=source.cells.filter(s=>s.trim()),capacity=size*size-(free?1:0);
  if(entries.length>capacity) throw new Error(`Your card has ${entries.length} predictions; this room fits ${capacity}. Choose Start blank or shorten your standalone card first.`);
  let index=0;
  return {...source,size: size as Draft['size'],free,cells:Array.from({length:size*size},(_,i)=>free && i===Math.floor(size*size/2)?'':entries[index++] || '')};
}
export function roomEditorPolicy(snapshot: Snapshot, player: PlayerView | undefined, blocked=false, pending=false) {
  const own=snapshot.you.role==='player' && !!player?.card;
  return {editable:own && snapshot.room.phase==='lobby' && !player.ready && !blocked,markable:own && snapshot.room.phase==='live' && !blocked && !pending,themeAllowed:own && snapshot.room.phase!=='finished' && !blocked,readyAllowed:own && snapshot.room.phase==='lobby' && (!blocked || !!player.ready)};
}
export async function toggleRoomReady(player: Pick<PlayerView, 'ready'>, sync: {flush(): Promise<unknown>}, command: (type: 'set_ready', payload: {ready: boolean}) => Promise<CommandOutcome>) {
  const ready=!player.ready;
  if(ready) await sync.flush();
  return command('set_ready',{ready});
}
type TextField = HTMLInputElement | HTMLTextAreaElement;
export function patchRoomFields({previous,next,title,inputs,active,cellInput,cellIndex}: {previous: Draft; next: Draft; title: TextField; inputs: Iterable<TextField>; active: Element | null; cellInput?: TextField | null; cellIndex: number}): Draft {
  const state=clone(next);
  if(active===title && previous.title.trim()===state.title.trim()) state.title=previous.title;
  const patch=(input: TextField, value: string)=>{
    if(input.value===value) return;
    const start=input.selectionStart,end=input.selectionEnd;
    input.value=value;
    if(active===input) input.setSelectionRange(Math.min(start ?? 0,value.length),Math.min(end ?? 0,value.length));
  };
  patch(title,state.title);
  for(const input of inputs) patch(input,state.cells[Number(input.dataset.index)]);
  if(cellInput) patch(cellInput,state.cells[cellIndex]);
  return state;
}
