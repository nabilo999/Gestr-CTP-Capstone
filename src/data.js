import catalog from '../electron/gestures.json';

export const { gestures, keys: keyboardOptions, controlModes, keyBehaviors, joystickKeys } = catalog;
export const gestureLabels = Object.fromEntries(gestures.map(({ id, label }) => [id, label]));
export const joystickDirections = { point_up: 'up', point_down: 'down', point_left: 'left', point_right: 'right' };
export const initialMappings = Object.fromEntries(gestures.map(({ id, defaultKey }) => [id, defaultKey]));
export const initialBehaviors = Object.fromEntries(gestures.map(({ id }) => [id, 'hold']));
