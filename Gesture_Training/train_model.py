"""Train the gesture classifier on the combined team and HaGRIDv2 examples."""

import csv
import math
import sys
from collections import Counter
from pathlib import Path

from joblib import dump
from sklearn.ensemble import RandomForestClassifier

TRAINING_DIR = Path(__file__).resolve().parent
DATA_DIR = TRAINING_DIR.parent / "data"
MODEL_PATH = TRAINING_DIR / "gesture_model.joblib"
TRAIN_SAMPLES = DATA_DIR / "gestures_combined_train.csv"

sys.path.insert(0, str(TRAINING_DIR.parent / "desktop_runtime"))
from gesture_features import normalized_features
LANDMARK_COLUMNS = tuple(
    f"lm_{index:02d}_{axis}" for index in range(21) for axis in "xy"
)


def load_samples(path):
    with path.open(newline="", encoding="utf-8-sig") as file:
        reader = csv.DictReader(file)
        required = {*LANDMARK_COLUMNS, "gesture", "participant_id", "session_id"}
        missing = required.difference(reader.fieldnames or ())
        if missing:
            raise ValueError(f"{path}: missing columns {', '.join(sorted(missing))}")

        features, labels, sessions = [], [], []
        for row in reader:
            try:
                coordinates = [float(row[column]) for column in LANDMARK_COLUMNS]
                if not all(map(math.isfinite, coordinates)):
                    raise ValueError("non-finite landmark")
                if not row["gesture"]:
                    raise ValueError("missing gesture")
            except (TypeError, ValueError) as error:
                raise ValueError(f"{path}:{reader.line_num}: {error}") from error

            features.append(normalized_features(list(zip(coordinates[::2], coordinates[1::2]))))
            labels.append(row["gesture"])
            sessions.append((row["participant_id"], row["session_id"]))

    if not features:
        raise ValueError(f"{path}: no samples")
    return features, labels, sessions


def main():
    features, labels, _ = load_samples(TRAIN_SAMPLES)
    for gesture, count in sorted(Counter(labels).items()):
        print(f"{gesture}: {count} training examples")

    model = RandomForestClassifier(n_estimators=25, random_state=42)
    model.fit(features, labels)
    dump(model, MODEL_PATH, compress=3)
    print(f"Saved model trained on {len(labels)} samples to {MODEL_PATH}")


if __name__ == "__main__":
    main()
