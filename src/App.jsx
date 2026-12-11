import { useEffect, useState } from 'react';
import { Home as HomeIcon, Keyboard, SlidersHorizontal, Camera as CameraIcon, Hand } from 'lucide-react';
import Home from './pages/Home.jsx';
import Mappings from './pages/Mappings.jsx';
import GestureSettings from './pages/GestureSettings.jsx';
import Camera from './pages/Camera.jsx';
import { Button } from './components/Controls.jsx';
import { initialBehaviors, initialMappings } from './data.js';

const tabs = [
  { name: 'Home', icon: HomeIcon }, { name: 'Mappings', icon: Keyboard },
  { name: 'Gesture Settings', icon: SlidersHorizontal }, { name: 'Camera', icon: CameraIcon },
];

const initialState = {
  camera: 'off', keyboard: 'off', label: null, heldKey: null, mappings: initialMappings,
  mode: 'keyboard', behaviors: initialBehaviors,
};

export default function App() {
  const [tab, setTab] = useState('Home');
  const [status, setStatus] = useState(initialState);
  const [frame, setFrame] = useState(null);
  const [error, setError] = useState(null);
  const bridge = window.gestr;

  useEffect(() => {
    if (!bridge) return;
    let mounted = true;
    const unsubscribeState = bridge.onState(setStatus);
    const unsubscribePreview = bridge.onPreview(setFrame);
    bridge.getState().then((current) => { if (mounted) setStatus(current); })
      .catch((problem) => { if (mounted) setError(problem.message); });
    return () => {
      mounted = false;
      unsubscribeState();
      unsubscribePreview();
    };
  }, [bridge]);

  function run(action, ...args) {
    setError(null);
    if (!bridge) {
      setError('Open GESTR in the desktop app to use the camera and gesture controls.');
      return;
    }
    bridge[action](...args).catch((problem) => setError(problem.message));
  }

  function selectTabByKey(event, index) {
    const destination = {
      ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1,
    }[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    setTab(tabs[destination].name);
    document.getElementById('tab-' + destination).focus();
  }

  return <div className="app-shell">
    <header className="titlebar"><span className="app-logo"><Hand aria-hidden="true" /></span><span>GESTR</span></header>
    <nav className="navigation" aria-label="Main navigation">
      <div className="tabs" role="tablist" aria-label="GESTR pages">
        {tabs.map(({ name, icon: Icon }, index) => <button key={name} id={'tab-' + index}
          className={tab === name ? 'tab active' : 'tab'} role="tab" aria-selected={tab === name}
          aria-controls="page-content" tabIndex={tab === name ? 0 : -1}
          onClick={() => setTab(name)} onKeyDown={(event) => selectTabByKey(event, index)}><Icon aria-hidden="true" /><span>{name}</span></button>)}
      </div>
    </nav>
    <main className="workspace" id="page-content" role="tabpanel" aria-labelledby={'tab-' + tabs.findIndex((item) => item.name === tab)}>
      {(error || status.error) && <p className="app-error" role="alert">{error || status.error}</p>}
      {status.accessibilityRequired && <div className="app-error">
        <p role="alert">
          macOS requires Accessibility access for keyboard, joystick, mouse, and scroll control.
          Open System Settings → Privacy &amp; Security → Accessibility and turn on {status.inputAppName}.
          If it’s missing, click + and add it. Then return to GESTR and click Enable again.
          If macOS asks you to quit and reopen the app, do that first.
        </p>
        <Button onClick={() => run('openAccessibilitySettings')}>Open Accessibility Settings</Button>
      </div>}
      {tab === 'Home' && <Home status={status} frame={frame} run={run} />}
      {tab === 'Mappings' && <Mappings status={status} run={run} openCamera={() => setTab('Camera')} />}
      {tab === 'Gesture Settings' && <GestureSettings />}
      {tab === 'Camera' && <Camera status={status} frame={frame} run={run} />}
    </main>
  </div>;
}
