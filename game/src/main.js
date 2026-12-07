// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens:
// title, play, paused and game over. A shot is charged while Z is held and
// released when it is let go; a pass and a tackle are one-shot presses.
//
// ?seed=N fixes the match. ?shot=start|play|shot|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_OVER, EVENT_THUNDER } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_TACKLE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    const value = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '', 10);
    return Number.isInteger(value) ? value : null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function bestText(best) {
  if (best === null) return null;
  return best > 0 ? `+${best} goal difference` : best === 0 ? 'level best' : `${best} goal difference`;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, bestText(scene.best));
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    sound.unlock();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Kick off. Teal attacks right. Pass along the lit lanes.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const diff = world.state.score[0] - world.state.score[1];
    if (best === null || diff > best) {
      best = diff;
      saveBest(best);
    }
    const s = world.state.score;
    announce(`Full time. Teal ${s[0]}, Red ${s[1]}. Best goal difference ${best > 0 ? `+${best}` : best}.`);
  }

  function handleActions(actions) {
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, null, true);
      return;
    }
    const steer = input.steer();
    const pointer = input.pointer();
    let move = steer;
    if (move.x === 0 && move.y === 0 && pointer !== null) {
      // Steering by pointer: toward the pointer, in playfield coordinates.
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / 1280, rect.height / 720);
      const ox = (rect.width - 1280 * scale) / 2;
      const oy = (rect.height - 720 * scale) / 2;
      const px = (pointer.x - rect.left - ox) / scale;
      const py = (pointer.y - rect.top - oy) / scale;
      const controlled = world.state.players[world.state.controlled];
      const dx = px - controlled.x;
      const dy = py - controlled.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 24) move = { x: dx / len, y: dy / len };
    }
    const ctrl = {
      move,
      sprint: input.sprinting(),
      pass: Boolean(actions & ACTION_PASS),
      shootHeld: input.shooting(),
      tackle: Boolean(actions & ACTION_TACKLE),
    };
    const events = world.step(STEP, ctrl, false);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_GOAL) {
      sound.goal();
      const s = world.state.score;
      announce(`Goal! Teal ${s[0]}, Red ${s[1]}.`);
    } else if (events & EVENT_THUNDER) {
      sound.thunder();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // One-shot presses are taken once a frame and given to the first step
    // only, so a press is never lost and never counted twice.
    const actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let first = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(first ? actions : 0);
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, bestText(best));
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Lane Light Soccer. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
