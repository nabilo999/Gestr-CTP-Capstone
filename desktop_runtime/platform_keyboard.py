"""Native input backends for macOS and Linux/X11."""
import ctypes
import os


class AccessibilityPermissionError(PermissionError):
    """macOS has not authorized the input worker to post events."""


class CGPoint(ctypes.Structure):
    _fields_ = [("x", ctypes.c_double), ("y", ctypes.c_double)]


class CGSize(ctypes.Structure):
    _fields_ = [("width", ctypes.c_double), ("height", ctypes.c_double)]


class CGRect(ctypes.Structure):
    _fields_ = [("origin", CGPoint), ("size", CGSize)]


class MacKeyboard:
    CODES = dict(zip(
        "ASDFH GZXCV BQWERTY1234659780OUIP LJK NM".replace(" ", ""),
        (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19,
         20, 21, 22, 23, 25, 26, 28, 29, 31, 32, 34, 35, 37, 38, 40, 45, 46),
    ))
    CODES.update({
        "Space": 49, "Enter": 36, "Escape": 53, "Tab": 48, "Backspace": 51,
        "Shift": 56, "Ctrl": 59, "Alt": 58,
        "Arrow Up": 126, "Arrow Down": 125, "Arrow Left": 123, "Arrow Right": 124,
    })
    MODIFIERS = {"Shift": 1 << 17, "Ctrl": 1 << 18, "Alt": 1 << 19}

    def __init__(self):
        self.dragging = None
        self.graphics = ctypes.CDLL(
            "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics"
        )
        self.graphics.CGPreflightPostEventAccess.restype = ctypes.c_bool
        if not self.graphics.CGPreflightPostEventAccess():
            raise AccessibilityPermissionError("The macOS input worker lacks Accessibility access.")
        self.release = ctypes.CDLL(
            "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation"
        ).CFRelease
        self.release.argtypes = (ctypes.c_void_p,)
        self.release.restype = None
        self.graphics.CGEventCreateKeyboardEvent.argtypes = (ctypes.c_void_p, ctypes.c_uint16, ctypes.c_bool)
        self.graphics.CGEventCreateKeyboardEvent.restype = ctypes.c_void_p
        self.graphics.CGEventSetFlags.argtypes = (ctypes.c_void_p, ctypes.c_uint64)
        self.graphics.CGEventSetFlags.restype = None
        self.graphics.CGEventPost.argtypes = (ctypes.c_uint32, ctypes.c_void_p)
        self.graphics.CGEventPost.restype = None
        self.graphics.CGMainDisplayID.argtypes = ()
        self.graphics.CGMainDisplayID.restype = ctypes.c_uint32
        self.graphics.CGDisplayBounds.argtypes = (ctypes.c_uint32,)
        self.graphics.CGDisplayBounds.restype = CGRect
        self.graphics.CGEventCreateMouseEvent.argtypes = (ctypes.c_void_p, ctypes.c_uint32, CGPoint, ctypes.c_uint32)
        self.graphics.CGEventCreateMouseEvent.restype = ctypes.c_void_p
        self.graphics.CGEventCreate.argtypes = (ctypes.c_void_p,)
        self.graphics.CGEventCreate.restype = ctypes.c_void_p
        self.graphics.CGEventGetLocation.argtypes = (ctypes.c_void_p,)
        self.graphics.CGEventGetLocation.restype = CGPoint
        self.graphics.CGEventCreateScrollWheelEvent.argtypes = (ctypes.c_void_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_int32)
        self.graphics.CGEventCreateScrollWheelEvent.restype = ctypes.c_void_p

    def scroll(self, steps):
        event = self.graphics.CGEventCreateScrollWheelEvent(None, 1, 1, steps)
        if not event:
            raise RuntimeError("macOS could not create a scroll event.")
        try:
            self.graphics.CGEventPost(0, event)
        finally:
            self.release(event)

    def click(self, button):
        self.button_events(button, (True, False))

    def set_button(self, button, down):
        self.button_events(button, (down,))
        self.dragging = button if down else None

    def button_events(self, button, states):
        current = self.graphics.CGEventCreate(None)
        if not current:
            raise RuntimeError("macOS could not read the cursor position.")
        events = []
        try:
            position = self.graphics.CGEventGetLocation(current)
            number = 0 if button == "left" else 1
            for down in states:
                kind = (1 if down else 2) + 2 * number
                event = self.graphics.CGEventCreateMouseEvent(None, kind, position, number)
                if not event:
                    raise RuntimeError("macOS could not create the mouse click.")
                events.append(event)
            for event in events:
                self.graphics.CGEventPost(0, event)
        finally:
            for event in events:
                self.release(event)
            self.release(current)

    def set_key(self, key, down):
        event = self.graphics.CGEventCreateKeyboardEvent(None, self.CODES[key], down)
        if not event:
            raise RuntimeError(f"macOS could not create input for {key}.")
        try:
            if key in self.MODIFIERS:
                self.graphics.CGEventSetFlags(event, self.MODIFIERS[key] if down else 0)
            self.graphics.CGEventPost(0, event)
        finally:
            self.release(event)

    def move_pointer(self, x, y):
        bounds = self.graphics.CGDisplayBounds(self.graphics.CGMainDisplayID())
        position = CGPoint(
            bounds.origin.x + round(x * (bounds.size.width - 1) / 65535),
            bounds.origin.y + round(y * (bounds.size.height - 1) / 65535),
        )
        # Core Graphics distinguishes mouse moved, left dragged and right dragged.
        kind, button = {None: (5, 0), "left": (6, 0), "right": (7, 1)}[self.dragging]
        event = self.graphics.CGEventCreateMouseEvent(None, kind, position, button)
        if not event:
            raise RuntimeError("macOS could not create a mouse move event.")
        try:
            self.graphics.CGEventPost(0, event)
        finally:
            self.release(event)


