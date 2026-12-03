import { Camera as CameraIcon, Settings } from 'lucide-react';
import { Panel, PageBanner } from '../components/Panels.jsx';
import { Button, Slider } from '../components/Controls.jsx';
import CameraPreview from '../components/CameraPreview.jsx';

export default function Camera({ status, frame, run }) {
  return <div className="camera-page">
    <PageBanner title="Camera" subtitle="Check your pose before enabling keyboard control." icon={CameraIcon} />
    <div className="camera-columns">
      <CameraPreview status={status} frame={frame} run={run} />
      <Panel title="Camera Settings" icon={Settings} className="disabled-settings">
        <p>GESTR uses your default webcam with a mirrored preview.</p>
        <fieldset disabled>
          <legend>Unavailable controls</legend>
          <Slider label="Preview Brightness" value={1} min={0.5} max={2} />
          <Slider label="Sharpness" value={0.5} />
          <Button>Calibrate</Button>
        </fieldset>
      </Panel>
    </div>
  </div>;
}
