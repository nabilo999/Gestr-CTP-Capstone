import { test, expect, _electron as electron } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('minimized controls mirror the preview without taking focus', async () => {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'gestr-overlay-'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.GESTR_DEV_URL;
  const app = await electron.launch({ args: [path.resolve('tests/overlay-app.cjs'), '--user-data-dir=' + profile], env });
  try {
    const main = await app.firstWindow();
    const win = await app.browserWindow(main);
    const simulate = change => app.evaluate((_, values) => globalThis.simulate(values), change);
    await expect(main.getByRole('tab', { name: 'Home' })).toBeVisible();
    await simulate({ camera: 'live', label: 'point_up' });
    const area = await app.evaluate(({ screen, BrowserWindow }) =>
      screen.getDisplayMatching(BrowserWindow.getAllWindows()[0].getBounds()).workArea);
    await win.evaluate(w => w.minimize());
    await expect.poll(() => win.evaluate(w => w.isMinimized())).toBe(true);
    expect(app.windows()).toHaveLength(1);
    const opened = app.waitForEvent('window');
    await simulate({ keyboard: 'on', heldKey: 'W' });
    const panel = await opened;
    await expect(panel.locator('strong')).toHaveText('Point Up');
    await expect(panel.locator('kbd')).toHaveText('W');
    await expect(panel.locator('.tracking-overlay')).toBeVisible();
    await expect.poll(() => panel.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    expect(await panel.evaluate(() => typeof window.gestr)).toBe('undefined');
    const native = await app.browserWindow(panel);
    expect(await native.evaluate(w => [w.isAlwaysOnTop(), w.isFocused(), w.isVisible()])).toEqual([true, false, true]);
    const bounds = await native.evaluate(w => w.getBounds());
    expect(Math.abs(bounds.x + bounds.width / 2 - area.x - area.width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(bounds.y - area.y - 12)).toBeLessThanOrEqual(1);
    await panel.screenshot({ path: 'test-results/overlay.png' });
    expect(await panel.locator('.overlay-grip').evaluate(el => getComputedStyle(el).webkitAppRegion)).toBe('drag');
    await native.evaluate(w => {
      const [x, y] = w.getPosition();
      w.setPosition(x - 80, y + 100);
    });
    await expect.poll(() => native.evaluate(w => w.getPosition()[1])).toBeGreaterThan(bounds.y + 95);
    const moved = await native.evaluate(w => w.getPosition());
    await simulate({ mode: 'joystick', label: 'point_left', heldKey: 'A' });
    await expect(panel.locator('strong')).toHaveText('Fist left');
    await expect(panel.locator('kbd')).toHaveText('A');
    await simulate({ mode: 'mouse', label: 'open_palm', heldKey: null });
    await expect(panel.locator('strong')).toContainText('right click');
    await simulate({ label: 'fist', heldKey: 'MouseLeft' });
    await expect(panel.locator('strong')).toContainText('left held');
    await expect(panel.locator('kbd')).toHaveCount(0);
    await simulate({ mode: 'scroll', label: 'point_down' });
    await expect(panel.locator('strong')).toHaveText('Pointing down');
    await simulate({ keyboard: 'off' });
    await expect.poll(() => app.windows().length).toBe(1);
    await win.evaluate(w => w.restore());
    await expect.poll(() => win.evaluate(w => w.isMinimized())).toBe(false);
    await simulate({ keyboard: 'on' });
    const reopened = app.waitForEvent('window');
    await win.evaluate(w => w.minimize());
    const restoredPanel = await app.browserWindow(await reopened);
    await expect.poll(() => restoredPanel.evaluate(w => w.getPosition())).toEqual(moved);
    await win.evaluate(w => w.restore());
    await expect.poll(() => app.windows().length).toBe(1);
    await expect(main.locator('.live-preview img')).toBeVisible();
    await win.evaluate(w => w.minimize());
    await expect.poll(() => app.windows().length).toBe(2);
    await simulate({ camera: 'off', keyboard: 'off' });
    await expect.poll(() => app.windows().length).toBe(1);
  } finally {
    await app.close();
    await rm(profile, { force: true, recursive: true, maxRetries: 3 }).catch(() => {});
  }
});
