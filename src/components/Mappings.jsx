import { Select } from './Controls.jsx';
import GestureIcon from './GestureIcon.jsx';
import { keyboardOptions } from '../data.js';

export function MappingHead() {
  return <div className="mapping-head" aria-hidden="true"><span>Keyboard Key</span><span>Gesture</span></div>;
}

export function MappingRow({ gesture, mappedKey, onChange }) {
  return <div className={onChange ? 'mapping-row editable' : 'mapping-row'}>
    <div className="mapping-cell action-cell">
      {onChange ? <Select label={'Key for ' + gesture.label} value={mappedKey ?? ''} onChange={(key) => onChange(gesture.id, key || null)}>
        <option value="">Unassigned</option>
        {keyboardOptions.map((key) => <option key={key}>{key}</option>)}
      </Select> : <span>{mappedKey ?? 'Unassigned'}</span>}
    </div>
    <div className="mapping-cell gesture-cell"><span>{gesture.label}</span><GestureIcon gesture={gesture.label} /></div>
  </div>;
}