class X11Keyboard:
    NAMES = {
        "Space": "space", "Enter": "Return", "Backspace": "BackSpace",
        "Shift": "Shift_L", "Ctrl": "Control_L", "Alt": "Alt_L",
        "Arrow Up": "Up", "Arrow Down": "Down", "Arrow Left": "Left", "Arrow Right": "Right",
    }

    def __init__(self):
        if os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland":
            raise RuntimeError("Keyboard output requires a Linux X11 session.")
        try:
            self.x11 = ctypes.CDLL("libX11.so.6")
            self.xtst = ctypes.CDLL("libXtst.so.6")
        except OSError as error:
            raise RuntimeError("Linux keyboard output requires libX11 and libXtst.") from error
        display_pointer = ctypes.c_void_p
        self.x11.XOpenDisplay.argtypes = (ctypes.c_char_p,)
        self.x11.XOpenDisplay.restype = display_pointer
        self.x11.XStringToKeysym.argtypes = (ctypes.c_char_p,)
        self.x11.XStringToKeysym.restype = ctypes.c_ulong
        self.x11.XKeysymToKeycode.argtypes = (display_pointer, ctypes.c_ulong)
        self.x11.XKeysymToKeycode.restype = ctypes.c_uint8
        self.x11.XSync.argtypes = (display_pointer, ctypes.c_int)
        self.x11.XDefaultScreen.argtypes = (display_pointer,)
        self.x11.XDefaultScreen.restype = ctypes.c_int
        self.x11.XDisplayWidth.argtypes = self.x11.XDisplayHeight.argtypes = (display_pointer, ctypes.c_int)
        self.x11.XDisplayWidth.restype = self.x11.XDisplayHeight.restype = ctypes.c_int
        self.xtst.XTestFakeKeyEvent.argtypes = (display_pointer, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong)
        self.xtst.XTestFakeKeyEvent.restype = ctypes.c_int
        self.xtst.XTestFakeButtonEvent.argtypes = (display_pointer, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong)
        self.xtst.XTestFakeButtonEvent.restype = ctypes.c_int
        self.xtst.XTestFakeMotionEvent.argtypes = (display_pointer, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong)
        self.xtst.XTestFakeMotionEvent.restype = ctypes.c_int
        self.display = self.x11.XOpenDisplay(None)
        if not self.display:
            raise RuntimeError("Could not open the Linux X11 display for keyboard output.")

    def set_key(self, key, down):
        name = self.NAMES.get(key, key).encode("ascii")
        code = self.x11.XKeysymToKeycode(self.display, self.x11.XStringToKeysym(name))
        if not code or not self.xtst.XTestFakeKeyEvent(self.display, code, down, 0):
            raise RuntimeError(f"X11 could not send {key}.")
        self.x11.XSync(self.display, 0)

    def click(self, button):
        number = 1 if button == "left" else 3
        self.tap_button(number)

    def set_button(self, button, down):
        number = 1 if button == "left" else 3
        if not self.xtst.XTestFakeButtonEvent(self.display, number, down, 0):
            raise RuntimeError("X11 could not change the mouse button state.")
        self.x11.XSync(self.display, 0)

    def scroll(self, steps):
        for _ in range(abs(steps)):
            self.tap_button(4 if steps > 0 else 5)

    def tap_button(self, number):
        down = self.xtst.XTestFakeButtonEvent(self.display, number, True, 0)
        up = self.xtst.XTestFakeButtonEvent(self.display, number, False, 0)
        self.x11.XSync(self.display, 0)
        if not down or not up:
            raise RuntimeError("X11 could not complete the mouse click.")

    def move_pointer(self, x, y):
        screen = self.x11.XDefaultScreen(self.display)
        width = self.x11.XDisplayWidth(self.display, screen)
        height = self.x11.XDisplayHeight(self.display, screen)
        position = (round(x * (width - 1) / 65535), round(y * (height - 1) / 65535))
        if not self.xtst.XTestFakeMotionEvent(self.display, screen, *position, 0):
            raise RuntimeError("X11 could not move the cursor.")
        self.x11.XSync(self.display, 0)
