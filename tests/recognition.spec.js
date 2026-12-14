import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    expect(children.input.messages.map(({ key }) => key)).toEqual([null, 'W', 'W', null]);
    const holdSequence = children.input.messages.at(-2).sequence;
    frame(); frame();
    expect(children.input.messages.at(-1).sequence).toBeGreaterThan(holdSequence);
    const sharedSequence = children.input.messages.at(-1).sequence;
    frame('point_up'); frame('point_up');
    expect(children.input.messages.at(-1)).toEqual({ key: 'W', sequence: sharedSequence });

    frame(); frame(); frame();
    session.setMapping('open_palm', 'D');
    expect(children.input.messages.at(-1).key).toBeNull();
    frame(); frame(); frame();
    expect(children.input.messages.at(-1).key).toBe('D');
    session.resetMappings();
    expect(children.input.messages.at(-1).key).toBeNull();
    expect(state().mappings.open_palm).toBeNull();
    expect(JSON.parse(readFileSync(path.join(directory, 'gesture-mappings.json'), 'utf8'))).toMatchObject({ mappings: state().mappings, behaviors: state().behaviors });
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
    session.setMapping('open_palm', 'D');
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

test('key behaviors and fixed modes route only their own output', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'gestr-modes-'));
  writeFileSync(path.join(directory, 'gesture-mappings.json'), JSON.stringify({ open_palm: 'Q', fist: null }));
  const children = {};
  let clock = 0;
  let hasInputAccess = true;
  const session = runtime.createRecognition({
    app: { getPath: () => directory }, globalShortcut: { register: () => true, unregister: () => {} },
    publish: () => {}, preview: () => {}, now: () => clock,
    cursorPosition: () => [20000, 30000],
    requestInputAccess: () => hasInputAccess,
    launch: (mode) => (children[mode] = fakeProcess()),
  });
  const frame = (label, joystick = null, cursor = null) => children.recognize.report({ type: 'frame', label, joystick, cursor });
  const pose = (label, joystick, cursor) => { frame(label, joystick, cursor); frame(label, joystick, cursor); };
  const pressed = () => children.input.messages.filter(({ key }) => key).map(({ key }) => key);
  const enable = () => {
    const previousWorker = children.input;
    hasInputAccess = false;
    session.enableKeyboard();
    expect(session.getState()).toMatchObject({ accessibilityRequired: true, keyboard: 'off', camera: 'live' });
    expect(children.input).toBe(previousWorker);
    hasInputAccess = true;
    session.enableKeyboard();
    children.input.report({ type: 'ready' });
    expect(session.getState()).toMatchObject({ accessibilityRequired: false, keyboard: 'on' });
  };
  try {
    expect(session.getState()).toMatchObject({ mode: 'keyboard', mappings: { open_palm: 'Q', fist: null }, behaviors: { open_palm: 'hold' } });
    session.setBehavior('open_palm', 'tap');
    session.setMapping('point_up', 'Q');
    session.setBehavior('point_up', 'tap');
    session.setBehavior('two_fingers', 'repeat');
    session.startCamera();
    frame(null);
    enable();
    pose('open_palm');
    expect(pressed()).toEqual(['Q']);
    await expect.poll(() => children.input.messages.at(-1).key).toBeNull();
    clock += 1000;
    frame(null); pose('open_palm');
    expect(pressed()).toEqual(['Q']);
    pose(null); pose('open_palm');
    expect(pressed()).toEqual(['Q', 'Q']);
    pose('point_up');
    expect(pressed()).toEqual(['Q', 'Q', 'Q']);

    pose('two_fingers');
    await expect.poll(() => children.input.messages.at(-1).key).toBeNull();
    clock += 119;
    frame('two_fingers');
    expect(pressed()).toEqual(['Q', 'Q', 'Q', 'Space']);
    clock += 1;
    frame('two_fingers');
    expect(pressed()).toEqual(['Q', 'Q', 'Q', 'Space', 'Space']);
    const keyboardInput = children.input;
    session.setMode('joystick');
    expect(keyboardInput.stdin.writableEnded).toBe(true);
    expect(session.getState()).toMatchObject({ mode: 'joystick', keyboard: 'off', camera: 'live' });
    await expect.poll(() => session.getState().inputClosing).toBe(false);
    enable();
    pose('open_palm', 'point_up', [500, 500]);
    expect(children.input.messages.at(-1).key).toBe('W');
    frame('fist', 'fist');
    expect(children.input.messages.at(-1).key).toBeNull();

    session.setMode('mouse');
    await expect.poll(() => session.getState().inputClosing).toBe(false);
    enable();
    pose('open_palm', 'point_up', [500, 40000]);
    frame('point_up', 'point_up', [500, 70000]);
    frame('point_up');
    expect(children.input.messages).toEqual([{ cursor: [500, 40000] }, { cursor: [500, 40000] }]);
    pose('fist');
    frame(null);
    frame('fist');
    pose('point_up', null, [800, 600]);
    pose('open_palm');
    expect(children.input.messages.filter(command => command.click)).toEqual([{ click: 'left' }, { click: 'right' }]);
    expect(() => session.setMouseBehavior('left', 'repeat')).toThrow();
    session.setMouseBehavior('left', 'hold');
    const dragFrame = (label, x) => children.recognize.report({ type: 'frame', label, drag: [x, 0.5] });
    frame('point_up', null, [1000, 2000]);
    dragFrame('fist', 0.5);
    const down = children.input.messages.at(-1);
    expect(down.key).toBe('MouseLeft');
    dragFrame('fist', 0.6);
    expect(children.input.messages.at(-2)).toEqual(down);
    expect(children.input.messages.at(-1)).toEqual({ cursor: [3949, 2000] });
    clock += 40;
    dragFrame('pinch', 0.65);
    expect(children.input.messages.at(-2)).toEqual(down);
    expect(children.input.messages.at(-1).cursor[0]).toBeGreaterThan(3949);
    children.recognize.report({ type: 'frame', label: 'fist', drag: [0.7, 0.6], cursor: [1, 2] });
    expect(children.input.messages.at(-2)).toEqual(down);
    expect(children.input.messages.at(-1).cursor[1]).toBeGreaterThan(2000);
    frame('point_up', null, [4000, 5000]);
    expect(children.input.messages.slice(-2)).toMatchObject([{ key: null }, { cursor: [4000, 5000] }]);
    session.setMouseBehavior('right', 'hold');
    dragFrame('open_palm', 0.4);
    expect(children.input.messages.at(-1).key).toBe('MouseRight');
    frame(null);
    expect(children.input.messages.at(-1).key).toBeNull();
    frame('point_up', null, [4000, 5000]);
    dragFrame('fist', 0.5);
    session.pauseKeyboard();
    await expect.poll(() => session.getState().inputClosing).toBe(false);
    enable();
    dragFrame('fist', 0.5);
    dragFrame('fist', 0.6);
    expect(children.input.messages).toMatchObject([
      { key: 'MouseLeft' }, { key: 'MouseLeft' }, { cursor: [22949, 30000] },
    ]);
    clock += 120;
    dragFrame('pinch', 0.61);
    expect(children.input.messages.at(-1).key).toBeNull();
    frame('point_up', null, [4000, 5000]);
    dragFrame('fist', 0.5);
    session.setMouseBehavior('left', 'click');
    expect(children.input.messages.at(-1).key).toBeNull();
    session.setMode('scroll');
    await expect.poll(() => session.getState().inputClosing).toBe(false);
    enable();
    pose('point_up');
    frame('point_up');
    clock += 200;
    frame('point_up');
    pose('point_down');
    clock += 200;
    frame(null);
    pose('fist');
    expect(children.input.messages).toEqual([{ scroll: 1 }, { scroll: 1 }, { scroll: -1 }]);
    children.input.report({ type: 'error', code: 'accessibility-required' });
    await expect.poll(() => session.getState()).toMatchObject({
      accessibilityRequired: true, keyboard: 'off', inputClosing: false, error: null,
    });
  } finally {
    await session.shutdown();
    rmSync(directory, { force: true, recursive: true });
  }
});
