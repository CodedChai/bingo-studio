import { test, expect } from '@playwright/test';

test('direct solo play, marks persist, reset and edit resume', async ({ page }) => {
  const requests=[]; page.on('request',r=>{ if (/\/api\/|^wss?:/.test(r.url())) requests.push(r.url()); });
  await page.goto('/');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await expect(page.getByText('Add a prediction before playing solo.')).toBeVisible();
  await page.getByRole('textbox',{name:/Square 1, row/}).fill('Rain');
  await page.getByRole('textbox',{name:/Square 2, row/}).fill('Sun');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await expect(page.locator('#solo-panel')).toBeVisible();
  const mark=page.getByRole('button',{name:'Square 1: Rain'});
  await mark.click(); await expect(mark).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Square 2: Sun'}).focus(); await page.keyboard.press('Space');
  await expect(page.getByRole('button',{name:'Square 2: Sun'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Square 3: Blank; cannot mark'})).toBeDisabled();
  await page.reload(); await expect(page.getByRole('button',{name:'Square 1: Rain'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Reset marks'}).click(); await page.locator('#confirm-dialog').getByRole('button',{name:'Cancel'}).click();
  await expect(page.getByRole('button',{name:'Reset marks'})).toBeFocused();
  await expect(page.getByRole('button',{name:'Square 1: Rain'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Edit card'}).click();
  await expect(page.getByRole('textbox',{name:/Square 1, row/})).toHaveValue('Rain');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await expect(page.getByRole('button',{name:'Square 1: Rain'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Reset marks'}).click(); await page.locator('#confirm-action').click();
  await expect(page.getByRole('button',{name:'Reset marks'})).toBeFocused();
  await expect(page.getByRole('button',{name:'Square 1: Rain'})).toHaveAttribute('aria-pressed','false');
  expect(requests).toEqual([]);
});

test('changed card requires confirmation before replacing marked progress', async ({page})=>{
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('First');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.getByRole('button',{name:'Square 1: First'}).click();
  await page.getByRole('button',{name:'Edit card'}).click(); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Changed');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await expect(page.getByRole('heading',{name:'Replace solo progress?'})).toBeVisible();
  await page.locator('#confirm-dialog').getByRole('button',{name:'Cancel'}).click(); await expect(page.locator('#solo-panel')).toBeHidden();
  await page.getByRole('textbox',{name:/Square 1, row/}).fill('First'); await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await expect(page.getByRole('button',{name:'Square 1: First'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Edit card'}).click(); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Changed');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.locator('#confirm-action').click();
  await expect(page.getByRole('button',{name:'Square 1: Changed'})).toHaveAttribute('aria-pressed','false');
});

test('unreadable storage needs consent and reports failure', async ({page})=>{
  await page.addInitScript(()=>{ const get=Storage.prototype.getItem, set=Storage.prototype.setItem; Storage.prototype.getItem=function(k){if(k==='bingo-studio.solo.v1') return '{broken'; return get.call(this,k)}; Storage.prototype.setItem=function(k,v){if(k==='bingo-studio.solo.v1') throw new DOMException('full','QuotaExceededError'); return set.call(this,k,v)}; });
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Rain');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await expect(page.getByRole('heading',{name:'Replace saved solo progress?'})).toBeVisible();
  await page.locator('#confirm-action').click(); await expect(page.getByText('Not saved on this device; storage is unavailable.')).toBeVisible();
  await page.getByRole('button',{name:'Square 1: Rain'}).click(); await expect(page.getByRole('button',{name:'Square 1: Rain'})).toHaveAttribute('aria-pressed','true');
});

test('mobile marks remain reachable and export artwork includes marks', async ({page}, testInfo)=>{
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Rain');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await page.setViewportSize({width:320,height:800});
  const mark=page.getByRole('button',{name:'Square 1: Rain'}); await mark.scrollIntoViewIfNeeded(); await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(page.locator('#card-art [data-room-mark="0"]')).toHaveCount(1);
  await page.screenshot({path:`/home/codedchai/.hermes/cache/scratch/solo-${testInfo.project.name}-mobile.png`,fullPage:true});
  const downloadPromise=page.waitForEvent('download'); await page.getByRole('button',{name:'Download image'}).click();
  const download=await downloadPromise; expect(download.suggestedFilename()).toMatch(/\.png$/); await download.saveAs(`/home/codedchai/.hermes/cache/scratch/solo-${testInfo.project.name}.png`);
});

test('print artwork includes marks', async ({page,browserName})=>{
  test.skip(browserName !== 'chromium', 'PDF generation is Chromium-only');
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Rain');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  const unmarkedDownload=page.waitForEvent('download'); await page.getByRole('button',{name:'Download image'}).click(); await (await unmarkedDownload).saveAs('/home/codedchai/.hermes/cache/scratch/solo-unmarked.png');
  await page.pdf({path:'/home/codedchai/.hermes/cache/scratch/solo-unmarked.pdf',printBackground:true});
  await page.getByRole('button',{name:'Square 1: Rain'}).click();
  await page.screenshot({path:'/home/codedchai/.hermes/cache/scratch/solo-desktop.png',fullPage:true});
  await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
  await expect(page.locator('#print-target [data-room-mark="0"]')).toHaveCount(1);
  await page.pdf({path:'/home/codedchai/.hermes/cache/scratch/solo-print.pdf',printBackground:true});
});

test('solo presentation and keyboard focus follow play and edit', async ({page}) => {
  await page.goto('/');
  await page.getByRole('textbox',{name:/Square 1, row/}).fill('Focus');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await expect(page.getByRole('button',{name:'Square 1: Focus'})).toBeFocused();
  await expect(page.getByRole('heading',{name:'Solo play'})).toBeVisible();
  await expect(page.locator('.card-edit-actions')).toBeHidden();
  await expect(page.locator('aside')).toBeHidden();
  await page.getByRole('button',{name:'Edit card'}).click();
  await expect(page.getByRole('button',{name:/^(Play solo|Resume solo)$/})).toBeFocused();
});

test('solo snapshot resumes when standalone draft write fails', async ({page}) => {
  await page.addInitScript(() => { const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v) { if(k==='bingo-studio.draft.v1') throw new DOMException('full','QuotaExceededError'); return set.call(this,k,v); }; });
  await page.goto('/');
  await page.getByRole('textbox',{name:/Square 1, row/}).fill('Durable');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await page.getByRole('button',{name:'Square 1: Durable'}).click();
  await page.reload();
  await expect(page.getByRole('button',{name:'Square 1: Durable'})).toHaveAttribute('aria-pressed','true');
});

test('three and four square lines update on mark and unmark', async ({page}) => {
  await page.goto('/');
  for (const size of [3,4]) {
    await page.locator(`[data-size="${size}"]`).click();
    if (size===3) await page.locator('#free-center').check();
    for (let i=0;i<size*size;i++) {
      if (size===3 && i===4) continue;
      await page.getByRole('textbox',{name:new RegExp(`Square ${i+1}, row`)}).fill(`Cell ${i+1}`);
    }
    await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
    for (const line of [Array.from({length:size},(_,i)=>i),Array.from({length:size},(_,i)=>i*size),Array.from({length:size},(_,i)=>i*size+i),Array.from({length:size},(_,i)=>i*size+size-1-i)]) {
      for (const i of line) if (!(size===3 && i===4)) await page.getByRole('button',{name:`Square ${i+1}: Cell ${i+1}`,exact:true}).click();
      await expect(page.locator('#solo-progress')).toContainText('1 completed line');
      for (const i of line) if (!(size===3 && i===4)) await page.getByRole('button',{name:`Square ${i+1}: Cell ${i+1}`,exact:true}).click();
      await expect(page.locator('#solo-progress')).toContainText('0 completed lines');
    }
    await page.getByRole('button',{name:'Edit card'}).click();
  }
});

test('reduced motion reload retains bingo and keyboard focus', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'}); await page.goto('/');
  await page.locator('[data-size="3"]').click();
  for (let i=1;i<=3;i++) await page.getByRole('textbox',{name:new RegExp(`Square ${i}, row`)}).fill(`Cell ${i}`);
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  const first=page.getByRole('button',{name:'Square 1: Cell 1'}); await page.keyboard.press('Enter'); await expect(first).toBeFocused();
  await page.getByRole('button',{name:'Square 2: Cell 2'}).click(); await page.getByRole('button',{name:'Square 3: Cell 3'}).click();
  await expect(page.locator('#solo-progress')).toContainText('Bingo!'); await page.reload();
  await expect(page.locator('#solo-progress')).toContainText('Bingo!');
  await expect(page.locator('.room-celebration')).toHaveCount(0);
});

test('denied solo read preserves storage until explicit replacement', async ({page}) => {
  await page.addInitScript(() => { const get=Storage.prototype.getItem; Storage.prototype.getItem=function(k){ if(k==='bingo-studio.solo.v1') throw new DOMException('denied','SecurityError'); return get.call(this,k); }; });
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Read denied');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await expect(page.getByRole('heading',{name:'Replace saved solo progress?'})).toBeVisible();
  await page.locator('#confirm-dialog').getByRole('button',{name:'Cancel'}).click(); await expect(page.locator('#solo-panel')).toBeHidden();
});

test('play controls are reachable at desktop and mobile sizes', async ({page},testInfo) => {
  await page.goto('/'); for (let i=1;i<=5;i++) await page.getByRole('textbox',{name:new RegExp(`Square ${i}, row`)}).fill(i===1?'Reach':`Prediction ${i}`); await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.getByRole('button',{name:'Square 1: Reach'}).click();
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width,height:900});
    for (const selector of ['#solo-edit','#solo-reset','#download','#print','.room-mark-button:not(:disabled)']) {
      const item=page.locator(selector).first(); await item.scrollIntoViewIfNeeded();
      const box=await item.boundingBox(); expect(box.width,selector).toBeGreaterThanOrEqual(44); expect(box.height,selector).toBeGreaterThanOrEqual(44);
      expect(await item.evaluate(e=>{const r=e.getBoundingClientRect();return e===document.elementFromPoint(r.left+r.width/2,r.top+r.height/2) || e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}),selector).toBe(true);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if (width===390 || width===1280) await page.screenshot({path:`/home/codedchai/.hermes/cache/scratch/solo-followup-${testInfo.project.name}-${width}.png`,fullPage:true});
  }
});


test('immediate start flushes the latest standalone draft', async ({page}) => {
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Immediate');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.reload();
  await expect(page.getByRole('button',{name:'Square 1: Immediate'})).toBeVisible();
  await page.getByRole('button',{name:'Edit card'}).click(); await expect(page.getByRole('textbox',{name:/Square 1, row/})).toHaveValue('Immediate');
});

for (const [label,raw] of [['malformed','{broken'],['unsupported',JSON.stringify({version:99})]]) {
  test(`${label} solo data is not overwritten before consent`, async ({page}) => {
    await page.addInitScript(value => { const get=Storage.prototype.getItem, set=Storage.prototype.setItem; window.soloWrites=0; Storage.prototype.getItem=function(k){return k==='bingo-studio.solo.v1'?value:get.call(this,k)}; Storage.prototype.setItem=function(k,v){if(k==='bingo-studio.solo.v1') window.soloWrites++; return set.call(this,k,v)}; },raw);
    await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Prediction'); await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
    await expect(page.getByRole('heading',{name:'Replace saved solo progress?'})).toBeVisible(); await page.locator('#confirm-dialog').getByRole('button',{name:'Cancel'}).click();
    expect(await page.evaluate(()=>window.soloWrites)).toBe(0);
  });
}

test('solo quota failure allows honest in-memory play', async ({page}) => {
  await page.addInitScript(() => { const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(k==='bingo-studio.solo.v1') throw new DOMException('full','QuotaExceededError'); return set.call(this,k,v)}; });
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Quota'); await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await expect(page.getByText('Not saved on this device; storage is unavailable.')).toBeVisible(); await page.getByRole('button',{name:'Square 1: Quota'}).click(); await expect(page.getByRole('button',{name:'Square 1: Quota'})).toHaveAttribute('aria-pressed','true');
});

test('five square row completes and clears through the UI', async ({page}) => {
  await page.goto('/');
  for (let i=1;i<=5;i++) await page.getByRole('textbox',{name:new RegExp(`Square ${i}, row`)}).fill(`Five ${i}`);
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  for (let i=1;i<=5;i++) await page.getByRole('button',{name:`Square ${i}: Five ${i}`}).click();
  await expect(page.locator('#solo-progress')).toContainText('1 completed line');
  await page.getByRole('button',{name:'Square 1: Five 1'}).click(); await expect(page.locator('#solo-progress')).toContainText('0 completed lines');
});

test('solo preserves editor redo, theme and hidden center', async ({page}) => {
  await page.goto('/'); await page.locator('#example').click();
  const center=await page.locator('#grid textarea[data-index="12"]').inputValue();
  await page.locator('#free-center').check(); await page.locator('#theme-open').click(); await page.locator('#theme-dialog [data-theme="neon"]').click();
  await page.locator('#undo').click(); await expect(page.locator('#redo')).toBeEnabled();
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.getByRole('button',{name:'Edit card'}).click();
  await expect(page.locator('#redo')).toBeEnabled(); await expect(page.locator('#free-center')).toBeChecked();
  await page.locator('#redo').click(); await expect(page.locator('#card')).toHaveClass(/theme-neon/);
  await page.locator('#free-center').uncheck(); await expect(page.locator('#grid textarea[data-index="12"]')).toHaveValue(center);
});

test('failed exit save warns in editor and preserves draft and redo', async ({page}) => {
  await page.addInitScript(() => { const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(k==='bingo-studio.solo.v1' && window.failSoloExit) throw new DOMException('full','QuotaExceededError'); return set.call(this,k,v)}; });
  await page.goto('/'); const cell=page.getByRole('textbox',{name:/Square 1, row/});
  await page.locator('#example').click(); await cell.fill('Edited'); await page.locator('#undo').click();
  const draft=await cell.inputValue(); await expect(page.locator('#redo')).toBeEnabled();
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.getByRole('button',{name:`Square 1: ${draft}`}).click();
  const saved=await page.evaluate(()=>localStorage.getItem('bingo-studio.solo.v1'));
  await page.evaluate(()=>window.failSoloExit=true); await page.getByRole('button',{name:'Edit card'}).click();
  await expect(page.getByText(/Solo state could not be saved.*reload might resume/i)).toBeVisible();
  await expect(cell).toHaveValue(draft); await expect(page.locator('#redo')).toBeEnabled();
  expect(await page.evaluate(()=>localStorage.getItem('bingo-studio.solo.v1'))).toBe(saved);
  await expect(page.locator('#save-status')).not.toContainText('Saved');
});

for (const fail of [false,true]) test(`immediate draft flush reports ${fail?'failure':'success'} after edit`, async ({page}) => {
  if (fail) await page.addInitScript(()=>{const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(k==='bingo-studio.draft.v1') throw new DOMException('full','QuotaExceededError'); return set.call(this,k,v)};});
  await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Immediate status');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.getByRole('button',{name:'Edit card'}).click();
  await expect(page.locator('#save-status')).toHaveText(fail?'Storage unavailable; export before leaving':'Saved only on this device');
});

for (const mode of ['new card','shuffle','library']) test(`${mode} replacement waits for solo confirmation`, async ({page}) => {
  await page.goto('/');
  if (mode==='library') {
    await page.getByRole('textbox',{name:/Square 1, row/}).fill('Library prediction');
    await page.locator('#save-card').click(); await page.locator('#saved-card-save').click();
    await page.getByRole('button',{name:'Close saved cards',exact:true}).click();
  }
  await page.locator('#example').click();
  if (mode==='library') await page.locator('#confirm-action').click();
  const original=await page.locator('#grid textarea').evaluateAll(es=>es.map(e=>e.value));
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await page.locator('.room-mark-button:not(:disabled)').first().click();
  await page.getByRole('button',{name:'Edit card'}).click();
  const saved=await page.evaluate(()=>localStorage.getItem('bingo-studio.solo.v1'));
  if (mode==='new card') {
    await page.locator('#new-card').click(); await page.locator('#saved-card-discard').click();
    await page.getByRole('textbox',{name:/Square 1, row/}).fill('New prediction');
  } else if (mode==='shuffle') {
    for (let i=0;i<5;i++) { await page.locator('#shuffle').click(); if (JSON.stringify(await page.locator('#grid textarea').evaluateAll(es=>es.map(e=>e.value)))!==JSON.stringify(original)) break; }
  } else {
    await page.locator('#saved-cards-open').click();
    await page.locator('.saved-card').getByRole('button',{name:'Save current & open',exact:true}).click();
    await expect(page.getByRole('textbox',{name:/Square 1, row/})).toHaveValue('Library prediction');
  }
  const changed=await page.locator('#grid textarea').evaluateAll(es=>es.map(e=>e.value));
  expect(changed).not.toEqual(original);
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await expect(page.getByRole('heading',{name:'Replace solo progress?'})).toBeVisible();
  await page.locator('#confirm-dialog').getByRole('button',{name:'Cancel'}).click();
  expect(await page.locator('#grid textarea').evaluateAll(es=>es.map(e=>e.value))).toEqual(changed);
  expect(await page.evaluate(()=>localStorage.getItem('bingo-studio.solo.v1'))).toBe(saved);
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.locator('#confirm-action').click();
  await expect(page.locator('#solo-panel')).toBeVisible();
  await expect(page.locator('.room-mark-button[aria-pressed="true"]')).toHaveCount(0);
});

for (const scenario of ['failed exit with newer editor', 'successful exit with unsaved editor']) test(`detached recovery: ${scenario}`, async ({page}) => {
  await page.addInitScript(() => {
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v) {
      if ((k==='bingo-studio.draft.v1' && sessionStorage.getItem('failDraft')==='yes') || (k==='bingo-studio.solo.v1' && sessionStorage.getItem('failSolo')==='yes')) throw new DOMException('full','QuotaExceededError');
      return set.call(this,k,v);
    };
  });
  await page.goto('/');
  await page.evaluate(()=>sessionStorage.setItem('failDraft','yes'));
  const cell=page.getByRole('textbox',{name:/Square 1, row/});
  await cell.fill('Old solo');
  await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await page.getByRole('button',{name:'Square 1: Old solo'}).click();
  if (scenario==='failed exit with newer editor') await page.evaluate(()=>sessionStorage.setItem('failSolo','yes'));
  await page.getByRole('button',{name:'Edit card'}).click();
  if (scenario==='failed exit with newer editor') {
    await page.evaluate(()=>{sessionStorage.removeItem('failDraft'); sessionStorage.removeItem('failSolo');});
    await cell.fill('Newer editor');
    await expect(page.locator('#save-status')).toHaveText('Saved only on this device');
    const saved=await page.evaluate(()=>localStorage.getItem('bingo-studio.draft.v1'));
    await page.reload();
    await expect(page.getByRole('button',{name:'Square 1: Old solo'})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Square 1: Old solo'}).click();
    expect(await page.evaluate(()=>localStorage.getItem('bingo-studio.draft.v1'))).toBe(saved);
    await page.reload();
    expect(await page.evaluate(()=>localStorage.getItem('bingo-studio.draft.v1'))).toBe(saved);
    await page.getByRole('button',{name:'Edit card'}).click();
    await expect(cell).toHaveValue('Newer editor');
  } else {
    await page.reload();
    await expect(cell).toHaveValue('');
    await page.getByRole('button',{name:'Resume saved game'}).click();
    await expect(page.getByRole('button',{name:'Square 1: Old solo'})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Edit card'}).click();
    await expect(cell).toHaveValue('');
  }
});


test('resuming a different saved card restores the exact editor history', async ({page}) => {
  await page.goto('/'); const cell=page.getByRole('textbox',{name:/Square 1, row/});
  await cell.fill('Saved game'); await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click();
  await page.getByRole('button',{name:'Square 1: Saved game'}).click(); await page.getByRole('button',{name:'Edit card'}).click();
  await cell.fill('Editor one'); await cell.blur(); await cell.fill('Editor two'); await page.locator('#undo').click();
  await expect(cell).toHaveValue('Editor one'); await expect(page.locator('#redo')).toBeEnabled();
  await page.getByRole('button',{name:'Resume saved game'}).click();
  await expect(page.getByRole('button',{name:'Square 1: Saved game'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Edit card'}).click(); await expect(cell).toHaveValue('Editor one');
  await page.locator('#redo').click(); await expect(cell).toHaveValue('Editor two');
  await page.locator('#undo').click(); await expect(cell).toHaveValue('Editor one');
});
