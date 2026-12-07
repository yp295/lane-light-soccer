// The game's rules and state, with no drawing and no browser in it: two
// teams of five, a ball with height, passing along lit lanes, charged
// shots, thunder shots, stamina, tackling, pressing AI, keepers, a clock
// and a match that ends. step() advances one fixed step and returns what
// happened as bit flags, so the caller can react without the world knowing
// about screens or sound. Nothing here allocates after createWorld returns.

import {
  AI, BALL, COMBO_THUNDER, GOAL, MATCH_SECONDS, PASS, PITCH, PLAYER,
  STAMINA, STEP, TACKLE, TEAMS,
} from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_PASS = 4;
export const EVENT_THUNDER = 8;
export const EVENT_OVER = 16;
export const EVENT_KICKOFF = 32;
export const EVENT_OUT = 64;

const GRAVITY = 420;
const BALL_STOP = 12;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Distance from point p to the segment a-b. */
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return dist(px, py, cx, cy);
}

function makePlayer(team, gk, num, x, y) {
  return {
    team, gk, num, x, y, vx: 0, vy: 0,
    stamina: STAMINA.max, tackleCd: 0, lungeT: 0, lungeX: 0, lungeY: 0,
    homeX: x, homeY: y, slowT: 0, thinkT: 0, target: null,
  };
}

