// The screenshot scenes behind ?shot=start|play|shot|end. Each one plays
// the real rules forward from a fresh world, so the frame is what a short
// game really looks like and the same seed always gives the same frame.
// The play scene waits for a real pass in flight; the shot scene sets up a
// thunder shot and catches the ball mid-flight; the end scene plays the
// last seconds out to full time.

import { MATCH_SECONDS, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const SHOT_CHARGE_SECONDS = 0.95;
const SHOT_FLIGHT_SECONDS = 0.2;
const END_CLOCK = 3;

/** No human control: every player is AI, so the game plays itself. */
const NO_CTRL = null;

function stepAttract(world, seconds) {
  // A harmless kickabout: no score, no clock, no full time.
  for (let i = 0; i < seconds / STEP; i += 1) {
    world.step(STEP, NO_CTRL, true);
  }
}

function stepControl(world, seconds, ctrl) {
  for (let i = 0; i < seconds / STEP; i += 1) {
    world.step(STEP, ctrl, false);
  }
}

const IDLE_CTRL = {
  move: { x: 0, y: 0 },
  sprint: false,
  pass: false,
  shootHeld: false,
  tackle: false,
};

/**
 * Set `world` to the named scene (start, play, shot or end; any other name
 * is start) and return the screen to draw over it and the best result to
 * show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    // A lit lane, staged for real: the striker has the ball with a
    // teammate open ahead and the red outfield pulled away, so the lane
    // is clear; the pass is made with a real input, and the frame is
    // caught while the golden lane glows and the ball is travelling.
    const s = world.state;
    const striker = s.players[4];
    const mate = s.players[3];
    striker.x = 650;
    striker.y = 360;
    striker.vx = 0;
    striker.vy = 0;
    mate.x = 1000;
    mate.y = 280;
    mate.vx = 0;
    mate.vy = 0;
    for (const p of s.players) {
      if (p.team === 1 && !p.gk) {
        p.x = Math.min(p.x, 450);
        p.vx = 0;
        p.vy = 0;
        p.tackleCd = 2;
      }
    }
    s.ball.owner = striker;
    s.ball.lastTouch = 0;
    s.ball.x = striker.x;
    s.ball.y = striker.y;
    s.controlled = 4;
    const dx = mate.x - striker.x;
    const dy = mate.y - striker.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const passCtrl = {
      move: { x: dx / len, y: dy / len },
      sprint: false,
      pass: true,
      shootHeld: false,
      tackle: false,
    };
    world.step(STEP, passCtrl, false);
    for (let i = 0; i < 30; i += 1) {
      world.step(STEP, IDLE_CTRL, false);
      const t = world.state;
      if (t.lane !== null && t.lane.lit && t.ball.owner === null && t.ball.lastTouch === 0) {
        t.message = '';
        t.messageT = 0;
        return { screen: SCREEN_PLAY, best: null };
      }
    }
    return { screen: SCREEN_PLAY, best: null };
  }
  if (name === 'shot') {
    // A thunder shot, staged for real: the combo is full, the striker has
    // the ball in range, the shot is charged and released, and the frame is
    // caught while the golden ball is still flying at the goal. The red
    // outfield is pulled back first, so no defender can tackle the
    // striker mid-charge and spoil the shot.
    const s = world.state;
    const striker = s.players[4];
    striker.x = 950;
    striker.y = 360;
    striker.vx = 0;
    striker.vy = 0;
    for (const p of s.players) {
      if (p.team === 1 && !p.gk) {
        p.x = Math.min(p.x, 620);
        p.y = p.y;
        p.vx = 0;
        p.vy = 0;
        p.tackleCd = 2;
      }
    }
    s.ball.owner = striker;
    s.ball.lastTouch = 0;
    s.ball.x = striker.x;
    s.ball.y = striker.y;
    s.combo = 5;
    stepControl(world, SHOT_CHARGE_SECONDS, { ...IDLE_CTRL, shootHeld: true });
    stepControl(world, STEP, IDLE_CTRL);
    stepControl(world, SHOT_FLIGHT_SECONDS, IDLE_CTRL);
    return { screen: SCREEN_PLAY, best: null };
  }
  if (name === 'end') {
    // The last seconds of a 3-2 match, played out to the whistle.
    const s = world.state;
    s.score = [3, 2];
    s.clock = END_CLOCK;
    for (let i = 0; i < 30 / STEP; i += 1) {
      world.step(STEP, NO_CTRL, false);
      if (s.phase === 'over') break;
    }
    return { screen: SCREEN_OVER, best: 2 };
  }
  stepAttract(world, START_SECONDS);
  // The title screen is a fresh match: full clock, no combo, no leftover
  // lane or banner from the kickabout.
  world.state.clock = MATCH_SECONDS;
  world.state.combo = 0;
  world.state.lane = null;
  world.state.message = '';
  world.state.messageT = 0;
  return { screen: SCREEN_TITLE, best: null };
}
