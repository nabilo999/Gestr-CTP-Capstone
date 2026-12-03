import catalog from '../electron/gestures.json';

export const { gestures, keys: keyboardOptions } = catalog;
export const gestureLabels = Object.fromEntries(gestures.map(({ id, label }) => [id, label]));
export const initialMappings = Object.fromEntries(gestures.map(({ id, defaultKey }) => [id, defaultKey]));
