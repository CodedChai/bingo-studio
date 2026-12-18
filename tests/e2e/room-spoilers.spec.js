import { test, expect } from '@playwright/test';

async function open(browser,baseURL,options={}) {
  const context=await browser.newContext({baseURL,viewport:{width:1280,height:1000},...options});
  const page=await context.newPage(); await page.goto('/'); return {context,page};
}
async function access(p) { await expect(p.locator('#room-access')).toBeVisible(); await p.getByRole('button',{name:'Close access'}).click(); }
async function create(p,{free=false,blank=false}={}) {
  await p.locator('#size-options [data-size="3"]').click();
  for(let i=0;i<9;i++) await p.locator('#grid textarea').nth(i).fill(`Prediction ${i+1}`);
  if(blank) for(const i of [7,8]) await p.locator('#grid textarea').nth(i).fill('');
  await p.locator('#play-friends').click(); const code=await p.locator('#room-entry-code').inputValue();
  await p.locator('#room-entry-player').fill('Host'); await p.locator('#room-entry-name').fill('Table test');
  await p.locator('#room-entry-size').selectOption('3'); if(free) await p.locator('#room-entry-free').check(); await p.locator('#room-entry-source').selectOption('copy');
  await p.locator('#room-entry-submit').click(); await access(p); return code;
}
async function join(p,code,name) {
  await p.locator('#play-friends').click(); await p.locator('#room-join-tab').click();
  await p.locator('#room-entry-code').fill(code); await p.locator('#room-entry-player').fill(name);
  await p.locator('#room-entry-submit').click(); await expect(p.locator('#room-entry-submit')).toHaveText('Join room');
  await p.locator('#room-entry-submit').click(); await access(p);
}
async function deleteRoom(p) {
  if(await p.locator('#room-shell').isVisible()) {
    if(!await p.locator('#room-host').evaluate(e=>e.open)) await p.locator('#room-host summary').click();
    await p.locator('#room-delete').click(); await p.locator('#confirm-action').click();
    await expect(p.locator('#room-shell')).toBeHidden();
  }
}

// Concealed lobby cards draw a cover sticker over each filled square and leave
// the square's own text empty, so no prediction reaches the page.
async function expectConcealed(card) {
  await expect(card.locator('[data-cell="0"]')).toHaveText('');
  await expect(card.locator('[data-cover]')).not.toHaveCount(0);
}
test('lobby conceals other cards and reveals them live without reload', async ({browser,baseURL}) => {
  test.setTimeout(120000);
  const guests=[]; let host;
  try {
    host=await open(browser,baseURL); guests.push(host);
    const p=host.page;
    await p.locator('#size-options [data-size="3"]').click();
    for(let i=0;i<9;i++) await p.locator('#grid textarea').nth(i).fill(i===0?'Unique secret prediction ZQ41':i===1?'':`Host ${i}`);
    await p.locator('#play-friends').click(); const code=await p.locator('#room-entry-code').inputValue();
    await p.locator('#room-entry-player').fill('Host'); await p.locator('#room-entry-name').fill('Spoiler test');
    await p.locator('#room-entry-size').selectOption('3'); await p.locator('#room-entry-source').selectOption('copy');
    await p.locator('#room-entry-submit').click(); await access(p);
    const guest=await open(browser,baseURL); guests.push(guest);
    const q=guest.page, payloads=[];
    q.on('response',async response=>{if(response.url().includes('/api/rooms')) {try {payloads.push(await response.text());} catch {}}});
    q.on('websocket',ws=>ws.on('framereceived',event=>payloads.push(String(event.payload))));
    await join(q,code,'Guest');
    for(let i=0;i<9;i++) await q.locator('#grid textarea').nth(i).fill(i===0?'Guest secret PQ92':`Guest ${i}`);
    await expect(q.locator('#grid textarea').first()).toHaveValue('Guest secret PQ92');
    await q.locator('#room-ready').click();
    await expect(p.locator('.room-player').filter({hasText:'Guest'})).toContainText('Ready');
    await expect(p.locator('body')).not.toContainText('Guest secret PQ92');
    await expectConcealed(p.locator('.room-player').filter({hasText:'Guest'}));
    await q.setViewportSize({width:390,height:844});
    const hostCard=q.locator('.room-player').filter({hasText:'Host'});
    await expectConcealed(hostCard); await expect(hostCard).toContainText('Hidden until start');
    await expect(hostCard.getByRole('button')).toHaveAttribute('aria-label',/blank squares are empty/);
    await expect(q.locator('body')).not.toContainText('Unique secret prediction ZQ41');
    expect(payloads.join('\n')).not.toContain('Unique secret prediction ZQ41');
    await hostCard.getByRole('button').click(); await expect(q.locator('#room-card-dialog')).toContainText('Hidden');
    await expect(q.locator('#room-card-dialog')).not.toContainText('Unique secret prediction ZQ41');
    await q.getByRole('button',{name:'Close card'}).click(); await q.locator('#room-everyone').click();
    await expect(q.locator('#room-spoiler-help')).toBeVisible();
    await q.reload(); await expect(q.locator('#room-shell')).toBeVisible();
    await expect(q.locator('body')).not.toContainText('Unique secret prediction ZQ41');
    await p.locator('#room-host summary').click(); await p.locator('#room-phase').click();
    if(await p.locator('#confirm-dialog').isVisible()) await p.locator('#confirm-action').click();
    await expect(q.locator('#room-code')).toContainText('LIVE');
    await expect(hostCard.locator('[data-cell="0"]')).toContainText(/Unique secret\s*prediction ZQ41/);
    const watcher=await open(browser,baseURL); guests.push(watcher);
    await join(watcher.page,code,'Watcher');
    await expect(watcher.page.locator('#room-table')).toBeDisabled();
    const resetFrames=[];
    watcher.page.on('websocket',ws=>ws.on('framereceived',event=>resetFrames.push(String(event.payload))));
    await watcher.page.reload(); await expect(watcher.page.locator('#room-shell')).toBeVisible();
    await p.locator('#room-reset').click(); await p.locator('#confirm-action').click();
    await expect(q.locator('#room-code')).toContainText('LOBBY');
    await expectConcealed(hostCard);
    await expect(watcher.page.locator('#room-code')).toContainText('LOBBY');
    await expectConcealed(watcher.page.locator('.room-player').filter({hasText:'Host'}));
    const resetSnapshot=resetFrames.map(frame=>{try{return JSON.parse(frame)}catch{return null}}).find(frame=>frame?.snapshot?.room?.phase==='lobby');
    expect(resetSnapshot).toBeTruthy(); expect(JSON.stringify(resetSnapshot)).not.toContain('Unique secret prediction ZQ41');
  } finally {if(host) await deleteRoom(host.page).catch(()=>{}); for(const g of guests) await g.context.close();}
});
