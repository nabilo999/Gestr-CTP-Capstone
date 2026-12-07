from math import hypot

FEATURE_COUNT = 43


def normalized_features(points):
    wrist_x, wrist_y = points[0]
    middle_x, middle_y = points[9]
    palm_scale = max(hypot(middle_x - wrist_x, middle_y - wrist_y), 1e-6)
    relative = [
        value
        for x, y in points
        for value in ((x - wrist_x) / palm_scale, (y - wrist_y) / palm_scale)
    ]
    thumb_x, thumb_y = points[4]
    tip_x, tip_y = points[8]
    relative.append(hypot(tip_x - thumb_x, tip_y - thumb_y) / palm_scale)
    return relative
