import { test, expect } from '@playwright/test';

test('observer sees a guest leave and reconnect without a refresh', async ({ browser, baseURL }) => {
  expect(new URL(baseURL).hostname).toBe('127.0.0.1');
  const contexts = [];
  let host;
  try {
    const open = async () => {
      const context = await browser.newContext({baseURL}); contexts.push(context);
      const page = await context.newPage(); await page.goto('/'); return page;
    };
    host = await open();
    await host.locator('#size-options [data-size="3"]').click();
    for (let i=0; i<9; i++) await host.locator('#grid textarea').nth(i).fill(`Prediction ${i+1}`);
    await host.locator('#play-friends').click();
    const code = await host.locator('#room-entry-code').inputValue();
    await host.locator('#room-entry-player').fill('Host');
    await host.locator('#room-entry-name').fill('Presence test');
    await host.locator('#room-entry-size').selectOption('3');
    await host.locator('#room-entry-source').selectOption('copy');
    const hostSocket = host.waitForEvent('websocket');
    await host.locator('#room-entry-submit').click();
    await expect(host.locator('#room-access')).toBeVisible();
    await host.getByRole('button',{name:'Close access'}).click();
    const observerSocket = await hostSocket;
    const received = [];
    observerSocket.on('framereceived', ({payload}) => {
      try { const message = JSON.parse(payload); const player = message.snapshot?.players.find(p => p.name === 'Guest'); if (player) received.push(player.online); } catch {}
    });
    const guest = await open();
    await guest.locator('#play-friends').click(); await guest.locator('#room-join-tab').click();
    await guest.locator('#room-entry-code').fill(code); await guest.locator('#room-entry-player').fill('Guest');
    await guest.locator('#room-entry-submit').click(); await expect(guest.locator('#room-entry-submit')).toHaveText('Join room');
    const guestSocket = guest.waitForEvent('websocket');
    await guest.locator('#room-entry-submit').click(); await expect(guest.locator('#room-access')).toBeVisible();
    await guest.getByRole('button',{name:'Close access'}).click(); const targetSocket = await guestSocket;
    const targetClosed = new Promise(resolve => targetSocket.on('close', resolve));
    const row = host.locator('.room-player').filter({has:host.getByRole('heading',{name:'Guest',exact:true})});
    await expect(row).toContainText('Online');
    received.length = 0;
    await guest.locator('#room-leave').click(); await expect(guest.locator('#play-friends')).toBeVisible();
    await targetClosed;
    await expect(row).toContainText('Away', {timeout:10000});
    expect(received).toContain(false);
    await guest.goto(`/#/room/${code}`);
    await expect(row).toContainText('Online', {timeout:10000});
  } finally {
    if (host && await host.locator('#room-shell').isVisible()) {
      if (!await host.locator('#room-host').evaluate(e=>e.open)) await host.locator('#room-host summary').click();
      await host.locator('#room-delete').click(); await host.locator('#confirm-action').click();
      await expect(host.locator('#room-shell')).toBeHidden();
    }
    for (const context of contexts) await context.close();
  }
});
