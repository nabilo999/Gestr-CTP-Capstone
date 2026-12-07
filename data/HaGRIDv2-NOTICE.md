# HaGRIDv2 training data

The GESTR classifier uses a subset of HaGRIDv2 MediaPipe hand landmarks.

- **Source** [HaGRIDv2](https://github.com/hukenovs/hagrid) by Anton Nuzhdin, Alexander Nagaev, Alexander Sautin, Alexander Kapitanov, and Karina Kvanchiani. See their [paper](https://arxiv.org/abs/2412.01508).
- **License and disclaimer** The source and GESTR's adapted HaGRIDv2 examples are provided under the [HaGRID public license with attribution and conditions reserved](https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf). The terms include warranty and liability disclaimers.
- **Changes** GESTR extracted image-space x/y hand landmarks, selected poses matching its gestures, mapped the labels, and rotated and mirrored examples. These rows were combined with the team's own landmarks. The combined CSV identifies the origin of each row. GESTR's model was trained on that combined set.
