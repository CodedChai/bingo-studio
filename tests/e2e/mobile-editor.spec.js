// Browser-boundary viewport simulation, not app-state or API mocks.
import { test,expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
async function open(page){await page.setViewportSize({width:390,height:844});await page.goto('/');await page.locator('#card-art svg').waitFor();await page.locator('#grid textarea').first().scrollIntoViewIfNeeded();}
async function edit(page){await page.locator('#grid textarea').first().click();await expect(page.locator('#cell-dialog')).toBeVisible();await expect(page.locator('#cell-input')).toBeFocused();}
async function attemptBackgroundScroll(page,browserName){
 // Mobile WebKit has no wheel protocol. Also exercise the real window scroll
 // API in every engine; never alter the app's state or the lock implementation.
 if(browserName!=='webkit'){await page.mouse.move(5,12);await page.mouse.wheel(0,500);}
 await page.evaluate(()=>window.scrollBy({top:500,behavior:'instant'}));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function simulateVisibleViewport(page){
 await page.addInitScript(()=>{
  const viewport=window.visualViewport;if(!viewport)return;
  for(const key of ['height','width','offsetTop','offsetLeft']){
   const getter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(viewport),key)?.get;
   Object.defineProperty(viewport,key,{configurable:true,get(){return window.qaVisibleViewport?.[key]??getter.call(viewport);}});
  }
 });
}
for(const close of ['Done','close button','Escape','backdrop']){
 test(`mobile editor locks background and ${close} dismisses editing focus without losing text`,async({page,browserName})=>{
  await open(page);const before=await page.evaluate(()=>({y:scrollY,top:document.querySelector('.paper-wrap').getBoundingClientRect().top}));await edit(page);await page.locator('#cell-input').fill('My prediction 🦊');
  await attemptBackgroundScroll(page,browserName);
  expect(await page.locator('.paper-wrap').evaluate(e=>e.getBoundingClientRect().top)).toBeCloseTo(before.top,0);
  if(close==='Done')await page.locator('#cell-dialog').getByRole('button',{name:'Done',exact:true}).click();
  else if(close==='close button')await page.getByRole('button',{name:'Done editing square',exact:true}).click();
  else if(close==='Escape')await page.keyboard.press('Escape');
  else await page.mouse.click(4,4);
  await expect(page.locator('#cell-dialog')).toBeHidden();
  expect(await page.evaluate(()=>/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)||document.activeElement.isContentEditable)).toBe(false);
  await expect(page.locator('#grid textarea').first()).toHaveValue('My prediction 🦊');await expect.poll(()=>page.evaluate(()=>scrollY)).toBeCloseTo(before.y,0);
  // No delayed native focus restoration may reopen the editor.
  await page.waitForTimeout(150);await expect(page.locator('#cell-dialog')).toBeHidden();
 });
}
for(const [height,offsetTop] of [[400,0],[320,90],[260,130]]){
 test(`mobile editor fits the keyboard-visible viewport ${height}px with offset ${offsetTop}`,async({page},info)=>{
  await simulateVisibleViewport(page);await open(page);await edit(page);
  await page.evaluate(({height,offsetTop})=>{window.qaVisibleViewport={height,width:390,offsetTop,offsetLeft:0};visualViewport.dispatchEvent(new Event('resize'));visualViewport.dispatchEvent(new Event('scroll'));},{height,offsetTop});
  await expect.poll(async()=>page.locator('#cell-dialog').evaluate((e,{height,offsetTop})=>{const r=e.getBoundingClientRect();return Math.abs(r.top+r.height/2-(offsetTop+height/2));},{height,offsetTop})).toBeLessThan(2);
  for(const selector of ['#cell-input','#cell-prev','#cell-next','#cell-dialog .cell-navigation .primary']){
   const r=await page.locator(selector).boundingBox();expect(r.y).toBeGreaterThanOrEqual(offsetTop+8);expect(r.y+r.height).toBeLessThanOrEqual(offsetTop+height-8);
  }
  await page.locator('#cell-input').fill('Keyboard-safe prediction');await page.locator('#cell-next').click();await expect(page.locator('#cell-position')).toContainText('SQUARE 02');await page.locator('#cell-prev').click();await expect(page.locator('#cell-input')).toHaveValue('Keyboard-safe prediction');
  await page.screenshot({path:info.outputPath('keyboard-visible-editor.png')});
 });
}
test('nested dialogs keep the page locked until the final modal closes',async({page,browserName})=>{
 await open(page);await page.locator('#example').click();await page.locator('#grid textarea').last().scrollIntoViewIfNeeded();const originalY=await page.evaluate(()=>scrollY);expect(originalY).toBeGreaterThan(100);await page.locator('#saved-cards-open').click();await page.locator('#saved-card-save').click();await expect(page.locator('.saved-card')).toHaveCount(1);
 await page.locator('.saved-card').getByRole('button',{name:'Delete',exact:true}).click();await expect(page.locator('#confirm-dialog')).toBeVisible();await page.locator('#confirm-dialog').getByRole('button',{name:'Keep editing',exact:true}).click();
 const before=await page.locator('.paper-wrap').evaluate(e=>e.getBoundingClientRect().top);await attemptBackgroundScroll(page,browserName);expect(await page.locator('.paper-wrap').evaluate(e=>e.getBoundingClientRect().top)).toBeCloseTo(before,0);
 await page.getByRole('button',{name:'Close saved cards',exact:true}).click();await expect.poll(()=>page.evaluate(()=>scrollY)).toBeCloseTo(originalY,0);
});
test('dialog and square effects animate without rebuilding the input or moving its caret',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});await open(page);
 await page.evaluate(()=>{window.qaAnimations=[];const animate=Element.prototype.animate;Element.prototype.animate=function(...args){const result=animate.apply(this,args);window.qaAnimations.push({target:this.id,frames:args[0]});return result;};});
 await edit(page);await expect.poll(()=>page.evaluate(()=>window.qaAnimations.some(a=>a.target==='cell-dialog'))).toBe(true);
 await page.locator('#cell-input').fill('A prediction');await page.locator('#cell-next').click();await expect.poll(()=>page.evaluate(()=>window.qaAnimations.some(a=>a.target==='cell-input'))).toBe(true);
 await expect(page.locator('#cell-input')).toBeFocused();await page.locator('#cell-input').fill('Another prediction');await page.locator('#cell-input').press('ArrowLeft');
 const caret=await page.locator('#cell-input').evaluate(e=>{window.qaAnimatedInput=e;return [e.selectionStart,e.selectionEnd];});await page.waitForTimeout(180);expect(await page.locator('#cell-input').evaluate(e=>({same:e===window.qaAnimatedInput,caret:[e.selectionStart,e.selectionEnd]}))).toEqual({same:true,caret});
 await page.locator('#cell-prev').click();await expect(page.locator('#cell-input')).toHaveValue('A prediction');
});
test('reduced motion skips studio animations and still permits editing and closing',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await open(page);
 await page.evaluate(()=>{window.qaAnimationCalls=0;const animate=Element.prototype.animate;Element.prototype.animate=function(...args){window.qaAnimationCalls++;return animate.apply(this,args);};});
 await edit(page);await page.locator('#cell-next').click();await expect(page.locator('#cell-input')).toBeFocused();expect(await page.evaluate(()=>window.qaAnimationCalls)).toBe(0);await page.keyboard.press('Escape');await expect(page.locator('#cell-dialog')).toBeHidden();
});
test('viewport changes preserve the same input, Unicode text and caret without dropping focus',async({page})=>{
 await simulateVisibleViewport(page);await open(page);await edit(page);await page.locator('#cell-input').fill('🦊 A prediction to keep while the keyboard moves');await page.locator('#cell-input').press('ArrowLeft');
 const before=await page.locator('#cell-input').evaluate(e=>{window.qaInputNode=e;return {value:e.value,start:e.selectionStart,end:e.selectionEnd};});
 await page.evaluate(()=>{window.qaVisibleViewport={width:390,height:320,offsetTop:90,offsetLeft:0};visualViewport.dispatchEvent(new Event('resize'));});
 await expect(page.locator('#cell-input')).toBeFocused();expect(await page.locator('#cell-input').evaluate(e=>({same:e===window.qaInputNode,value:e.value,start:e.selectionStart,end:e.selectionEnd}))).toEqual({same:true,...before});
 await page.keyboard.press('Escape');await page.reload();await expect(page.locator('#grid textarea').first()).toHaveValue(before.value);
});
test('native printing while editing retains a complete one-page card and the editor scroll lock',async({page,browserName},info)=>{
 test.skip(browserName!=='chromium','Native PDF creation requires Chromium.');await open(page);await page.locator('#grid textarea').last().scrollIntoViewIfNeeded();const originalY=await page.evaluate(()=>scrollY);expect(originalY).toBeGreaterThan(100);await page.locator('#grid textarea').last().click();await expect(page.locator('#cell-input')).toBeFocused();await page.locator('#cell-input').fill('Native print while editing');
 await page.evaluate(()=>addEventListener('beforeprint',()=>{const r=document.querySelector('#print-target > svg').getBoundingClientRect();window.qaPrintRect={top:r.top,height:r.height};}));
 await page.emulateMedia({media:'print'});
 const bytes=await page.pdf({path:info.outputPath('editing-A4.pdf'),format:'A4',printBackground:true});expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);const printRect=await page.evaluate(()=>window.qaPrintRect);expect(printRect.height).toBeGreaterThan(100);expect(printRect.top).toBeGreaterThanOrEqual(0);
 await page.emulateMedia({media:'screen'});
 await expect(page.locator('#cell-dialog')).toBeVisible();const before=await page.locator('.paper-wrap').evaluate(e=>e.getBoundingClientRect().top);await page.mouse.move(3,3);await page.mouse.wheel(0,500);expect(await page.locator('.paper-wrap').evaluate(e=>e.getBoundingClientRect().top)).toBeCloseTo(before,0);
 await page.keyboard.press('Escape');await expect.poll(()=>page.evaluate(()=>scrollY)).toBeCloseTo(originalY,0);
});
test('multiline paste hands off to its dialog without unlocking the background or stealing focus',async({page,browserName})=>{
 await open(page);await page.locator('#grid textarea').last().scrollIntoViewIfNeeded();const originalY=await page.evaluate(()=>scrollY);expect(originalY).toBeGreaterThan(100);await page.locator('#grid textarea').last().click();await expect(page.locator('#cell-input')).toBeFocused();
 const before=await page.locator('.paper-wrap').evaluate(e=>e.getBoundingClientRect().top);
 await page.locator('#cell-input').evaluate(e=>{
  const data=new DataTransfer();data.setData('text/plain','First prediction\nSecond prediction');
  const event=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data});
  // Firefox strips payloads from untrusted ClipboardEvent construction. Supply
  // only that OS/browser boundary payload; app handlers and state remain real.
  if(!event.clipboardData.getData('text/plain'))Object.defineProperty(event,'clipboardData',{value:data});
  e.dispatchEvent(event);
 });
 await expect(page.locator('#cell-dialog')).toBeHidden();await expect(page.locator('#paste-dialog')).toBeVisible();await expect(page.locator('#paste-text')).toBeFocused();await expect(page.locator('#paste-text')).toHaveValue('First prediction\nSecond prediction');
 await attemptBackgroundScroll(page,browserName);expect(await page.locator('.paper-wrap').evaluate(e=>e.getBoundingClientRect().top)).toBeCloseTo(before,0);await expect(page.locator('#paste-text')).toBeFocused();
 await page.getByRole('button',{name:'Close paste list',exact:true}).click();await expect.poll(()=>page.evaluate(()=>scrollY)).toBeCloseTo(originalY,0);
});
