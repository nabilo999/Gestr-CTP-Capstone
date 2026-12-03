import { Target, SlidersHorizontal } from 'lucide-react';
import { Panel, PageBanner } from '../components/Panels.jsx';
import { Slider } from '../components/Controls.jsx';

export default function GestureSettings() {
  return <div className="settings-page">
    <PageBanner title="Gesture Settings" subtitle="GESTR tracks one hand and confirms a pose across three frames." icon={SlidersHorizontal} />
    <Panel title="Recognition Settings" icon={Target} className="disabled-settings">
      <fieldset disabled>
        <legend>Unavailable controls</legend>
        <Slider label="Confidence Threshold" value={0.7} />
        <Slider label="Smoothing" value={0.25} />
      </fieldset>
    </Panel>
  </div>;
}
