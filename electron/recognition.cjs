const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { gestures, keys, controlModes, keyBehaviors, joystickKeys } = require('./gestures.json');

const PAUSE_SHORTCUT = 'Control+Shift+F12';
const FRAME_TIMEOUT = 500;
const CAMERA_START_TIMEOUT = 35000;
const INPUT_START_TIMEOUT = 20000;
const TAP_DURATION = 30;
const TAP_INTERVAL = 120;
const SCROLL_INTERVAL = 180;
const validGestures = new Set(gestures.map(({ id }) => id));

function createGestureActivation() {
  let candidate = null;
  let frames = 0;
  let active = null;

  return {
    get active() { return active; },
    get settled() { return frames === 2; },
    reset() {
      candidate = null;
      frames = 0;
      active = null;
    },
    update(label) {
      if (candidate !== label) {
        candidate = label;
        frames = 0;
      }
      if (frames < 2) frames += 1;
      if (frames === 2) active = candidate;
      return active;
    },
  };
}

function readSettings(file) {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {};
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not load saved gesture mappings:', error.message);
  }
  return {
    ...keyboardSettings(saved),
    mouseBehaviors: Object.fromEntries(['left', 'right'].map(button =>
      [button, saved.mouseBehaviors?.[button] === 'hold' ? 'hold' : 'click'])),
  };
}

function keyboardSettings(saved = {}) {
  const savedMappings = saved.mappings ?? saved;
  return {
    mappings: Object.fromEntries(gestures.map(({ id, defaultKey }) => [
      id, savedMappings[id] === null || keys.includes(savedMappings[id]) ? savedMappings[id] : defaultKey,
    ])),
    behaviors: Object.fromEntries(gestures.map(({ id }) => [
      id, Object.hasOwn(keyBehaviors, saved.behaviors?.[id]) ? saved.behaviors[id] : 'hold',
    ])),
  };
}

function spawnWorker(app, mode, releaseKeys = []) {
  const root = app.getAppPath();
  const bundled = path.join(process.resourcesPath, 'gesture-runtime');
  const windows = process.platform === 'win32';
  const executable = app.isPackaged
    ? path.join(bundled, windows ? 'gesture-worker.exe' : 'gesture-worker')
    : path.join(root, '.venv', ...(windows ? ['Scripts', 'python.exe'] : ['bin', 'python']));
  const args = app.isPackaged ? [mode] : [path.join(root, 'desktop_runtime', 'worker.py'), mode];
  if (mode === 'recognize') {
    args.push('--assets', app.isPackaged ? path.join(bundled, 'assets') : path.join(root, 'Gesture_Training'));
    if (!app.isPackaged) args.push('--landmarker', path.join(root, 'hand_landmarker.task'));
  }
  for (const key of releaseKeys) args.push('--key', key);
  return spawn(executable, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
}

function listen(child, onMessage, onError, onClose) {
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      onError('The gesture worker returned an invalid response.');
      return;
    }
    onMessage(message);
  });
  child.stderr.on('data', (chunk) => process.stderr.write(chunk));
  child.stdin.on('error', (error) => {
    if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_DESTROYED') onError(error.message);
  });
  child.on('error', onError);
  child.on('close', onClose);
}

