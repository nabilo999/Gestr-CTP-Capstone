import { Camera, CameraOff, Keyboard, Pause, Square } from 'lucide-react';
import { gestureLabels } from '../data.js';
import { Button } from './Controls.jsx';
import { Panel } from './Panels.jsx';

const cameraLabels = { off: 'Camera off', starting: 'Starting camera', live: 'Camera active', stopping: 'Stopping camera', error: 'Camera unavailable' };

export default function CameraPreview({ status, frame, run }) {
  const { camera, keyboard, label, heldKey, inputClosing } = status;
  const live = camera === 'live';
  const cameraRunning = live || camera === 'starting';
  return <Panel title="Camera Preview" icon={Camera} className="camera-preview-panel"
    extra={<span className="live-camera-status" data-active={live}>{cameraLabels[camera]}</span>}>
    <div className="live-preview">
      {live && frame ? <img src={'data:image/jpeg;base64,' + frame} alt="Live webcam preview" />
        : <div className="empty-preview"><CameraOff aria-hidden="true" /><span>{cameraLabels[camera]}</span></div>}
    </div>
    <dl className="recognition-status" aria-live="polite">
      <div><dt>Recognized gesture</dt><dd>{live ? (gestureLabels[label] ?? 'No hand detected') : '—'}</dd></div>
      <div><dt>Held key</dt><dd>{heldKey ?? '—'}</dd></div>
    </dl>
    <div className="live-camera-actions">
      <Button icon={cameraRunning ? Square : Camera} className="primary-button" disabled={camera === 'stopping'}
        onClick={() => run(cameraRunning ? 'stopCamera' : 'startCamera')}>{cameraRunning ? 'Stop Camera' : 'Start Camera'}</Button>
      <Button icon={keyboard === 'off' ? Keyboard : Pause} disabled={!live || inputClosing}
        onClick={() => run(keyboard === 'off' ? 'enableKeyboard' : 'pauseKeyboard')}>
        {keyboard === 'off' ? 'Enable Keyboard Control' : 'Pause Keyboard Control'}
      </Button>
    </div>
    <p className="keyboard-help">{keyboard === 'off' ? 'Keyboard control is off.' : keyboard === 'starting'
      ? 'Starting keyboard control…' : <>Keyboard control is on. Press <kbd>Ctrl+Shift+F12</kbd> to pause from any window.</>}</p>
  </Panel>;
}
