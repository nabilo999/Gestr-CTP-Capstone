"""Exercise the real input loop without sending OS events."""
import time
import unittest
from unittest.mock import Mock, call, patch

from desktop_runtime import keyboard_output as output


class MouseHoldTests(unittest.TestCase):
    def simulate(self, commands):
        def feed(queue):
            for command in commands:
                queue.put((time.monotonic(), command))

        device, emit = Mock(), Mock()
        with patch.object(output, "read_commands", feed):
            output.run(emit, device)
        return device.method_calls, emit

    def test_drag_and_release(self):
        hold = {"key": "MouseLeft", "sequence": 1}
        actions, _ = self.simulate([hold, hold, {"cursor": [300, 450]},
                                    {"key": None, "sequence": 2}, None])
        self.assertEqual(actions, [call.set_button("left", True), call.move_pointer(300, 450),
                                   call.set_button("left", False)])

    def test_timeout_and_shutdown_release(self):
        hold = {"key": "MouseRight", "sequence": 1}
        for commands in ([hold], [hold, None]):
            actions, emit = self.simulate(commands)
            self.assertEqual(actions, [call.set_button("right", True), call.set_button("right", False)])
            if len(commands) == 1:
                emit.assert_any_call("expired")
            emit.assert_called_with("released")
