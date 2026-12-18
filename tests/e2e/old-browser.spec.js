import { test, expect } from '@playwright/test';

test('supported browsers see no old-browser notice', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#play-friends')).toBeVisible();
  await expect(page.locator('.browser-warning')).toHaveCount(0);
});

test('browsers below the baseline get a visible notice', async ({page}) => {
  // structuredClone arrived in Safari 15.4 and Chrome 98, the supported floor.
  await page.addInitScript(() => { delete globalThis.structuredClone; });
  await page.goto('/');
  const note = page.getByRole('alert').filter({hasText: 'too old for Bingo Studio'});
  await expect(note).toBeVisible();
  const box = await note.boundingBox(); expect(box.y).toBeLessThan(5);
});
