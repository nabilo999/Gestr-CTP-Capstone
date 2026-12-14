const { BrowserWindow, screen } = require('electron');
const path = require('node:path');

function createOverlay(main, loadUI, getState) {
  let panel;
  let position;
  let minimized = false;
  // Windows can report off-screen coordinates once the window is minimized.
  let bounds = main.getBounds();
  function rememberBounds() {
    if (!minimized && !main.isMinimized()) bounds = main.getBounds();
  }

  function place() {
    if (!panel) return;
    const area = screen.getDisplayMatching(position ?? bounds).workArea;
    const [width, height] = panel.getSize();
    const x = position?.x ?? area.x + Math.round((area.width - width) / 2);
    const y = position?.y ?? area.y + 12;
    panel.setPosition(
      Math.max(area.x, Math.min(x, area.x + area.width - width)),
      Math.max(area.y, Math.min(y, area.y + area.height - height)),
    );
  }

  function close() {
    const current = panel;
    panel = undefined;
    current?.destroy();
  }

  function sync() {
    const { camera, keyboard, mode, label, heldKey, mouseBehaviors } = getState();
    if (!minimized || camera !== 'live' || keyboard !== 'on') return close();
    if (panel) {
      panel.webContents.send('gestures:state', { mode, label, heldKey, mouseBehaviors });
      return;
    }

    const view = new BrowserWindow({
      title: 'GESTR Live', width: 486, height: 112,
      frame: false, transparent: true, show: false, hasShadow: false,
      resizable: false, focusable: false, skipTaskbar: true, fullscreenable: false,
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        preload: path.join(__dirname, 'overlay-preload.cjs'),
      },
    });
    panel = view;
    view.once('closed', () => {
      clearInterval(hitTest);
      if (panel === view) panel = undefined;
    });
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    view.webContents.on('will-navigate', event => event.preventDefault());
    view.setIgnoreMouseEvents(true);
    view.setAlwaysOnTop(true, 'floating');
    if (process.platform === 'darwin') {
      view.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    }
    place();
    view.on('move', () => { position = view.getBounds(); });
    // Ignored windows don't get pointer events on X11. Use screen coordinates
    // on all platforms so only the right-hand grip accepts mouse input.
    let interactive = false;
    const hitTest = setInterval(() => {
      const cursor = screen.getCursorScreenPoint();
      const rect = view.getBounds();
      const right = rect.x + rect.width;
      const overGrip = cursor.x >= right - 32 && cursor.x < right &&
        cursor.y >= rect.y && cursor.y < rect.y + rect.height;
      if (interactive === overGrip) return;
      interactive = overGrip;
      view.setIgnoreMouseEvents(!interactive);
    }, 32);
    view.once('ready-to-show', () => {
      if (panel !== view) return;
      sync();
      if (panel === view) view.showInactive();
    });
    loadUI(view);
  }

  main.on('move', rememberBounds);
  main.on('resize', rememberBounds);
  main.on('minimize', () => { minimized = true; sync(); });
  main.on('restore', () => { minimized = false; close(); });
  screen.on('display-metrics-changed', place);
  screen.on('display-removed', place);
  main.once('closed', () => {
    minimized = false;
    screen.off('display-metrics-changed', place);
    screen.off('display-removed', place);
    close();
  });

  return {
    sync,
    preview(frame) {
      if (!panel) return false;
      panel.webContents.send('gestures:preview', frame);
      return true;
    },
  };
}

module.exports = { createOverlay };