function createRecognition({
  app, globalShortcut, publish, preview, requestInputAccess = () => true, inputAppName = 'GESTR',
  now = () => performance.now(), cursorPosition = () => null,
  launch = (mode, releaseKeys) => spawnWorker(app, mode, releaseKeys),
}) {
  const file = path.join(app.getPath('userData'), 'gesture-mappings.json');
  const state = {
    camera: 'off', keyboard: 'off', label: null, heldKey: null, error: null, inputClosing: false,
    mode: 'keyboard', accessibilityRequired: false, inputAppName, ...readSettings(file),
  };
  const activation = createGestureActivation();
  let camera;
  let input;
  let recovery;
  let cameraTimer;
  let inputTimer;
  let shortcutRegistered = false;
  let tapTimer;
  let nextTapAt = 0;
  let nextScrollAt = 0;
  let mouseClickArmed = true;
  let aim;
  let drag;

  function update(values) {
    if (Object.entries(values).every(([key, value]) => state[key] === value)) return;
    Object.assign(state, values);
    publish(state);
  }

  function inputPipe() {
    if (state.keyboard !== 'on' || !input?.child.stdin.writable) return;
    const { stdin } = input.child;
    if (stdin.writableNeedDrain) {
      pauseKeyboard('Gesture controls paused because the input worker stopped responding.');
      return;
    }
    return stdin;
  }

  function sendKey(key) {
    const stdin = inputPipe();
    if (!stdin) return;
    if (key !== input.requested) {
      input.requested = key;
      input.sequence += 1;
      if (key) input.pending.set(input.sequence, key);
    }
    stdin.write(JSON.stringify({ key, sequence: input.sequence }) + '\n');
  }

  function clearTap() {
    clearTimeout(tapTimer);
    tapTimer = undefined;
  }

  function resetOutput() {
    nextScrollAt = 0;
    mouseClickArmed = true;
    aim = drag = null;
    activation.reset();
    clearTap();
    nextTapAt = 0;
  }

  function outputMouse(label, cursor, palm) {
    const button = label === 'fist' ? 'left' : label === 'open_palm' ? 'right' : null;
    const tracked = Array.isArray(palm) && palm.length === 2 && palm.every(Number.isFinite);
    if (drag && (drag.button !== button || !tracked)) {
      sendKey(null);
      aim = drag = null;
    }
    if (cursor) {
      mouseClickArmed = true;
      aim = cursor;
      inputPipe()?.write(JSON.stringify({ cursor }) + '\n');
      return;
    }
    if (mouseClickArmed && button) {
      if (state.mouseBehaviors[button] === 'click') {
        mouseClickArmed = false;
        inputPipe()?.write(JSON.stringify({ click: button }) + '\n');
        return;
      }
      if (!tracked) return;
      aim ??= cursorPosition();
      if (!aim) return;
      mouseClickArmed = false;
      drag = { button, label, origin: palm, position: aim, lastSeen: now() };
    }
    if (!drag) return;
    sendKey(button === 'left' ? 'MouseLeft' : 'MouseRight');
    if (!drag) return; // A blocked input pipe can pause controls.
    // Anchor the stroke at the last fingertip position, even as the hand closes.
    const position = palm.map((value, i) => {
      const target = aim[i] + (value - drag.origin[i]) * 65535;
      return Math.round(Math.max(0, Math.min(65535, drag.position[i] * 0.55 + target * 0.45)));
    });
    if (position.some((value, i) => value !== drag.position[i])) {
      drag.position = position;
      inputPipe()?.write(JSON.stringify({ cursor: position }) + '\n');
    }
  }

  function outputKeys(label, mappings, behaviors = {}) {
    const observed = mappings[label] ? label : null;
    const previous = activation.active;
    const active = activation.update(observed);
    const behavior = behaviors[active] ?? 'hold';
    if (active !== previous) {
      nextTapAt = 0;
      if (tapTimer && active) {
        clearTap();
        sendKey(null);
        if (state.keyboard !== 'on') return;
      }
    }

    if (observed && active && behavior === 'hold') {
      clearTap();
      sendKey(activation.settled || input.requested ? mappings[active] ?? null : null);
      return;
    }

    // End holds immediately on hand loss. A tap gets its full pulse duration.
    if (tapTimer) return;
    const timestamp = now();
    if (observed && observed === active && (behavior === 'repeat' ? timestamp >= nextTapAt : active !== previous)) {
      if (input.requested) {
        sendKey(null);
        if (state.keyboard !== 'on') return;
      }
      tapTimer = setTimeout(() => {
        tapTimer = undefined;
        sendKey(null);
      }, TAP_DURATION);
      nextTapAt = timestamp + TAP_INTERVAL;
      sendKey(mappings[active]);
    } else {
      sendKey(null);
    }
  }

  function pauseKeyboard(error = state.error) {
    resetOutput();
    clearTimeout(inputTimer);
    if (shortcutRegistered) {
      globalShortcut.unregister(PAUSE_SHORTCUT);
      shortcutRegistered = false;
    }
    update({ keyboard: 'off', inputClosing: Boolean(input || recovery), error });
    const child = input?.child;
    if (child && !child.stdin.writableEnded) {
      const deadline = setTimeout(() => child.kill(), 3000);
      child.once('close', () => clearTimeout(deadline));
      child.stdin.end();
    }
  }

  function recoverRelease(keyList) {
    const child = launch('release', keyList);
    recovery = new Promise((resolve) => {
      const deadline = setTimeout(() => child.kill(), 3000);
      listen(child, (message) => {
        if (message.type === 'error') update({ error: message.message });
      }, (error) => update({ error: String(error.message ?? error) }), (code) => {
        clearTimeout(deadline);
        if (code !== 0) update({ error: 'Could not confirm release of a GESTR key.' });
        recovery = null;
        update({ inputClosing: false, heldKey: null });
        resolve();
      });
    });
    child.stdin.end();
  }

  function stopCamera(error = null) {
    pauseKeyboard(error);
    clearTimeout(cameraTimer);
    preview(null);
    update({ camera: camera ? 'stopping' : (error ? 'error' : 'off'), label: null });
    const child = camera;
    if (child && !child.stdin.writableEnded) {
      const deadline = setTimeout(() => child.kill(), 1500);
      child.once('close', () => clearTimeout(deadline));
      child.stdin.end();
    }
  }

  function startCamera() {
    if (camera) return;
    update({ camera: 'starting', error: null, label: null });
    let failure = null;
    const child = launch('recognize');
    camera = child;

    function fail(error) {
      if (camera !== child || state.camera === 'stopping') return;
      failure = error;
      stopCamera(error);
    }

    cameraTimer = setTimeout(() => fail('The camera did not start. Check that it is connected and available.'), CAMERA_START_TIMEOUT);
    listen(child, (message) => {
      if (camera !== child || state.camera === 'stopping') return;
      if (message.type === 'error') {
        fail(message.message);
        return;
      }
      if (message.type !== 'frame' || (message.label !== null && !validGestures.has(message.label))) return;
      clearTimeout(cameraTimer);
      cameraTimer = setTimeout(() => fail('Camera frames stopped. Start the camera to try again.'), FRAME_TIMEOUT);
      const { cursor, joystick } = message;
      const validCursor = Array.isArray(cursor) && cursor.length === 2 &&
        cursor.every((value) => Number.isInteger(value) && value >= 0 && value <= 65535);
      let label = {
        keyboard: message.label,
        joystick: joystick === 'fist' || Object.hasOwn(joystickKeys, joystick) ? joystick : null,
        mouse: validCursor ? 'point_up' : (['fist', 'open_palm'].includes(message.label) ? message.label : null),
        scroll: ['point_up', 'point_down'].includes(message.label) ? message.label : null,
      }[state.mode];
      if (state.mode === 'mouse') {
        // A curled index finger can briefly satisfy the fingertip detector.
        if (message.label === 'fist' && state.mouseBehaviors.left === 'hold') label = 'fist';
        if (drag && label === drag.label) drag.lastSeen = now();
        // Bridge short classification gaps only while the palm remains tracked.
        if (drag && !label && message.drag && now() - drag.lastSeen < 100) label = drag.label;
      }
      update({ camera: 'live', label });
      if (message.jpeg) preview({ jpeg: message.jpeg, tracking: message.tracking });
      if (state.keyboard !== 'on') return;
      if (state.mode === 'keyboard') outputKeys(label, state.mappings, state.behaviors);
      if (state.mode === 'joystick') outputKeys(label, joystickKeys);
      if (state.mode === 'scroll') {
        const previous = activation.active;
        activation.update(label);
        if (!label) nextScrollAt = 0;
        const timestamp = now();
        if (label && activation.settled && (previous !== label || timestamp >= nextScrollAt)) {
          inputPipe()?.write(JSON.stringify({ scroll: label === 'point_up' ? 1 : -1 }) + '\n');
          nextScrollAt = timestamp + SCROLL_INTERVAL;
        }
      }
      if (state.mode === 'mouse') outputMouse(label, label === 'point_up' ? cursor : null, message.drag);
    }, (error) => fail(error.code === 'ENOENT'
      ? 'The gesture runtime is missing. Set up the project runtime or re-extract the GESTR ZIP.'
      : String(error.message ?? error)), () => {
      if (camera !== child) return;
      const unexpected = state.camera !== 'stopping';
      camera = null;
      stopCamera(failure || (unexpected ? 'The camera worker closed. Start the camera to try again.' : state.error));
    });
  }

  function enableKeyboard() {
    if (state.camera !== 'live' || input || recovery) return;
    if (!requestInputAccess()) {
      update({ accessibilityRequired: true, error: null });
      return;
    }
    update({ accessibilityRequired: false });
    shortcutRegistered = globalShortcut.register(PAUSE_SHORTCUT, () => pauseKeyboard());
    if (!shortcutRegistered) {
      update({ error: 'The global pause shortcut is unavailable. Close the app using Ctrl+Shift+F12 and try again.' });
      return;
    }
    resetOutput();
    update({ keyboard: 'starting', error: null });
    const child = launch('input');
    const output = { child, requested: null, sequence: 0, pending: new Map(), released: false };
    input = output;
    inputTimer = setTimeout(() => pauseKeyboard('Gesture controls did not start.'), INPUT_START_TIMEOUT);
    listen(child, (message) => {
      if (input !== output) return;
      if (message.type === 'ready' && state.keyboard === 'starting') {
        clearTimeout(inputTimer);
        update({ keyboard: 'on' });
      }
      if (message.type === 'held') {
        for (const sequence of output.pending.keys()) {
          if (sequence <= message.sequence) output.pending.delete(sequence);
        }
        update({ heldKey: message.key });
      }
      if (message.type === 'released') output.released = true;
      if (message.type === 'expired') pauseKeyboard('Gesture controls paused because camera updates stopped.');
      if (message.type === 'error') {
        const needsAccess = message.code === 'accessibility-required';
        if (needsAccess) update({ accessibilityRequired: true });
        pauseKeyboard(needsAccess ? null : message.message);
      }
    }, (error) => pauseKeyboard(String(error.message ?? error)), () => {
      if (input !== output) return;
      input = null;
      const error = state.keyboard === 'off' ? state.error : 'The input worker closed. Enable gesture controls to try again.';
      const possibleKeys = [...new Set([state.heldKey, ...output.pending.values()].filter(Boolean))];
      if (!output.released && possibleKeys.length) recoverRelease(possibleKeys);
      pauseKeyboard(error);
      if (!recovery) update({ heldKey: null });
    });
  }

  function setMapping(gesture, key) {
    if (!validGestures.has(gesture) || (key !== null && !keys.includes(key))) {
      throw new Error('Choose one of the supported gestures and keyboard keys.');
    }
    if (state.mappings[gesture] === key) return;
    saveMapping(gesture, { mappings: { ...state.mappings, [gesture]: key } });
  }

  function setBehavior(gesture, behavior) {
    if (!validGestures.has(gesture) || !Object.hasOwn(keyBehaviors, behavior)) {
      throw new Error('Choose one of the supported gestures and key behaviors.');
    }
    if (state.behaviors[gesture] === behavior) return;
    saveMapping(gesture, { behaviors: { ...state.behaviors, [gesture]: behavior } });
  }

  function setMouseBehavior(button, behavior) {
    if (!['left', 'right'].includes(button) || !['click', 'hold'].includes(behavior)) {
      throw new Error('Choose One Click or Hold for a mouse button.');
    }
    if (state.mode !== 'mouse' || state.mouseBehaviors[button] === behavior) return;
    saveMapping(null, { mouseBehaviors: { ...state.mouseBehaviors, [button]: behavior } });
  }

  function resetMappings() {
    if (state.mode === 'keyboard') saveMapping(null, keyboardSettings());
  }

  function saveMapping(gesture, change) {
    const settings = { mappings: state.mappings, behaviors: state.behaviors, mouseBehaviors: state.mouseBehaviors, ...change };
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(settings), 'utf8');
      fs.renameSync(file + '.tmp', file);
    } catch {
      update({ error: 'Could not save the mapping. Check that GESTR can write to its settings folder.' });
      return;
    }
    if (change.mouseBehaviors && drag) {
      drag = null;
      sendKey(null);
    }
    if (state.mode === 'keyboard' && (gesture === null || activation.active === gesture || state.label === gesture)) {
      resetOutput();
      sendKey(null);
    }
    update({ ...change, error: null });
  }

  function setMode(mode) {
    if (!Object.hasOwn(controlModes, mode)) throw new Error('Choose a supported gesture control mode.');
    if (state.mode === mode) return;
    pauseKeyboard(null);
    update({ mode, label: null });
  }

  async function shutdown() {
    const children = [camera, input?.child].filter(Boolean);
    const closed = children.map((child) => new Promise((resolve) => child.once('close', resolve)));
    stopCamera();
    await Promise.all(closed);
    await recovery;
  }

  return { getState: () => state, startCamera, stopCamera, enableKeyboard, pauseKeyboard, setMapping, setBehavior, setMouseBehavior, resetMappings, setMode, shutdown };
}

module.exports = { createRecognition };
