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
test('winning order is pushed, survives reload and resets',async({browser,baseURL},info)=>{
  test.setTimeout(120000); expect(new URL(baseURL).hostname).toBe('127.0.0.1');
  const contexts=[]; let host;
  try {
    host=await open(browser,baseURL);contexts.push(host.context);const p=host.page;const code=await create(p);
    const guest=await open(browser,baseURL);contexts.push(guest.context);await join(guest.page,code,'Guest <One>');
    const third=await open(browser,baseURL);contexts.push(third.context);await join(third.page,code,'Third');
    for(let i=0;i<9;i++) await third.page.locator('#grid textarea').nth(i).fill(`Third prediction ${i+1}`);
    for(let i=0;i<9;i++) await guest.page.locator('#grid textarea').nth(i).fill(`Guest prediction ${i+1}`);
    await expect(guest.page.locator('#room-status')).not.toContainText('Saving');
    await p.locator('#room-host summary').click();await p.locator('#room-phase').click();
    if(await p.locator('#confirm-dialog').isVisible()) await p.locator('#confirm-action').click();
    await expect(guest.page.locator('#room-code')).toContainText('LIVE');
    for(const page of [third.page,guest.page,p]) for(let i=1;i<=3;i++) {
      const b=page.getByRole('button',{name:new RegExp(`^Square ${i}:`)});await b.click();await expect(b).toHaveAttribute('aria-pressed','true');
    }
    await expect(p.locator('#room-standings-list li')).toHaveText(['1st · Third','2nd · Guest <One>','3rd · Host']);
    await expect(guest.page.locator('#room-place')).toHaveText('Your place: 2nd');
    await guest.page.getByRole('button',{name:/^Square 3:/}).click();await guest.page.getByRole('button',{name:/^Square 3:/}).click();
    await guest.page.reload();await expect(guest.page.locator('#room-standings-list li')).toHaveText(['1st · Third','2nd · Guest <One>','3rd · Host']);
    for(const width of [1280,390,320]) {
      await p.setViewportSize({width,height:844});
      expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      if(width!==320 && info.project.name==='chromium') { await expect(p.locator('#room-celebration')).toBeHidden(); await expect(p.locator('#toast')).toBeHidden(); await p.screenshot({path:`qa/winning-order/standings-${width}.png`,fullPage:true}); }
      const b=await p.getByRole('button',{name:/^Square 1:/}).boundingBox();expect(b.width).toBeGreaterThanOrEqual(44);expect(b.height).toBeGreaterThanOrEqual(44);
    }
    await p.locator('#room-phase').click(); await expect(guest.page.locator('#room-code')).toContainText('FINISHED');
    await expect(guest.page.locator('#room-standings-list li')).toHaveText(['1st · Third','2nd · Guest <One>','3rd · Host']);
    await p.locator('#room-reset').click();await p.locator('#confirm-action').click();await expect(p.locator('#room-code')).toContainText('LOBBY');
    await p.locator('#room-phase').click();if(await p.locator('#confirm-dialog').isVisible()) await p.locator('#confirm-action').click();
    await expect(p.locator('#room-standings-list li')).toHaveCount(0);
    for(let i=1;i<=3;i++) await p.getByRole('button',{name:new RegExp(`^Square ${i}:`)}).click();
    await expect(guest.page.locator('#room-standings-list li')).toHaveText(['1st · Host']);
  } finally {if(host) await deleteRoom(host.page).catch(()=>{});for(const c of contexts) await c.close();}
});

