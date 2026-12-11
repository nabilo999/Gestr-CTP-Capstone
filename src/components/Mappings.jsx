import { Select } from './Controls.jsx';
import GestureIcon from './GestureIcon.jsx';
import { joystickDirections, joystickKeys, keyBehaviors, keyboardOptions } from '../data.js';

export function MappingHead() {
  return <div className="mapping-head keyboard-grid" aria-hidden="true">
    <span>Keyboard Key</span><span>Key Behavior</span><span>Gesture</span>
  </div>;
}

export function MappingRow({ gesture, mappedKey, behavior, onChange, onBehaviorChange }) {
  return <div className={`mapping-row keyboard-grid${onChange ? ' editable' : ''}`}>
    <div className="mapping-cell action-cell">
      {onChange ? <Select label={'Key for ' + gesture.label} value={mappedKey ?? ''} onChange={(key) => onChange(gesture.id, key || null)}>
        <option value="">Unassigned</option>
        {keyboardOptions.map((key) => <option key={key}>{key}</option>)}
      </Select> : <span>{mappedKey ?? 'Unassigned'}</span>}
    </div>
    <div className="mapping-cell action-cell">
      {onBehaviorChange ? <Select label={'Key behavior for ' + gesture.label} value={behavior}
        onChange={(value) => onBehaviorChange(gesture.id, value)}>
        {Object.entries(keyBehaviors).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </Select> : <span>{mappedKey ? keyBehaviors[behavior] : '—'}</span>}
    </div>
    <div className="mapping-cell gesture-cell"><span>{gesture.label}</span><GestureIcon gesture={gesture.label} /></div>
  </div>;
}

export function FixedMapping({ mode }) {
  if (mode === 'scroll') return <div className="fixed-mapping">
    <p>Hold your index finger pointing up or down to keep scrolling. Relax your hand to stop.</p>
    <dl><div><dt>Point up</dt><dd>Scroll up</dd></div>
      <div><dt>Point down</dt><dd>Scroll down</dd></div></dl>
  </div>;

  if (mode === 'mouse') return <div className="fixed-mapping">
    <p>Point to aim. After each click, point again to prepare the next click.</p>
    <dl><div><dt>Index finger</dt><dd>Move cursor</dd></div>
      <div><dt>Fist</dt><dd>Left click</dd></div>
      <div><dt>Open palm</dt><dd>Right click</dd></div></dl>
  </div>;

  return <div className="fixed-mapping">
    <p>Make a fist and move it away from the center of the camera preview. Return to the center or open your hand to release the key.</p>
    <dl>{Object.entries(joystickKeys).map(([direction, key]) => <div key={direction}>
      <dt>Move fist {joystickDirections[direction]}</dt><dd><kbd>{key}</kbd></dd>
    </div>)}</dl>
  </div>;
}
