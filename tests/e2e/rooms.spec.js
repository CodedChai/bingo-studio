// Black-box acceptance tests: public UI/API only; no production-module imports,
// stubbed API responses or direct database/local-pending-state writes.
// Transport faults are injected at the browser network boundary only.
import { test as base, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';

const test=base.extend({
  guests:async({browser,baseURL},use)=>{
    if(new URL(baseURL).hostname!=='127.0.0.1') throw new Error('Destructive acceptance tests are restricted to the isolated loopback app.');
    const contexts=[],errors=[];
    const guest=async(options={})=>{
      const context=await browser.newContext({baseURL,viewport:{width:1280,height:1000},...options});
      contexts.push(context);context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
      const page=await context.newPage();return {context,page};
    };
    try {await use(guest);expect(errors,'Uncaught browser errors').toEqual([]);}
    finally {for(const context of contexts) await context.close();}
  }
});
const own=s=>s.players.find(p=>p.id===s.you.playerId);
async function open(guest){await guest.page.goto('/');await expect(guest.page.locator('#card-art svg')).toBeVisible();}
async function prepare(guest,name='Host',size=3){
  const p=guest.page;await open(guest);
  await p.locator(`#size-options button[data-size="${size}"]`).click();
  await p.locator('#card-title').fill(`${name} predictions`);
  for(let i=0;i<size*size;i++) await p.locator(`#grid textarea[data-index="${i}"]`).fill(`${name} prediction ${i+1}`);
  await expect(p.locator('#download')).toBeEnabled();
}
async function access(guest){
  const p=guest.page;await expect(p.locator('#room-access')).toBeVisible();
  const link=await p.locator('#room-private-link').inputValue();
  expect(/#\/recover\/[A-Z0-9]+\/[A-Za-z0-9_-]{43}$/.test(link),'Private link shape').toBe(true);
  await p.getByRole('button',{name:'Close access',exact:true}).click();return link;
}
async function create(guest,{size=3,free=false,copy=true}={}){
  const p=guest.page;await p.locator('#play-friends').click();
  const code=await p.locator('#room-entry-code').inputValue();
  await p.locator('#room-entry-player').fill('Host');await p.locator('#room-entry-name').fill('Acceptance test');
  await p.locator('#room-entry-size').selectOption(String(size));
  if(size%2) await p.locator('#room-entry-free').setChecked(free);
  await p.locator('#room-entry-source').selectOption(copy?'copy':'blank');
  await p.locator('#room-entry-submit').click();const recovery=await access(guest);
  await expect(p.locator('#room-status')).toContainText(/Connected|Saved/);return {code,recovery};
}
async function join(guest,room,name='Guest',{copy=true}={}){
  const p=guest.page;await p.locator('#play-friends').click();await p.locator('#room-join-tab').click();
  await p.locator('#room-entry-code').fill(room.code);await p.locator('#room-entry-player').fill(name);
  await p.locator('#room-entry-source').selectOption(copy?'copy':'blank');
  await p.locator('#room-entry-submit').click();await expect(p.locator('#room-entry-submit')).toHaveText('Join room');
  await p.locator('#room-entry-submit').click();return access(guest);
}
async function recover(guest,link){
  // Navigate as a user opening a private link, without putting it in trace files.
  await open(guest);await guest.page.evaluate(url=>location.assign(url),link);
  await expect(guest.page.locator('#room-shell')).toBeVisible();
  await access(guest);await expect(guest.page).toHaveURL(/#\/room\/[A-Z0-9]+$/);
}
async function httpOnly(guest){
  // Refuse the WS transport at the browser boundary; all reads/writes still go
  // to the actual HTTP backend. This never fabricates a snapshot or ACK.
  await guest.page.routeWebSocket('**/api/rooms/*/live',socket=>socket.close({code:1013,reason:'Acceptance-test transport outage'}));
  const cdp=await guest.context.newCDPSession(guest.page);
  return cdp;
}
async function state(guest,room){
  return guest.page.evaluate(async code=>{const r=await fetch(`/api/rooms/${code}`,{cache:'no-store'});return {status:r.status,...await r.json()};},room.code);
}
async function snapshot(guest,room){const data=await state(guest,room);expect(data.status).toBe(200);return data.snapshot;}
async function command(guest,room,type,payload,extra={}){
  const s=await snapshot(guest,room);
  const envelope={opId:randomUUID(),roomId:s.room.id,roundId:s.room.roundId,type,payload,...extra};
  return guest.page.evaluate(async({code,envelope})=>{const r=await fetch(`/api/rooms/${code}/commands`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(envelope)});return {status:r.status,...await r.json()};},{code:room.code,envelope});
}
async function ready(guest){await guest.page.locator('#room-ready').click();await expect(guest.page.locator('#room-ready')).toHaveText('Edit again');}
async function hostControl(guest,id){
  const details=guest.page.locator('#room-host');if(!await details.getAttribute('open')) {if(!await details.evaluate(e=>e.open)) await details.locator('summary').click();}
  await guest.page.locator(id).click();
}
async function confirm(guest){await expect(guest.page.locator('#confirm-dialog')).toBeVisible();await guest.page.locator('#confirm-action').click();}
async function start(guest){await hostControl(guest,'#room-phase');if(await guest.page.locator('#confirm-dialog').isVisible()) await confirm(guest);await expect(guest.page.locator('#room-code')).toContainText('LIVE');}
async function mark(guest,index,value=true){
  const b=guest.page.getByRole('button',{name:new RegExp(`^Square ${index+1}:`)});
  await b.click();await expect(b).toHaveAttribute('aria-pressed',String(value));
  await expect.poll(async()=>own((await state(guest,{code:(await guest.page.locator('#room-code').textContent()).split(' ')[1]})).snapshot).card.marks[index]).toBe(value);
}
async function png(guest,testInfo,name){
  const event=guest.page.waitForEvent('download');await guest.page.locator('#download').click();const d=await event;
  const path=testInfo.outputPath(name);await d.saveAs(path);const bytes=await readFile(path);
  expect(bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
  expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1600,1900]);return bytes;
}
async function onePagePDF(guest,testInfo,name,format='A4'){
  const path=testInfo.outputPath(name);await guest.page.pdf({path,format,printBackground:true,displayHeaderFooter:false});
  const count=(await PDFDocument.load(await readFile(path))).getPageCount();
  expect(count).toBe(1);
}

test('recovered second session invalidates undo and redo after its saved edit',async({guests})=>{
  const host=await guests(),recovered=await guests();await prepare(host);
  const room=await create(host);
  try {
    const p=host.page,cell=p.locator('#grid textarea').first();
    await cell.fill('First session edit');
    await expect(p.locator('#room-status')).toHaveText('Saved in room');
    await p.locator('#undo').click();
    await expect(cell).toHaveValue('Host prediction 1');
    await expect(p.locator('#room-status')).toHaveText('Saved in room');
    await expect(p.locator('#redo')).toBeEnabled();
    await recover(recovered,room.recovery);
    expect((await snapshot(recovered,room)).you.playerId).toBe((await snapshot(host,room)).you.playerId);
    await recovered.page.locator('#grid textarea').first().fill('Saved from recovered session');
    await expect(recovered.page.locator('#room-status')).toHaveText('Saved in room');
    expect(own(await snapshot(recovered,room)).card.draft.cells[0]).toBe('Saved from recovered session');
    await expect(cell).toHaveValue('Saved from recovered session');
    await expect(p.locator('#undo')).toBeDisabled();await expect(p.locator('#redo')).toBeDisabled();
    await p.locator('#theme-open').focus();
    await p.keyboard.press('Control+z');await p.keyboard.press('Control+Shift+z');
    await expect(cell).toHaveValue('Saved from recovered session');
    expect(own(await snapshot(host,room)).card.draft.cells[0]).toBe('Saved from recovered session');
  } finally {
    await hostControl(host,'#room-delete');await confirm(host);
    await expect(host.page.locator('#room-shell')).toBeHidden();
    await expect.poll(async()=>(await state(host,room)).status).toBe(404);
  }
});

test('redo stays isolated across a real room and respects Ready and live locks',async({guests})=>{
  const host=await guests(),guest=await guests();await open(host);
  const p=host.page;
  await p.locator('#example').click();
  await expect(p.locator('#grid textarea').first()).toHaveValue('A surprise sequel');
  await p.locator('#undo').click();await expect(p.locator('#redo')).toBeEnabled();
  const room=await create(host,{copy:false});
  await open(guest);await join(guest,room,'Guest',{copy:false});
  for(let i=0;i<9;i++) await p.locator('#grid textarea').nth(i).fill(`Room square ${i+1}`);
  await expect(p.locator('#room-status')).toHaveText('Saved in room');
  await p.locator('#grid textarea').first().fill('Room prediction');
  await expect(p.locator('#room-status')).toHaveText('Saved in room');
  await p.locator('#undo').click();await expect(p.locator('#grid textarea').first()).toHaveValue('Room square 1');
  await expect(p.locator('#room-status')).toHaveText('Saved in room');
  await expect(p.locator('#redo')).toBeEnabled();
  await ready(host);await expect(p.locator('#undo')).toBeDisabled();await expect(p.locator('#redo')).toBeDisabled();
  await p.locator('#room-ready').click();await expect(p.locator('#room-ready')).toHaveText('Ready');
  await expect(p.locator('#redo')).toBeEnabled();await p.locator('#redo').click();
  await expect(p.locator('#grid textarea').first()).toHaveValue('Room prediction');
  await expect(p.locator('#room-status')).toHaveText('Saved in room');
  await p.locator('#undo').click();await expect(p.locator('#room-status')).toHaveText('Saved in room');
  await expect(p.locator('#redo')).toBeEnabled();await start(host);
  await expect(p.locator('#undo')).toBeDisabled();await expect(p.locator('#redo')).toBeDisabled();
  await hostControl(host,'#room-delete');await confirm(host);await expect(p.locator('#room-shell')).toBeHidden();
  await expect(p.locator('#grid textarea').first()).toHaveValue('');await expect(p.locator('#redo')).toBeEnabled();
  await p.locator('#redo').click();await expect(p.locator('#grid textarea').first()).toHaveValue('A surprise sequel');
});

test('standalone remains guest-first, renders every theme, and exports real PNG/native PDFs',async({guests},info)=>{
  const g=await guests();await prepare(g,'Standalone');
  await expect(g.page.locator('#room-shell')).toBeHidden();
  for(const theme of ['ink','sea','rose','neon','manga','afterhours','blueprint','bubblegum','space','diner','pixel','beach','spooky','western','sweater','torii','deepsea','crayon','casino']){
    await g.page.locator('#theme-open').click();await g.page.locator(`#theme-dialog button[data-theme="${theme}"]`).click();
    await expect(g.page.locator('#theme-dialog')).not.toBeVisible();
    await expect(g.page.locator('#grid textarea')).toHaveCount(9);
    await png(g,info,`standalone-${theme}.png`);
  }
  // Native printing is exercised before the app's Print button.
  await onePagePDF(g,info,'native-a4.pdf');await onePagePDF(g,info,'native-letter.pdf','Letter');
  await g.page.reload();await expect(g.page.locator('#card-title')).toHaveValue('Standalone predictions');
  await expect(g.page.locator('#grid textarea').first()).toHaveValue('Standalone prediction 1');
});

test('isolated guests, self-marks, server authority, lifecycle, recovery rotation and exports',async({guests},info)=>{
  const a=await guests(),b=await guests();await prepare(a,'Host');await prepare(b,'Guest');
  const original=await a.page.evaluate(()=>localStorage.getItem('bingo-studio.draft.v1'));
  const room=await create(a),guestLink=await join(b,room);
  await expect(a.page.locator('.room-player')).toHaveCount(2);
  await expect(b.page.locator('#room-host')).toBeHidden();
  const beforeA=own(await snapshot(a,room)).card.draft,beforeB=own(await snapshot(b,room)).card.draft;
  expect((await command(b,room,'set_phase',{phase:'live'})).status).toBe(403);
  expect((await command(b,room,'save_card',{playerId:(await snapshot(a,room)).you.playerId,draft:beforeA,expectedCardRevision:0})).status).toBe(400);
  expect(own(await snapshot(a,room)).card.draft).toEqual(beforeA);expect(own(await snapshot(b,room)).card.draft).toEqual(beforeB);
  await ready(a);await ready(b);await start(a);await expect(b.page.locator('#room-code')).toContainText('LIVE');
  await expect(a.page.locator('#card-title')).toHaveAttribute('readonly','');
  const unmarked=await png(a,info,'room-unmarked.png');
  await mark(a,0);await expect(b.page.locator('.room-player').filter({hasText:'Host'})).toContainText('1 marked');
  expect(own(await snapshot(b,room)).card.marks.filter(Boolean)).toHaveLength(0);
  expect((await command(b,room,'save_card',{draft:beforeB,expectedCardRevision:1})).status).toBe(409);
  await mark(b,4);expect(own(await snapshot(a,room)).card.marks.filter(Boolean)).toHaveLength(1);
  await mark(a,1);await mark(a,2);await expect(a.page.locator('#room-celebration')).toBeVisible();
  await expect(a.page.locator('#card-art [data-room-mark]')).toHaveCount(3);
  const marked=await png(a,info,'room-marked.png');expect(marked.equals(unmarked),'Marks must appear in the actual PNG').toBe(false);
  await onePagePDF(a,info,'room-marked-a4.pdf');await expect(a.page.locator('#print-target [data-room-mark]')).toHaveCount(3);
  await a.page.screenshot({path:info.outputPath('live-card.png'),fullPage:true});
  await a.page.waitForTimeout(3100);await a.page.reload();await expect(a.page.locator('#room-code')).toContainText('LIVE');
  await expect(a.page.locator('#room-celebration')).toBeHidden();await expect(a.page.locator('#card-art [data-room-mark]')).toHaveCount(3);
  await a.page.locator('#room-everyone').click();await a.page.locator('.room-player').filter({hasText:'Guest'}).getByRole('button').click();
  await expect(a.page.locator('#room-card-dialog textarea')).toHaveCount(0);await a.page.getByRole('button',{name:'Close card',exact:true}).click();
  const watcher=await guests();await open(watcher);await join(watcher,room,'Watcher',{copy:false});
  await expect(watcher.page.locator('#room-description')).toContainText('spectator');await expect(watcher.page.locator('#room-mine')).toBeDisabled();
  const recovered=await guests();await recover(recovered,guestLink);
  expect((await snapshot(recovered,room)).you.playerId).toBe((await snapshot(b,room)).you.playerId);
  expect((await snapshot(recovered,room)).players).toHaveLength(3);
  await b.page.locator('#room-access-open').click();await b.page.locator('#room-rotate').click();await confirm(b);const newLink=await access(b);
  expect(newLink===guestLink,'Rotation must issue a different private link').toBe(false);
  await expect.poll(async()=>(await state(recovered,room)).status).toBe(401);
  const bad=await guests();await open(bad);await bad.page.evaluate(url=>location.assign(url),guestLink);
  await expect(bad.page.locator('#room-entry-error')).toContainText('Recovery failed');await expect(bad.page).not.toHaveURL(/#\/recover\//);
  const restored=await guests();await recover(restored,newLink);expect((await snapshot(restored,room)).players).toHaveLength(3);
  await hostControl(a,'#room-joining');
  const member=a.page.locator('.room-member-row').filter({hasText:'Guest'});await member.getByRole('button',{name:'Make host'}).click();await confirm(a);
  await expect(b.page.locator('#room-host')).toBeVisible();await expect(a.page.locator('#room-host')).toBeHidden();
  const oldHost=await guests();await recover(oldHost,room.recovery);await expect(oldHost.page.locator('#room-host')).toBeHidden();
  await hostControl(b,'#room-phase');await expect(a.page.locator('#room-code')).toContainText('FINISHED');
  expect((await command(a,room,'set_mark',{index:5,value:true,expectedCardRevision:4})).status).toBe(409);
  await hostControl(b,'#room-reset');await confirm(b);await expect(a.page.locator('#room-code')).toContainText('LOBBY');
  const reset=await snapshot(a,room);expect(reset.players.filter(p=>p.card).every(p=>p.card.marks.every(x=>!x))).toBe(true);
  expect(own(reset).card.draft).toEqual(beforeA);
  await b.page.locator('.room-member-row').filter({hasText:'Watcher'}).getByRole('button',{name:'Remove',exact:true}).click();await confirm(b);
  await expect.poll(async()=>(await state(watcher,room)).status).toBe(401);
  await hostControl(b,'#room-delete');await confirm(b);await expect(b.page.locator('#room-shell')).toBeHidden();
  await expect.poll(async()=>(await state(a,room)).status).toBe(404);
  await a.page.locator('#room-leave').click();await expect(a.page.locator('#card-title')).toHaveValue('Host predictions');
  expect(await a.page.evaluate(()=>localStorage.getItem('bingo-studio.draft.v1'))).toBe(original);
});

test('pending copy restored onto Ready membership can unready, review, and explicitly reapply',async({guests})=>{
  const a=await guests();await prepare(a);const room=await create(a);
  const c=await guests();await httpOnly(c);await recover(c,room.recovery);
  await c.context.setOffline(true);await c.page.locator('#grid textarea').first().fill('Kept offline prediction');
  await c.page.close();await ready(a);
  await c.context.setOffline(false);c.page=await c.context.newPage();await c.page.goto(`/#/room/${room.code}`);
  await expect(c.page.locator('#room-conflict')).toBeVisible();await expect(c.page.locator('#room-ready')).toHaveText('Edit again');
  await expect(c.page.locator('#room-ready')).toBeEnabled();await c.page.locator('#room-ready').click();
  await expect(c.page.locator('#room-ready')).toHaveText('Ready');await expect(c.page.locator('#grid textarea').first()).toHaveValue('Kept offline prediction');
  expect(own(await snapshot(a,room)).card.draft.cells[0]).toBe('Host prediction 1');
  await c.page.locator('#room-review').click();await expect(c.page.locator('#room-reapply')).toBeEnabled();await c.page.locator('#room-reapply').click();
  await expect(c.page.locator('#room-conflict')).toBeHidden();await expect(a.page.locator('#grid textarea').first()).toHaveValue('Kept offline prediction');
});

test('live transition during a real delayed save never marks an unsaved prediction',async({guests})=>{
  const a=await guests();await prepare(a);const room=await create(a);
  const c=await guests();const cdp=await httpOnly(c);await recover(c,room.recovery);
  let held;
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/api/rooms/*/commands',requestStage:'Request'}]});
  cdp.on('Fetch.requestPaused',event=>{held=event.requestId;});
  await c.page.locator('#grid textarea').first().fill('Not yet saved');
  await expect.poll(()=>!!held).toBe(true);
  try {
    await start(a);await expect(c.page.locator('#room-code')).toContainText('LIVE');
    await expect(c.page.locator('#grid textarea').first()).toHaveValue('Not yet saved');
    await expect(c.page.locator('#grid .room-mark-button:not(:disabled)')).toHaveCount(0);
    expect(own(await snapshot(a,room)).card.draft.cells[0]).toBe('Host prediction 1');
  } finally {if(held)await cdp.send('Fetch.continueRequest',{requestId:held});await cdp.send('Fetch.disable');}
  await expect(c.page.locator('#room-conflict')).toBeVisible();expect(own(await snapshot(a,room)).card.marks.every(x=>!x)).toBe(true);
});

test('other-device edits are not overwritten by an offline pending copy on reconnect',async({guests})=>{
  const a=await guests();await prepare(a);const room=await create(a);
  const c=await guests();await httpOnly(c);await recover(c,room.recovery);await c.context.setOffline(true);
  await c.page.locator('#grid textarea').first().fill('Offline device copy');
  await a.page.locator('#grid textarea').first().fill('Saved on other device');await expect(a.page.locator('#room-status')).toHaveText('Saved in room');
  await c.context.setOffline(false);
  await expect(c.page.locator('#room-conflict')).toBeVisible();await expect(c.page.locator('#grid textarea').first()).toHaveValue('Offline device copy');
  expect(own(await snapshot(a,room)).card.draft.cells[0]).toBe('Saved on other device');
  await c.page.locator('#room-review').click();await c.page.locator('#room-use-server').click();
  await expect(c.page.locator('#grid textarea').first()).toHaveValue('Saved on other device');await expect(c.page.locator('#room-conflict')).toBeHidden();
});

test('lost save response plus duplicate retry cannot rebase newer typing over another device',async({guests})=>{
  const a=await guests();await prepare(a);const room=await create(a);
  const c=await guests();const cdp=await httpOnly(c);await recover(c,room.recovery);
  let held,first=true;
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/api/rooms/*/commands',requestStage:'Response'}]});
  cdp.on('Fetch.requestPaused',event=>{
    if(first){first=false;held=event.requestId;}
    else void cdp.send('Fetch.continueResponse',{requestId:event.requestId});
  });
  try {
    await c.page.locator('#grid textarea').first().fill('First committed save');
    await expect.poll(()=>!!held).toBe(true);
    await expect(a.page.locator('#grid textarea').first()).toHaveValue('First committed save');
    await c.page.locator('#grid textarea').first().fill('Newer typing stays pending');
    await a.page.locator('#grid textarea').nth(1).fill('Other device must be preserved');
    await expect(a.page.locator('#room-status')).toHaveText('Saved in room');
    // The first save was committed. Lose only its response, then let the exact
    // operation retry hit the real server's idempotent receipt/current snapshot.
    await cdp.send('Fetch.failRequest',{requestId:held,errorReason:'ConnectionReset'});held=null;
    await expect(c.page.locator('#room-conflict')).toBeVisible();
    await expect(c.page.locator('#grid textarea').first()).toHaveValue('Newer typing stays pending');
    const current=own(await snapshot(a,room)).card.draft;
    expect(current.cells[0]).toBe('First committed save');expect(current.cells[1]).toBe('Other device must be preserved');
  } finally {
    if(held) await cdp.send('Fetch.continueResponse',{requestId:held});
    await cdp.send('Fetch.disable');
  }
});

test('mobile marking is tappable, free center is fixed, reduced-motion and blank-square rules hold',async({guests},info)=>{
  const a=await guests();await prepare(a);const room=await create(a,{free:true,copy:false});
  // Enter one prediction through the normal editor; blank squares stay blank.
  await a.page.locator('#grid textarea').first().fill('One visible prediction');await expect(a.page.locator('#room-status')).toHaveText('Saved in room');
  await start(a);await a.page.setViewportSize({width:390,height:844});await a.page.emulateMedia({reducedMotion:'reduce'});
  const button=a.page.getByRole('button',{name:/^Square 1:/});await button.scrollIntoViewIfNeeded();
  const hit=await button.evaluate(e=>{const r=e.getBoundingClientRect(),p=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return p===e||e.contains(p);});expect(hit).toBe(true);
  await mark(a,0);await expect(a.page.getByRole('button',{name:/^Square 5:/})).toHaveCount(0);
  await expect(a.page.getByRole('button',{name:/^Square 2:/})).toBeDisabled();
  const card=own(await snapshot(a,room)).card;expect(card.marks[4]).toBe(true);expect(card.marks.filter(Boolean)).toHaveLength(2);
  const animation=await a.page.locator('#grid').evaluate(e=>getComputedStyle(e.children[0]).animationName);expect(animation).toBe('none');
  expect(await a.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await a.page.screenshot({path:info.outputPath('mobile-reduced-motion.png'),fullPage:true});await png(a,info,'mobile-marked.png');
});
