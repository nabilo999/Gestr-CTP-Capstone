// Run the desktop window lifecycle with synthetic frames and no OS input.
const recognition = require('../electron/recognition.cjs');
recognition.createRecognition = ({ publish, preview }) => {
  const state = { camera: 'off', keyboard: 'off', mode: 'keyboard', mappings: {}, behaviors: {},
    mouseBehaviors: { left: 'hold', right: 'click' } };
  globalThis.simulate = (change) => {
    Object.assign(state, change);
    publish(state);
  };
  const timer = setInterval(() => {
    if (state.camera === 'live') preview({
      jpeg: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      tracking: { width: 640, height: 480, mouseBounds: [0.1, 0.1, 0.9, 0.9], points: [], neutral: 0.1 },
    });
  }, 60);
  return { getState: () => state, stopCamera() {}, async shutdown() { clearInterval(timer); } };
};
require('../electron/main.cjs');
