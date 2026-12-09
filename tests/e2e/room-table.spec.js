import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';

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
test('Table presents live cards and restores standalone',async({browser,baseURL},info)=>{
  test.setTimeout(120000);
  expect(new URL(baseURL).hostname).toBe('127.0.0.1');
  const guests=[]; let host;
  try {
    host=await open(browser,baseURL); guests.push(host); const p=host.page; const code=await create(p);
    for(const name of ['Guest One','Guest Two','Guest Three']) {const g=await open(browser,baseURL);guests.push(g);await join(g.page,code,name);}
    await expect(p.locator('#room-table')).toHaveAttribute('aria-pressed','true');
    await expect(p.locator('#paste-open')).toBeVisible();
    await expect(p.locator('#card')).toBeVisible(); await expect(p.locator('#room-gallery .room-player:visible')).toHaveCount(3);
    const hero=p.locator('#card'); const identity=await hero.elementHandle(); const thumb=p.locator('.room-player').filter({hasText:'Guest One'}).getByRole('button');
    expect((await hero.boundingBox()).x).toBeLessThan((await thumb.boundingBox()).x);
    await thumb.click(); await expect(p.locator('#room-card-dialog')).toBeVisible();
    await expect(p.locator('#room-card-dialog textarea, #room-card-dialog .room-mark-button')).toHaveCount(0);
    await p.getByRole('button',{name:'Close card'}).click(); await expect(thumb).toBeFocused();
    await p.locator('#room-mine').click(); await expect(p.locator('#room-gallery')).toBeHidden();
    await p.locator('#room-everyone').click(); await expect(p.locator('#room-gallery .room-player:visible')).toHaveCount(4);
    await p.locator('#room-table').click(); expect(await hero.evaluate((element,original)=>element===original,identity)).toBe(true);
    for(const width of [390,320]) {
      await p.setViewportSize({width,height:844});
      expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      const card=await hero.boundingBox(), gallery=await p.locator('#room-gallery').boundingBox(); expect(gallery.y).toBeGreaterThan(card.y+card.height);
      expect(await p.locator('#room-gallery').evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true);
      for(const id of ['room-table','room-mine','room-everyone']) {const b=await p.locator(`#${id}`).boundingBox();expect(b.height).toBeGreaterThanOrEqual(44);}
    }
    const duplicates=await p.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.filter((id,i)=>ids.indexOf(id)!==i);}); expect(duplicates).toEqual([]);
    await p.setViewportSize({width:1280,height:1000});
    if(!await p.locator('#room-host').evaluate(e=>e.open)) await p.locator('#room-host summary').click();
    await p.locator('#room-phase').click(); if(await p.locator('#confirm-dialog').isVisible()) await p.locator('#confirm-action').click();
    await expect(p.locator('#room-code')).toContainText('LIVE');
    await expect.soft(p.locator('#filled-count')).toHaveText('0 of 9 marked');
    await expect.soft(p.locator('.canvas-help')).toContainText('Tap or click a square when it happens. Only you mark your card.');
    await expect.soft(p.locator('.card-edit-actions')).toBeHidden();
    await expect.soft(p.locator('.start-section')).toBeHidden();
    await p.locator('#room-host summary').click();
    for (const width of [390,320]) {
      await p.setViewportSize({width,height:844}); await p.evaluate(()=>scrollTo(0,0));
      const rect=await p.locator('#card').evaluate(e=>{const r=e.getBoundingClientRect();return {top:r.top,width:r.width,height:r.height};});
      expect.soft(rect.width).toBeGreaterThan(0); expect.soft(rect.height).toBeGreaterThan(0);
      if(width===390) expect.soft(rect.top).toBeLessThanOrEqual(500);
      expect.soft(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      const library=await p.locator('#saved-cards-open').boundingBox();
      expect.soft(library.width).toBeGreaterThanOrEqual(44); expect.soft(library.height).toBeGreaterThanOrEqual(44);
    }
    await p.setViewportSize({width:1280,height:1000}); await p.emulateMedia({reducedMotion:'reduce'});
    const mark=p.getByRole('button',{name:/^Square 1:/}); await mark.click(); await expect(mark).toHaveAttribute('aria-pressed','true');
    await expect(guests[1].page.locator('.room-player').filter({hasText:'Host'})).toContainText('1 marked');
    expect(await mark.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===e||e.contains(hit);})).toBe(true);
    await expect(p.locator('#card-art [data-room-mark]')).toHaveCount(1);
    await expect(p.locator('#filled-count')).toHaveText('1 of 9 marked');
    const watcher=await open(browser,baseURL); guests.push(watcher); await join(watcher.page,code,'Watcher');
    await expect(watcher.page.locator('#room-everyone')).toHaveAttribute('aria-pressed','true'); await expect(watcher.page.locator('#room-table')).toBeDisabled(); await expect(watcher.page.locator('.workspace')).toBeHidden();
    if(info.project.name==='chromium') { await p.screenshot({path:'qa/room-table/desktop.png',fullPage:true}); await p.setViewportSize({width:390,height:844}); await p.screenshot({path:'qa/room-table/mobile.png',fullPage:true}); await p.setViewportSize({width:1280,height:1000}); }
    expect(await p.locator('#grid').evaluate(e=>getComputedStyle(e.children[0]).animationName)).toBe('none');
    const download=p.waitForEvent('download'); await p.locator('#download').click(); const bytes=await readFile(await (await download).path());
    expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1600,1900]);
    if(info.project.name==='chromium') {const pdf=await p.pdf({format:'A4',printBackground:true}); expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);}
    await deleteRoom(p); await expect(p.locator('#play-friends')).toBeVisible(); await expect(p.locator('.workspace')).toBeVisible();
    await expect(p.locator('#filled-count')).toHaveText('9 of 9 filled');
    await expect(p.locator('.mobile-edit-help')).toHaveText('Tap a square to edit it full-size.');
    await expect(p.locator('#paste-open')).toBeVisible();
    await expect(p.locator('.card-edit-actions')).toBeVisible();
  } finally {if(host) await deleteRoom(host.page).catch(()=>{}); for(const g of guests) await g.context.close();}
});


