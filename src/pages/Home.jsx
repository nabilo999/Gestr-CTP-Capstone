import { Panel } from '../components/Panels.jsx';
import CameraPreview from '../components/CameraPreview.jsx';
import { FixedMapping, MappingHead, MappingRow } from '../components/Mappings.jsx';
import { controlModes, gestures } from '../data.js';

export default function Home({ status, frame, run }) {
  return <div className="home-layout">
    <Panel title={controlModes[status.mode]} blue className="home-mappings">
      {status.mode === 'keyboard' ? <>
        <MappingHead />
        <div className="mapping-scroll" tabIndex={0} aria-label="Mapping summary">
          {gestures.map((gesture) => <MappingRow key={gesture.id} gesture={gesture}
            mappedKey={status.mappings[gesture.id]} behavior={status.behaviors[gesture.id]} />)}
        </div>
      </> : <FixedMapping mode={status.mode} mouseBehaviors={status.mouseBehaviors} />}
    </Panel>
    <CameraPreview status={status} frame={frame} run={run} />
  </div>;
}
