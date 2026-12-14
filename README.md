
# Gestr

**A CTP Capstone Project — Webcam-Based Game Controls**

Gestr is a desktop app concept that uses a webcam to recognize hand gestures for keyboard, joystick-style, and mouse cursor control. The project explores whether hand gestures can provide a usable alternative way to control games, which gestures are easiest to recognize, and what challenges arise during gameplay.

The goal is to experiment with gesture-based game control and learn how gesture recognition works. Gestr is not intended to replace a keyboard or connect directly to a specific game.

## Collect a new gesture dataset

On Windows, double-click **Collect Gestures.cmd**. On Mac, use
**Collect Gestures.command**. They open a standalone webcam
collector with a gesture dropdown, **Save sample** button, and **S** shortcut.
First launch sets up its Python dependencies automatically; later launches work
offline. The default webcam starts automatically. Enter your name and choose a
gesture. Every save writes one
labeled set of hand coordinates to your own session CSV under `data/raw/`.
No photos are saved and no gesture classifier runs during collection.


See [data/README.md](data/README.md) for team collection instructions and the CSV
format. Suliman's earlier demo, dataset, and classifier are preserved under
[Gesture_Training/old-gesture-demo/](Gesture_Training/old-gesture-demo/). The Electron UI described below is a separate
app that runs the trained model for live recognition.

## Desktop app

Download the ZIP for your platform and extract it. Each ZIP bundles the
camera runtime and classifier and can run offline.

| Platform | Open after extracting |
| --- | --- |
| Windows x64 | **GESTR.exe** |
| macOS Apple Silicon | **GESTR.app**. Click **Start Camera** and allow camera access when macOS prompts. Keyboard control requires Accessibility access in System Settings. The app is ad-hoc signed and has no Apple notarization. |
| Linux x64 | **gestr** from an X11 desktop session. The system needs X11, XTest, and the standard Electron desktop libraries. |

1. Open **Mappings** and choose one **Control mode**. GESTR starts in **Gesture to Keyboard**.
   - **Gesture to Keyboard** lets you assign a key and choose **One Tap** per pose, **Hold**, or **Repeated Taps** while the pose is held. Key assignments and behaviors save automatically.
   - **Gesture Joystick** uses your fist to hold **W**, **A**, **S**, or **D** based on its position relative to the center of the preview.
   - **Gesture to Mouse** lets you choose **One Click** (default) or **Hold** separately for the left button (fist) and right button (open palm). Point with your index finger to aim. For drawing, set the left button to Hold, make a fist, and move your fist to draw. Point again to release and aim for the next stroke. Leaving the pose or losing tracking also releases the button.
   - **Gesture to Scroll** scrolls continuously while you point up or down. Relax your hand to stop.

   In keyboard mode, **Reset to Defaults** saves the original bindings immediately.
   Up, down, left, and right use W, S, A, and D. Two Fingers uses Space.
   Open Palm, Fist, and Pinch are unassigned. All eight behaviors return to Hold.
2. Open **Camera** and click **Start Camera**. Check the preview and the
   recognized gesture.
3. Click **Enable** for the current mode. Minimize GESTR to show a live preview
   at the top center of the same display, then focus your game. The overlay
   shows the mode, gesture, and any held keyboard or joystick key. Drag the dots
   on the right to reposition it until you quit GESTR. Clicks elsewhere on the
   overlay pass through to the app underneath. Switching apps without minimizing GESTR
   keeps the preview in the main window.
4. Use **Ctrl+Shift+F12** to pause from any window, or **Stop Camera** in GESTR
   to turn off the webcam. On Windows, leave the game and GESTR at the same privilege level.

Restoring GESTR hides the overlay and keeps controls active. Pausing controls
also hides it, but leaves the camera running. Changing modes pauses output
until you enable controls again. For a demo, use a windowed or borderless game
on the same display as GESTR. Exclusive fullscreen games may cover the overlay.
On Linux use an X11 session. The overlay reuses the webcam feed and doesn't
need screen recording permission.

