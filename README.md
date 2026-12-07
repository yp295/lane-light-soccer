# Lane Light Soccer — make.fun best soccer game entry

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/yp295/lane-light-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/yp295/lane-light-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A 5v5 arcade soccer game for the desktop browser, played offline from
static files. The pitch lights up: open passing lanes glow, passes along
them build a combo, and five passes in a row unlock a thunder shot.

## The twist: lit lanes and the thunder shot

- **Lit lanes.** Every pass draws its lane on the pitch. A lane with no
  defender on it glows gold: it is safe, fast, and builds your combo.
  A lane a defender is closing on is dim: it can be intercepted.
- **Combo.** Each completed pass by your team adds one. The scoreboard
  shows the combo as five pips filling toward gold.
- **Thunder shot.** At 5 passes the next shot is a THUNDER SHOT: a golden
  ball, faster than the keeper can read, with a fire trail. It spends
  the combo.
- **Stamina.** Sprinting (Shift) drains stamina; a tired player runs
  slower and passes weaker. The stamina bar sits under the player you
  control. Stamina recovers when you stop sprinting.
- **Pressing.** The red team presses your carrier and cuts your lanes;
  your own team makes runs into space. Tackle (X) when defending to
  lunge for the ball.

## Rules

- 5v5: one keeper and four outfield players a side. Teal (you) attacks
  right, red attacks left.
- A match lasts 2:00. Most goals wins; a draw is a draw.
- After a goal the conceding team kicks off. The ball going out over a
  touchline is a throw-in; behind a goal is a goal kick.
- The keeper dives at shots on target. A thunder shot is harder to save.

## Controls

- Move: WASD or arrow keys (or hold the mouse pointer to steer toward it)
- Pass: X (passes to the teammate in the direction you aim)
- Shoot: hold Z to charge, release to shoot (hold longer = harder, higher)
- Sprint: Shift (drains stamina)
- Tackle: X while defending, near the carrier
- Pause: P or Esc · Start / play again: Space or click

## Play it

Serve `game/` with any static server and open it in a desktop browser:

```sh
cd game
python3 -m http.server
```

then open http://localhost:8000. No network, no build step, no files
outside `game/`.

## Files

- `game/index.html` — the page; `game/src/` — one file per job:
  `config.js` (tuning), `random.js` (seeded RNG), `input.js`
  (keyboard + pointer), `world.js` (the match: players, ball, passing,
  shooting, stamina, AI), `render.js` (pitch, crowd, scoreboard),
  `sound.js` (WebAudio), `shots.js` (staged screenshot scenes),
  `main.js` (boot and the loop).
- `main.ts` — copies `game/` and `screenshots/` to `/output` and writes
  `/output/dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game's own code: the title
  screen, a pass travelling a lit lane, a thunder shot, and full time.
- `vendor/makefun-game.ts` — the kit's copy, unchanged.

## Verification

- Played through to full time with real keyboard input: goals, saves,
  throw-ins, goal kicks, thunder shots and the final whistle all work;
  the match always ends at 2:00.
- `main.ts` runs twice and writes a byte-identical `dossier.json`.
- No network references anywhere under `game/`.
