NEUTRAL_ENTER = 0.055
NEUTRAL_RETURN = 0.038


def palm_center(hand):
    palm = [hand[index] for index in (0, 5, 9, 13, 17)]
    return sum(point.x for point in palm) / 5, sum(point.y for point in palm) / 5


class FistJoystick:
    def __init__(self):
        self.reset()

    def reset(self):
        self.active = False
        self.fist_frames = 0
        self.missed_frames = 0
        self.direction = None

    def update(self, label, hand):
        if hand is None:
            self.reset()
            return None

        if label != 'fist':
            self.fist_frames = 0
            self.missed_frames += 1
            if self.missed_frames >= 2:
                self.reset()
            return (self.direction or 'fist') if self.active else None

        self.missed_frames = 0
        if not self.active:
            self.fist_frames += 1
            if self.fist_frames < 2:
                return 'fist'
            self.active = True

        x, y = palm_center(hand)
        dx, dy = x - 0.5, y - 0.5
        threshold = NEUTRAL_RETURN if self.direction else NEUTRAL_ENTER
        if max(abs(dx), abs(dy)) < threshold:
            self.direction = None
        elif abs(dx) > abs(dy):
            self.direction = 'point_right' if dx > 0 else 'point_left'
        else:
            self.direction = 'point_down' if dy > 0 else 'point_up'
        return self.direction or 'fist'
