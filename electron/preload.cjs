const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, listener) {
  const handler = (_event, value) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('gestr', {
  getState: () => ipcRenderer.invoke('gestures:get-state'),
  startCamera: () => ipcRenderer.invoke('gestures:start-camera'),
  stopCamera: () => ipcRenderer.invoke('gestures:stop-camera'),
  enableKeyboard: () => ipcRenderer.invoke('gestures:enable-keyboard'),
  openAccessibilitySettings: () => ipcRenderer.invoke('gestures:open-accessibility-settings'),
  pauseKeyboard: () => ipcRenderer.invoke('gestures:pause-keyboard'),
  setMapping: (gesture, key) => ipcRenderer.invoke('gestures:set-mapping', gesture, key),
  setBehavior: (gesture, behavior) => ipcRenderer.invoke('gestures:set-behavior', gesture, behavior),
  resetMappings: () => ipcRenderer.invoke('gestures:reset-mappings'),
  setMouseBehavior: (button, behavior) => ipcRenderer.invoke('gestures:set-mouse-behavior', button, behavior),
  setMode: (mode) => ipcRenderer.invoke('gestures:set-mode', mode),
  onState: (listener) => subscribe('gestures:state', listener),
  onPreview: (listener) => subscribe('gestures:preview', listener),
});
