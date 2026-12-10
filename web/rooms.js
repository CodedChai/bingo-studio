import { RoomClient, RoomDraftSync, roomRequest, ownPlayer, captureRoomRoute } from './room-client.js';
import { fitRoomDraft, roomEditorPolicy, toggleRoomReady } from './room-editor.js';
import { markedCardSVG } from './room-art.js';
import { RoomMotion } from './room-motion.js';
import { onThemeFontsChange, themeFontsGeneration } from './theme-fonts.js';

const $ = selector => document.querySelector(selector);
const clone = value => JSON.parse(JSON.stringify(value));
const blank = (size,free,theme='ink') => ({title:'',size,free,theme,cells:Array(size*size).fill('')});
const node = (tag,text,className) => {const el=document.createElement(tag);if(text!==undefined) el.textContent=text;if(className) el.className=className;return el;};
function showError(selector,error) {const el=$(selector);el.textContent=error?.message || String(error || '');el.hidden=!error;}
function svgNode(card,prefix,seed) {
  const parsed=new DOMParser().parseFromString(markedCardSVG(card,{prefix,seed}),'image/svg+xml');
  if(parsed.querySelector('parsererror')) throw new Error('Card artwork could not be rendered.');
  return document.importNode(parsed.documentElement,true);
}
function renderArt(target,card,prefix,seed='') {
  const stamp=JSON.stringify(card)+seed+':'+themeFontsGeneration();
  if(target._roomStamp===stamp) return;
  target.replaceChildren(svgNode(card,prefix,seed));target._roomStamp=stamp;
}
function randomCode() {
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes,b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join('');
}
function linkFor(code,token) {const url=new URL(location.href);url.hash=token?`/recover/${code}/${token}`:`/room/${code}`;return url.href;}
async function copyText(text) {
  if(!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable. Select and copy the link or text manually.');
  await navigator.clipboard.writeText(text);
}

export function mountRooms(editor) {
  let client=null,sync=null,snapshot=null,transport='connected',view='table',privateToken=null,mode='create',info=null,infoCode=null,selectedPlayer=null;
  let gallerySequence=0;
  let generatedCode='',routeGeneration=0,entryBusy=false,cacheKey=null,restored=false,previousRound=null,markUndo=null;
  const galleries=new Map(),members=new Map(),markDesired=new Map();
  const motion=new RoomMotion({emit:motionEvent});
  // Resync as soon as a phone is unlocked, the tab returns, or the network is back.
  let hiddenAt=document.visibilityState==='hidden'?Date.now():0;
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden') {hiddenAt=Date.now();return;}
    const awayMs=hiddenAt?Date.now()-hiddenAt:0;hiddenAt=0;
    client?.resume({awayMs});
  });
  window.addEventListener('online',()=>client?.resume({awayMs:Infinity}));
  window.addEventListener('pageshow',event=>{if(event.persisted) client?.resume({awayMs:Infinity});});
  // Repaint visible room cards once a theme font that they wait on arrives.
  let fontRepaint=0;
  onThemeFontsChange(()=>{
    if(fontRepaint || !snapshot) return;
    fontRepaint=requestAnimationFrame(()=>{fontRepaint=0;if(!snapshot) return;renderGallery();if($('#room-card-dialog').open) updateFullCard();if($('#room-review-dialog').open) renderReview();});
  });
  const liveHelp=node('span','Tap or click a square when it happens. Only you mark your card.','room-live-help');
  liveHelp.hidden=true;$('.canvas-help').append(liveHelp);
  const own=()=>ownPlayer(snapshot);
  const hasPending=()=>!!sync?.pending || !!client?.pending;
  const policy=()=>roomEditorPolicy(snapshot,own(),!!sync?.conflict,!!sync?.pending);
  const hooks=()=>({policy:policy(),card:own()?.card || {draft:blank(snapshot.room.size,snapshot.room.free),marks:[],winningLines:[]},onDraft:editDraft,onTheme:changeTheme,onMark:mark,hasPending});
  function cachePending() {
    if(!cacheKey || !sync) return;
    try {
      if(sync.pending) localStorage.setItem(cacheKey,JSON.stringify({roomId:sync.guard?.id,roundId:sync.guard?.roundId,baseCardRevision:sync.baseCardRevision,draft:sync.pending}));
      else localStorage.removeItem(cacheKey);
    } catch { if(sync.pending) editor.notify('Pending room copy could not be kept on this device. Copy it before leaving.'); }
  }
  function restorePending() {
    if(restored || !sync || !snapshot) return;restored=true;
    cacheKey=`bingo-studio.room-pending.v1.${snapshot.room.code}.${snapshot.you.playerId}`;
    try {
      const cached=JSON.parse(localStorage.getItem(cacheKey));
      if(cached?.roomId===snapshot.room.id && cached.draft) {
        sync.pending=clone(cached.draft);sync.baseCardRevision=cached.baseCardRevision;sync.guard={id:cached.roomId,roundId:cached.roundId};
        sync.conflict=new Error('A pending copy from an earlier visit is available. Review it before reapplying.');
      }
    } catch {}
  }
  function saveChanged() {cachePending();if(snapshot && sync) refresh();}
  function editDraft(draft) {
    if(!sync || !policy().editable) return;
    sync.edit(draft);
  }
  function failure(error) {showError('#room-error',error);}
  async function run(type,payload={}) {
    showError('#room-error',null);
    try {return await client.command(type,payload);} catch(error) {failure(error);throw error;}
  }
  function act(action) {Promise.resolve().then(action).catch(failure);}
  async function changeTheme(theme) {
    if(!policy().themeAllowed) return;
    try {
      await sync.flush();
      await run('change_theme',{theme});
    } catch(error) {failure(error);}
  }
  async function mark(index) {
    if(!policy().markable || !own().card.draft.cells[index]?.trim()) return;
    const before=markDesired.has(index)?markDesired.get(index).value:!!own().card.marks[index],value=!before;
    const entry={value};markDesired.set(index,entry);markUndo={index,value:before};
    const cell=$('#grid').children[index];
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) {cell.classList.remove('room-pop');void cell.offsetWidth;cell.classList.add('room-pop');}
    cell.querySelector('button')?.setAttribute('aria-pressed',String(value));
    $('#room-mark-undo').hidden=false;
    try {await run('set_mark',{index,value});}
    catch(error) {failure(error);}
    finally {if(markDesired.get(index)===entry) markDesired.delete(index);refresh();}
  }
  function refresh() {
    if(!snapshot || !sync) return;
    const player=own(),pending=!!sync.pending,conflict=!!sync.conflict;
    const live=snapshot.room.phase!=='lobby';
    $('#room-layout').dataset.phase=snapshot.room.phase;liveHelp.hidden=!live;
    const status=conflict?'Review pending copy':transport==='offline'?'Offline · changes wait for reconnection':pending || client.pending?'Saving room changes…':transport==='http-saved'?'Saved via HTTP · live updates unavailable; reconnecting':transport==='http'?'Live updates unavailable · refreshing on reconnect':transport==='saved'?'Saved in room':transport==='connected'?'Connected to room':transport==='connecting'?'Connecting to live room…':transport==='http-saving'?'Saving via HTTP · live updates unavailable':transport;
    $('#room-status').textContent=status;editor.status(status);$('#room-retry').hidden=!['offline','http','http-saved','http-saving'].includes(transport);
    $('#room-name').textContent=snapshot.room.name;
    $('#room-code').textContent=`ROOM ${snapshot.room.code} · ${snapshot.room.phase.toUpperCase()}`;
    $('#room-description').textContent=`${player?.name || 'Guest'} · ${snapshot.room.size} × ${snapshot.room.size}${snapshot.room.free?' · free center':''} · ${snapshot.room.joiningOpen?'Joining open':'Joining closed'}${snapshot.you.role==='spectator'?' · Watching as a spectator':''}${snapshot.room.expiresAt?` · Expires ${new Date(snapshot.room.expiresAt).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})} if unused for 30 days`:''}`;
    $('#room-ready').hidden=snapshot.you.role!=='player' || snapshot.room.phase!=='lobby';
    $('#room-ready').textContent=player?.ready?'Edit again':'Ready';$('#room-ready').disabled=!policy().readyAllowed;
    $('#room-mark-undo').disabled=!policy().markable;
    $('#room-conflict').hidden=!conflict;$('#room-conflict-reason').textContent=sync.conflict?.message || '';
    $('#room-host').hidden=!snapshot.you.host;
    $('#room-phase').textContent=snapshot.room.phase==='lobby'?'Start game':'Finish game';$('#room-phase').hidden=snapshot.room.phase==='finished';
    $('#room-reset').hidden=snapshot.room.phase==='lobby';$('#room-joining').textContent=snapshot.room.joiningOpen?'Close joining':'Open joining';
    $('#room-mine').disabled=snapshot.you.role==='spectator';$('#room-table').disabled=snapshot.you.role==='spectator';
    if(snapshot.you.role==='spectator') view='everyone';
    updateView();
    const standings=snapshot.standings;
    $('#room-standings').hidden=!live;
    const list=$('#room-standings-list');list.replaceChildren();
    const ordinal=n=>`${n}${n%100>=11 && n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10] || 'th')}`;
    const place=standings?.places.find(entry=>entry.playerId===snapshot.you.playerId);
    $('#room-place').textContent=!standings?.available?'Winning order is unavailable for this round. Ordering starts next round.':snapshot.you.role==='spectator'?'Round standings':place?`Your place: ${ordinal(place.place)}`:snapshot.room.phase==='finished'?'No bingo this round.':standings.places.length?'Waiting for your first bingo.':'No bingos yet.';
    for(const entry of standings?.places || []) {const li=document.createElement('li');li.textContent=`${ordinal(entry.place)} · ${entry.name}`;list.append(li);}
    const card=player?.card;
    if(card) {
      // Pending input takes precedence over broadcasts, including our own older ack.
      editor.display(sync.pending || card.draft,hooks());
      if(live) {
        const total=card.draft.size ** 2, center=card.draft.free && card.draft.size%2 ? Math.floor(total/2) : -1;
        const marked=card.draft.cells.reduce((n,text,i)=>n+(i===center || (!!text.trim() && !!card.marks[i]) ? 1 : 0),0);
        $('#filled-count').textContent=`${marked} of ${total} marked`;$('#progress').style.width=`${marked/total*100}%`;
      }
      markDesired.forEach(({value},index)=>$('#grid').children[index]?.querySelector('button')?.setAttribute('aria-pressed',String(value)));
    }
    renderGallery();renderMembers();
    if($('#room-card-dialog').open) updateFullCard();
    if($('#room-review-dialog').open) renderReview();
  }
  function updateView() {
    $('#room-spoiler-help').hidden=snapshot.room.phase!=='lobby';
    const everyone=view==='everyone',table=view==='table';
    $('#room-layout').dataset.view=view;
    $('#room-gallery-panel').hidden=view==='mine';$('#room-gallery').hidden=view==='mine';
    $('.workspace').hidden=everyone;$('.export-bar').hidden=everyone;
    for(const name of ['table','mine','everyone']) $(`#room-${name}`).setAttribute('aria-pressed',String(view===name));
    galleries.forEach((entry,id)=>{entry.article.classList.toggle('room-table-excluded',table && (id===snapshot.you.playerId || !snapshot.players.find(p=>p.id===id)?.card));});
    // The empty message is useful only when no other player has a card.
    $('#room-gallery-empty').hidden=!table || snapshot.players.some(p=>p.id!==snapshot.you.playerId && p.card);
  }
  function renderGallery() {
    const active=new Set();
    snapshot.players.forEach(player=>{
      active.add(player.id);let entry=galleries.get(player.id);
      if(!entry) {
        const article=node('article',undefined,'room-player'),heading=node('h3'),status=node('p'),button=node('button',undefined,'room-card-thumbnail'),art=node('span'),caption=node('span','View full card','sr-only');
        button.type='button';button.append(art,caption);button.addEventListener('click',()=>{selectedPlayer=player.id;updateFullCard();$('#room-card-dialog').showModal();});
        article.append(heading,status,button);entry={article,heading,status,button,art,prefix:`gallery-${++gallerySequence}`};galleries.set(player.id,entry);$('#room-gallery').append(article);
      }
      entry.article.classList.toggle('room-table-excluded',view==='table' && (player.id===snapshot.you.playerId || !player.card));
      entry.heading.textContent=`${player.name}${player.id===snapshot.room.hostId?' · Host':''}`;
      const card=player.card,progress=card?card.marks.filter((value,i)=>value && (card.draft.cells[i]?.trim() || (card.draft.free && card.draft.size%2 && i===Math.floor(card.draft.cells.length/2)))).length:0;
      entry.status.textContent=`${player.online?'Online':'Away'} · ${player.role==='spectator'?'Spectator':snapshot.room.phase==='lobby'?(player.ready?'Ready':'Editing'):`${progress} marked`}${card?.bingoAwarded?' · BINGO!':''}`;
      entry.button.hidden=!card;
      if(card) {entry.button.setAttribute('aria-label',card.redacted?`View ${player.name}’s concealed card; covered squares are filled, blank squares are empty`:`View ${player.name}’s card, ${progress} marked`);renderArt(entry.art,card,entry.prefix,player.id);}
    });
    galleries.forEach((entry,id)=>{if(!active.has(id)){entry.article.remove();galleries.delete(id);}});
  }
  function renderMembers() {
    if(!snapshot.you.host) return;
    const active=new Set();
    snapshot.players.filter(p=>p.id!==snapshot.room.hostId).forEach(player=>{
      active.add(player.id);let row=members.get(player.id);
      if(!row) {
        const element=node('div',undefined,'room-member-row'),label=node('span'),transfer=node('button','Make host','text-button'),remove=node('button','Remove','text-button');
        transfer.type=remove.type='button';
        transfer.addEventListener('click',()=>editor.confirm('Transfer hosting?',`Give ${snapshot.players.find(p=>p.id===player.id)?.name || 'this guest'} the host controls? You will remain in the room.`,'Transfer host',()=>act(()=>run('transfer_host',{playerId:player.id}))));
        remove.addEventListener('click',()=>editor.confirm('Remove this guest?','This deletes their room card and revokes their access. A guest can join again while joining is open.','Remove guest',()=>act(()=>run('remove_player',{playerId:player.id,confirm:true}))));
        element.append(label,transfer,remove);row={element,label};members.set(player.id,row);$('#room-members').append(element);
      }
      row.label.textContent=player.name;
    });
    members.forEach((row,id)=>{if(!active.has(id)){row.element.remove();members.delete(id);}});
  }
  function updateFullCard() {
    const player=snapshot.players.find(p=>p.id===selectedPlayer);
    $('#room-card-name').textContent=player?`${player.name}’s card`:'Guest left the room';
    if(player?.card) renderArt($('#room-card-view'),player.card,'full-card',player.id);else $('#room-card-view').replaceChildren();
  }
  function renderReview() {
    if(!sync.pending) {$('#room-review-dialog').close();return;}
    renderArt($('#room-review-pending'),{draft:sync.pending,marks:[],winningLines:[]},'review-pending');
    if(own()?.card) renderArt($('#room-review-server'),own().card,'review-saved');
    const allowed=snapshot.room.phase==='lobby' && !own()?.ready && snapshot.you.role==='player';
    $('#room-reapply').disabled=!allowed;
    $('#room-reapply-note').textContent=allowed?'Reapply replaces the whole saved card with this pending copy.':'Reapply is available in the lobby after Edit again. Copy your pending predictions to keep them.';
  }
  function motionEvent(event) {
    if(event.kind==='mark' && event.animate) {
      const cell=$('#grid').children[event.index];if(cell){cell.classList.remove('room-pop');void cell.offsetWidth;cell.classList.add('room-pop');}
    } else if(event.kind==='line') {
      if(event.animate) event.indices.forEach(index=>{const cell=$('#grid').children[index];if(cell){cell.classList.remove('room-line');void cell.offsetWidth;cell.classList.add('room-line');}});
      else editor.notify('A line is complete!');
    } else if(event.kind==='bingo') {
      if(!event.own) {const name=snapshot?.players.find(p=>p.id===event.playerId)?.name || 'A guest';editor.notify(`${name} got BINGO!`);return;}
      const target=$('#room-celebration');target.replaceChildren(node('strong','BINGO!'),node('span','You called it.'));target.hidden=false;
      if(event.animate) {
        target.classList.add('room-celebrate');
        for(let i=0;i<18;i++){const particle=node('i');particle.style.setProperty('--n',i);particle.setAttribute('aria-hidden','true');target.append(particle);}
      } else target.classList.remove('room-celebrate');
      clearTimeout(target._timer);target._timer=setTimeout(()=>{target.hidden=true;target.replaceChildren();},3000);
    }
  }
  async function enterRoom(data,code) {
    if(client) return;
    if(data.snapshot?.protocolVersion!==1) throw new Error('Room response was incomplete or outdated. Please reload and try again.');
    snapshot=data.snapshot;privateToken=data.recoveryToken || null;transport='connecting';view=snapshot.you.role==='spectator'?'everyone':'table';restored=false;previousRound=snapshot.room.roundId;
    client=new RoomClient({code,
      onSnapshot:(next,meta)=>{
        snapshot=next;restorePending();
        if(previousRound!==snapshot.room.roundId) {markDesired.clear();markUndo=null;$('#room-mark-undo').hidden=true;previousRound=snapshot.room.roundId;}
        if(sync.pending && (snapshot.room.phase!=='lobby' || own()?.ready) && !sync.saving) sync.conflict=new Error('The room locked before this copy was saved. Review or copy your pending predictions.');
        refresh();motion.snapshot(next,meta);
      },
      onStatus:status=>{transport=status;refresh();},onAchievement:event=>motion.achievement(event),
      onDeleted:()=>{failure(new Error('The host deleted this room. Your standalone draft is safe. Copy any pending predictions before leaving.'));}
    });
    sync=new RoomDraftSync(client,{onChange:saveChanged});
    editor.enter(hooks());
    $('#room-shell').hidden=false;$('#play-friends').hidden=true;
    history.replaceState(null,'',linkFor(code));$('#room-entry').close();
    try {await client.start(snapshot);if(privateToken) openAccess();}
    catch(error) {transport=error.message;refresh();failure(error);}
  }
  function leaveNow() {
    routeGeneration++;cachePending();sync?.dispose();client?.stop();client=null;sync=null;snapshot=null;privateToken=null;cacheKey=null;
    markDesired.clear();markUndo=null;$('#room-mark-undo').hidden=true;
    $('#room-standings').hidden=true;$('#room-place').textContent='';$('#room-standings-list').replaceChildren();
    galleries.clear();members.clear();$('#room-gallery').replaceChildren();$('#room-gallery-panel').hidden=true;delete $('#room-layout').dataset.view;delete $('#room-layout').dataset.phase;liveHelp.hidden=true;$('#room-members').replaceChildren();$('#room-shell').hidden=true;$('#room-gallery').hidden=true;$('#play-friends').hidden=false;
    $('.workspace').hidden=false;$('.export-bar').hidden=false;$('#room-celebration').hidden=true;
    editor.exit();const url=new URL(location.href);url.hash='';history.replaceState(null,'',url);$('#play-friends').focus({preventScroll:true});
  }
  function askLeave(action=leaveNow) {
    if(hasPending()) editor.confirm('Leave with changes pending?','Your pending prediction copy stays separately on this device for review. Unacknowledged marks or other commands may not have saved. Stay and reconnect to finish saving, or leave explicitly.','Leave room',action);
    else action();
  }
  function openAccess() {
    $('#room-private-link').value=privateToken?linkFor(snapshot.room.code,privateToken):'';
    $('#room-private-copy').disabled=!privateToken;
    $('#room-access-note').textContent=privateToken?'This private link is shown only in this session. Copy and keep it somewhere private.':'This browser is remembered, but the old private token cannot be retrieved. Rotate to get a new link.';
    $('#room-access').showModal();
  }
  let entryValidated=false, entryOpened=false;
  const entryFields=[
    {input:'#room-entry-code', error:'#room-code-error', help:'room-code-help', message:()=>/^[A-Z0-9]{4,12}$/.test($('#room-entry-code').value.trim().toUpperCase())?'':'Room code: use 4–12 letters or numbers.'},
    {input:'#room-entry-player', error:'#room-player-error', message:()=>$('#room-entry-player').value.trim()?'':'Your guest name is required.'},
    {input:'#room-entry-name', error:'#room-name-error', message:()=>mode==='create' && !$('#room-entry-name').value.trim()?'Event name is required.':''}
  ];
  function renderEntryValidation() {
    const errors=[];
    for(const field of entryFields) {
      const input=$(field.input), error=$(field.error), message=entryValidated?field.message():'';
      if(error.textContent!==message) error.textContent=message;
      error.hidden=!message;
      if(message) {input.setAttribute('aria-invalid','true');errors.push({input,message});}
      else input.removeAttribute('aria-invalid');
      const described=[field.help,message?error.id:null].filter(Boolean).join(' ');
      if(described) input.setAttribute('aria-describedby',described);else input.removeAttribute('aria-describedby');
    }
    const summary=$('#room-entry-validation'), text=errors.map(error=>error.message).join(' ');
    if(summary.textContent!==text) summary.textContent=text;
    summary.hidden=!text;
    return errors;
  }
  function clearEntryValidation() {entryValidated=false;renderEntryValidation();}
  function setMode(next) {
    mode=next;clearEntryValidation();info=null;infoCode=null;$('#room-entry-info').hidden=true;
    $('#room-create-tab').setAttribute('aria-pressed',String(mode==='create'));$('#room-join-tab').setAttribute('aria-pressed',String(mode==='join'));
    $('#room-create-fields').hidden=mode!=='create';$('#room-entry-name').required=mode==='create';
    $('#room-entry-name').disabled=mode!=='create';
    $('#room-entry-submit').textContent=mode==='create'?'Create room':'Look up room';showError('#room-entry-error',null);
  }
  function openEntry(next='create',code='') {
    const draft=editor.getDraft();setMode(next);
    if(code) $('#room-entry-code').value=code;
    else if(!entryOpened) {generatedCode=next==='create'?randomCode():'';$('#room-entry-code').value=generatedCode;}
    entryOpened=true;
    $('#room-entry-size').value=String(draft.size);$('#room-entry-free').checked=draft.free;$('#room-entry-free').disabled=draft.size===4;
    $('#room-entry-source').value='blank';$('#room-entry').showModal();
    (code?$('#room-entry-player'):$('#room-entry-code')).focus();
  }
  async function lookup() {
    const code=$('#room-entry-code').value.trim().toUpperCase();
    if(!/^[A-Z0-9]{4,12}$/.test(code)) throw new Error('Use a room code with 4–12 letters or numbers.');
    const data=await roomRequest(`/api/rooms/${code}/info`);info=data.room;infoCode=code;
    $('#room-entry-info').textContent=`${info.name} · ${info.size} × ${info.size}${info.free?' · Free center':''} · ${info.phase}${info.joiningOpen?'':' · Joining closed'}. ${info.phase==='lobby'?'Join with your own card.':'New guests watch as spectators.'}`;
    $('#room-entry-info').hidden=false;$('#room-entry-submit').textContent='Join room';return info;
  }
  async function submitEntry(event) {
    event.preventDefault();if(entryBusy) return;
    entryValidated=true;const errors=renderEntryValidation();
    if(errors.length) {errors[0].input.focus({preventScroll:true});errors[0].input.scrollIntoView({block:'nearest'});return;}
    entryBusy=true;$('#room-entry-submit').disabled=true;
    $('#room-entry').querySelectorAll('.room-close').forEach(button=>button.disabled=true);
    const generation=routeGeneration;
    showError('#room-entry-error',null);
    try {
      const code=$('#room-entry-code').value.trim().toUpperCase(),playerName=$('#room-entry-player').value.trim();$('#room-entry-code').value=code;
      if(!playerName) throw new Error('Choose a guest name. Names identify cards; your private link controls access.');
      if(mode==='join' && infoCode!==code) {await lookup();return;}
      const size=mode==='create'?Number($('#room-entry-size').value):info.size,free=mode==='create'?$('#room-entry-free').checked && size%2===1:info.free;
      const draft=$('#room-entry-source').value==='copy'?fitRoomDraft(editor.getDraft(),size,free):blank(size,free,editor.getDraft().theme);
      const body=mode==='create'?{code,name:$('#room-entry-name').value.trim(),playerName,size,free,draft}:{playerName,...(info.phase==='lobby'?{draft}:{})};
      let data;
      try {data=await roomRequest(mode==='create'?'/api/rooms':`/api/rooms/${code}/join`,{method:'POST',body});}
      catch(error) {
        if(mode==='create' && code===generatedCode && error.status===409) {
          generatedCode=randomCode();$('#room-entry-code').value=generatedCode;throw new Error('That suggested code was just taken. A fresh code is ready; create again.');
        }
        throw error;
      }
      if(generation===routeGeneration) await enterRoom(data,code);
    } catch(error) {showError('#room-entry-error',error);}
    finally {entryBusy=false;$('#room-entry-submit').disabled=false;$('#room-entry').querySelectorAll('.room-close').forEach(button=>button.disabled=false);}
  }
  async function route(capturedRoute) {
    const generation=++routeGeneration,route=capturedRoute || captureRoomRoute(location.href,url=>history.replaceState(null,'',url));
    if(!route) {
      if(client) {history.replaceState(null,'',linkFor(snapshot.room.code));askLeave();}
      return;
    }

    if(client) {
      if(route.code===snapshot.room.code && !route.token) return;
      history.replaceState(null,'',linkFor(snapshot.room.code));
      askLeave(()=>{leaveNow();history.replaceState(null,'',linkFor(route.code));routeHandler(route);});return;
    }
    try {
      const data=await roomRequest(`/api/rooms/${route.code}${route.token?'/recover':''}`,route.token?{method:'POST',body:{token:route.token}}:{});
      if(generation!==routeGeneration) return;
      if(route.token) data.recoveryToken=route.token;
      await enterRoom(data,route.code);
    } catch(error) {
      if(generation!==routeGeneration) return;
      openEntry('join',route.code);
      showError('#room-entry-error',route.token?new Error(`Recovery failed. ${error.message} Use a valid private link or join with a new guest name.`):error.status===401?null:error);
    }
  }
  function routeHandler(captured){route(captured?.code?captured:undefined).catch(error=>editor.notify(error.message));}

  $('#play-friends').addEventListener('click',()=>openEntry());
  document.querySelectorAll('.room-close').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
  $('#room-create-tab').addEventListener('click',()=>{if(!entryBusy)setMode('create');});$('#room-join-tab').addEventListener('click',()=>{if(!entryBusy)setMode('join');});
  $('#room-entry-code').addEventListener('input',()=>{infoCode=null;if(mode==='join')$('#room-entry-submit').textContent='Look up room';});
  $('#room-entry-size').addEventListener('change',()=>{$('#room-entry-free').disabled=$('#room-entry-size').value==='4';if($('#room-entry-free').disabled)$('#room-entry-free').checked=false;});
  for(const field of entryFields) $(field.input).addEventListener('input',()=>{if(entryValidated) renderEntryValidation();});
  $('#room-entry-form').addEventListener('submit',submitEntry);
  $('#room-entry').addEventListener('cancel',event=>{if(entryBusy)event.preventDefault();});
  $('#room-entry').addEventListener('click',event=>{if(entryBusy && event.target===$('#room-entry')){event.preventDefault();event.stopImmediatePropagation();}},true);
  $('#room-entry').addEventListener('close',()=>{clearEntryValidation();if(!client){routeGeneration++;const url=new URL(location.href);url.hash='';history.replaceState(null,'',url);}});
  $('#room-invite').addEventListener('click',()=>act(async()=>{await copyText(linkFor(snapshot.room.code));editor.notify('Room invite copied. Share it with your friends.');}));
  $('#room-access-open').addEventListener('click',openAccess);
  $('#room-private-copy').addEventListener('click',()=>act(async()=>{await copyText($('#room-private-link').value);editor.notify('Private recovery link copied. Keep it to yourself.');}));
  $('#room-rotate').addEventListener('click',()=>{
    $('#room-access').close();editor.confirm('Rotate your private link?','The old recovery link and other affected browser sessions will stop working. This browser keeps access.','Rotate link',()=>act(async()=>{const data=await client.request('/access',{method:'POST',body:{action:'rotate_recovery'}});privateToken=data.recoveryToken;client.accept(data.snapshot);openAccess();}));
  });
  $('#room-leave').addEventListener('click',()=>askLeave());$('#room-retry').addEventListener('click',()=>act(()=>client.reconnect()));
  $('#room-table').addEventListener('click',()=>{view='table';updateView();});$('#room-mine').addEventListener('click',()=>{view='mine';updateView();});$('#room-everyone').addEventListener('click',()=>{view='everyone';updateView();});
  $('#room-ready').addEventListener('click',()=>act(async()=>{
    if(!policy().readyAllowed) return;
    const button=$('#room-ready');button.disabled=true;
    try {await toggleRoomReady(own(),sync,run);} finally {button.disabled=!snapshot || !policy().readyAllowed;}
  }));
  $('#room-phase').addEventListener('click',()=>{
    if(snapshot.room.phase==='lobby') {
      const unready=snapshot.players.filter(p=>p.card && (!p.ready || p.card.draft.cells.some((text,i)=>!(p.card.redacted ? p.card.occupied[i] : text.trim()) && !(p.card.draft.free && p.card.draft.size%2 && i===Math.floor(p.card.draft.cells.length/2)))));
      const start=()=>act(async()=>{await sync.flush();await run('set_phase',{phase:'live'});});
      if(unready.length) editor.confirm('Start with unfinished cards?',`${unready.length} player(s) are incomplete or not Ready: ${unready.map(p=>p.name).join(', ')}. Starting locks all saved predictions; empty squares cannot be marked.`,'Start anyway',start);
      else start();
    } else act(()=>run('set_phase',{phase:'finished'}));
  });
  $('#room-joining').addEventListener('click',()=>act(()=>run('set_joining',{open:!snapshot.room.joiningOpen})));
  $('#room-reset').addEventListener('click',()=>editor.confirm('Return to the lobby?','This clears everyone’s marks, Ready state and bingo awards for a new round. Predictions stay.','Reset round',()=>act(()=>run('set_phase',{phase:'lobby',confirmReset:true}))));
  $('#room-delete').addEventListener('click',()=>editor.confirm('Delete this room?','All room cards and private access will be deleted. Your original standalone card stays safe.','Delete room',()=>act(async()=>{await run('delete_room',{confirm:true});editor.notify('Room deleted.');if(!hasPending())leaveNow();})));
  $('#room-review').addEventListener('click',()=>{renderReview();$('#room-review-dialog').showModal();});
  $('#room-pending-copy').addEventListener('click',()=>act(async()=>{await copyText(JSON.stringify(sync.pending,null,2));editor.notify('Pending card copied, including its title and hidden center text.');}));
  $('#room-use-server').addEventListener('click',()=>{sync.review('server');$('#room-review-dialog').close();refresh();});
  $('#room-reapply').addEventListener('click',()=>act(async()=>{sync.review('reapply');$('#room-review-dialog').close();await sync.flush();refresh();}));
  const undoButton=node('button','Undo last mark','text-button');undoButton.id='room-mark-undo';undoButton.type='button';undoButton.hidden=true;$('.room-navigation').append(undoButton);
  undoButton.addEventListener('click',()=>act(async()=>{
    if(!markUndo || !policy().markable) return;
    const payload=markUndo;markUndo=null;undoButton.hidden=true;await run('set_mark',payload);
  }));
  window.addEventListener('hashchange',routeHandler);routeHandler();
  return {hasPending};
}
