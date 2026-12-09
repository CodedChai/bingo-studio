import { test, expect } from '@playwright/test';

test('local solo survives a real room visit', async ({page,baseURL}) => {
  if (new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Local rooms only');
  let recovery;
  try {
    await page.goto('/'); await page.getByRole('textbox',{name:/Square 1, row/}).fill('Solo prediction');
    await page.getByRole('button',{name:/^(Play solo|Resume solo)$/}).click(); await page.getByRole('button',{name:'Square 1: Solo prediction'}).click();
    await page.getByRole('button',{name:'Edit card'}).click();
    await page.getByRole('textbox',{name:/Square 1, row/}).fill('Editor prediction');
    await page.getByRole('button',{name:'Resume saved game'}).click();
    await page.locator('#play-friends').click();
    await page.locator('#room-entry-player').fill('Host'); await page.locator('#room-entry-name').fill('Solo isolation acceptance');
    await page.locator('#room-entry-source').selectOption('copy'); await page.locator('#room-entry-submit').click();
    await expect(page.locator('#room-access')).toBeVisible(); recovery=await page.locator('#room-private-link').inputValue();
    await page.getByRole('button',{name:'Close access',exact:true}).click();
    await expect(page.locator('#room-shell')).toBeVisible(); await expect(page.locator('#solo-panel')).toBeHidden(); await expect(page.locator('#play-solo')).toBeHidden();
    const saved=JSON.parse(await page.evaluate(()=>localStorage.getItem('bingo-studio.solo.v1')));
    expect(Object.keys(saved).sort()).toEqual(['active','card','version']); expect(saved.card.marks[0]).toBe(true);
    await page.locator('#room-leave').click(); await expect(page.locator('#room-shell')).toBeHidden();
    await expect(page.getByRole('textbox',{name:/Square 1, row/})).toHaveValue('Editor prediction');
    await page.getByRole('button',{name:'Resume saved game'}).click(); await expect(page.getByRole('button',{name:'Square 1: Solo prediction'})).toHaveAttribute('aria-pressed','true');
  } finally {
    if (recovery) {
      await page.goto(recovery); await expect(page.locator('#room-shell')).toBeVisible();
      if (await page.locator('#room-access').isVisible()) await page.getByRole('button',{name:'Close access',exact:true}).click();
      if (!await page.locator('#room-host').evaluate(e=>e.open)) await page.locator('#room-host summary').click();
      await page.locator('#room-delete').click(); await page.locator('#confirm-action').click(); await expect(page.locator('#room-shell')).toBeHidden();
    }
  }
});
