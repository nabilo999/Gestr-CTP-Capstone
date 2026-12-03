import { test, expect, _electron as electron } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

async function launchHardwareApp(profile) {
  const executablePath = process.env.GESTR_TEST_EXECUTABLE;
  const appArgs = executablePath ? [] : [path.resolve('.')];
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.GESTR_DEV_URL;
  if (executablePath) env.Path = [env.SystemRoot, path.join(env.SystemRoot, 'System32')].join(';');
  return electron.launch({ executablePath, args: [...appArgs, '--user-data-dir=' + profile], env });
}

test('camera produces a live preview and can pause or stop', async () => {
  test.skip(process.env.GESTR_TEST_HARDWARE !== '1', 'Requires an interactive Windows desktop and webcam.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'gestr-camera-'));
  let app;
  try {
    app = await launchHardwareApp(profile);
    const page = await app.firstWindow();
    await page.getByRole('button', { name: 'Start Camera' }).click();
    const image = page.getByRole('img', { name: 'Live webcam preview' });
    await expect(image.or(page.getByRole('alert'))).toBeVisible({ timeout: 45000 });
    const diagnostic = await page.getByRole('alert').allTextContents();
    await expect(image, diagnostic.join(' ')).toBeVisible();
    await expect.poll(() => image.evaluate((preview) => preview.naturalWidth)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Enable Keyboard Control' }).click();
    await expect(page.getByText('Keyboard control is on.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Pause Keyboard Control' }).click();
    await expect(page.getByText('Keyboard control is off.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Camera' }).click();
    await expect(page.getByRole('button', { name: 'Start Camera' })).toBeEnabled();
    await expect(image).toHaveCount(0);
  } finally {
    if (app) await app.close();
    await rm(profile, { force: true, recursive: true, maxRetries: 3 }).catch(() => {});
  }
});

test('Windows receives a held key and its release', async () => {
  test.skip(process.env.GESTR_TEST_HARDWARE !== '1', 'Requires an interactive Windows desktop.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'gestr-keyboard-'));
  const executablePath = process.env.GESTR_TEST_EXECUTABLE;
  const python = path.resolve('.venv/Scripts/python.exe');
  let app;
  let worker;
  let observer;
  try {
    app = await launchHardwareApp(profile);
    const page = await app.firstWindow();
    const windowHandle = await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setAlwaysOnTop(true);
      window.focus();
      return window.getNativeWindowHandle().readBigUInt64LE().toString();
    });
    await page.bringToFront();

    // Observe the OS key state independently of Chromium's DOM focus.
    observer = spawn(python, ['-u', '-c', [
      'import ctypes, json, sys',
      'from ctypes import wintypes',
      'user32 = ctypes.WinDLL("user32")',
      'user32.GetForegroundWindow.restype = wintypes.HWND',
      'user32.GetAsyncKeyState.restype = ctypes.c_short',
      'for line in sys.stdin:',
      '    print(json.dumps({"window": str(user32.GetForegroundWindow()), "down": bool(user32.GetAsyncKeyState(0x57) & 0x8000)}))',
    ].join('\n')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const observations = createInterface({ input: observer.stdout })[Symbol.asyncIterator]();
    async function readKeyState() {
      observer.stdin.write('\n');
      const { value } = await observations.next();
      return JSON.parse(value);
    }

    const bundled = executablePath && path.join(path.dirname(executablePath), 'resources', 'gesture-runtime', 'gesture-worker.exe');
    worker = spawn(bundled || python, bundled ? ['input'] : [path.resolve('desktop_runtime/worker.py'), 'input'],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const messages = [];
    createInterface({ input: worker.stdout }).on('line', (line) => messages.push(JSON.parse(line)));
    await expect.poll(() => messages.some(({ type }) => type === 'ready')).toBe(true);
    const initial = await readKeyState();
    test.skip(initial.window !== windowHandle, 'Windows did not put the test window in the foreground.');
    expect(initial.down).toBe(false);

    const command = JSON.stringify({ key: 'W', sequence: 1 }) + '\n';
    worker.stdin.write(command);
    const refresh = setInterval(() => worker.stdin.write(command), 100);
    try {
      await expect.poll(() => messages.find(({ type }) => type === 'held')?.key).toBe('W');
      await expect.poll(readKeyState).toEqual({ window: windowHandle, down: true });
    } finally {
      clearInterval(refresh);
    }
    await expect.poll(() => messages.some(({ type }) => type === 'expired')).toBe(true);
    await expect.poll(async () => (await readKeyState()).down).toBe(false);
  } finally {
    worker?.stdin.end();
    observer?.stdin.end();
    if (app) await app.close();
    await rm(profile, { force: true, recursive: true, maxRetries: 3 }).catch(() => {});
  }
});
