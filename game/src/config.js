// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 640 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Gravity presets, px/s^2 (down is positive). */
export const GRAVITIES = [
  { id: 'earth', label: 'Earth', value: 980 },
  { id: 'moon', label: 'Moon', value: 170 },
  { id: 'zero', label: 'Zero-G', value: 0 },
  { id: 'flip', label: 'Reverse', value: -620 },
];

/** Spawn sizes and materials for every buildable part. */
export const PARTS = {
  crate:   { label: 'Crate',   shape: 'box',    w: 44, h: 44,  density: 1.0, friction: 0.62, restitution: 0.08 },
  plank:   { label: 'Plank',   shape: 'box',    w: 150, h: 16, density: 0.7, friction: 0.55, restitution: 0.05 },
  ball:    { label: 'Ball',    shape: 'circle', r: 20,         density: 1.4, friction: 0.35, restitution: 0.55 },
  wheel:   { label: 'Wheel',   shape: 'circle', r: 24,         density: 0.9, friction: 0.85, restitution: 0.12 },
  rocket:  { label: 'Rocket',  shape: 'box',    w: 26, h: 58,  density: 0.8, friction: 0.4,  restitution: 0.15 },
  bomb:    { label: 'Bomb',    shape: 'circle', r: 18,         density: 1.6, friction: 0.4,  restitution: 0.3 },
  balloon: { label: 'Balloon', shape: 'circle', r: 22,         density: 0.25, friction: 0.2, restitution: 0.35 },
  wall:    { label: 'Wall',    shape: 'box',    w: 140, h: 18, density: 0,   friction: 0.8,  restitution: 0.05 },
};

/** Tool order in the toolbar; keys 1-9,0 pick them. */
export const TOOLS = [
  'grab', 'crate', 'plank', 'ball', 'wheel', 'rocket',
  'bomb', 'balloon', 'rope', 'spring', 'pin', 'wall', 'erase',
];

export const TOOL_LABELS = {
  grab: 'Grab', crate: 'Crate', plank: 'Plank', ball: 'Ball', wheel: 'Wheel',
  rocket: 'Rocket', bomb: 'Bomb', balloon: 'Balloon', rope: 'Rope',
  spring: 'Spring', pin: 'Pin', wall: 'Wall', erase: 'Erase',
};

/** Scene presets; the first three double as scored challenges. */
export const SCENES = [
  { id: 'tower', label: 'Tower Topple' },
  { id: 'bridge', label: 'Bridge Run' },
  { id: 'rocket', label: 'Rocket Lift' },
  { id: 'domino', label: 'Domino Run' },
  { id: 'free', label: 'Free Yard' },
];

/** How many bodies may exist at once; spawns past the cap are refused with a shake of the toolbar. */
export const MAX_BODIES = 220;

export const PALETTE = {
  skyTop: '#6db9e8', skyBottom: '#cfeefb', sun: '#ffd94d',
  hillFar: '#9fd3a8', hillNear: '#6fb877', ground: '#8a6b48', grass: '#57a75a',
  crate: '#d99a4e', crateEdge: '#a96f2e', plank: '#c98d54', plankEdge: '#96683a',
  ball: '#e5534b', wheel: '#37455e', rocket: '#eef2f7', rocketFin: '#e5534b',
  bomb: '#2b3446', balloon: '#ff7a45', crown: '#f2b63c', crownEdge: '#b97f14',
  wall: '#8d9db4', rope: '#7a5b2e', spring: '#2f9e8f', pin: '#ff7a45',
  text: '#17233b', muted: '#5b6b84',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'toppleyard.best';
