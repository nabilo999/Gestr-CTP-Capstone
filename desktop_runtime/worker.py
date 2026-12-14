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
from finger_pointer import FingerPointer, LEFT, TOP, RIGHT, BOTTOM
from fist_joystick import FistJoystick, palm_center, NEUTRAL_ENTER, NEUTRAL_RETURN
from platform_keyboard import AccessibilityPermissionError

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


def open_camera(cv2, stopped):
    # DirectShow usually starts faster. Try Media Foundation before moving on
    # to another device because the backends can enumerate cameras differently.
    if sys.platform == "win32":
        backends, indices = (cv2.CAP_DSHOW, cv2.CAP_MSMF), range(4)
    elif sys.platform == "darwin":
        backends, indices = (cv2.CAP_AVFOUNDATION,), range(3)
    else:
        backends, indices = (cv2.CAP_ANY,), range(1)
    for index in indices:
        for backend in backends:
            if stopped.is_set():
                return None, None
            camera = cv2.VideoCapture()
            try:
                if camera.open(index, backend):
                    success, frame = camera.read()
                    if success and frame is not None and frame.size:
                        selected_camera = camera
                        camera = None
                        return selected_camera, frame
            except cv2.error:
                # A driver failure on one backend can leave the other usable.
                pass
            finally:
                if camera is not None:
                    camera.release()

    if stopped.is_set():
        return None, None
    if sys.platform == "win32":
        raise RuntimeError(
            "GESTR could not get video from a webcam. Test it in the Windows Camera app, "
            "then close that app and any video calls. In Windows Camera privacy settings, "
            "turn on Camera access and Let desktop apps access your camera, then try again."
        )
    if sys.platform == "darwin":
        raise RuntimeError(
            "Could not open the camera. Test it in Photo Booth, then quit Photo Booth and other "
            "camera apps. Check that GESTR is enabled in System Settings → Privacy & Security → Camera."
        )
    raise RuntimeError("GESTR could not get video from the webcam. Check camera access or close other camera apps.")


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
    joystick = FistJoystick()
    pointer = FingerPointer()

    with vision.HandLandmarker.create_from_options(options) as detector:
        camera, first_frame = open_camera(cv2, stopped)
        if camera is None:
            return
        try:
            last_timestamp = -1
            next_preview = 0
            while not stopped.is_set():
                if first_frame is not None:
                    frame, first_frame = first_frame, None
                else:
                    success, frame = camera.read()
                    if not success:
                        raise RuntimeError("Could not read from the webcam. Check its connection and try again.")
                frame = cv2.flip(frame, 1)
                image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                now = time.monotonic()
                timestamp = max(int(now * 1000), last_timestamp + 1)
                last_timestamp = timestamp
                hands = detector.detect_for_video(image, timestamp).hand_landmarks
                hand = hands[0] if hands else None
                height, width = frame.shape[:2]

                label = None
                if hand is not None:
                    features = normalized_features([(point.x, point.y) for point in hand])
                    label = str(model.predict([features])[0])

                direction = joystick.update(label, hand)
                cursor = pointer.update(hand, width / height)
                palm = palm_center(hand) if hand else None

                preview = {}
                if now >= next_preview:
                    next_preview = now + 1 / 12
                    if width > 640:
                        frame = cv2.resize(frame, (640, round(height * 640 / width)), interpolation=cv2.INTER_AREA)
                    encoded, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
                    if encoded:
                        preview["jpeg"] = base64.b64encode(jpeg).decode("ascii")
                        preview["tracking"] = {
                            "width": frame.shape[1], "height": frame.shape[0],
                            "points": [(p.x, p.y) for p in hand] if hand else [],
                            "mouseBounds": [LEFT, TOP, RIGHT, BOTTOM],
                            "palm": palm,
                            "joystickActive": joystick.active,
                            "neutral": NEUTRAL_RETURN if joystick.direction else NEUTRAL_ENTER,
                        }
                drag = [palm[0] / (RIGHT - LEFT), palm[1] / (BOTTOM - TOP)] if palm else None
                emit("frame", label=label, joystick=direction, cursor=cursor, drag=drag, **preview)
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
            from keyboard_output import create_keyboard, set_output

            keyboard = create_keyboard()
            errors = []
            for key in args.key:
                try:
                    set_output(keyboard, key, False)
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
    except AccessibilityPermissionError as error:
        emit("error", message=str(error), code="accessibility-required")
        return 1
    except Exception as error:
        emit("error", message=str(error))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
