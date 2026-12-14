import { useEffect, useState } from 'react';
import { ArrowUpDown, Camera, CameraOff, Gamepad2, GripVertical, Keyboard, Mouse, Pause, Square } from 'lucide-react';
import { gestureLabels, joystickDirections } from '../data.js';
import { Button } from './Controls.jsx';
import { Panel } from './Panels.jsx';

const cameraLabels = { off: 'Camera off', starting: 'Starting camera', live: 'Camera active', stopping: 'Stopping camera', error: 'Camera unavailable' };
const controls = { keyboard: ['Keyboard', Keyboard], joystick: ['Joystick', Gamepad2], mouse: ['Mouse', Mouse], scroll: ['Scroll', ArrowUpDown] };

function describeGesture({ mode, label, heldKey, mouseBehaviors }) {
  if (mode === 'scroll') return { point_up: 'Pointing up', point_down: 'Pointing down' }[label] ?? 'Point up or down';
  if (mode === 'mouse') {
    if (heldKey === 'MouseLeft') return 'Fist · left held';
    if (heldKey === 'MouseRight') return 'Open palm · right held';
    if (label === 'fist') return mouseBehaviors?.left === 'hold' ? 'Fist · left hold' : 'Fist · left click';
    if (label === 'open_palm') return mouseBehaviors?.right === 'hold' ? 'Open palm · right hold' : 'Open palm · right click';
    return label ? 'Index finger tracked' : 'Waiting for gesture';
  }
  if (mode === 'joystick' && label) return label === 'fist' ? 'Fist centered' : `Fist ${joystickDirections[label]}`;
  return gestureLabels[label] ?? 'No gesture detected';
}

const fingerPaths = [[0,1,2,3,4], [0,5,6,7,8], [5,9,10,11,12], [9,13,14,15,16], [13,17,18,19,20], [17,0]];

function TrackingOverlay({ tracking, mode, label }) {
  const { width, height, points, mouseBounds, neutral } = tracking;
  const pixels = points.map(([x, y]) => [x * width, y * height]);
  const [left, top, right, bottom] = mouseBounds;
  const side = Math.min(width, height) * 0.9;
  const showTip = mode === 'mouse' || (mode === 'scroll' && label);
  const trackPalm = (mode === 'joystick' && tracking.joystickActive) ||
    (mode === 'mouse' && (label === 'fist' || label === 'open_palm'));
  const target = trackPalm ? tracking.palm : showTip ? points[8] : null;
  return <svg className="tracking-overlay" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    <g fill="none" stroke="#55ff89" strokeWidth="3">
      {mode === 'mouse' && <rect x={left * width} y={top * height} width={(right - left) * width} height={(bottom - top) * height} />}
      {mode === 'joystick' && <>
        <rect x={(width - side) / 2} y={(height - side) / 2} width={side} height={side} />
        <rect x={(0.5 - neutral) * width} y={(0.5 - neutral) * height}
          width={2 * neutral * width} height={2 * neutral * height} strokeDasharray="5 4" />
      </>}
    </g>
    {(mode === 'keyboard' || mode === 'joystick') && pixels.length === 21 && <>
      {fingerPaths.map((path) => <polyline key={path.join('-')} points={path.map(i => pixels[i].join(',')).join(' ')}
        fill="none" stroke="#2de4ff" strokeWidth="2.5" />)}
      {pixels.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill="white" stroke="#123c50" />)}
    </>}
    {target && <circle cx={target[0] * width} cy={target[1] * height} r="8" fill="none" stroke="#ffdb51" strokeWidth="3" />}
  </svg>;
}

function Feed({ frame, mode, label }) {
  return <>
    <img src={'data:image/jpeg;base64,' + frame.jpeg} alt="Live webcam preview" />
    {frame.tracking && <TrackingOverlay tracking={frame.tracking} mode={mode} label={label} />}
  </>;
}

export function LiveOverlay() {
  const [status, setStatus] = useState(null);
  const [frame, setFrame] = useState(null);
  useEffect(() => window.gestrOverlay.subscribe((kind, value) => {
    if (kind === 'state') setStatus(value);
    else setFrame(value);
  }), []);
  if (!status || !frame) return null;
  const { mode, label, heldKey } = status;
  const [name, Icon] = controls[mode];
  return <aside className="live-overlay" aria-label="GESTR live controls">
    <div className="live-preview"><Feed frame={frame} mode={mode} label={label} /></div>
    <div className="overlay-info">
      <div className="overlay-mode"><Icon size={16} />{name}<span>Live</span></div>
      <small>Recognized gesture</small>
      <strong>{describeGesture(status)}</strong>
    </div>
    {(mode === 'keyboard' || mode === 'joystick') && <div className="overlay-output">
      <small>Held key</small><kbd>{heldKey ?? '—'}</kbd>
    </div>}
    <div className="overlay-grip" aria-label="Drag to move overlay"><GripVertical size={21} /></div>
  </aside>;
}

export default function CameraPreview({ status, frame, run }) {
  const { camera, keyboard, label, heldKey, inputClosing, mode } = status;
  const [control, ControlIcon] = controls[mode];
  const controlName = control.toLowerCase() + ' control';
  const live = camera === 'live';
  const cameraRunning = live || camera === 'starting';
  return <Panel title="Camera Preview" icon={Camera} className="camera-preview-panel"
    extra={<span className="live-camera-status" data-active={live}>{cameraLabels[camera]}</span>}>
    <div className="live-preview">
      {live && frame ? <Feed frame={frame} mode={mode} label={label} />
        : <div className="empty-preview"><CameraOff aria-hidden="true" /><span>{cameraLabels[camera]}</span></div>}
    </div>
    <dl className="recognition-status" aria-live="polite">
      <div><dt>Recognized gesture</dt><dd>{live ? describeGesture(status) : '—'}</dd></div>
      {(mode === 'keyboard' || mode === 'joystick') && <div><dt>Held key</dt><dd>{heldKey ?? '—'}</dd></div>}
    </dl>
    <div className="live-camera-actions">
      <Button icon={cameraRunning ? Square : Camera} className="primary-button" disabled={camera === 'stopping'}
        onClick={() => run(cameraRunning ? 'stopCamera' : 'startCamera')}>{cameraRunning ? 'Stop Camera' : 'Start Camera'}</Button>
      <Button icon={keyboard === 'off' ? ControlIcon : Pause} disabled={!live || inputClosing}
        onClick={() => run(keyboard === 'off' ? 'enableKeyboard' : 'pauseKeyboard')}>
        {keyboard === 'off' ? 'Enable' : 'Pause'} {control} Control
      </Button>
    </div>
    <p className="keyboard-help" role={status.inputAppName ? 'status' : undefined}>{status.inputAppName && inputClosing ? 'Finishing the previous control session…' :
      keyboard === 'starting' ? `Starting ${controlName}…` :
      keyboard === 'on' ? <>{control} control is on. Press <kbd>Ctrl+Shift+F12</kbd> to pause from any window.</> :
      !status.inputAppName || live ? `${control} control is off.` : `Start the camera to enable ${controlName}.`}</p>
  </Panel>;
}
