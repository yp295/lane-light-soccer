// Drawing only: the world's state and the current screen in, pixels out.
// The 1280x720 playfield is scaled to fit the window and centred, the
// margin filled with the backdrop colour. Flat shapes and canvas text for
// the HUD and the panels. The pitch carries its markings, the crowd stands
// above and below it react to goals, and the passing lane glows while a
// pass travels. Text that holds a number is rebuilt only when the number
// changes, so a frame allocates nothing.

import { FIELD, FONT, GOAL_DEPTH, PALETTE, PITCH, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 32, bottom: 64 };
const CROWD_DOT = 4;

/** A tiny deterministic generator for the crowd dots, so they never move. */
function crowdRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const comboLabel = cachedLabel('');

  // The crowd: fixed dots in both stands, each with a colour and a phase.
  const crowd = [];
  {
    const rnd = crowdRandom(20261207);
    const colours = [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD];
    for (let row = 0; row < 2; row += 1) {
      const y0 = row === 0 ? 54 : 646;
      for (let i = 0; i < 150; i += 1) {
        crowd.push({
          x: 30 + rnd() * (FIELD.width - 60),
          y: y0 + rnd() * 18,
          colour: colours[Math.floor(rnd() * colours.length)],
          phase: rnd() * Math.PI * 2,
        });
      }
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawStands(state) {
    context.fillStyle = PALETTE.standTop;
    context.fillRect(0, 0, FIELD.width, PITCH.y0);
    context.fillStyle = PALETTE.standBottom;
    context.fillRect(0, PITCH.y1, FIELD.width, FIELD.height - PITCH.y1);
    const cheering = state.cheer > 0;
    for (const dot of crowd) {
      const bounce = cheering ? Math.abs(Math.sin(dot.phase + state.cheer * 6)) * 7 : 0;
      context.fillStyle = cheering && dot.phase % 1 < 0.5 ? PALETTE.gold : dot.colour;
      context.fillRect(dot.x - CROWD_DOT / 2, dot.y - CROWD_DOT / 2 - bounce, CROWD_DOT, CROWD_DOT);
    }
  }

  function drawPitch() {
    // Mow stripes down the pitch.
    const stripes = 10;
    const w = (PITCH.x1 - PITCH.x0) / stripes;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.x0 + i * w, PITCH.y0, w + 1, PITCH.y1 - PITCH.y0);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x0, PITCH.y0, PITCH.x1 - PITCH.x0, PITCH.y1 - PITCH.y0);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(640, PITCH.y0);
    context.lineTo(640, PITCH.y1);
    context.stroke();
    context.beginPath();
    context.arc(640, 360, 70, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(640, 360, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, goal areas and spots, both ends.
    for (const side of [-1, 1]) {
      const x0 = side === -1 ? PITCH.x0 : PITCH.x1 - 150;
      context.strokeRect(x0, 210, 150, 300);
      const gx0 = side === -1 ? PITCH.x0 : PITCH.x1 - 62;
      context.strokeRect(gx0, 280, 62, 160);
      const spotX = side === -1 ? PITCH.x0 + 108 : PITCH.x1 - 108;
      context.beginPath();
      context.arc(spotX, 360, 4, 0, Math.PI * 2);
      context.fill();
      // Corner arcs.
      const cx = side === -1 ? PITCH.x0 : PITCH.x1;
      for (const cy of [PITCH.y0, PITCH.y1]) {
        context.beginPath();
        context.arc(cx, cy, 18, 0, Math.PI * 2);
        context.stroke();
      }
    }
    // Goals: a frame on the line and a net box behind it.
    for (const side of [-1, 1]) {
      const lineX = side === -1 ? PITCH.x0 : PITCH.x1;
      const netX0 = side === -1 ? lineX - GOAL_DEPTH : lineX;
      context.fillStyle = PALETTE.net;
      context.fillRect(netX0, PITCH.goalTop, GOAL_DEPTH, PITCH.goalBottom - PITCH.goalTop);
      context.strokeStyle = PALETTE.goalFrame;
      context.lineWidth = 4;
      context.strokeRect(netX0, PITCH.goalTop, GOAL_DEPTH, PITCH.goalBottom - PITCH.goalTop);
      context.strokeStyle = PALETTE.line;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(lineX, PITCH.goalTop);
      context.lineTo(lineX, PITCH.goalBottom);
      context.stroke();
      // Net mesh.
      context.strokeStyle = 'rgba(203,213,225,0.5)';
      context.lineWidth = 1;
      for (let y = PITCH.goalTop + 14; y < PITCH.goalBottom; y += 14) {
        context.beginPath();
        context.moveTo(netX0, y);
        context.lineTo(netX0 + GOAL_DEPTH, y);
        context.stroke();
      }
    }
  }

  function drawLane(state) {
    const lane = state.lane;
    if (lane === null) return;
    const alpha = Math.max(0, lane.t / 0.55);
    context.save();
    context.globalAlpha = alpha;
    context.strokeStyle = lane.lit ? PALETTE.laneHot : PALETTE.lane;
    context.lineWidth = lane.lit ? 6 : 4;
    context.setLineDash([14, 10]);
    context.beginPath();
    context.moveTo(lane.x0, lane.y0);
    context.lineTo(lane.x1, lane.y1);
    context.stroke();
    context.setLineDash([]);
    // A dot riding the lane, so the pass reads as travelling.
    const t = 1 - lane.t / 0.55;
    const px = lane.x0 + (lane.x1 - lane.x0) * t;
    const py = lane.y0 + (lane.y1 - lane.y0) * t;
    context.fillStyle = lane.lit ? PALETTE.gold : PALETTE.teal;
    context.beginPath();
    context.arc(px, py, 6, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawPlayers(state) {
    const controlled = state.players[state.controlled];
    for (const p of state.players) {
      const team = TEAMS[p.team];
      const isControlled = p === controlled;
      // Shadow.
      context.fillStyle = 'rgba(0,0,0,0.3)';
      context.beginPath();
      context.ellipse(p.x, p.y + 13, 14, 5, 0, 0, Math.PI * 2);
      context.fill();
      // Kit: keepers wear gold so they read apart from the outfield.
      context.fillStyle = p.gk ? PALETTE.gold : team.kit;
      context.beginPath();
      context.arc(p.x, p.y, 15, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = p.gk ? '#92400e' : team.dark;
      context.lineWidth = 2;
      context.stroke();
      // Shirt number.
      context.fillStyle = '#ffffff';
      context.font = `bold 13px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(p.num), p.x, p.y + 1);
      // The controlled player wears a bright ring and a stamina bar.
      if (isControlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, 21, 0, Math.PI * 2);
        context.stroke();
        const bw = 44;
        const bx = p.x - bw / 2;
        const by = p.y + 26;
        context.fillStyle = 'rgba(0,0,0,0.5)';
        context.fillRect(bx - 1, by - 1, bw + 2, 8);
        context.fillStyle = p.stamina < 25 ? '#ef4444' : '#4ade80';
        context.fillRect(bx, by, bw * (p.stamina / 100), 6);
      }
      // A lunge flash while tackling.
      if (p.lungeT > 0) {
        context.strokeStyle = 'rgba(255,255,255,0.8)';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, 24 + (0.18 - p.lungeT) * 60, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }

  function drawBall(state) {
    const b = state.ball;
    // Trail: the last positions, fading, so a fast ball reads at speed.
    for (let i = b.trail.length - 1; i >= 0; i -= 1) {
      const pos = b.trail[i];
      const alpha = (1 - i / b.trail.length) * 0.45;
      context.fillStyle = b.thunder
        ? `rgba(251,191,36,${alpha})`
        : `rgba(248,250,252,${alpha})`;
      context.beginPath();
      context.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
      context.fill();
    }
    // Ground shadow, shrinking as the ball rises.
    const shadowScale = Math.max(0.35, 1 - b.z / 120);
    context.fillStyle = PALETTE.ballShadow;
    context.beginPath();
    context.ellipse(b.x, b.y + 6, 9 * shadowScale, 3.5 * shadowScale, 0, 0, Math.PI * 2);
    context.fill();
    // The ball itself, lifted by its height. A thunder ball glows gold,
    // so the shot reads even at speed.
    const by = b.y - b.z;
    if (b.thunder) {
      context.fillStyle = 'rgba(251,191,36,0.35)';
      context.beginPath();
      context.arc(b.x, by, 14, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = b.thunder ? PALETTE.thunder : PALETTE.ball;
    context.beginPath();
    context.arc(b.x, by, 7, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#0f172a';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#0f172a';
    context.beginPath();
    context.arc(b.x - 2, by - 1, 2, 0, Math.PI * 2);
    context.fill();
  }

  function drawScoreboard(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 0, FIELD.width, 50);
    context.textBaseline = 'alphabetic';
    // Score, centred.
    const score = `${TEAMS[0].name} ${state.score[0]} - ${state.score[1]} ${TEAMS[1].name}`;
    text(scoreLabel(score), FIELD.width / 2, 35, 28, PALETTE.text, 'center');
    // Clock, right of the score.
    const clock = formatClock(state.clock);
    text(clockLabel(clock), FIELD.width / 2 + 190, 35, 28, PALETTE.gold, 'left');
    // Combo meter, left of the score.
    const combo = state.combo;
    const thunderReady = combo >= 5;
    const comboText = thunderReady ? `THUNDER READY x${combo}` : `COMBO x${combo}`;
    text(comboLabel(comboText), FIELD.width / 2 - 190, 35, 22, thunderReady ? PALETTE.gold : PALETTE.muted, 'right');
    // Combo progress pips toward the thunder shot, right-aligned under the label.
    for (let i = 0; i < 5; i += 1) {
      context.fillStyle = i < combo ? PALETTE.gold : '#1e293b';
      context.beginPath();
      context.arc(FIELD.width / 2 - 190 - 14 - i * 16, 44, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Shot charge bar, under the scoreboard while charging.
    if (state.charge > 0) {
      const bw = 220;
      const bx = FIELD.width / 2 - bw / 2;
      context.fillStyle = 'rgba(0,0,0,0.5)';
      context.fillRect(bx - 2, 54, bw + 4, 12);
      context.fillStyle = state.charge > 0.85 ? PALETTE.thunder : PALETTE.teal;
      context.fillRect(bx, 56, bw * state.charge, 8);
      text('POWER', FIELD.width / 2, 52, 12, PALETTE.muted, 'center');
    }
  }

  function drawHintBar() {
    context.textBaseline = 'alphabetic';
    text('WASD move  ·  X pass  ·  Z hold to shoot  ·  Shift sprint  ·  X tackle when defending  ·  P pause', FIELD.width / 2, 700, 16, PALETTE.muted, 'center');
  }

  function drawMessage(state) {
    if (state.messageT <= 0 || state.message === '') return;
    const alpha = Math.min(1, state.messageT);
    context.save();
    context.globalAlpha = alpha;
    const big = state.message.indexOf('GOAL') === 0 || state.message.indexOf('THUNDER') === 0;
    text(state.message, FIELD.width / 2, 300, big ? 64 : 34, big ? PALETTE.gold : PALETTE.text, 'center');
    context.restore();
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 22, PALETTE.gold, 'center');
  }

  const TITLE_LINES = [
    'LANE LIGHT: pass along the glowing lanes.',
    'A lit pass builds your COMBO. 5 passes = THUNDER SHOT.',
    'WASD move · X pass · Z hold to shoot · Shift sprint · X tackle',
    'Sprint drains stamina — a tired player passes weakly.',
    'Match: 2:00. Most goals wins. First to the ball wins it.',
    '',
  ];
  const PAUSED_LINES = ['The match will wait for you.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the stands, the pitch, the lane, the players, the
   *  ball, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state);
    drawPitch();
    drawLane(state);
    drawPlayers(state);
    drawBall(state);
    drawScoreboard(state);
    drawHintBar();
    // The banner (GOAL!, SAVED!, THUNDER SHOT!) belongs to live play only;
    // a panel (title, pause, full time) already says what matters, and a
    // wide banner would stick out from behind it.
    if (screen === SCREEN_PLAY) drawMessage(state);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[5] = best === null ? '' : `Best result: ${best}`;
      drawPanel('LANE LIGHT SOCCER', TITLE_LINES, 'Press Space or click to kick off');
      return;
    }
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      const won = state.score[0] > state.score[1];
      const drawn = state.score[0] === state.score[1];
      OVER_LINES[0] = `Full time: TEAL ${state.score[0]} - ${state.score[1]} RED`;
      OVER_LINES[1] = won ? 'You win the match!' : drawn ? 'A draw — honours even.' : 'Red takes it. Run it back?';
      OVER_LINES[2] = best === null ? '' : `Best result: ${best}`;
      drawPanel(won ? 'YOU WIN!' : drawn ? 'DRAW' : 'FULL TIME', OVER_LINES, 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
