import { Panel } from '../components/Panels.jsx';
import CameraPreview from '../components/CameraPreview.jsx';
import { MappingHead, MappingRow } from '../components/Mappings.jsx';
import { gestures } from '../data.js';

export default function Home({ status, frame, run }) {
  return <div className="home-layout">
    <Panel title="Gesture Mappings" blue className="home-mappings">
      <MappingHead />
      <div className="mapping-scroll" tabIndex={0} aria-label="Mapping summary">
        {gestures.map((gesture) => <MappingRow key={gesture.id} gesture={gesture} mappedKey={status.mappings[gesture.id]} />)}
      </div>
    </Panel>
    <CameraPreview status={status} frame={frame} run={run} />
  </div>;
}