test('membership changes and reset preserve the selected view',async({browser,baseURL})=>{
  test.setTimeout(100000); expect(new URL(baseURL).hostname).toBe('127.0.0.1');
  const guests=[]; let host, newHost;
  try {
    host=await open(browser,baseURL); guests.push(host); const p=host.page; const code=await create(p);
    await expect(p.locator('#room-gallery-empty')).toBeVisible();
    const g=await open(browser,baseURL); guests.push(g); await join(g.page,code,'Guest');
    await expect(p.locator('#room-gallery-empty')).toBeHidden();
    const guestCard=p.locator('.room-player').filter({hasText:'Guest'}); await expect(guestCard).toBeVisible();
    await p.locator('#room-mine').click();
    if(!await p.locator('#room-host').evaluate(e=>e.open)) await p.locator('#room-host summary').click();
    await p.locator('#room-phase').click(); await p.locator('#confirm-action').click(); await expect(p.locator('#room-code')).toContainText('LIVE');
    await expect(p.locator('#room-mine')).toHaveAttribute('aria-pressed','true');
    await p.locator('#room-reset').click(); await p.locator('#confirm-action').click(); await expect(p.locator('#room-code')).toContainText('LOBBY');
    await expect(p.locator('#room-mine')).toHaveAttribute('aria-pressed','true');
    await p.locator('.room-member-row').filter({hasText:'Guest'}).getByRole('button',{name:'Make host'}).click(); await p.locator('#confirm-action').click();
    await expect(g.page.locator('#room-host')).toBeVisible(); newHost=g;
    await p.locator('#room-leave').click(); await expect(p.locator('#play-friends')).toBeVisible(); await expect(p.locator('.workspace')).toBeVisible();
    await expect(p.locator('#room-layout')).not.toHaveAttribute('data-view',/.+/);
    if(!await g.page.locator('#room-host').evaluate(e=>e.open)) await g.page.locator('#room-host summary').click();
    await g.page.locator('.room-member-row').filter({hasText:'Host'}).getByRole('button',{name:'Remove',exact:true}).click(); await g.page.locator('#confirm-action').click();
    await expect(g.page.locator('.room-player').filter({has:g.page.getByRole('heading',{name:'Host',exact:true})})).toHaveCount(0);
    await expect(g.page.locator('#room-gallery-empty')).toBeVisible();
  } finally {if(newHost) await deleteRoom(newHost.page).catch(()=>{}); else if(host) await deleteRoom(host.page).catch(()=>{}); for(const g of guests) await g.context.close();}
});


test('free center and blanks count in live and finished phases',async({browser,baseURL})=>{
  const host=await open(browser,baseURL); const p=host.page;
  try {
    await create(p,{free:true,blank:true});
    await expect(p.locator('#filled-count')).toHaveText('8 of 9 filled');
    await p.locator('#room-host summary').click(); await p.locator('#room-phase').click();
    await p.locator('#confirm-action').click(); await expect(p.locator('#room-code')).toContainText('LIVE');
    await expect(p.locator('#filled-count')).toHaveText('1 of 9 marked');
    await p.getByRole('button',{name:/^Square 1:/}).click();
    await expect(p.locator('#filled-count')).toHaveText('2 of 9 marked');
    await p.locator('#room-phase').click();
    await expect(p.locator('#room-code')).toContainText('FINISHED');
    await expect(p.locator('#filled-count')).toHaveText('2 of 9 marked');
    await expect(p.locator('.card-edit-actions')).toBeHidden();
    await expect(p.locator('.room-live-help')).toBeVisible();
    await p.locator('#room-reset').click(); await p.locator('#confirm-action').click();
    await expect(p.locator('#filled-count')).toHaveText('8 of 9 filled');
    await expect(p.locator('#paste-open')).toBeVisible();
  } finally {await deleteRoom(p).catch(()=>{}); await host.context.close();}
});
