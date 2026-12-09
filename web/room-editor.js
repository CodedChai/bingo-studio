import { parseDraft } from './core.js';
const clone=value=>JSON.parse(JSON.stringify(value));
export class RoomEditorIsolation {
  constructor({read,write,persist}) {Object.assign(this,{read,write,writeStandalone:persist});}
  enter(onEdit) {
    if(this.backup) throw new Error('Leave the current room first.');
    this.backup=clone(this.read());this.onEdit=onEdit;
  }
  changed(draft) {if(!this.backup) return false;this.onEdit(clone(draft));return true;}
  persist(draft) {if(!this.backup) this.writeStandalone(draft);}
  leave() {if(!this.backup) return;const saved=this.backup;this.backup=null;this.onEdit=null;this.write(saved);}
  get active() {return !!this.backup;}
}
// No truncation or hidden prediction loss when copying into fixed room rules.
export function fitRoomDraft(value,size,free) {
  const source=parseDraft(value);free=!!free && size%2===1;
  if(source.size===size && source.free===free) return clone(source);
  const entries=source.cells.filter(s=>s.trim()),capacity=size*size-(free?1:0);
  if(entries.length>capacity) throw new Error(`Your card has ${entries.length} predictions; this room fits ${capacity}. Choose Start blank or shorten your standalone card first.`);
  let index=0;
  return {...source,size,free,cells:Array.from({length:size*size},(_,i)=>free && i===Math.floor(size*size/2)?'':entries[index++] || '')};
}
export function roomEditorPolicy(snapshot,player,blocked=false,pending=false) {
  const own=snapshot.you.role==='player' && !!player?.card;
  return {editable:own && snapshot.room.phase==='lobby' && !player.ready && !blocked,markable:own && snapshot.room.phase==='live' && !blocked && !pending,themeAllowed:own && snapshot.room.phase!=='finished' && !blocked,readyAllowed:own && snapshot.room.phase==='lobby' && (!blocked || !!player.ready)};
}
export async function toggleRoomReady(player,sync,command) {
  const ready=!player.ready;
  if(ready) await sync.flush();
  return command('set_ready',{ready});
}
export function patchRoomFields({previous,next,title,inputs,active,cellInput,cellIndex}) {
  const state=clone(next);
  if(active===title && previous.title.trim()===state.title.trim()) state.title=previous.title;
  const patch=(input,value)=>{
    if(input.value===value) return;
    const start=input.selectionStart,end=input.selectionEnd;
    input.value=value;
    if(active===input) input.setSelectionRange(Math.min(start,value.length),Math.min(end,value.length));
  };
  patch(title,state.title);
  for(const input of inputs) patch(input,state.cells[Number(input.dataset.index)]);
  if(cellInput) patch(cellInput,state.cells[cellIndex]);
  return state;
}
