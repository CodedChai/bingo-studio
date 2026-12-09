import { test,expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function open(page){await page.goto('/');await expect(page.locator('#card-art svg')).toBeVisible();}
async function showcase(page){await open(page);await page.locator('#example').click();await expect(page.locator('#grid textarea')).toHaveCount(25);}
const values=page=>page.locator('#grid textarea').evaluateAll(es=>es.map(e=>e.value));
async function library(page){await page.locator('#saved-cards-open').click();await expect(page.locator('#saved-cards-dialog')).toBeVisible();}
async function closeLibrary(page){await page.getByRole('button',{name:'Close saved cards',exact:true}).click();}
async function exhaustStorage(page){
  const full=await page.evaluate(()=>{const chunk='x'.repeat(1024*1024);try{for(let i=0;i<20;i++)localStorage.setItem(`qa-quota-${i}`,chunk);}catch{}try{for(let i=0;i<2000;i++)localStorage.setItem(`qa-quota-small-${i}`,'x'.repeat(4096));}catch{}try{for(let i=0;i<2000;i++)localStorage.setItem(`qa-quota-final-${i}`,'x');}catch{}try{localStorage.setItem('qa-quota-proof','x'.repeat(1024));return false;}catch{return true;}});
  expect(full,'Physical browser quota must be exhausted before testing the failure path').toBe(true);
}

test('empty grids switch between all sizes with matching artwork and survive reload',async({page})=>{
  await open(page);
  for(const size of [3,4,5,3,5]){
    await page.locator(`#size-options [data-size="${size}"]`).click();
    await expect(page.locator(`#size-options [data-size="${size}"]`)).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#grid textarea')).toHaveCount(size*size);
    await expect(page.locator('#card-art [data-cell]')).toHaveCount(size*size);
  }
  await page.locator('#size-options [data-size="4"]').click();await page.reload();await expect(page.locator('#grid textarea')).toHaveCount(16);
});

test('filled-card shrink can cancel or save the complete old card before starting blank',async({page},info)=>{
  await showcase(page);const original=await values(page),title=await page.locator('#card-title').inputValue();
  await page.locator('#size-options [data-size="3"]').click();
  await expect(page.locator('#saved-cards-dialog')).toBeVisible();await expect(page.locator('#saved-cards-title')).toContainText('3 × 3');
  await page.screenshot({path:info.outputPath('save-before-new.png'),fullPage:true});
  await closeLibrary(page);expect(await values(page)).toEqual(original);await expect(page.locator('#grid textarea')).toHaveCount(25);
  await page.locator('#size-options [data-size="3"]').click();await page.locator('#saved-card-save').click();
  await expect(page.locator('#saved-cards-dialog')).toBeHidden();await expect(page.locator('#grid textarea')).toHaveCount(9);expect((await values(page)).every(s=>s==='')).toBe(true);
  await page.reload();await expect(page.locator('#grid textarea')).toHaveCount(9);
  await library(page);await expect(page.locator('.saved-card')).toHaveCount(1);await page.locator('.saved-card').getByRole('button',{name:'Open',exact:true}).click();
  await expect(page.locator('#grid textarea')).toHaveCount(25);expect(await values(page)).toEqual(original);await expect(page.locator('#card-title')).toHaveValue(title);
});

for(const [size,free,capacity] of [[3,false,9],[3,true,8],[4,true,16]]){
  test(`resize can explicitly trim to ${capacity} entries for ${size}x${size}, free=${free}, with Undo and reload`,async({page},info)=>{
    await page.setViewportSize({width:390,height:844});await showcase(page);await page.locator('#free-center').setChecked(free);
    await page.locator('#theme-open').click();await page.locator('#theme-dialog [data-theme="neon"]').click();
    await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')||'null')?.theme)).toBe('neon');
    const source=await page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')).cells);
    const original=await values(page),title=await page.locator('#card-title').inputValue(),saved=await page.evaluate(()=>localStorage.getItem('bingo-studio.cards.v1'));
    await page.locator(`#size-options [data-size="${size}"]`).click();await expect(page.locator('#saved-card-trim')).toHaveText(`Trim to ${capacity} entries`);
    await expect(page.locator('#saved-card-trim-description')).toContainText(`remove ${25-capacity}`);
    expect(await page.locator('#saved-cards-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
    await page.screenshot({path:info.outputPath('resize-options-mobile.png'),fullPage:true});
    await page.keyboard.press('Escape');expect(await values(page)).toEqual(original);
    await page.locator(`#size-options [data-size="${size}"]`).click();await page.locator('#saved-card-trim').click();await expect(page.locator('#saved-cards-dialog')).toBeHidden();
    const expectedStored=Array.from({length:size*size},(_,i)=>free&&size%2&&i===4?'':source[(free&&size%2&&i>4)?i-1:i]);
    // A free center is artwork, not a textarea. Include its hidden stored text
    // in the source order, but compare only editable fields in the UI.
    const expected=expectedStored.filter((_,i)=>!(free&&size%2&&i===4));
    expect(await values(page)).toEqual(expected);await expect(page.locator('#card-art [data-cell]')).toHaveCount(size*size);await expect(page.locator('#card-title')).toHaveValue(title);await expect(page.locator('#theme-name')).toHaveText('Neon Arcade');
    expect(await page.evaluate(()=>localStorage.getItem('bingo-studio.cards.v1'))).toBe(saved);
    await page.locator('#undo').click();expect(await values(page)).toEqual(original);await expect(page.locator('#free-center')).toBeChecked({checked:free});
    await page.locator(`#size-options [data-size="${size}"]`).click();await page.locator('#saved-card-trim').click();
    await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')||'null')?.size)).toBe(size);
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')).cells)).toEqual(expectedStored);await page.reload();expect(await values(page)).toEqual(expected);
  });
}

test('discard starts blank without touching saved copies and Undo restores the complete card',async({page})=>{
  await showcase(page);await page.locator('#free-center').check();const original=await values(page);
  await library(page);await page.locator('#saved-card-save').click();await expect(page.locator('.saved-card')).toHaveCount(1);await closeLibrary(page);
  const saved=await page.evaluate(()=>localStorage.getItem('bingo-studio.cards.v1'));
  await page.locator('#new-card').click();await expect(page.locator('#saved-card-trim')).toBeHidden();await page.locator('#saved-card-discard').click();
  await expect(page.locator('#saved-cards-dialog')).toBeHidden();expect((await values(page)).every(s=>!s)).toBe(true);await expect(page.locator('#card-title')).toHaveValue('');await expect(page.locator('#free-center')).toBeChecked();
  expect(await page.evaluate(()=>localStorage.getItem('bingo-studio.cards.v1'))).toBe(saved);await page.locator('#undo').click();expect(await values(page)).toEqual(original);
});

for(const mode of ['trim','discard']){
  test(`${mode} during resize works without a saved copy even when browser storage is full`,async({page})=>{
    await showcase(page);const original=await values(page);await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')||'null')?.cells?.length)).toBe(25);
    await exhaustStorage(page);await page.locator('#size-options [data-size="3"]').click();await page.locator(`#saved-card-${mode}`).click();
    await expect(page.locator('#saved-cards-dialog')).toBeHidden();expect(await values(page)).toEqual(mode==='trim'?original.slice(0,9):Array(9).fill(''));
    expect(await page.evaluate(()=>localStorage.getItem('bingo-studio.cards.v1'))).toBeNull();await page.locator('#undo').click();expect(await values(page)).toEqual(original);
  });
}

for(const mode of ['trim','discard']){
  test(`${mode} cancels an already queued save without waiting for another tab's storage lock`,async({page,context})=>{
    await showcase(page);const original=await values(page),other=await context.newPage();await open(other);
    await other.evaluate(()=>{window.qaLock=navigator.locks.request('bingo-studio.cards.v1',()=>new Promise(resolve=>window.qaRelease=resolve));});
    await expect.poll(()=>other.evaluate(()=>typeof window.qaRelease)).toBe('function');
    try{
      await page.locator('#size-options [data-size="3"]').click();await page.locator('#saved-card-save').click();await expect(page.locator('#saved-card-save')).toBeDisabled();
      await page.locator(`#saved-card-${mode}`).click();await expect(page.locator('#saved-cards-dialog')).toBeHidden();
      const expected=mode==='trim'?original.slice(0,9):Array(9).fill('');expect(await values(page)).toEqual(expected);
      await other.evaluate(async()=>{window.qaRelease();await window.qaLock;});await library(page);await expect(page.locator('.saved-card')).toHaveCount(0);await closeLibrary(page);expect(await values(page)).toEqual(expected);
    }finally{await other.evaluate(()=>window.qaRelease?.());await other.close();}
  });
}

test('saved cards persist across reload and opening another card saves current work first',async({page})=>{
  await open(page);await page.locator('#card-title').fill('First card');await page.locator('#grid textarea').first().fill('Original prediction 🦊');
  await library(page);await page.locator('#saved-card-name').fill('My first template');await page.locator('#saved-card-save').click();await expect(page.locator('.saved-card')).toHaveCount(1);await closeLibrary(page);
  await page.locator('#card-title').fill('Second card');await page.locator('#grid textarea').first().fill('Do not lose this current card');
  await library(page);await page.locator('.saved-card').getByRole('button',{name:'Save current & open',exact:true}).click();
  await expect(page.locator('#card-title')).toHaveValue('First card');await expect(page.locator('#grid textarea').first()).toHaveValue('Original prediction 🦊');
  await page.reload();await library(page);await expect(page.locator('.saved-card')).toHaveCount(2);
  await page.locator('.saved-card').filter({hasText:'Second card'}).getByRole('button',{name:'Save current & open',exact:true}).click();
  await expect(page.locator('#grid textarea').first()).toHaveValue('Do not lose this current card');
});

test('new card saves first, preserves style, and Undo restores the exact draft',async({page})=>{
  await showcase(page);const original=await values(page);
  await page.locator('#theme-open').click();await page.locator('#theme-dialog [data-theme="neon"]').click();
  await page.locator('#new-card').click();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await page.locator('#saved-card-save').click();
  await expect(page.locator('#saved-cards-dialog')).toBeHidden();expect((await values(page)).every(s=>!s)).toBe(true);await expect(page.locator('#theme-name')).toHaveText('Neon Arcade');
  await page.locator('#undo').click();expect(await values(page)).toEqual(original);
});

test('deleting a saved copy requires confirmation and never changes the editor draft',async({page})=>{
  await showcase(page);const original=await values(page);await library(page);await page.locator('#saved-card-save').click();
  await page.locator('.saved-card').getByRole('button',{name:'Delete',exact:true}).click();await expect(page.locator('#confirm-dialog')).toBeVisible();await page.locator('#confirm-dialog').getByRole('button',{name:'Keep editing',exact:true}).click();
  await expect(page.locator('.saved-card')).toHaveCount(1);
  await page.locator('.saved-card').getByRole('button',{name:'Delete',exact:true}).click();await page.locator('#confirm-action').click();await expect(page.locator('.saved-card')).toHaveCount(0);await closeLibrary(page);expect(await values(page)).toEqual(original);
});

test('real browser storage exhaustion cannot discard the filled card when starting new',async({page})=>{
  await showcase(page);const original=await values(page);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')||'null')?.cells?.length)).toBe(25);
  await exhaustStorage(page);
  await page.locator('#save-card').click();await page.locator('#saved-card-save').click();await expect(page.locator('#saved-cards-error')).toBeVisible();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await closeLibrary(page);expect(await values(page)).toEqual(original);
  await page.locator('#size-options [data-size="3"]').click();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await page.locator('#saved-card-save').click();
  await expect(page.locator('#saved-cards-error')).toBeVisible();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await closeLibrary(page);expect(await values(page)).toEqual(original);
  await page.reload();expect(await values(page)).toEqual(original);
});

test('opening a saved card cannot discard the current draft if its protective save runs out of space',async({page})=>{
  await showcase(page);await library(page);await page.locator('#saved-card-save').click();await expect(page.locator('.saved-card')).toHaveCount(1);await closeLibrary(page);
  await page.locator('#card-title').fill('Current card must survive');await page.locator('#grid textarea').first().fill('Do not discard this prediction');const current=await values(page);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')||'null')?.title)).toBe('Current card must survive');
  await library(page);await exhaustStorage(page);await page.locator('.saved-card').getByRole('button',{name:'Save current & open',exact:true}).click();
  await expect(page.locator('#saved-cards-error')).toBeVisible();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await closeLibrary(page);
  expect(await values(page)).toEqual(current);await expect(page.locator('#card-title')).toHaveValue('Current card must survive');await page.reload();expect(await values(page)).toEqual(current);
});

test('mobile saved-card controls stay tappable and named copies export real images',async({page},info)=>{
  await page.setViewportSize({width:390,height:844});await showcase(page);await library(page);
  await page.locator('#saved-card-name').fill('Mobile saved card');await page.locator('#saved-card-save').click();
  await expect(page.locator('.saved-card')).toHaveCount(1);expect(await page.locator('#saved-cards-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('saved-cards-mobile.png'),fullPage:true});
  await page.locator('.saved-card').getByRole('button',{name:'Open',exact:true}).click();
  const download=page.waitForEvent('download');await page.locator('#download').click();const d=await download,path=info.outputPath('saved-card.png');await d.saveAs(path);const png=await readFile(path);expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([1600,1900]);
});

test('two tabs can save independent cards without losing either copy',async({page,context})=>{
  await open(page);const other=await context.newPage();await open(other);
  await page.locator('#card-title').fill('First tab card');await other.locator('#card-title').fill('Second tab card');
  await library(page);await library(other);
  await Promise.all([page.locator('#saved-card-save').click(),other.locator('#saved-card-save').click()]);
  await expect(page.locator('.saved-card')).toHaveCount(2);await expect(other.locator('.saved-card')).toHaveCount(2);
  await page.reload();await library(page);await expect(page.locator('.saved-card')).toHaveCount(2);await other.close();
});

test('cancelled queued saves cannot act on a later new-card prompt',async({page,context})=>{
  await showcase(page);const original=await values(page);const other=await context.newPage();await open(other);
  await other.evaluate(()=>{window.qaLock=navigator.locks.request('bingo-studio.cards.v1',()=>new Promise(resolve=>window.qaRelease=resolve));});
  await expect.poll(()=>other.evaluate(()=>typeof window.qaRelease)).toBe('function');
  try {
    await library(page);await page.locator('#saved-card-save').click();await expect(page.locator('#saved-card-save')).toBeDisabled();await closeLibrary(page);
    await page.locator('#new-card').click();await expect(page.locator('#saved-cards-dialog')).toBeVisible();
    await other.evaluate(async()=>{window.qaRelease();await window.qaLock;});
    await expect(page.locator('#saved-card-save')).toBeEnabled();await expect(page.locator('#saved-cards-dialog')).toBeVisible();expect(await values(page)).toEqual(original);
  } finally {await other.evaluate(()=>window.qaRelease?.());await other.close();}
});

test('room predictions can be saved locally without unlocking room size or replacing the room card',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await showcase(page);const original=await values(page);
  await page.locator('#play-friends').click();const code=await page.locator('#room-entry-code').inputValue();
  await page.locator('#room-entry-player').fill('Saved-card QA');await page.locator('#room-entry-name').fill('Library integration');await page.locator('#room-entry-source').selectOption('copy');
  await page.locator('#room-entry-submit').click();await expect(page.locator('#room-access')).toBeVisible();await page.getByRole('button',{name:'Close access',exact:true}).click();
  try {
    await expect(page.locator('#play-friends')).toBeHidden();await expect(page.locator('.header-actions')).toHaveCSS('position','static');
    await expect(page.locator('#new-card')).toBeDisabled();await expect(page.locator('#size-options [data-size="3"]')).toBeDisabled();
    await page.locator('#save-card').click();await expect(page.locator('#saved-card-name')).toBeFocused();await page.locator('#saved-card-save').click();await expect(page.locator('.saved-card')).toHaveCount(1);await expect(page.locator('.saved-card').getByRole('button',{name:'Open',exact:true})).toBeDisabled();
    await expect(page.locator('#saved-cards-room-note')).toBeVisible();await closeLibrary(page);expect(await values(page)).toEqual(original);await expect(page.locator('#room-shell')).toBeVisible();
    await page.locator('#room-everyone').click();await library(page);await expect(page.locator('.saved-card')).toHaveCount(1);await expect(page.locator('.saved-card').getByRole('button',{name:'Open',exact:true})).toBeDisabled();await closeLibrary(page);
    await page.locator('#room-mine').click();await page.locator('#room-leave').click();await expect(page.locator('#room-shell')).toBeHidden();await expect(page.locator('.header-actions')).toHaveCSS('position','fixed');await expect(page.locator('#play-friends')).toBeInViewport({ratio:1});expect(await values(page)).toEqual(original);
  } finally {
    await page.evaluate(async code=>{const r=await fetch(`/api/rooms/${code}`),{snapshot:s}=await r.json();if(s?.you.host)await fetch(`/api/rooms/${code}/commands`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({opId:crypto.randomUUID(),roomId:s.room.id,roundId:s.room.roundId,type:'delete_room',payload:{confirm:true}})});},code);
  }
});
