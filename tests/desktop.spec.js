import { test, expect, _electron as electron } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('GESTR starts with eight editable mappings and remembers changes after restart', async () => {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'gestr-desktop-'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.GESTR_DEV_URL;
  const executablePath = process.env.GESTR_TEST_EXECUTABLE;
  const appArgs = executablePath ? [] : [path.resolve('.')];
  const launch = () => electron.launch({
    executablePath, args: [...appArgs, '--user-data-dir=' + profile], env,
  });
  let app;
  try {
    app = await launch();
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const tab = (name) => page.getByRole('tab', { name, exact: true });
    const keyboard = () => page.getByRole('button', { name: 'Enable Keyboard Control' });
    await expect(tab('Home')).toHaveAttribute('aria-selected', 'true');
    expect(page.url()).toMatch(/^file:/);
    await expect(page.getByLabel('Mapping summary').locator('.mapping-row')).toHaveCount(8);
    await expect(keyboard()).toBeDisabled();
    await page.screenshot({ path: 'test-results/home.png' });

    await tab('Mappings').click();
    await expect(page.getByRole('combobox')).toHaveCount(8);
    const openPalm = page.getByLabel('Key for Open Palm', { exact: true });
    await expect(openPalm).toHaveValue('');
    await openPalm.selectOption('W');
    await expect(openPalm).toHaveValue('W');
    await expect(page.getByLabel('Key for Point Up', { exact: true })).toHaveValue('W');
    await expect(openPalm.locator('option').filter({ hasText: 'Left Click' })).toHaveCount(0);
    await page.screenshot({ path: 'test-results/mappings.png' });
    await tab('Home').click();
    await expect(page.locator('.mapping-row').filter({ hasText: 'Open Palm' })).toContainText('W');

    await tab('Gesture Settings').click();
    await expect(page.getByRole('slider', { name: 'Confidence Threshold', exact: true })).toBeDisabled();
    await tab('Camera').click();
    await expect(page.getByRole('button', { name: 'Calibrate' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Start Camera' })).toBeEnabled();
    await page.screenshot({ path: 'test-results/camera.png' });

    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(960, 640));
    for (const name of ['Home', 'Mappings', 'Gesture Settings', 'Camera']) {
      await tab(name).click();
      expect(await page.locator('.workspace').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await tab('Camera').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tab('Gesture Settings')).toHaveAttribute('aria-selected', 'true');
    expect(errors).toEqual([]);
    await app.close();

    app = await launch();
    const reopened = await app.firstWindow();
    await reopened.getByRole('tab', { name: 'Mappings' }).click();
    await expect(reopened.getByLabel('Key for Open Palm')).toHaveValue('W');
    await reopened.getByLabel('Key for Open Palm').selectOption('');
    await expect(reopened.getByLabel('Key for Open Palm')).toHaveValue('');
  } finally {
    if (app) await app.close();
    await rm(profile, { force: true, recursive: true, maxRetries: 3 }).catch(() => {});
  }
});
