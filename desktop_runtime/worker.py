"""Local recognition and keyboard subprocess entry points for GESTR."""
import argparse
import base64
import csv
import json
import os
import sys
import threading
import time
from pathlib import Path

from gesture_features import FEATURE_COUNT, normalized_features

LABELS = {
    "open_palm", "fist", "pinch", "point_up", "point_down",
    "point_left", "point_right", "two_fingers",
}



def emit(message_type, **fields):
    print(json.dumps({"type": message_type, **fields}, separators=(",", ":")), flush=True)


def load_classifier(asset_dir):
    from joblib import load

    model = load(asset_dir / "gesture_model.joblib")
    if model.n_features_in_ != FEATURE_COUNT or set(model.classes_) != LABELS:
        raise RuntimeError("The gesture model does not match the eight-gesture app.")
    return model


def evaluate(asset_dir, samples):
    model = load_classifier(asset_dir)
    with samples.open(newline="", encoding="utf-8") as source:
        rows = list(csv.DictReader(source))
    landmarks = [
        [(float(row[f"lm_{i:02d}_x"]), float(row[f"lm_{i:02d}_y"])) for i in range(21)]
        for row in rows
    ]
    predictions = model.predict([normalized_features(hand) for hand in landmarks])
    emit("evaluation", tested=len(rows), correct=sum(
        int(prediction == row["gesture"]) for prediction, row in zip(predictions, rows)
    ), labels=sorted(str(label) for label in model.classes_))


def recognize(asset_dir, landmarker):
    # Load scikit-learn before the camera libraries. Their Windows DLLs can
    # stall SciPy initialization when loaded in the reverse order.
    model = load_classifier(asset_dir)
    import cv2
    import mediapipe as mp
    from mediapipe.tasks import python
    from mediapipe.tasks.python import vision

    stopped = threading.Event()

    def watch_parent():
        # Electron closes its end of the pipe to stop capture.
        os.read(sys.stdin.fileno(), 1)
        stopped.set()

    threading.Thread(target=watch_parent, daemon=True).start()
    options = vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(landmarker)),
        running_mode=vision.RunningMode.VIDEO,
        num_hands=1,
    )

    with vision.HandLandmarker.create_from_options(options) as detector:
        # DirectShow avoids slow Media Foundation startup on some integrated webcams.
        if sys.platform == "win32":
            camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)
            if not camera.isOpened():
                camera.release()
                camera = cv2.VideoCapture(0, cv2.CAP_MSMF)
        elif sys.platform == "darwin":
            camera = cv2.VideoCapture()
            for index in range(3):
                if stopped.is_set():
                    break
                if camera.open(index, cv2.CAP_AVFOUNDATION):
                    break
        else:
            camera = cv2.VideoCapture(0)
        try:
            if stopped.is_set():
                return
            if not camera.isOpened():
                if sys.platform == "darwin":
                    raise RuntimeError(
                        "Could not open the camera. Test it in Photo Booth, then quit Photo Booth and other "
                        "camera apps. Check that GESTR is enabled in System Settings → Privacy & Security → Camera."
                    )
                raise RuntimeError("Could not open the default webcam. Check camera access or close other camera apps.")

            last_timestamp = -1
            next_preview = 0
            while not stopped.is_set():
                success, frame = camera.read()
                if not success:
                    raise RuntimeError("Could not read from the webcam. Check its connection and try again.")
                frame = cv2.flip(frame, 1)
                image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                now = time.monotonic()
                timestamp = max(int(now * 1000), last_timestamp + 1)
                last_timestamp = timestamp
                hands = detector.detect_for_video(image, timestamp).hand_landmarks

                label = None
                if hands:
                    features = normalized_features([(point.x, point.y) for point in hands[0]])
                    label = str(model.predict([features])[0])

                preview = {}
                if now >= next_preview:
                    next_preview = now + 1 / 12
                    height, width = frame.shape[:2]
                    if width > 640:
                        frame = cv2.resize(frame, (640, round(height * 640 / width)), interpolation=cv2.INTER_AREA)
                    encoded, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
                    if encoded:
                        preview["jpeg"] = base64.b64encode(jpeg).decode("ascii")
                emit("frame", label=label, **preview)
        finally:
            camera.release()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("recognize", "input", "release", "evaluate"))
    parser.add_argument("--assets", type=Path)
    parser.add_argument("--samples", type=Path)
    parser.add_argument("--landmarker", type=Path)
    parser.add_argument("--key", action="append", default=[])
    args = parser.parse_args()
    try:
        if args.mode == "input":
            from keyboard_output import run

            run(emit)
        elif args.mode == "release":
            from keyboard_output import create_keyboard

            keyboard = create_keyboard()
            errors = []
            for key in args.key:
                try:
                    keyboard.set_key(key, False)
                except RuntimeError as error:
                    errors.append(str(error))
            if errors:
                raise RuntimeError(" ".join(errors))
        elif args.mode == "recognize":
            recognize(args.assets, args.landmarker or args.assets / "hand_landmarker.task")
        else:
            evaluate(args.assets, args.samples)
    except BrokenPipeError:
        return 1
    except Exception as error:
        emit("error", message=str(error))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
