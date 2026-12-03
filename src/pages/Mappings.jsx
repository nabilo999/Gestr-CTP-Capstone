import { Panel } from '../components/Panels.jsx';
import { MappingHead, MappingRow } from '../components/Mappings.jsx';
import { gestures } from '../data.js';

export default function Mappings({ mappings, onChange }) {
  return <Panel title="Gesture Mappings" blue className="mappings-panel">
    <p className="mapping-help">Changes save automatically.</p>
    <div className="mapping-columns">
      {[gestures.slice(0, 4), gestures.slice(4)].map((group, index) => <div className="mapping-group" key={group[0].id}>
        <MappingHead />
        <div className="mapping-scroll" tabIndex={0} aria-label={index === 0 ? 'Left mapping list' : 'Right mapping list'}>
          {group.map((gesture) => <MappingRow key={gesture.id} gesture={gesture} mappedKey={mappings[gesture.id]} onChange={onChange} />)}
        </div>
      </div>)}
    </div>
  </Panel>;
}
