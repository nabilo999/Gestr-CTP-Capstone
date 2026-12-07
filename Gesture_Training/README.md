# Team gesture classifier

From the repository root, run the following with Python 3.10 or newer in your
Python environment:

```sh
python -m pip install -r Gesture_Training/requirements.txt
python Gesture_Training/train_model.py
python Gesture_Training/evaluate_model.py
```

Training fits a 25-tree Random Forest with seed 42 and writes the model to
`Gesture_Training/gesture_model.joblib`. The CSV in
[`data/gestures_combined_train.csv`](../data/gestures_combined_train.csv)
contains 8,627 training rows, including 4,900 derived from HaGRIDv2. The
remaining rows come from the team's training captures and their rotated and
mirrored variants. Pinch training uses team samples. See the
[HaGRIDv2 notice](../data/HaGRIDv2-NOTICE.md) for source and license details.

The model uses mirrored image-space x/y landmarks, normalized by wrist
position and palm size, plus the relative thumb-to-index distance. Training
and live recognition use the same transformation.

The bundled model scores **161/171 (94.15%)** on the existing team test CSV.
Those rows were held out, but share recording sessions with team training
rows. The score measures performance on those sessions.

## Preserved earlier work

Suliman's webcam tracking and gesture-training prototype is preserved here as the
starting point for the team's next stage. It has not been discarded.

`old-gesture-demo/` contains his original:

- `hand_tracking.py`: webcam, hand-point drawing, sample capture, and live predictions.
- `train_model.py`: Random Forest training script.
- `gestures.csv`: all 445 original labeled coordinate samples, unchanged.
- `gesture_model.joblib`: the original saved classifier, unchanged.

The archived webcam demo references the path to `hand_landmarker.task`,
which remains at the repository root and is shared with the new collector.

The new collector reuses the MediaPipe tracking approach and hand-skeleton
connections. It does not load the old gesture classifier or mix the original
samples into newly collected data. This allows the team to document the source,
person, session, and label of every new example.

To revisit the earlier demo in an environment with the collector dependencies,
plus `joblib==1.6.0` and `scikit-learn==1.9.1`, run from the repo root:

```powershell
python Gesture_Training/old-gesture-demo/hand_tracking.py
```

The original classifier artifact identifies scikit-learn 1.9.1 as its training
version. Archived training writes only to this archived folder. The current
collector is launched using **Collect Gestures.cmd** at the repository root.
