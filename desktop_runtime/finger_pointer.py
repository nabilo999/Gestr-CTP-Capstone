from math import sqrt

LEFT, TOP, RIGHT, BOTTOM = 0.12, 0.13, 0.88, 0.87
CURSOR_MAX = 65535


class FingerPointer:
    def __init__(self):
        self.position = None

    def update(self, hand, aspect):
        if hand is None or not self.index_extended(hand, aspect):
            self.position = None
            return None

        tip = hand[8]
        target = ((tip.x - LEFT) / (RIGHT - LEFT), (tip.y - TOP) / (BOTTOM - TOP))
        previous = target if self.position is None else self.position
        self.position = tuple(
            max(0.0, min(1.0, value if value <= 0 or value >= 1 else last + 0.45 * (value - last)))
            for last, value in zip(previous, target)
        )
        return tuple(round(value * CURSOR_MAX) for value in self.position)

    @staticmethod
    def index_extended(hand, aspect):
        wrist = hand[0]

        def distance(a, b):
            return sqrt(((a.x - b.x) * aspect) ** 2 + (a.y - b.y) ** 2 + ((a.z - b.z) * aspect) ** 2)

        index_base, index_tip = hand[5], hand[8]
        if distance(index_tip, wrist) < 1.32 * distance(index_base, wrist):
            return False
        folded = sum(
            distance(hand[tip], wrist) <= 1.35 * distance(hand[base], wrist)
            for base, tip in ((9, 12), (13, 16), (17, 20))
        )
        return folded >= 2
