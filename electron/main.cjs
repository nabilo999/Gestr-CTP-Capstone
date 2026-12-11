const { app, BrowserWindow, globalShortcut, ipcMain, Menu, session, screen, shell, systemPreferences } = require('electron');
const path = require('node:path');
const { createRecognition } = require('./recognition.cjs');

let window;
let recognition;
let quitting = false;
let cameraPermissionRequest;
const accessibilitySettings = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';

function stopCamera() {
  if (cameraPermissionRequest) cameraPermissionRequest.cancelled = true;
  recognition.stopCamera();
}

function send(channel, value) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, value);
}

async function startCamera() {
  if (process.platform === 'darwin') {
    if (cameraPermissionRequest) return;
    const request = { cancelled: false };
    const canContinue = () => !request.cancelled && !quitting && window && !window.isDestroyed();
    cameraPermissionRequest = request;
    try {
      const status = systemPreferences.getMediaAccessStatus('camera');
      const granted = status === 'granted' || (
        status === 'not-determined' && await systemPreferences.askForMediaAccess('camera')
      );
      if (!canContinue()) return;
      if (!granted) {
        recognition.stopCamera(status === 'restricted'
          ? 'macOS restricts camera access on this device.'
          : 'Allow GESTR under System Settings → Privacy & Security → Camera, then quit and reopen GESTR.');
        return;
      }
    } catch {
      if (canContinue()) recognition.stopCamera('Could not request camera access. Check System Settings → Privacy & Security → Camera.');
      return;
    } finally {
      cameraPermissionRequest = undefined;
    }
  }
  recognition.startCamera();
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  window = new BrowserWindow({
    title: 'GESTR',
    width: Math.min(1440, width - 40),
    height: Math.min(900, height - 40),
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#edf4ff',
    icon: path.join(__dirname, '../build/icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#dfe9f7', symbolColor: '#101a31', height: 43 },
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('render-process-gone', stopCamera);
  window.once('ready-to-show', () => window.show());
  const devUrl = !app.isPackaged && process.env.GESTR_DEV_URL;
  if (devUrl && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(devUrl)) {
    window.loadURL(devUrl);
  } else {
    window.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    // The local recognition worker owns the webcam.
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    recognition = createRecognition({
      app,
      globalShortcut,
      publish: (state) => send('gestures:state', state),
      preview: (frame) => send('gestures:preview', frame),
      requestInputAccess: () => process.platform !== 'darwin' || systemPreferences.isTrustedAccessibilityClient(true),
      inputAppName: process.platform === 'darwin' ? (app.isPackaged ? 'GESTR' : 'Electron') : null,
    });
    const handlers = {
      'get-state': () => recognition.getState(),
      'start-camera': startCamera,
      'stop-camera': stopCamera,
      'enable-keyboard': () => recognition.enableKeyboard(),
      'open-accessibility-settings': () => {
        if (process.platform !== 'darwin' || !recognition.getState().accessibilityRequired) return;
        return shell.openExternal(accessibilitySettings);
      },
      'pause-keyboard': () => recognition.pauseKeyboard(),
      'set-mapping': (gesture, key) => recognition.setMapping(gesture, key),
      'set-behavior': (gesture, behavior) => recognition.setBehavior(gesture, behavior),
      'set-mode': (mode) => recognition.setMode(mode),
    };
    for (const [name, handler] of Object.entries(handlers)) {
      ipcMain.handle('gestures:' + name, (event, ...args) => {
        if (!window || window.isDestroyed() || event.senderFrame !== window.webContents.mainFrame) {
          throw new Error('GESTR controls are available in the main window.');
        }
        return handler(...args);
      });
    }
    createWindow();
  });

  app.on('before-quit', (event) => {
    if (quitting || !recognition) return;
    event.preventDefault();
    quitting = true;
    // Let the input helper release its held key before Electron exits.
    recognition.shutdown().finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}