test('leaving live rooms clears standings in standalone, solo and a different room', async ({browser,baseURL})=>{
  test.setTimeout(120000); expect(new URL(baseURL).hostname).toBe('127.0.0.1');
  const contexts=[]; let host, second;
  try {
    host=await open(browser,baseURL); contexts.push(host.context); const code=await create(host.page);
    const guest=await open(browser,baseURL); contexts.push(guest.context);
    await guest.page.locator('#size-options [data-size="3"]').click();
    for(let i=0;i<9;i++) await guest.page.locator('#grid textarea').nth(i).fill(`Standalone ${i+1}`);
    await join(guest.page,code,'Exit Winner');
    const deleted=await open(browser,baseURL); contexts.push(deleted.context); await join(deleted.page,code,'Delete Guest');
    for(const page of [guest.page,deleted.page]) {
      for(let i=0;i<9;i++) await page.locator('#grid textarea').nth(i).fill(`Prediction ${i+1}`);
      await expect(page.locator('#room-status')).not.toContainText('Saving');
    }
    await host.page.locator('#room-host summary').click(); await host.page.locator('#room-phase').click(); await host.page.locator('#confirm-action').click();
    await expect(guest.page.locator('#room-code')).toContainText('LIVE');
    for(let i=1;i<=3;i++) await guest.page.getByRole('button',{name:new RegExp(`^Square ${i}:`)}).click();
    await expect(deleted.page.locator('#room-standings-list')).toContainText('Exit Winner');
    await guest.page.locator('#room-leave').click();
    await expect(guest.page.locator('#room-standings')).toBeHidden();
    await expect(guest.page.locator('#room-standings-list')).toBeEmpty();
    await guest.page.locator('#play-solo').click(); await expect(guest.page.locator('#solo-panel')).toBeVisible();
    await expect(guest.page.locator('#room-standings')).toBeHidden();
    await guest.page.locator('#solo-edit').click();
    second=await open(browser,baseURL); contexts.push(second.context); const secondCode=await create(second.page);
    await join(guest.page,secondCode,'Return Guest');
    await expect(guest.page.locator('#room-standings')).toBeHidden(); await expect(guest.page.locator('#room-standings-list')).toBeEmpty();
    await second.page.locator('#room-host summary').click(); await second.page.locator('#room-phase').click(); await second.page.locator('#confirm-action').click();
    await expect(guest.page.locator('#room-standings')).toBeVisible(); await expect(guest.page.locator('#room-standings-list')).toBeEmpty();
    await deleteRoom(host.page); await expect(deleted.page.locator('#room-error')).toContainText('deleted');
    await deleted.page.locator('#room-leave').click(); await expect(deleted.page.locator('#room-standings')).toBeHidden(); await expect(deleted.page.locator('#room-standings-list')).toBeEmpty();
  } finally {for(const h of [host,second]) if(h) await deleteRoom(h.page).catch(()=>{}); for(const c of contexts) await c.close();}
});

test('spectators and unplaced players receive truthful standings copy', async ({browser,baseURL})=>{
  test.setTimeout(120000); expect(new URL(baseURL).hostname).toBe('127.0.0.1');
  const contexts=[]; let host;
  try {
    host=await open(browser,baseURL); contexts.push(host.context); const code=await create(host.page);
    const guest=await open(browser,baseURL); contexts.push(guest.context); await join(guest.page,code,'Unplaced');
    await host.page.locator('#room-host summary').click(); await host.page.locator('#room-phase').click(); await host.page.locator('#confirm-action').click();
    for(let i=1;i<=3;i++) await host.page.getByRole('button',{name:new RegExp(`^Square ${i}:`)}).click();
    const spectator=await open(browser,baseURL); contexts.push(spectator.context); await join(spectator.page,code,'Viewer');
    await expect(spectator.page.locator('#room-standings-list li')).toHaveText(['1st · Host']);
    await expect(spectator.page.locator('#room-place')).toHaveText('Round standings');
    await host.page.locator('#room-phase').click(); await expect(guest.page.locator('#room-code')).toContainText('FINISHED');
    await expect(guest.page.locator('#room-place')).toHaveText('No bingo this round.');
    await expect(spectator.page.locator('#room-place')).toHaveText('Round standings');
  } finally {if(host) await deleteRoom(host.page).catch(()=>{}); for(const c of contexts) await c.close();}
});
