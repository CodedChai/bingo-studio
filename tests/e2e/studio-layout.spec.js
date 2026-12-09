import { test,expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
for(const width of [1280,390,320]){
 test(`Save card beside download stores an editable named copy at ${width}px without changing the draft`,async({page},info)=>{
  await page.setViewportSize({width,height:1000});await page.goto('/');await page.locator('#card-art svg').waitFor();
  const save=page.getByRole('group',{name:'Save or export your card',exact:true}).getByRole('button',{name:'Save card',exact:true});
  await expect(save).toBeDisabled();await page.locator('#example').click();await expect(save).toBeEnabled();
  const original=await page.locator('#grid textarea').evaluateAll(es=>es.map(e=>e.value));
  await page.locator('.export-actions').scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('save-card-toolbar.png')});
  await save.click();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await expect(page.locator('#saved-card-name')).toBeFocused();
  expect(await page.locator('#saved-card-name').evaluate(e=>e.selectionStart===0 && e.selectionEnd===e.value.length)).toBe(true);
  await page.keyboard.press('Escape');await expect(save).toBeFocused();await save.click();
  await page.locator('#saved-card-name').fill('Saved from card toolbar 🦊');await page.locator('#saved-card-save').click();await expect(page.locator('.saved-card')).toHaveCount(1);await expect(page.locator('.saved-card h3')).toHaveText('Saved from card toolbar 🦊');
  await page.getByRole('button',{name:'Close saved cards',exact:true}).click();await expect(save).toBeFocused();expect(await page.locator('#grid textarea').evaluateAll(es=>es.map(e=>e.value))).toEqual(original);
  await page.reload();await page.locator('#saved-cards-open').click();await expect(page.locator('.saved-card h3')).toHaveText('Saved from card toolbar 🦊');await expect(page.locator('.saved-card')).toHaveCount(1);
  const copy=await page.evaluate(()=>JSON.parse(localStorage.getItem('bingo-studio.cards.v1')).cards[0].draft);expect(copy.cells).toEqual(original);expect(copy.size).toBe(5);expect(copy.title).toBe('Showcase predictions');
 });
}
for(const [width,height] of [[390,844],[320,640]]){
 test(`mobile studio actions remain reachable at the card and page bottom at ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height});await page.goto('/');await page.locator('#card-art svg').waitFor();
  await page.locator('.paper-wrap').evaluate(e=>e.scrollIntoView({block:'start'}));
  expect(await page.locator('.site-header').evaluate(e=>e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
  await expect(page.locator('#play-friends')).toBeInViewport({ratio:1});await expect(page.locator('#saved-cards-open')).toBeInViewport({ratio:1});
  await page.screenshot({path:info.outputPath('mobile-at-card.png')});
  await page.locator('#play-friends').click();await expect(page.locator('#room-entry')).toBeVisible();await page.getByRole('button',{name:'Close rooms',exact:true}).click();
  await page.locator('#saved-cards-open').click();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await page.getByRole('button',{name:'Close saved cards',exact:true}).click();
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  const clearance=await page.evaluate(()=>({footer:document.querySelector('.site-footer').getBoundingClientRect().bottom,bar:document.querySelector('.header-actions').getBoundingClientRect().top}));expect(clearance.footer).toBeLessThanOrEqual(clearance.bar);
  await page.locator('#grid textarea').last().click();await expect(page.locator('#cell-dialog')).toBeVisible();await page.locator('#cell-input').fill('Keep my mobile prediction');await page.getByRole('button',{name:'Done editing square',exact:true}).click();
  await page.locator('#new-card').click();await page.locator('#saved-card-discard').click();await expect(page.locator('#toast')).toBeVisible();
  const gap=await page.evaluate(()=>({toast:document.querySelector('#toast').getBoundingClientRect().bottom,bar:document.querySelector('.header-actions').getBoundingClientRect().top}));expect(gap.toast).toBeLessThanOrEqual(gap.bar);
  await page.locator('#toast').getByRole('button',{name:'Undo',exact:true}).click();await expect(page.locator('#grid textarea').last()).toHaveValue('Keep my mobile prediction');
  await page.locator('#play-friends').click();await expect(page.locator('#room-entry')).toBeVisible();await page.getByRole('button',{name:'Close rooms',exact:true}).click();
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.screenshot({path:info.outputPath('mobile-footer-clearance.png')});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}
for(const width of [1280,760,390,320]){
 test(`studio actions and card actions have a clear, tappable hierarchy at ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:1000});await page.goto('/');await page.locator('#card-art svg').waitFor();
  await expect(page.locator('.site-header #play-friends')).toHaveCount(1);await expect(page.locator('.site-header #saved-cards-open')).toHaveCount(1);await expect(page.locator('.intro #play-friends')).toHaveCount(0);
  await expect(page.locator('.canvas-bar .live-badge')).toHaveCount(0);await expect(page.locator('#i-bingo [data-logo-cell]')).toHaveCount(25);
  await expect(page.locator('#clear')).toHaveCount(0);await expect(page.locator('#download')).toHaveAccessibleName('Download image');
  await expect(page.locator(width<=740?'.mobile-edit-help':'.desktop-edit-help')).toBeVisible();
  for(const id of ['new-card','shuffle','undo','save-card','print','download'])await expect(page.locator(`.canvas-section .export-bar #${id}`)).toHaveCount(1);
  const layout=await page.evaluate(()=>{
   const box=s=>document.querySelector(s).getBoundingClientRect().toJSON();
   return {width:innerWidth,scroll:document.documentElement.scrollWidth,header:box('.site-header'),intro:box('.intro'),paper:box('.paper-wrap'),actions:['#play-friends','#saved-cards-open','#new-card','#shuffle','#undo','#save-card','#print','#download'].map(selector=>{
    const e=document.querySelector(selector),r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return {selector,box:r.toJSON(),hit:hit===e||e.contains(hit)};
   })};
  });
  expect(layout.scroll).toBeLessThanOrEqual(layout.width);expect(layout.header.bottom).toBeLessThanOrEqual(layout.intro.top);
  for(const action of layout.actions){expect(action.box.height,`${action.selector} touch target`).toBeGreaterThanOrEqual(44);expect(action.hit,`${action.selector} must not be covered`).toBe(true);if(!['#play-friends','#saved-cards-open'].includes(action.selector))expect(action.box.bottom).toBeLessThanOrEqual(layout.paper.top);}
  await page.screenshot({path:info.outputPath('studio-layout.png'),fullPage:true});
  await page.locator('#play-friends').click();await expect(page.locator('#room-entry')).toBeVisible();await page.getByRole('button',{name:'Close rooms',exact:true}).click();
  await page.locator('#saved-cards-open').click();await expect(page.locator('#saved-cards-dialog')).toBeVisible();await page.getByRole('button',{name:'Close saved cards',exact:true}).click();
  if(width<=740){await page.locator('#grid textarea').first().click();await expect(page.locator('#cell-dialog')).toBeVisible();await page.locator('#cell-input').fill('An unexpected crossover 🦊');await page.getByRole('button',{name:'Done editing square',exact:true}).click();}
  else await page.locator('#grid textarea').first().fill('An unexpected crossover 🦊');
  await expect(page.locator('#download')).toBeEnabled();await page.locator('#undo').click();await expect(page.locator('#grid textarea').first()).toHaveValue('');
  const favicon=await page.request.get('/favicon.svg');expect(favicon.ok()).toBe(true);expect((await favicon.text()).match(/data-logo-cell=/g)).toHaveLength(25);
 });
}
test('download action retains its clear name after a real image export',async({page},info)=>{
 await page.goto('/');await page.locator('#card-art svg').waitFor();await page.locator('#example').click();
 await expect(page.locator('#download')).toHaveAccessibleName('Download image');const event=page.waitForEvent('download');await page.locator('#download').click();
 const download=await event,path=info.outputPath('download-label.png');await download.saveAs(path);const image=await readFile(path);expect([image.readUInt32BE(16),image.readUInt32BE(20)]).toEqual([1600,1900]);
 await expect(page.locator('#download')).toHaveAccessibleName('Download image');await expect(page.locator('#download')).toBeEnabled();
});
test('desktop square being typed in hides its artwork label so text is not doubled',async({page})=>{
 await page.setViewportSize({width:1280,height:1000});await page.goto('/');await page.locator('#card-art svg').waitFor();
 const input=page.locator('#grid textarea[data-index="3"]'),label=page.locator('#card-art [data-cell="3"] [data-cell-label]');
 await input.click();await input.pressSequentially('Some kind of title drop');await input.hover();
 await expect(label).toHaveCount(1);await expect(label).toHaveCSS('visibility','hidden');
 await expect(page.locator('#card-art [data-cell="4"]')).not.toHaveClass(/is-editing/);
 await page.locator('#grid textarea[data-index="4"]').focus();
 await expect(label).toHaveCSS('visibility','visible');
 await page.locator('#download').focus();
 await expect(page.locator('#card-art .is-editing')).toHaveCount(0);
});