If you previously denied camera access on macOS, enable **GESTR** under
**System Settings → Privacy & Security → Camera**, then quit and reopen the app.

On macOS, enabling keyboard, joystick, mouse, or scroll control requests
Accessibility access. Use **Open Accessibility Settings** in GESTR if you
need to grant access. Turn on **GESTR** (or **Electron** when running from
source) under **System Settings → Privacy & Security → Accessibility**.
Return to the app and click **Enable** again after granting access.

### Run or build from source

Use Node.js 22.12 or newer and Python 3.12. Run these commands from the repository root on Windows.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements-desktop.txt
npm ci
npm start
```

On macOS and Linux, create the environment with `python3.12 -m venv .venv`,
then install the requirements with `.venv/bin/python -m pip install -r requirements-desktop.txt`
before running `npm ci` and `npm start`.

Use `npm run dev` for live UI updates. On each platform, `npm run dist` builds
its ZIP under `release/`, while `npm run package` builds the unpacked app.
The **Desktop packages** GitHub Actions workflow builds all three ZIPs.
See [Gesture_Training](Gesture_Training/README.md) for the classifier and
[the HaGRIDv2 notice](data/HaGRIDv2-NOTICE.md) for dataset attribution.

Run `npm test` for the desktop and recognition tests. In an interactive Windows
session, set `GESTR_TEST_HARDWARE=1` to also exercise the webcam and native Windows
key events. Set `GESTR_TEST_EXECUTABLE` to the full path of an extracted
`GESTR.exe` to run those checks against the distributed app.

## Project Goals

- **Recognize hand gestures:** Explore whether the app can reliably recognize a small set of selected gestures.
- **Customize controls:** Let players assign recognized gestures to keyboard keys.
- **Test different play conditions:** Explore how games, gestures, camera placement, and lighting affect the experience.
- **Evaluate reliability:** Record missed or misread gestures, incorrect inputs, and delays during gameplay.

## How It Will Work

1. **Open the app** and turn on the webcam.
2. **Check the camera** to see whether the app can detect and follow the player's hand.
3. **Choose controls** by assigning gestures to keyboard keys.
4. **Try a game** and test the mapped controls.
5. **Pause or stop** gesture controls at any time.

## Planned Features

### Core Project

- Webcam status and hand tracking feedback
- A small set of hand gestures
- User-configurable gesture-to-key mappings
- Controls to start, pause, and stop gesture input
- Testing in one or more selected games

### Stretch Goals

- Additional gestures
- Movement-based gestures
- Saved control configurations

### Out of Scope

- Modifying game source code
- Supporting every game or computer setup
- Replacing conventional keyboard controls
- Recording and saving webcam video as a normal part of use

## Technical Approach

The team plans to build its own model to recognize the selected gestures.

The technical work is expected to include three main parts:

1. **Hand detection and key points:** Explore using an existing hand-landmark model or training a point-finding model, depending on time and instructor guidance.
2. **Gesture recognition:** Collect and label examples of the selected gestures, then train a model to recognize gestures from hand information.
3. **Keyboard input:** Connect recognized gestures to the keyboard keys selected by the player and test the controls on the chosen computer setup.

The current collection tool uses MediaPipe for hand landmarks. The team will
collect a documented coordinate dataset and train its gesture classifier on that
data. The earlier prototype remains available under `Gesture_Training/old-gesture-demo/` as a reference.

## Testing and Evaluation

The team will collect examples of selected gestures and use them to train the gesture-recognition model. The model will then be tested on new attempts and, if possible, with different people and room conditions.

During testing, the team will evaluate:

- Which gestures are recognized correctly or confused with others
- Missed gestures and unintended inputs
- Response delays and consistency during gameplay
- How camera placement and lighting affect detection

## Project Roadmap

See [ROADMAP.md](ROADMAP.md) for the project checklist and available tasks.


## Team

Nabil Said  |  Suliman Alabili  |  Bienbendo Angeles   |  Mohamed Awad

