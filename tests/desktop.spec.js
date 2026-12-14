import { test, expect, _electron as electron } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('GESTR defaults to keyboard, offers fixed modes, and remembers key mappings and behaviors', async () => {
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
    await expect(page.getByRole('combobox')).toHaveCount(17);
    const mode = page.getByLabel('Control mode', { exact: true });
    await expect(mode).toHaveValue('keyboard');
    const reset = page.getByRole('button', { name: 'Reset to Defaults' });
    await expect(reset).toBeDisabled();
    const openPalm = page.getByLabel('Key for Open Palm', { exact: true });
    await expect(openPalm).toHaveValue('');
    await openPalm.selectOption('W');
    await expect(openPalm).toHaveValue('W');
    const openPalmBehavior = page.getByLabel('Key behavior for Open Palm', { exact: true });
    await expect(openPalmBehavior).toHaveValue('hold');
    await openPalmBehavior.selectOption('tap');
    await expect(openPalmBehavior).toHaveValue('tap');
    await expect(page.getByLabel('Key for Point Up', { exact: true })).toHaveValue('W');
    await expect(openPalm.locator('option').filter({ hasText: 'Left Click' })).toHaveCount(0);
    await page.screenshot({ path: 'test-results/mappings.png' });
    await tab('Home').click();
    const openPalmSummary = page.locator('.mapping-row').filter({ hasText: 'Open Palm' });
    await expect(openPalmSummary).toContainText('W');
    await expect(openPalmSummary).toContainText('One Tap');

    await tab('Mappings').click();
    await mode.selectOption('joystick');
    await expect(reset).toHaveCount(0);
    await expect(page.getByRole('combobox')).toHaveCount(1);
    await expect(page.getByText('Move fist up')).toBeVisible();
    await mode.selectOption('mouse');
    const left = page.getByLabel('Left button behavior');
    await expect(left.locator('option')).toHaveText(['One Click', 'Hold']);
    await expect(left).toHaveValue('click');
    await left.selectOption('hold');
    await expect(page.getByLabel('Right button behavior')).toHaveValue('click');
    await page.screenshot({ path: 'test-results/mouse.png' });
    await expect(page.getByText('Move cursor', { exact: true })).toBeVisible();
    await tab('Home').click();
    await expect(page.getByRole('button', { name: 'Enable Mouse Control' })).toBeDisabled();
    await tab('Mappings').click();
    await mode.selectOption({ label: 'Gesture to Scroll' });
    await expect(page.getByText('Scroll down', { exact: true })).toBeVisible();
    await tab('Home').click();
    await expect(page.getByRole('button', { name: 'Enable Scroll Control' })).toBeDisabled();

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
    await expect(reopened.getByLabel('Control mode')).toHaveValue('keyboard');
    await expect(reopened.getByLabel('Key for Open Palm')).toHaveValue('W');
    await expect(reopened.getByLabel('Key behavior for Open Palm')).toHaveValue('tap');
    await reopened.getByLabel('Key for Point Up').selectOption('A');
    await reopened.getByRole('button', { name: 'Reset to Defaults' }).click();
    await expect(reopened.getByLabel('Key for Open Palm')).toHaveValue('');
    await expect(reopened.getByLabel('Key behavior for Open Palm')).toHaveValue('hold');
    await expect(reopened.getByLabel('Key for Point Up')).toHaveValue('W');
    await expect(reopened.getByRole('button', { name: 'Reset to Defaults' })).toBeDisabled();
    await reopened.getByLabel('Control mode').selectOption('mouse');
    await expect(reopened.getByLabel('Left button behavior')).toHaveValue('hold');
    await expect(reopened.getByLabel('Right button behavior')).toHaveValue('click');
  } finally {
    if (app) await app.close();
    await rm(profile, { force: true, recursive: true, maxRetries: 3 }).catch(() => {});
  }
});
