"""Native key and pointer output with a short lease on every held key."""
import ctypes
import json
import os
import queue
import sys
import threading
import time
from ctypes import wintypes

LEASE_SECONDS = 0.5
VK_CODES = {key: ord(key) for key in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"}
VK_CODES.update({
    "Space": 0x20, "Enter": 0x0D, "Escape": 0x1B, "Tab": 0x09,
    "Backspace": 0x08, "Shift": 0xA0, "Ctrl": 0xA2, "Alt": 0xA4,
    "Arrow Up": 0x26, "Arrow Down": 0x28, "Arrow Left": 0x25, "Arrow Right": 0x27,
})
ULONG_PTR = ctypes.c_size_t


class KeyboardInput(ctypes.Structure):
    _fields_ = [
        ("virtual_key", wintypes.WORD), ("scan_code", wintypes.WORD),
        ("flags", wintypes.DWORD), ("timestamp", wintypes.DWORD), ("extra", ULONG_PTR),
    ]


class MouseInput(ctypes.Structure):
    _fields_ = [
        ("x", wintypes.LONG), ("y", wintypes.LONG), ("data", wintypes.DWORD),
        ("flags", wintypes.DWORD), ("timestamp", wintypes.DWORD), ("extra", ULONG_PTR),
    ]


class HardwareInput(ctypes.Structure):
    _fields_ = [("message", wintypes.DWORD), ("low", wintypes.WORD), ("high", wintypes.WORD)]


class InputData(ctypes.Union):
    _fields_ = [("keyboard", KeyboardInput), ("mouse", MouseInput), ("hardware", HardwareInput)]


class Input(ctypes.Structure):
    _fields_ = [("kind", wintypes.DWORD), ("data", InputData)]


class WindowsKeyboard:
    def __init__(self):
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.send = user32.SendInput
        self.send.argtypes = (wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int)
        self.send.restype = wintypes.UINT
        self.map_key = user32.MapVirtualKeyW
        self.map_key.argtypes = (wintypes.UINT, wintypes.UINT)
        self.map_key.restype = wintypes.UINT

    def set_key(self, key, down):
        virtual_key = VK_CODES[key]
        scan_code = self.map_key(virtual_key, 4)  # MAPVK_VK_TO_VSC_EX
        flags = 0x0008  # KEYEVENTF_SCANCODE
        if scan_code >> 8 == 0xE0:
            flags |= 0x0001  # KEYEVENTF_EXTENDEDKEY
        if not down:
            flags |= 0x0002  # KEYEVENTF_KEYUP
        event = Input(1, InputData(keyboard=KeyboardInput(0, scan_code & 0xFF, flags, 0, 0)))
        if not scan_code or self.send(1, ctypes.byref(event), ctypes.sizeof(event)) != 1:
            raise RuntimeError(f"Windows could not send {key}. Use a foreground app running with the same privileges as GESTR.")

    def set_button(self, button, down):
        flag = (2 if down else 4) if button == "left" else (8 if down else 16)
        event = Input(0, InputData(mouse=MouseInput(0, 0, 0, flag, 0, 0)))
        if self.send(1, ctypes.byref(event), ctypes.sizeof(event)) != 1:
            raise RuntimeError("Windows could not change the mouse button state.")

    def click(self, button):
        flags = (2, 4) if button == "left" else (8, 16)
        events = (Input * 2)(*(Input(0, InputData(mouse=MouseInput(0, 0, 0, flag, 0, 0))) for flag in flags))
        sent = self.send(2, events, ctypes.sizeof(Input))
        if sent == 1:
            sent += self.send(1, ctypes.byref(events[1]), ctypes.sizeof(Input))
        if sent != 2:
            raise RuntimeError("Windows could not complete the mouse click.")

    def move_pointer(self, x, y):
        flags = 0x8000 | 0x0001  # MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_MOVE
        event = Input(0, InputData(mouse=MouseInput(x, y, 0, flags, 0, 0)))
        if self.send(1, ctypes.byref(event), ctypes.sizeof(event)) != 1:
            raise RuntimeError("Windows could not move the cursor.")

    def scroll(self, steps):
        wheel_delta = (steps * 120) & 0xFFFFFFFF
        event = Input(0, InputData(mouse=MouseInput(0, 0, wheel_delta, 0x0800, 0, 0)))
        if self.send(1, ctypes.byref(event), ctypes.sizeof(event)) != 1:
            raise RuntimeError("Windows could not send the mouse wheel input.")


def create_keyboard():
    if sys.platform == "win32":
        return WindowsKeyboard()
    if sys.platform == "darwin":
        from platform_keyboard import MacKeyboard

        return MacKeyboard()
    if sys.platform.startswith("linux"):
        from platform_keyboard import X11Keyboard

        return X11Keyboard()
    raise RuntimeError("Keyboard output is unavailable on this platform.")


def read_commands(commands):
    try:
        pending = b""
        while chunk := os.read(sys.stdin.fileno(), 4096):
            lines = (pending + chunk).split(b"\n")
            pending = lines.pop()
            for line in lines:
                commands.put((time.monotonic(), json.loads(line)))
    finally:
        commands.put((time.monotonic(), None))


def set_output(keyboard, key, down):
    # Mouse holds share the key watchdog, shutdown and crash recovery path.
    if key in ("MouseLeft", "MouseRight"):
        keyboard.set_button("left" if key == "MouseLeft" else "right", down)
    else:
        keyboard.set_key(key, down)


def run(emit, keyboard=None):
    keyboard = keyboard if keyboard is not None else create_keyboard()
    commands = queue.Queue()
    threading.Thread(target=read_commands, args=(commands,), daemon=True).start()
    held = None
    deadline = None
    try:
        emit("ready")
        while True:
            try:
                wait = None if deadline is None else max(0, deadline - time.monotonic())
                received, command = commands.get(timeout=wait)
            except queue.Empty:
                emit("expired")
                return
            if command is None:
                return
            if deadline is not None and time.monotonic() >= deadline:
                emit("expired")
                return

            if "scroll" in command:
                steps = command["scroll"]
                if type(steps) is int and 0 < abs(steps) <= 3 and time.monotonic() - received < 0.15:
                    keyboard.scroll(steps)
                continue

            if "click" in command:
                if command["click"] in ("left", "right") and time.monotonic() - received < 0.15:
                    keyboard.click(command["click"])
                continue

            if "cursor" in command:
                position = command["cursor"]
                if (isinstance(position, list) and len(position) == 2
                        and all(type(value) is int and 0 <= value <= 65535 for value in position)
                        and time.monotonic() - received < 0.15):
                    keyboard.move_pointer(*position)
                continue

            key = command["key"]
            if key is not None and time.monotonic() - received >= LEASE_SECONDS:
                emit("expired")
                return
            if key != held:
                if held is not None:
                    set_output(keyboard, held, False)
                    held = None
                if key is not None:
                    set_output(keyboard, key, True)
                    held = key
                emit("held", key=held, sequence=command["sequence"])
            deadline = received + LEASE_SECONDS if held is not None else None
    finally:
        if held is not None:
            # A transient foreground change can block keyboard output. Retry the release before exit.
            for attempt in range(6):
                try:
                    set_output(keyboard, held, False)
                    emit("held", key=None)
                    break
                except RuntimeError:
                    if attempt == 5:
                        raise
                    time.sleep(0.05)
        emit("released")
