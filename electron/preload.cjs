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
  pauseKeyboard: () => ipcRenderer.invoke('gestures:pause-keyboard'),
  setMapping: (gesture, key) => ipcRenderer.invoke('gestures:set-mapping', gesture, key),
  onState: (listener) => subscribe('gestures:state', listener),
  onPreview: (listener) => subscribe('gestures:preview', listener),
});
