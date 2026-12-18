import { test, expect } from '@playwright/test';

async function open(page) { await page.goto('/'); await page.locator('#play-friends').click(); }
const field = (page, name) => page.getByRole('textbox', { name, exact: true });

test('validation: required fields, correction, modes and reopen', async ({ page }) => {
  let requests = 0;
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/rooms')) requests++; });
  await page.setViewportSize({ width: 390, height: 844 }); await open(page);
  const code=field(page,'Room code'), guest=field(page,'Your guest name'), event=field(page,'Event name');
  for (const input of [code,guest,event]) await expect(input.locator('..')).toContainText('Required');
  await page.locator('#room-entry-submit').click();
  await expect(guest).toBeFocused(); await expect(guest).toHaveAttribute('aria-invalid','true');
  await expect(event).toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#room-entry-validation')).toContainText('guest');
  await expect(page.locator('#room-entry-validation')).toContainText('Event');
  for (const input of [guest,event]) { const id=await input.getAttribute('aria-describedby'); expect(id).toBeTruthy(); await expect(page.locator(`#${id.split(' ').at(-1)}`)).toBeVisible(); }
  await expect(page.locator('#room-entry-submit')).toBeEnabled();
  await page.screenshot({path:'qa/room-validation/failed-390.png'});
  await guest.fill('  '); await event.fill('  '); await page.locator('#room-entry-submit').click();
  await expect(guest).toBeFocused(); await expect(event).toHaveAttribute('aria-invalid','true');
  await guest.fill('Guest'); await expect(guest).not.toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#room-entry-validation')).not.toContainText('guest');
  await event.press('Enter'); await expect(event).toBeFocused();
  await event.fill('Celebration'); await expect(page.locator('#room-entry-validation')).toBeHidden();
  await code.fill('bad!'); await page.locator('#room-entry-submit').click(); await expect(code).toBeFocused(); await expect(code).toHaveAttribute('aria-invalid','true');
  await code.fill(''); await page.locator('#room-entry-submit').click(); await expect(code).toHaveAttribute('aria-invalid','true');
  await page.locator('#room-join-tab').click(); await expect(page.locator('#room-entry-validation')).toBeHidden(); await expect(page.locator('#room-entry-name')).toBeDisabled();
  await page.locator('#room-create-tab').click(); await expect(event).toHaveValue('Celebration'); await expect(guest).toHaveValue('Guest');
  await page.locator('#room-entry-submit').click(); await page.getByRole('button',{name:'Close rooms'}).click();
  await page.locator('#play-friends').click(); await expect(page.locator('#room-entry-validation')).toBeHidden(); await expect(guest).toHaveValue('Guest'); await expect(event).toHaveValue('Celebration');
  expect(requests).toBe(0);
});

test('validation: mobile first invalid field is reachable', async ({page}) => {
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:640}); await open(page);
    await page.locator('#room-entry-code').fill(''); await page.locator('#room-entry-submit').click();
    const code=page.locator('#room-entry-code'); await expect(code).toBeFocused();
    const visible=await code.evaluate(e=>{const r=e.getBoundingClientRect(),d=e.closest('dialog').getBoundingClientRect();return r.top>=d.top && r.bottom<=d.bottom;}); expect(visible).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByRole('button',{name:'Close rooms'}).click();
  }
});

test('local only: valid create and join roundtrip', async ({browser,baseURL}) => {
  test.skip(!['localhost','127.0.0.1','::1'].includes(new URL(baseURL).hostname), 'Positive create/join writes are restricted to loopback.');
  const host=await browser.newContext({baseURL}), guest=await browser.newContext({baseURL}); const p=await host.newPage(), g=await guest.newPage(); let created=false;
  try {
    await open(p); const code=await p.locator('#room-entry-code').inputValue();
    await p.locator('#room-entry-player').fill('Synthetic host'); await p.locator('#room-entry-name').fill('Synthetic validation'); await p.locator('#room-entry-submit').click();
    await expect(p.locator('#room-access')).toBeVisible(); created=true; await p.getByRole('button',{name:'Close access'}).click();
    await open(g); await g.locator('#room-join-tab').click(); await g.locator('#room-entry-code').fill(code); await g.locator('#room-entry-player').fill('Synthetic guest');
    await expect(g.locator('#room-entry-name')).toBeDisabled(); await g.locator('#room-entry-submit').click(); await expect(g.locator('#room-entry-submit')).toHaveText('Join room'); await g.locator('#room-entry-submit').click(); await expect(g.locator('#room-access')).toBeVisible();
  } finally {
    if(created) { if(!await p.locator('#room-host').evaluate(e=>e.open)) await p.locator('#room-host summary').click(); await p.locator('#room-delete').click(); await p.locator('#confirm-action').click(); await expect(p.locator('#room-shell')).toBeHidden(); }
    await host.close(); await guest.close();
  }
});

test('names with hidden or text-direction characters are refused with a clear message', async ({page,baseURL}) => {
  test.skip(!['localhost','127.0.0.1','::1'].includes(new URL(baseURL).hostname), 'Create requests are restricted to loopback.');
  await open(page);
  await page.locator('#room-entry-player').fill('Host\u202Egnp.exe'); await page.locator('#room-entry-name').fill('Bidi check');
  await page.locator('#room-entry-submit').click();
  await expect(page.locator('#room-entry-error')).toContainText("can't include hidden or text-direction characters");
  await expect(page.locator('#room-access')).toBeHidden();
});
