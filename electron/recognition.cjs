const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { gestures, keys } = require('./gestures.json');

const PAUSE_SHORTCUT = 'Control+Shift+F12';
const FRAME_TIMEOUT = 500;
const CAMERA_START_TIMEOUT = 35000;
const INPUT_START_TIMEOUT = 20000;
const validGestures = new Set(gestures.map(({ id }) => id));

function createGestureHold() {
  let candidate = null;
  let frames = 0;
  let desired = null;

  return {
    reset() {
      candidate = null;
      frames = 0;
      desired = null;
      return desired;
    },
    update(label, mappings) {
      const key = mappings[label];
      if (!key) return this.reset();

      if (candidate !== label) {
        candidate = label;
        frames = 0;
      }
      frames += 1;
      if (frames >= 3) desired = key;
      return desired;
    },
  };
}

function readMappings(file) {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {};
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not load saved gesture mappings:', error.message);
  }
  return Object.fromEntries(gestures.map(({ id, defaultKey }) => [
    id, saved[id] === null || keys.includes(saved[id]) ? saved[id] : defaultKey,
  ]));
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

function createRecognition({ app, globalShortcut, publish, preview, launch = (mode, releaseKeys) => spawnWorker(app, mode, releaseKeys) }) {
  const file = path.join(app.getPath('userData'), 'gesture-mappings.json');
  const state = {
    camera: 'off', keyboard: 'off', label: null, heldKey: null, error: null, inputClosing: false,
    mappings: readMappings(file),
  };
  const hold = createGestureHold();
  let camera;
  let input;
  let recovery;
  let cameraTimer;
  let inputTimer;
  let shortcutRegistered = false;

  function update(values) {
    if (Object.entries(values).every(([key, value]) => state[key] === value)) return;
    Object.assign(state, values);
    publish(state);
  }

  function sendKey(key) {
    if (state.keyboard !== 'on' || !input?.child.stdin.writable) return;
    const { stdin } = input.child;
    if (stdin.writableNeedDrain) {
      pauseKeyboard('Keyboard control paused because the input worker stopped responding.');
      return;
    }
    if (key !== input.requested) {
      input.requested = key;
      input.sequence += 1;
      if (key) input.pending.set(input.sequence, key);
    }
    stdin.write(JSON.stringify({ key, sequence: input.sequence }) + '\n');
  }

  function pauseKeyboard(error = state.error) {
    hold.reset();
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
      update({ camera: 'live', label: message.label });
      if (message.jpeg) preview(message.jpeg);
      if (state.keyboard === 'on') sendKey(hold.update(message.label, state.mappings));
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
    shortcutRegistered = globalShortcut.register(PAUSE_SHORTCUT, () => pauseKeyboard());
    if (!shortcutRegistered) {
      update({ error: 'The global pause shortcut is unavailable. Close the app using Ctrl+Shift+F12 and try again.' });
      return;
    }
    hold.reset();
    update({ keyboard: 'starting', error: null });
    const child = launch('input');
    const output = { child, requested: null, sequence: 0, pending: new Map(), released: false };
    input = output;
    inputTimer = setTimeout(() => pauseKeyboard('Keyboard control did not start.'), INPUT_START_TIMEOUT);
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
      if (message.type === 'expired') pauseKeyboard('Keyboard control paused because camera updates stopped.');
      if (message.type === 'error') pauseKeyboard(message.message);
    }, (error) => pauseKeyboard(String(error.message ?? error)), () => {
      if (input !== output) return;
      input = null;
      const error = state.keyboard === 'off' ? state.error : 'The keyboard worker closed. Enable keyboard control to try again.';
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
    sendKey(hold.reset());
    const mappings = { ...state.mappings, [gesture]: key };
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(mappings), 'utf8');
      fs.renameSync(file + '.tmp', file);
      update({ mappings });
    } catch {
      update({ error: 'Could not save the mapping. Check that GESTR can write to its settings folder.' });
    }
  }

  async function shutdown() {
    const children = [camera, input?.child].filter(Boolean);
    const closed = children.map((child) => new Promise((resolve) => child.once('close', resolve)));
    stopCamera();
    await Promise.all(closed);
    await recovery;
  }

  return { getState: () => state, startCamera, stopCamera, enableKeyboard, pauseKeyboard, setMapping, shutdown };
}

module.exports = { createGestureHold, createRecognition };
