import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const python = path.join(root, '.venv', 'Scripts', 'python.exe');
const output = path.join(root, 'release', 'runtime');
const worker = path.join(output, 'gesture-worker');
const assets = path.join(worker, 'assets');

if (process.platform !== 'win32' || !existsSync(python)) {
  console.error('Building the gesture runtime requires Windows and the Python 3.12 environment documented in README.md.');
  process.exit(1);
}

const result = spawnSync(python, [
  '-m', 'PyInstaller', '--noconfirm', '--onedir', '--name', 'gesture-worker',
  '--distpath', output, '--workpath', path.join(output, 'work'), '--specpath', output,
  '--collect-all', 'mediapipe',
  '--hidden-import', 'sklearn.ensemble._forest',
  '--hidden-import', 'sklearn.tree._tree',
  path.join(root, 'desktop_runtime', 'worker.py'),
], {
  cwd: root,
  stdio: 'inherit',
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

mkdirSync(assets, { recursive: true });
copyFileSync(path.join(root, 'hand_landmarker.task'), path.join(assets, 'hand_landmarker.task'));
copyFileSync(path.join(root, 'Gesture_Training', 'gesture_model.joblib'), path.join(assets, 'gesture_model.joblib'));
