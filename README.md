# GESTR

**Control games and desktop apps with hand gestures and a webcam.** Point left to steer, close your fist to draw, or point down to scroll. GESTR recognizes eight gestures locally and sends keyboard and mouse input to the active window.

<p>
  <a href="https://github.com/nabilo999/Gestr-CTP-Capstone/releases/latest"><img src="docs/media/download.svg" alt="Download"></a>
  <a href="docs/setup.md"><img src="docs/media/setup.svg" alt="Setup Guide"></a>
  <a href="docs/setup.md#run-or-build-from-source"><img src="docs/media/run.svg" alt="How to Run"></a>
  <a href="Gesture_Training/README.md"><img src="docs/media/model.svg" alt="Model Evaluation"></a>
  <a href="#team"><img src="docs/media/team.svg" alt="Team"></a>
</p>

![Snake turns as recorded hand landmarks change direction and the corresponding W, A, S or D key lights up](docs/media/snake.gif)

[Watch the Snake demo (MP4)](docs/media/snake.mp4) · This animation replays selected hand poses from the team's test data. The bundled classifier predicts each direction, and the default key mappings steer a simulated game.

## Try it

1. [Install GESTR](docs/setup.md) on Windows, macOS (Apple Silicon), or Linux (X11).
2. Open **Mappings** and choose a control mode. For a game that uses WASD, keep the default keyboard mappings.
3. In **Camera**, click **Start Camera** and check that the recognized gesture matches your hand.
4. Enable controls, minimize GESTR, and focus your game or app. A floating preview shows the gesture and any held key.

**Press Ctrl + Shift + F12 to pause controls from any window.** The camera stays on until you select **Stop Camera**.

| Try this | Control mode | How it works |
| --- | --- | --- |
| Steer in Snake | Gesture to Keyboard | Point up, left, down, or right for W, A, S, or D. Choose one tap, hold, or repeated taps for each gesture. |
| Move a character | Gesture Joystick | Make a fist and move it away from the center of the preview to hold a direction key. |
| Draw on a canvas | Gesture to Mouse | Set the left button to **Hold**. Point to aim, move a closed fist to draw, then point again to lift the pen. |
| Read a long page | Gesture to Scroll | Point up or down to scroll continuously. Relax your hand to stop. |

## Inside the app

| Home | Mappings |
| --- | --- |
| [![Home with the eight default gestures, camera preview and control buttons](docs/media/home.png)](docs/media/home.png) | [![Mappings with key and behavior selectors for each gesture](docs/media/mappings.png)](docs/media/mappings.png) |
| Check the recognized pose and held key. | Change bindings and tap behavior. Changes save automatically. |

## How recognition works

The **Electron and React** interface communicates with a [Python runtime](desktop_runtime/). MediaPipe tracks 21 landmarks on one hand. The runtime normalizes their coordinates relative to the wrist and palm size, then adds the distance between the thumb and index finger. A 25-tree **Random Forest** classifies the pose. The selected control mode determines how GESTR turns that pose into keyboard or mouse input.

The team trained the model on **8,627 examples** from team captures, augmented samples, and [HaGRIDv2](data/HaGRIDv2-NOTICE.md). It classified **161 of 171 held-out samples correctly (94.15%)**. All four test recording sessions also contributed training samples, so this result doesn't establish accuracy for new users or environments.

[Collect gesture samples](data/README.md) · [Train and evaluate the model](Gesture_Training/README.md) · [Build and test the desktop app](docs/setup.md#run-or-build-from-source)

## Team

Built as a CUNY Tech Prep capstone project.

[Nabil Said](https://github.com/nabilo999) · [Suliman Alabili](https://github.com/salabili212) · [Bienbenido Angeles](https://github.com/bienbenidoangeles) · [Mohamed Awad](https://github.com/Mosmoove)
