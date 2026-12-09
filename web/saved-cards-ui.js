import { SavedCardStore,SAVED_CARDS_KEY } from './saved-cards.js';
import { emptyDraft,parseDraft } from './core.js';
import { changeGrid,hasContent,limitText } from './editor.js';
import { getThemeOption } from './theme-options.js';

export function mountSavedCards({getDraft,replace,inRoom,confirm,notify}) {
  const $=selector=>document.querySelector(selector),store=new SavedCardStore();
  const dialog=$('#saved-cards-dialog'),list=$('#saved-cards-list'),error=$('#saved-cards-error');
  let newSize=null,resizeRequested=false,busy=false,generation=0;
  const blank=(current,size)=>({...emptyDraft(),size,free:current.free&&size%2===1,theme:current.theme,cells:Array(size*size).fill('')});
  function showError(reason) {
    error.textContent=['QuotaExceededError','NS_ERROR_DOM_QUOTA_REACHED'].includes(reason.name)
      ? 'This browser is out of storage space. Your current card has not been changed. Delete an older saved card or download an image before trying again.'
      : reason.name==='SecurityError'
        ? 'This browser is not allowing local saving. Your current card has not been changed. You can still download it as an image.'
        : reason.message;
    error.hidden=false;
  }
  function refresh() {
    list.replaceChildren();
    try {
      const cards=store.list(),current=getDraft(),fingerprint=JSON.stringify(current);
      $('#saved-cards-empty').hidden=cards.length>0;$('#saved-cards-count').textContent=`${cards.length} saved ${cards.length===1?'card':'cards'}`;
      for(const card of cards) {
        const item=document.createElement('article');item.className='saved-card';
        const heading=document.createElement('h3');heading.textContent=card.name;
        const meta=document.createElement('p');meta.className='small-note';meta.textContent=`${card.draft.size} × ${card.draft.size} · ${getThemeOption(card.draft.theme).name} · ${card.draft.cells.filter(s=>s.trim()).length} predictions`;
        const actions=document.createElement('div');actions.className='saved-card-actions';
        const open=document.createElement('button');open.type='button';open.className='button subtle';
        open.textContent=hasContent(current) && JSON.stringify(card.draft)!==fingerprint?'Save current & open':'Open';
        open.disabled=inRoom()||busy;open.addEventListener('click',()=>write(()=>{
          if(inRoom()) throw new Error('Leave the room before opening a saved card.');
          const selected=store.list().find(value=>value.id===card.id);
          if(!selected) throw new Error('This saved card was removed in another tab.');
          if(hasContent(getDraft()) && JSON.stringify(getDraft())!==JSON.stringify(selected.draft))store.save(getDraft());
          replace(parseDraft(selected.draft),'Saved card opened.');dialog.close();
        }));
        const remove=document.createElement('button');remove.type='button';remove.className='text-button';remove.textContent='Delete';remove.disabled=busy;
        remove.addEventListener('click',()=>confirm('Delete this saved copy?','Only this browser’s saved copy will be removed. Your current card and live room will not change.','Delete saved copy',()=>write(()=>{store.remove(card.id);refresh();})));
        actions.append(open,remove);item.append(heading,meta,actions);list.append(item);
      }
    }catch(reason){showError(reason);}
    $('#saved-card-save').disabled=busy||!hasContent(getDraft());
    $('#saved-cards-room-note').hidden=!inRoom();
    const current=getDraft(),capacity=newSize*newSize-(current.free&&newSize%2===1?1:0),removed=current.cells.filter(s=>s.trim()).length-capacity;
    const canTrim=resizeRequested && newSize!==null && removed>0 && !inRoom();
    $('#saved-cards-alternatives').hidden=newSize===null||inRoom();
    $('#saved-card-trim-choice').hidden=!canTrim;$('#saved-card-trim').disabled=!canTrim;
    $('#saved-card-discard').disabled=newSize===null||inRoom();
    if(canTrim){
      $('#saved-card-trim').textContent=`Trim to ${capacity} entries`;
      $('#saved-card-trim-description').textContent=`Keep the first ${capacity} non-empty entries in reading order (left to right, top to bottom) and remove ${removed}. Title and theme stay the same. No copy is saved; Undo is available until you reload.`;
    }
  }
  async function write(action) {
    if(busy)return;
    const operation=generation;
    busy=true;error.hidden=true;$('#saved-card-save').disabled=true;
    try {
      // Serialize this origin's read-modify-write library operations across tabs.
      // Older browsers still get atomic localStorage writes and failure safety.
      const commit=()=>{if(dialog.open && operation===generation)action();};
      if(navigator.locks?.request)await navigator.locks.request(SAVED_CARDS_KEY,commit);
      else commit();
    }catch(reason){showError(reason);}
    finally {busy=false;if(dialog.open)refresh();}
  }
  function open(size=null,{resize=false}={}) {
    if(size!==null && inRoom()){notify('The room’s grid size is fixed. Leave the room to start a standalone card.');return;}
    generation++;
    newSize=size;resizeRequested=resize;error.hidden=true;
    $('#saved-cards-title').textContent=size===null?'Saved cards':resize?`Resize to ${size} × ${size}?`:`Start a new ${size} × ${size} card?`;
    $('#saved-cards-description').textContent=size===null
      ? 'Save named copies here. Opening a different card saves your current work first.'
      : resize?'This grid cannot fit all your entries. Save the complete card and start blank, trim entries to fit, or discard this draft and start blank. Nothing changes until you choose.'
      : 'Save a copy before starting blank, or discard this draft without saving. You can Undo either choice until you reload.';
    $('#saved-card-name').value=getDraft().title.trim()||'Untitled card';
    $('#saved-card-save').textContent=size===null?'Save a copy':'Save & start new';
    $('#saved-cards-library').hidden=size!==null;
    $('#saved-cards-done').textContent=size===null?'Done':'Keep current card';
    refresh();dialog.showModal();
  }
  function startNew(size,options={}) {
    if(inRoom())return;
    if(hasContent(getDraft()))open(size,options);
    else {
      replace(blank(getDraft(),size),'New card ready.');
    }
  }
  $('#saved-cards-open').addEventListener('click',()=>open());
  $('#save-card').addEventListener('click',()=>{open();$('#saved-card-name').focus();$('#saved-card-name').select();});
  $('#new-card').addEventListener('click',()=>startNew(getDraft().size));
  $('#saved-card-form').addEventListener('submit',event=>{
    event.preventDefault();if(!hasContent(getDraft()))return;
    write(()=>{
      if(newSize!==null && inRoom())throw new Error('Leave the room before starting a new card.');
      const current=getDraft();store.save(current,limitText($('#saved-card-name').value,100));
      if(newSize!==null) {
        replace(blank(current,newSize),'Previous card saved. New card ready.');dialog.close();
      }else notify('Card saved in this browser.');
    });
  });
  function withoutSaving(mode) {
    if(!dialog.open || newSize===null || inRoom() || (mode==='trim' && !resizeRequested))return;
    const current=getDraft(),next=mode==='trim'?changeGrid(current,newSize,{trim:true}):blank(current,newSize);
    // Cancel any queued Save before applying this explicitly non-saving choice.
    generation++;
    replace(next,mode==='trim'?'Entries trimmed to fit. Undo is available.':'Draft discarded. New card ready; Undo is available.');dialog.close();
  }
  $('#saved-card-discard').addEventListener('click',()=>withoutSaving('discard'));
  $('#saved-card-trim').addEventListener('click',()=>withoutSaving('trim'));
  for(const button of dialog.querySelectorAll('[data-saved-close]'))button.addEventListener('click',()=>{generation++;dialog.close();});
  dialog.addEventListener('cancel',()=>{generation++;});
  dialog.addEventListener('close',()=>{if(!dialog.open){newSize=null;resizeRequested=false;generation++;}});
  window.addEventListener('storage',event=>{if(event.key===SAVED_CARDS_KEY && dialog.open)refresh();});
  return {startNew};
}
