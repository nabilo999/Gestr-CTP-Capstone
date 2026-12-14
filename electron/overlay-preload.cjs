const { contextBridge, ipcRenderer } = require('electron');

let latest;
ipcRenderer.on('gestures:state', (_event, value) => { latest = value; });
contextBridge.exposeInMainWorld('gestrOverlay', {
  subscribe(listener) {
    if (latest) listener('state', latest);
    const state = (_event, value) => listener('state', value);
    const frame = (_event, value) => listener('frame', value);
    ipcRenderer.on('gestures:state', state);
    ipcRenderer.on('gestures:preview', frame);
    return () => {
      ipcRenderer.removeListener('gestures:state', state);
      ipcRenderer.removeListener('gestures:preview', frame);
    };
  },
});
