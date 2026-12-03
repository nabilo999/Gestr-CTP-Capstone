import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { test, expect } from '@playwright/test';
import runtime from '../electron/recognition.cjs';

function fakeProcess() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.messages = [];
  child.stdin.on('data', (data) => child.messages.push(JSON.parse(data.toString())));
  child.report = (message) => child.stdout.write(JSON.stringify(message) + '\n');
  child.kill = () => child.emit('close', 0);
  child.stdin.on('finish', () => {
    child.report({ type: 'released' });
    child.kill();
  });
  return child;
}

test('hold begins on the third frame, switches without re-pressing shared keys, and resets on hand loss', () => {
  const hold = runtime.createGestureHold();
  const map = { open_palm: 'W', point_up: 'W', point_down: 'S', fist: null };
  expect([1, 2, 3, 4].map(() => hold.update('open_palm', map))).toEqual([null, null, 'W', 'W']);
  expect([1, 2, 3].map(() => hold.update('point_up', map))).toEqual(['W', 'W', 'W']);
  expect([1, 2, 3].map(() => hold.update('point_down', map))).toEqual(['W', 'W', 'S']);
  expect(hold.update(null, map)).toBeNull();
  expect(hold.update('point_down', map)).toBeNull();
  expect(hold.update('fist', map)).toBeNull();
});

test('recognition controller gates keyboard output and closes it on pause, stop, frame timeout, and capture failure', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'gestr-test-'));
  const children = {};
  let shortcut;
  const globalShortcut = {
    register: (_accelerator, callback) => { shortcut = callback; return true; },
    unregister: () => { shortcut = null; },
  };
  const published = [];
  const session = runtime.createRecognition({
    app: { getPath: () => directory }, globalShortcut,
    publish: (state) => published.push({ ...state }), preview: () => {},
    launch: (mode) => (children[mode] = fakeProcess()),
  });
  const frame = (label = 'open_palm') => children.recognize.report({ type: 'frame', label });
  const state = () => session.getState();
  const enable = () => {
    session.enableKeyboard();
    children.input.report({ type: 'ready' });
  };
  try {
    session.startCamera();
    session.enableKeyboard();
    expect(children.input).toBeUndefined();
    frame();
    expect(state().camera).toBe('live');
    session.setMapping('open_palm', 'W');
    enable();
    frame(); frame(); frame(); frame(null);
    expect(children.input.messages.map(({ key }) => key)).toEqual([null, null, 'W', null]);

    frame(); frame(); frame();
    session.setMapping('open_palm', 'D');
    expect(children.input.messages.at(-1).key).toBeNull();
    frame(); frame(); frame();
    expect(children.input.messages.at(-1).key).toBe('D');
    shortcut();
    expect(state().keyboard).toBe('off');
    expect(children.input.stdin.writableEnded).toBe(true);
    expect(state().camera).toBe('live');
    await expect.poll(() => state().inputClosing).toBe(false);

    enable();
    children.recognize.report({ type: 'error', message: 'Webcam disconnected.' });
    await expect.poll(() => state().camera).toBe('error');
    expect(state().error).toBe('Webcam disconnected.');
    expect(children.input.stdin.writableEnded).toBe(true);

    session.startCamera();
    frame();
    enable();
    await expect.poll(() => state().camera).toBe('error');
    expect(state().keyboard).toBe('off');
    expect(state().error).toContain('frames stopped');
    session.startCamera();
    frame();
    enable();
    frame(); frame(); frame();
    const command = children.input.messages.at(-1);
    children.input.report({ type: 'held', key: command.key, sequence: command.sequence });
    expect(state().heldKey).toBe('D');
    children.input.kill();
    expect(children.release).toBeDefined();
    await expect.poll(() => state().inputClosing).toBe(false);
    expect(state().heldKey).toBeNull();
    enable();
    await session.shutdown();
    expect(state().camera).toBe('off');
    expect(children.input.stdin.writableEnded).toBe(true);
    expect(published.some(({ heldKey }) => heldKey === 'D')).toBe(true);
  } finally {
    await session.shutdown();
    rmSync(directory, { force: true, recursive: true });
  }
});
