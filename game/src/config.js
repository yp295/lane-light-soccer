// Every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule
// below depends on the screen size. The pitch is a night match: dark green
// with mow stripes, white markings, and a crowd stand above and below it.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** A match lasts two minutes of play. */
export const MATCH_SECONDS = 120;

/** The pitch rectangle and the goal mouths on its left and right ends. */
export const PITCH = {
  x0: 40,
  y0: 76,
  x1: 1240,
  y1: 644,
  goalTop: 290,
  goalBottom: 430,
  /** How high the ball may be and still count as a goal (the crossbar). */
  crossbar: 42,
};
export const GOAL_DEPTH = 26;

/** The two teams: 0 is the player's team (teal, attacks right), 1 is the
 *  opponent (red, attacks left). Five players a side: one keeper, four out. */
export const TEAMS = [
  { name: 'TEAL', kit: '#14b8a6', dark: '#0f766e', trim: '#ccfbf1', attacks: 1 },
  { name: 'RED', kit: '#ef4444', dark: '#991b1b', trim: '#fee2e2', attacks: -1 },
];

export const PLAYER = {
  radius: 15,
  /** Base running speed, pixels per second. */
  speed: 205,
  /** Sprint speed while Shift is held and stamina remains. */
  sprintSpeed: 305,
  /** The opponent runs a touch slower, so a well-timed sprint beats them. */
  foeSpeed: 192,
  foeSprintSpeed: 285,
  /** Keeper speed along the goal line. */
  keeperSpeed: 150,
};

export const STAMINA = {
  max: 100,
  /** Drained per second of sprinting. */
  drain: 30,
  /** Regained per second while not sprinting. */
  regen: 18,
  /** Below this, the player slows and passes weakly. */
  low: 25,
  lowSpeed: 0.72,
  lowPass: 0.85,
};

export const BALL = {
  radius: 7,
  /** Ground friction: velocity keeps this fraction each second. */
  friction: 0.42,
  /** A pass travels this fast; a lit lane adds a little. */
  passSpeed: 540,
  litBonus: 60,
  /** A shot's speed: base plus charge (0..1) times this. */
  shotBase: 700,
  shotCharge: 320,
  /** A thunder shot's speed, once the combo reaches the threshold. */
  thunderSpeed: 980,
  /** How high a shot rises at its peak. */
  shotRise: 46,
  /** How close a player must be to trap a loose ball. */
  trapRadius: 26,
};

export const PASS = {
  /** A lane counts as lit when no opponent stands this close to it. */
  litClear: 40,
  /** How far ahead of the receiver the pass is led. */
  lead: 0.22,
};

/** Consecutive completed passes by your team that unlock a thunder shot. */
export const COMBO_THUNDER = 5;

export const TACKLE = {
  /** How close the carrier must be to attempt one. */
  range: 32,
  /** The lunge's reach. */
  reach: 34,
  /** Seconds before another tackle is allowed. */
  cooldown: 1.2,
  /** Seconds the lunging player is slowed after a miss. */
  whiffSlow: 0.45,
};

export const AI = {
  /** A defender presses when this close to the carrier. */
  pressRange: 190,
  /** The carrier passes when a defender gets this close. */
  passUnderPressure: 78,
  /** The carrier shoots when this close to the goal it attacks. */
  shootRange: 330,
  /** How often the AI rethinks its pass target (seconds). */
  thinkEvery: 0.35,
};

export const GOAL = {
  /** How long the goal celebration holds play. */
  celebrate: 1.7,
  /** How long the crowd keeps cheering after a goal. */
  cheer: 3.0,
};

export const PALETTE = {
  backdrop: '#0b1220',
  standTop: '#131a2a',
  standBottom: '#131a2a',
  pitchA: '#2e7d32',
  pitchB: '#2a7230',
  line: '#e8f5e9',
  goalFrame: '#f8fafc',
  net: '#cbd5e1',
  teal: '#14b8a6',
  tealDark: '#0f766e',
  red: '#ef4444',
  redDark: '#991b1b',
  ball: '#f8fafc',
  ballShadow: 'rgba(0,0,0,0.35)',
  thunder: '#fbbf24',
  thunderTrail: '#f59e0b',
  lane: 'rgba(45,212,191,0.55)',
  laneHot: 'rgba(251,191,36,0.75)',
  panel: '#101827',
  panelEdge: '#1e293b',
  text: '#f1f5f9',
  muted: '#94a3b8',
  gold: '#fbbf24',
  crowdA: '#f8fafc',
  crowdB: '#fbbf24',
  crowdC: '#38bdf8',
  crowdD: '#f472b6',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'lane-light.best';
