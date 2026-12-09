// Real public UI and persisted draft reads; no app-state seeding/imports.
import {test,expect} from '@playwright/test';
async function open(page,width=1280){await page.setViewportSize({width,height:width<740?844:1000});await page.goto('/');await page.locator('#card-art svg').waitFor();}
async function draft(page){
 await expect.poll(()=>page.evaluate(()=>{
  const d=JSON.parse(localStorage.getItem('bingo-studio.draft.v1')||'null');if(!d)return false;
  return d.title===document.querySelector('#card-title').value && d.cells.length===document.querySelector('#grid').children.length && d.free===document.querySelector('#free-center').checked && document.querySelector('#card').classList.contains(`theme-${d.theme}`) && [...document.querySelectorAll('#grid textarea')].every(e=>e.value===d.cells[Number(e.dataset.index)]);
 })).toBe(true);
 return page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.draft.v1')));
}
async function example(page){await page.locator('#example').click();await expect(page.locator('#grid textarea').first()).toHaveValue('A surprise sequel');return draft(page);}
async function editFirst(page,text){await page.locator('#grid textarea').first().click();if(await page.locator('#cell-dialog').isVisible()){await page.locator('#cell-input').fill(text);await page.locator('#cell-dialog .cell-navigation .primary').click();}else{await page.locator('#grid textarea').first().fill(text);await page.locator('#theme-open').focus();}}
for(const width of [1280,390,320])test(`Redo beside Undo restores the complete card and fits at ${width}px`,async({page})=>{
 await open(page,width);await expect(page.locator('#undo')).toBeDisabled();await expect(page.getByRole('button',{name:'Redo last change',exact:true})).toBeDisabled();
 const original=await example(page);await page.locator('#undo').click();await expect(page.locator('#grid textarea').first()).toHaveValue('');await expect(page.locator('#undo')).toBeDisabled();await expect(page.locator('#redo')).toBeEnabled();
 await page.locator('#redo').scrollIntoViewIfNeeded();const u=await page.locator('#undo').boundingBox(),r=await page.locator('#redo').boundingBox();expect(r.width).toBeGreaterThanOrEqual(44);expect(r.height).toBeGreaterThanOrEqual(44);expect(r.x).toBeGreaterThan(u.x);expect(Math.abs(r.y-u.y)).toBeLessThan(2);expect(r.x+r.width).toBeLessThanOrEqual(width);
 await page.locator('#redo').click();expect(await draft(page)).toEqual(original);await expect(page.locator('#redo')).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('repeated Undo and Redo restore theme, hidden center, grid size and trimmed predictions exactly',async({page})=>{
 await open(page);const original=await example(page);await page.locator('#free-center').check();const free=await draft(page);expect(free.cells[12]).toBe(original.cells[12]);
 await page.locator('#theme-open').click();await page.locator('#theme-dialog [data-theme="neon"]').click();const themed=await draft(page);
 await page.locator('#size-options [data-size="3"]').click();await page.locator('#saved-card-trim').click();const trimmed=await draft(page);expect(trimmed.size).toBe(3);
 for(const previous of [themed,free,original]){await page.locator('#undo').click();expect(await draft(page)).toEqual(previous);}
 for(const next of [free,themed,trimmed]){await page.locator('#redo').click();expect(await draft(page)).toEqual(next);}
 await page.reload();await page.locator('#card-art svg').waitFor();expect(await draft(page)).toEqual(trimmed);await expect(page.locator('#undo')).toBeDisabled();await expect(page.locator('#redo')).toBeDisabled();
});
for(const width of [1280,390])test(`refocusing without edits preserves Redo, a genuine edit clears it at ${width}px`,async({page})=>{
 await open(page,width);const original=await example(page);await page.locator('#undo').click();await page.locator('#card-title').focus();await page.locator('#theme-open').focus();
 await page.locator('#grid textarea').first().click();if(await page.locator('#cell-dialog').isVisible())await page.keyboard.press('Escape');else await page.locator('#theme-open').focus();
 await expect(page.locator('#undo')).toBeDisabled();await expect(page.locator('#redo')).toBeEnabled();await page.locator('#redo').click();expect(await draft(page)).toEqual(original);
 await page.locator('#undo').click();await editFirst(page,'A new branch 🦊');await expect(page.locator('#redo')).toBeDisabled();expect((await draft(page)).cells[0]).toBe('A new branch 🦊');await page.locator('#undo').click();await page.locator('#redo').click();expect((await draft(page)).cells[0]).toBe('A new branch 🦊');
});
test('Ctrl/Cmd Shift Z and Ctrl Y redo, without intercepting input or modal editing',async({page})=>{
 await open(page);const original=await example(page);await page.locator('#theme-open').focus();
 for(const [undo,redo] of [['Control+z','Control+Shift+z'],['Meta+z','Meta+Shift+z'],['Control+z','Control+y']]){
  await page.keyboard.press(undo);await expect(page.locator('#grid textarea').first()).toHaveValue('');await page.keyboard.press(redo);expect(await draft(page)).toEqual(original);
 }
 await page.keyboard.press('Control+z');await page.locator('#card-title').focus();await page.keyboard.press('Control+Shift+z');await expect(page.locator('#grid textarea').first()).toHaveValue('');await expect(page.locator('#redo')).toBeEnabled();
 await page.locator('#paste-open').click();await page.keyboard.press('Control+Shift+z');await expect(page.locator('#paste-dialog')).toBeVisible();await expect(page.locator('#grid textarea').first()).toHaveValue('');await page.keyboard.press('Escape');await page.locator('#redo').click();expect(await draft(page)).toEqual(original);
});
