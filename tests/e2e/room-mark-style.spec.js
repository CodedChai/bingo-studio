import { test, expect } from '@playwright/test';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });

test('live square hover is warm and unboxed while marking and keyboard focus work', async ({ browser, baseURL }) => {
  if (new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Room tests require the isolated loopback app.');
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await page.locator('#size-options [data-size="3"]').click();
    for (let i = 0; i < 9; i++) await page.locator('#grid textarea').nth(i).fill(`Prediction ${i + 1}`);
    await page.locator('#play-friends').click();
    await page.locator('#room-entry-player').fill('Host');
    await page.locator('#room-entry-name').fill('Hover test');
    await page.locator('#room-entry-size').selectOption('3');
    await page.locator('#room-entry-source').selectOption('copy');
    await page.locator('#room-entry-submit').click();
    await page.getByRole('button', { name: 'Close access' }).click();
    if (!await page.locator('#room-host').evaluate(e => e.open)) await page.locator('#room-host summary').click();
    await page.locator('#room-phase').click();
    if (await page.locator('#confirm-dialog').isVisible()) await page.locator('#confirm-action').click();
    await expect(page.locator('#room-code')).toContainText('LIVE');
    const square = page.getByRole('button', { name: /^Square 1:/ });
    await expect(square).toHaveAttribute('aria-pressed', 'false');
    await square.hover();
    const hover = await square.evaluate(e => ({ shadow: getComputedStyle(e).boxShadow, background: getComputedStyle(e).backgroundColor }));
    expect(hover.shadow).toBe('none');
    expect(hover.background).toBe('rgba(155, 82, 52, 0.08)');
    await square.click();
    await expect(square).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#card-art [data-room-mark]')).toHaveCount(1);
    await expect(page.locator('#room-status')).toContainText(/Connected|Saved/);
    await page.reload();
    await expect(square).toHaveAttribute('aria-pressed', 'true');
    await square.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(square).toBeFocused();
    const focus = await square.evaluate(e => ({ visible: e.matches(':focus-visible'), style: getComputedStyle(e).outlineStyle, width: getComputedStyle(e).outlineWidth }));
    expect(focus.visible).toBe(true);
    expect(focus.style).not.toBe('none');
    expect(parseFloat(focus.width)).toBeGreaterThanOrEqual(3);
  } finally {
    try {
      if (await page.locator('#room-shell').isVisible().catch(() => false)) {
      if (!await page.locator('#room-host').evaluate(e => e.open)) await page.locator('#room-host summary').click();
      await page.locator('#room-delete').click();
      await page.locator('#confirm-action').click();
        await expect(page.locator('#room-shell')).toBeHidden();
      }
    } finally {
      await context.close();
    }
  }
});
