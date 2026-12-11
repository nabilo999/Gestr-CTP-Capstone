import { Panel } from '../components/Panels.jsx';
import { Button, Select } from '../components/Controls.jsx';
import { FixedMapping, MappingHead, MappingRow } from '../components/Mappings.jsx';
import { controlModes, gestures } from '../data.js';

export default function Mappings({ status, run, openCamera }) {
  const { mode, mappings, behaviors } = status;
  return <Panel title="Gesture Mappings" blue className="mappings-panel">
    <Select label="Control mode" className="mapping-mode" value={mode} onChange={(value) => run('setMode', value)}>
      {Object.entries(controlModes).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </Select>
    {status.inputAppName && <>
      <p className="mapping-help">Start the camera and enable the selected mode in the Camera tab.</p>
      <Button onClick={openCamera}>Open Camera</Button>
    </>}
    {mode === 'keyboard' ? <>
      <p className="mapping-help">Changes save automatically.</p>
      <div className="mapping-columns">
        {[gestures.slice(0, 4), gestures.slice(4)].map((group, index) => <div className="mapping-group" key={group[0].id}>
          <MappingHead />
          <div className="mapping-scroll" tabIndex={0} aria-label={index === 0 ? 'Left mapping list' : 'Right mapping list'}>
            {group.map((gesture) => <MappingRow key={gesture.id} gesture={gesture} mappedKey={mappings[gesture.id]}
              behavior={behaviors[gesture.id]} onChange={(id, key) => run('setMapping', id, key)}
              onBehaviorChange={(id, behavior) => run('setBehavior', id, behavior)} />)}
          </div>
        </div>)}
      </div>
    </> : <FixedMapping mode={mode} />}
  </Panel>;
}