export function createWorld(random) {
  const players = [];
  for (let t = 0; t < 2; t += 1) {
    for (let i = 0; i < 5; i += 1) players.push(makePlayer(t, i === 0, i + 1, 0, 0));
  }
  const ball = {
    x: 640, y: 360, z: 0, vx: 0, vy: 0, vz: 0,
    owner: null, lastTouch: 0, thunder: false, trail: [],
    // The player who last kicked it, and a short grace in which they
    // cannot trap it straight back — a pass must leave the passer's feet.
    kicker: null, noTrapT: 0,
  };
  const state = {
    players, ball,
    clock: MATCH_SECONDS,
    score: [0, 0],
    combo: 0,
    phase: 'play',
    goalTimer: 0,
    goalTeam: -1,
    cheer: 0,
    charge: 0,
    controlled: 3,
    switchT: 0,
    lane: null,
    message: '',
    messageT: 0,
  };

  /** Kickoff spots: the team given the ball starts from the centre. */
  function formation(kickTeam) {
    const teal = [
      [95, 360], [320, 220], [320, 500], [540, 300], [540, 420],
    ];
    const red = [
      [1185, 360], [960, 220], [960, 500], [740, 300], [740, 420],
    ];
    for (let i = 0; i < 5; i += 1) {
      const t = players[i];
      t.x = teal[i][0];
      t.y = teal[i][1];
      t.homeX = teal[i][0];
      t.homeY = teal[i][1];
      t.vx = 0;
      t.vy = 0;
      t.stamina = STAMINA.max;
      t.tackleCd = 0;
      t.lungeT = 0;
      t.slowT = 0;
      const r = players[5 + i];
      r.x = red[i][0];
      r.y = red[i][1];
      r.homeX = red[i][0];
      r.homeY = red[i][1];
      r.vx = 0;
      r.vy = 0;
      r.stamina = STAMINA.max;
      r.tackleCd = 0;
      r.lungeT = 0;
      r.slowT = 0;
    }
    ball.x = 640;
    ball.y = 360;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.thunder = false;
    ball.trail.length = 0;
    const kicker = players[kickTeam === 0 ? 4 : 9];
    ball.owner = kicker;
    ball.lastTouch = kickTeam;
    state.controlled = kickTeam === 0 ? 4 : 3;
  }

  function reset() {
    state.clock = MATCH_SECONDS;
    state.score = [0, 0];
    state.combo = 0;
    state.phase = 'play';
    state.goalTimer = 0;
    state.goalTeam = -1;
    state.cheer = 0;
    state.charge = 0;
    state.lane = null;
    state.message = '';
    state.messageT = 0;
    formation(0);
  }

  function teamOf(player) {
    return player.team;
  }

  function goalX(team) {
    return TEAMS[team].attacks === 1 ? PITCH.x1 : PITCH.x0;
  }

  function ownGoalX(team) {
    return TEAMS[team].attacks === 1 ? PITCH.x0 : PITCH.x1;
  }

  function nearestTeammate(player, dirX, dirY) {
    let best = null;
    let bestScore = -Infinity;
    for (const other of players) {
      if (other.team !== player.team || other === player || other.gk) continue;
      const dx = other.x - player.x;
      const dy = other.y - player.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 30) continue;
      const dot = (dx * dirX + dy * dirY) / (d || 1);
      const score = dot * 2 - d / 600;
      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
    if (best !== null) return best;
    // No one in that direction: the most open teammate anywhere.
    for (const other of players) {
      if (other.team !== player.team || other === player || other.gk) continue;
      const d = dist(player.x, player.y, other.x, other.y);
      if (d < 30) continue;
      const score = -d / 600;
      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
    return best;
  }

  /** True when no opponent stands close to the lane from `from` to `to`. */
  function laneLit(from, to, team) {
    for (const other of players) {
      if (other.team === team) continue;
      if (segDist(other.x, other.y, from.x, from.y, to.x, to.y) < PASS.litClear) return false;
    }
    return true;
  }

  function kickBall(from, toX, toY, speed, rise, thunder) {
    ball.owner = null;
    ball.lastTouch = from.team;
    ball.kicker = from;
    ball.noTrapT = 0.25;
    const dx = toX - from.x;
    const dy = toY - from.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    ball.vx = (dx / d) * speed;
    ball.vy = (dy / d) * speed;
    ball.vz = rise;
    ball.thunder = thunder;
    ball.x = from.x;
    ball.y = from.y;
    ball.z = 0;
  }

  function doPass(player, dirX, dirY) {
    const target = nearestTeammate(player, dirX, dirY);
    if (target === null) return 0;
    const lit = laneLit(player, target, player.team);
    const tired = player.stamina < STAMINA.low ? STAMINA.lowPass : 1;
    const speed = (BALL.passSpeed + (lit ? BALL.litBonus : 0)) * tired;
    const tx = target.x + target.vx * PASS.lead;
    const ty = target.y + target.vy * PASS.lead;
    kickBall(player, tx, ty, speed, 0, false);
    state.lane = {
      x0: player.x, y0: player.y, x1: tx, y1: ty, lit, t: 0.55,
    };
    return EVENT_PASS;
  }

  function doShoot(player, charge) {
    const team = player.team;
    const gx = goalX(team);
    const aimY = clamp(
      360 + (player.y - 360) * 0.35 + (random() - 0.5) * 110,
      PITCH.goalTop + 12, PITCH.goalBottom - 12,
    );
    const thunder = state.combo >= COMBO_THUNDER && team === 0;
    const speed = thunder
      ? BALL.thunderSpeed
      : BALL.shotBase + charge * BALL.shotCharge;
    const rise = Math.sqrt(2 * GRAVITY * BALL.shotRise) * (0.6 + charge * 0.4);
    kickBall(player, gx, aimY, speed, rise, thunder);
    state.charge = 0;
    if (team === 0) state.combo = 0;
    if (thunder) {
      state.message = 'THUNDER SHOT!';
      state.messageT = 1.2;
    }
    return thunder ? EVENT_THUNDER : EVENT_PASS;
  }

  function doTackle(player) {
    if (player.tackleCd > 0 || ball.owner === null) return;
    const carrier = ball.owner;
    if (carrier.team === player.team) return;
    if (dist(player.x, player.y, carrier.x, carrier.y) > TACKLE.range) return;
    player.tackleCd = TACKLE.cooldown;
    player.lungeT = 0.18;
    player.lungeX = carrier.x - player.x;
    player.lungeY = carrier.y - player.y;
    const len = Math.sqrt(player.lungeX * player.lungeX + player.lungeY * player.lungeY) || 1;
    player.lungeX /= len;
    player.lungeY /= len;
  }

  function goalScored(team) {
    state.score[team] += 1;
    state.phase = 'goal';
    state.goalTimer = GOAL.celebrate;
    state.goalTeam = team;
    state.cheer = GOAL.cheer;
    state.combo = 0;
    state.message = team === 0 ? 'GOAL! TEAL SCORES!' : 'GOAL! RED SCORES!';
    state.messageT = GOAL.celebrate;
    ball.owner = null;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    return EVENT_GOAL;
  }

  function restartAfterGoal() {
    formation(state.goalTeam === 0 ? 1 : 0);
    state.phase = 'play';
    state.goalTeam = -1;
    return EVENT_KICKOFF;
  }

  function throwIn(atX, atY, team) {
    ball.x = clamp(atX, PITCH.x0 + 10, PITCH.x1 - 10);
    ball.y = clamp(atY, PITCH.y0 + 10, PITCH.y1 - 10);
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.thunder = false;
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (p.team !== team || p.gk) continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best !== null) {
      best.x = clamp(ball.x, PITCH.x0 + 30, PITCH.x1 - 30);
      best.y = clamp(ball.y, PITCH.y0 + 30, PITCH.y1 - 30);
      ball.owner = best;
      ball.lastTouch = team;
    }
    state.message = 'Throw-in';
    state.messageT = 1.0;
    return EVENT_OUT;
  }

  function goalKick(team) {
    const gk = players[team === 0 ? 0 : 5];
    ball.x = gk.x + (team === 0 ? 60 : -60);
    ball.y = gk.y;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.thunder = false;
    ball.owner = gk;
    ball.lastTouch = team;
    state.message = 'Goal kick';
    state.messageT = 1.0;
    return EVENT_OUT;
  }

  /** Move a player toward a point at a speed, returns true when it arrives. */
  function moveToward(p, tx, ty, speed, dt) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 4) {
      p.vx = 0;
      p.vy = 0;
      return true;
    }
    const s = Math.min(speed, d / dt);
    p.vx = (dx / d) * s;
    p.vy = (dy / d) * s;
    return false;
  }

  function clampToPitch(p, margin) {
    p.x = clamp(p.x, PITCH.x0 + margin, PITCH.x1 - margin);
    p.y = clamp(p.y, PITCH.y0 + margin, PITCH.y1 - margin);
  }

  function stepPlayer(p, dt, ctrl) {
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.slowT > 0) p.slowT -= dt;
    if (p.lungeT > 0) {
      p.lungeT -= dt;
      p.x += p.lungeX * 520 * dt;
      p.y += p.lungeY * 520 * dt;
      clampToPitch(p, PLAYER.radius);
      return;
    }
    const sprinting = ctrl !== null && ctrl.sprint && p.stamina > 0;
    if (sprinting) p.stamina = Math.max(0, p.stamina - STAMINA.drain * dt);
    else p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.regen * dt);
    let speed = ctrl !== null && sprinting ? PLAYER.sprintSpeed : PLAYER.speed;
    if (p.stamina < STAMINA.low) speed *= STAMINA.lowSpeed;
    if (p.slowT > 0) speed *= 0.55;
    const mx = ctrl !== null ? ctrl.move.x : 0;
    const my = ctrl !== null ? ctrl.move.y : 0;
    const len = Math.sqrt(mx * mx + my * my);
    if (len > 0) {
      p.vx = (mx / len) * speed;
      p.vy = (my / len) * speed;
    } else {
      p.vx = 0;
      p.vy = 0;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    clampToPitch(p, PLAYER.radius);
  }

  function keeperStep(p, dt) {
    const gx = p.team === 0 ? PITCH.x0 + 14 : PITCH.x1 - 14;
    let targetY = 360;
    const b = ball;
    // A keeper who catches the ball does not sit on it: hold briefly,
    // then distribute to a teammate upfield, or the game stalls.
    if (b.owner === p) {
      p.thinkT -= dt;
      if (p.thinkT <= 0) {
        p.thinkT = 1.0;
        const target = mostOpenTeammate(p);
        if (target !== null) {
          const dx = target.x - p.x;
          const dy = target.y - p.y;
          const len = Math.sqrt(dx * dx + dy * dy) || 1;
          return doPass(p, dx / len, dy / len);
        }
        // No one open: hoof it toward midfield.
        kickBall(p, 640, 360, 520, 0, false);
        return EVENT_PASS;
      }
      return 0;
    }
    const movingAtGoal = (p.team === 0 && b.vx < -80) || (p.team === 1 && b.vx > 80);
    if (b.owner === null && movingAtGoal) {
      // Dive: track where the ball will cross the line.
      const t = (gx - b.x) / (b.vx || 1);
      if (t > 0 && t < 1.2) targetY = clamp(b.y + b.vy * t, PITCH.goalTop - 30, PITCH.goalBottom + 30);
      else targetY = clamp(b.y, PITCH.goalTop - 20, PITCH.goalBottom + 20);
    } else if (b.owner !== null) {
      targetY = clamp(b.y * 0.7 + 360 * 0.3, PITCH.goalTop - 20, PITCH.goalBottom + 20);
    }
    const dy = targetY - p.y;
    const stepLen = Math.min(Math.abs(dy), PLAYER.keeperSpeed * dt);
    p.y += Math.sign(dy) * stepLen;
    p.x = gx;
    p.vx = 0;
    p.vy = 0;
    return 0;
  }

  function aiCarrier(p, dt) {
    p.thinkT -= dt;
    const gx = goalX(p.team);
    const dGoal = dist(p.x, p.y, gx, 360);
    const pressed = nearestFoe(p, AI.passUnderPressure) !== null;
    if (p.thinkT <= 0) {
      p.thinkT = AI.thinkEvery;
      if (dGoal < AI.shootRange && Math.abs(p.y - 360) < 190 && random() < 0.75) {
        doShoot(p, 0.55 + random() * 0.35);
        return;
      }
      if (pressed && random() < 0.45) {
        const target = mostOpenTeammate(p);
        if (target !== null) {
          const dx = target.x - p.x;
          const dy = target.y - p.y;
          const len = Math.sqrt(dx * dx + dy * dy) || 1;
          doPass(p, dx / len, dy / len);
          return;
        }
      }
    }
    // Dribble toward the goal, weaving away from the nearest foe.
    const foe = nearestFoe(p, 120);
    let dx = gx - p.x;
    let dy = 360 - p.y;
    if (foe !== null) {
      dy += (p.y < foe.y ? -1 : 1) * 120;
    }
    // Dribble toward the goal, weaving away from the nearest foe. With
    // space ahead, burst forward at sprint pace — otherwise the defence
    // always catches a carrier that only ever jogs.
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const hasSpace = nearestFoe(p, 70) === null;
    const runSpeed = hasSpace ? PLAYER.foeSprintSpeed : PLAYER.foeSpeed;
    p.vx = (dx / len) * runSpeed;
    p.vy = (dy / len) * runSpeed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    clampToPitch(p, PLAYER.radius);
  }

  function nearestFoe(p, range) {
    let best = null;
    let bestD = range;
    for (const other of players) {
      if (other.team === p.team) continue;
      const d = dist(p.x, p.y, other.x, other.y);
      if (d < bestD) {
        bestD = d;
        best = other;
      }
    }
    return best;
  }

  function mostOpenTeammate(p) {
    let best = null;
    let bestScore = -Infinity;
    for (const other of players) {
      if (other.team !== p.team || other === p || other.gk) continue;
      let nearest = Infinity;
      for (const foe of players) {
        if (foe.team === p.team) continue;
        nearest = Math.min(nearest, dist(other.x, other.y, foe.x, foe.y));
      }
      const forward = (other.x - p.x) * TEAMS[p.team].attacks;
      const score = nearest + forward * 0.6;
      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
    return best;
  }

  function aiSupport(p, dt) {
    const hasBall = ball.owner !== null && ball.owner.team === p.team;
    const carrier = ball.owner;
    if (hasBall && carrier !== null) {
      // Make a run: push upfield into space, away from the nearest foe.
      const foe = nearestFoe(p, 200);
      let tx = p.homeX + (p.team === 0 ? 130 : -130) + (ball.x - 640) * 0.25;
      let ty = p.homeY + (ball.y - 360) * 0.3;
      if (foe !== null) {
        tx += (p.x < foe.x ? -1 : 1) * 40;
        ty += (p.y < foe.y ? -1 : 1) * 40;
      }
      tx = clamp(tx, PITCH.x0 + 30, PITCH.x1 - 30);
      ty = clamp(ty, PITCH.y0 + 30, PITCH.y1 - 30);
      moveToward(p, tx, ty, PLAYER.foeSpeed * 0.85, dt);
    } else if (carrier === null) {
      // Loose ball: the closest outfielder on each side chases it down,
      // the rest hold shape. Without this nobody ever picks a loose ball
      // up and the game stalls.
      let closest = null;
      let closestD = Infinity;
      for (const mate of players) {
        if (mate.team !== p.team || mate.gk) continue;
        const d = dist(mate.x, mate.y, ball.x, ball.y);
        if (d < closestD) {
          closestD = d;
          closest = mate;
        }
      }
      if (closest === p) {
        moveToward(p, ball.x, ball.y, PLAYER.foeSpeed, dt);
      } else {
        const gx = ownGoalX(p.team);
        const tx = clamp(p.homeX * 0.6 + gx * 0.4 + (ball.x - 640) * 0.15, PITCH.x0 + 30, PITCH.x1 - 30);
        const ty = clamp(p.homeY + (ball.y - 360) * 0.35, PITCH.y0 + 30, PITCH.y1 - 30);
        moveToward(p, tx, ty, PLAYER.foeSpeed * 0.8, dt);
      }
    } else {
      // No ball: fall back goal-side of the ball, hold shape.
      const gx = ownGoalX(p.team);
      const tx = clamp(p.homeX * 0.6 + gx * 0.4 + (ball.x - 640) * 0.15, PITCH.x0 + 30, PITCH.x1 - 30);
      const ty = clamp(p.homeY + (ball.y - 360) * 0.35, PITCH.y0 + 30, PITCH.y1 - 30);
      moveToward(p, tx, ty, PLAYER.foeSpeed * 0.8, dt);
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    clampToPitch(p, PLAYER.radius);
  }

  function aiDefend(p, dt) {
    const carrier = ball.owner;
    if (carrier === null) {
      aiSupport(p, dt);
      return;
    }
    // The closest outfield defender presses the carrier; the next cuts the
    // most dangerous passing lane; the rest hold shape.
    const foes = players.filter((o) => o.team === p.team && !o.gk);
    const sorted = foes.slice().sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y));
    if (sorted[0] === p) {
      moveToward(p, carrier.x, carrier.y, PLAYER.foeSpeed, dt);
    } else if (sorted[1] === p) {
      const target = mostOpenTeammate(carrier);
      if (target !== null) {
        const mx = (carrier.x + target.x) / 2;
        const my = (carrier.y + target.y) / 2;
        moveToward(p, mx, my, PLAYER.foeSpeed * 0.9, dt);
      } else {
        moveToward(p, carrier.x, carrier.y, PLAYER.foeSpeed * 0.85, dt);
      }
    } else {
      aiSupport(p, dt);
      return;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    clampToPitch(p, PLAYER.radius);
  }

  function pickControlled() {
    // The controlled player is the teal outfielder nearest the ball.
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (p.team !== 0 || p.gk) continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best !== null) state.controlled = players.indexOf(best);
  }

  function stepBall(dt) {
    let events = 0;
    if (ball.owner !== null) {
      const o = ball.owner;
      ball.x = o.x;
      ball.y = o.y;
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      return events;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    ball.vz -= GRAVITY * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (ball.vz < -90) ball.vz = -ball.vz * 0.35;
      else ball.vz = 0;
    }
    const decay = Math.exp(-0.9 * dt);
    ball.vx *= decay;
    ball.vy *= decay;
    // Trail for the ball at speed, so it reads while it flies.
    const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (speed > 240) {
      ball.trail.unshift({ x: ball.x, y: ball.y });
      if (ball.trail.length > 9) ball.trail.pop();
    } else if (ball.trail.length > 0) {
      ball.trail.pop();
    }

    // A goal: across the line, between the posts, under the crossbar.
    if (ball.x < PITCH.x0 && ball.y > PITCH.goalTop && ball.y < PITCH.goalBottom && ball.z < PITCH.crossbar) {
      return goalScored(1);
    }
    if (ball.x > PITCH.x1 && ball.y > PITCH.goalTop && ball.y < PITCH.goalBottom && ball.z < PITCH.crossbar) {
      return goalScored(0);
    }
    // Out behind a goal: a goal kick for the defending side.
    if (ball.x < PITCH.x0 - 4 || ball.x > PITCH.x1 + 4) {
      const defending = ball.x < PITCH.x0 ? 0 : 1;
      return goalKick(defending);
    }
    // Out over a touchline: a throw-in for the side that did not touch it.
    if (ball.y < PITCH.y0 || ball.y > PITCH.y1) {
      const other = ball.lastTouch === 0 ? 1 : 0;
      return throwIn(ball.x, ball.y, other);
    }
    // A keeper's save: the ball is at the line, moving TOWARD the goal,
    // and the keeper is on it. The velocity check matters: without it a
    // keeper's own distribution — kicked from the line, away from goal —
    // is "saved" by the keeper the instant it leaves their feet.
    for (let t = 0; t < 2; t += 1) {
      const gk = players[t === 0 ? 0 : 5];
      const lineX = t === 0 ? PITCH.x0 : PITCH.x1;
      const incoming = t === 0 ? ball.vx < -50 : ball.vx > 50;
      if (incoming && Math.abs(ball.x - lineX) < 30 && ball.y > PITCH.goalTop - 24 && ball.y < PITCH.goalBottom + 24 && ball.z < PITCH.crossbar + 10) {
        const reach = ball.thunder ? 12 : 18;
        if (dist(ball.x, ball.y, gk.x, gk.y) < reach + BALL.radius) {
          ball.thunder = false;
          const away = t === 0 ? 1 : -1;
          ball.vx = away * (260 + random() * 140);
          ball.vy = (random() - 0.5) * 320;
          ball.vz = 120;
          state.message = 'SAVED!';
          state.messageT = 1.0;
          return EVENT_SAVE;
        }
      }
    }
    // A player traps a loose ball that comes close and low.
    if (ball.z < 22 && speed < 900) {
      for (const p of players) {
        // The kicker cannot trap their own kick straight back.
        if (p === ball.kicker && ball.noTrapT > 0) continue;
        if (dist(p.x, p.y, ball.x, ball.y) < BALL.trapRadius) {
          const prevOwner = ball.lastTouch;
          ball.owner = p;
          ball.lastTouch = p.team;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          ball.z = 0;
          ball.thunder = false;
          // A keeper who collects it holds it briefly, then distributes.
          if (p.gk) p.thinkT = 0.7;
          // Possession changed hands: the passing sequence starts over.
          if (p.team === 1 || prevOwner !== 0) {
            state.combo = 0;
          }
          if (p.team === 0) pickControlled();
          return events;
        }
      }
    }
    // A loose ball that nearly stops belongs to the nearest player.
    if (speed < BALL_STOP) {
      let best = null;
      let bestD = 70;
      for (const p of players) {
        if (p === ball.kicker && ball.noTrapT > 0) continue;
        const d = dist(p.x, p.y, ball.x, ball.y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best !== null) {
        const prevOwner = ball.lastTouch;
        ball.owner = best;
        ball.lastTouch = best.team;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.z = 0;
        if (best.gk) best.thinkT = 0.7;
        if (best.team === 1 || prevOwner !== 0) {
          state.combo = 0;
        }
        if (best.team === 0) pickControlled();
      }
    }
    return events;
  }

  function passCompletedByUs() {
    // A completed pass by the player's team builds the combo, up to the
    // thunder threshold — five pips, no more.
    state.combo = Math.min(state.combo + 1, COMBO_THUNDER);
    if (state.combo === COMBO_THUNDER) {
      state.message = 'THUNDER SHOT READY!';
      state.messageT = 1.6;
    }
  }

  /**
   * One fixed step. `ctrl` is the human control ({ move, sprint, pass,
   * shootHeld, tackle } — null when the title screen's attract mode runs
   * both teams). `harmless` runs a kickabout with no score and no clock.
   */
  function step(dt, ctrl, harmless) {
    let events = 0;
    if (state.messageT > 0) state.messageT -= dt;
    if (state.cheer > 0) state.cheer -= dt;
    if (ball.noTrapT > 0) ball.noTrapT -= dt;
    if (state.lane !== null) {
      state.lane.t -= dt;
      if (state.lane.t <= 0) state.lane = null;
    }
    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      if (state.goalTimer <= 0) events |= restartAfterGoal();
      return events;
    }
    if (state.phase === 'over') return events;
    if (!harmless) {
      state.clock -= dt;
      if (state.clock <= 0) {
        state.clock = 0;
        state.phase = 'over';
        return EVENT_OVER;
      }
    }

    const weHaveIt = ball.owner !== null && ball.owner.team === 0;

    // While defending, the controlled player follows the ball: re-pick the
    // nearest teal outfielder twice a second, so pressing always has legs.
    if (!weHaveIt) {
      state.switchT -= dt;
      if (state.switchT <= 0) {
        state.switchT = 0.5;
        pickControlled();
      }
    }
    const controlled = players[state.controlled];

    // The human's one-shot presses.
    if (ctrl !== null && state.phase === 'play') {
      if (ctrl.pass && weHaveIt) {
        const dir = ctrl.move.x !== 0 || ctrl.move.y !== 0
          ? ctrl.move
          : { x: TEAMS[0].attacks, y: 0 };
        const len = Math.sqrt(dir.x * dir.x + dir.y * dir.y) || 1;
        events |= doPass(controlled, dir.x / len, dir.y / len);
      } else if (ctrl.pass && !weHaveIt && ball.owner !== null) {
        doTackle(controlled);
      }
      if (ctrl.tackle && !weHaveIt) doTackle(controlled);
      if (ctrl.shootHeld && weHaveIt && ball.owner === controlled) {
        state.charge = Math.min(1, state.charge + dt / 0.9);
      } else if (!ctrl.shootHeld && state.charge > 0.05 && weHaveIt && ball.owner === controlled) {
        events |= doShoot(controlled, state.charge);
      } else if (!ctrl.shootHeld) {
        state.charge = 0;
      }
    }

    // Move every player: the human's one, the keepers, and the AI.
    for (const p of players) {
      if (p.gk) {
        events |= keeperStep(p, dt);
        continue;
      }
      if (ctrl !== null && p === controlled) {
        stepPlayer(p, dt, ctrl);
        continue;
      }
      if (ball.owner === p) {
        if (p.team === 1) aiCarrier(p, dt);
        else {
          // A teammate with the ball holds it, dribbles toward goal,
          // then passes on — a deliberate move, not pinball. In range,
          // they shoot: standing in front of goal and passing it away
          // is how a team never scores.
          p.thinkT -= dt;
          if (p.thinkT <= 0) {
            p.thinkT = 1.4 + random() * 0.8;
            const gx = goalX(p.team);
            const dGoal = dist(p.x, p.y, gx, 360);
            if (dGoal < AI.shootRange && Math.abs(p.y - 360) < 190 && random() < 0.7) {
              doShoot(p, 0.6 + random() * 0.3);
            } else {
              const target = mostOpenTeammate(p);
              if (target !== null) {
                const dx = target.x - p.x;
                const dy = target.y - p.y;
                const len = Math.sqrt(dx * dx + dy * dy) || 1;
                doPass(p, dx / len, dy / len);
              }
            }
          }
          const gx = goalX(p.team);
          moveToward(p, gx, 360, PLAYER.speed * 0.7, dt);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          clampToPitch(p, PLAYER.radius);
        }
        continue;
      }
      if (ball.owner !== null && ball.owner.team !== p.team) aiDefend(p, dt);
      else aiSupport(p, dt);
    }

    // The ball: follow its owner, or fly, bounce, score, go out, be saved.
    const beforeOwner = ball.owner;
    const beforeTouch = ball.lastTouch;
    events |= stepBall(dt);
    // A pass that reaches a teammate of the player's team builds the combo.
    if (beforeOwner === null && ball.owner !== null && ball.owner.team === 0 && beforeTouch === 0) {
      passCompletedByUs();
    }
    if (state.phase === 'over') events |= EVENT_OVER;
    return events;
  }

  reset();
  return { state, reset, step };
}
