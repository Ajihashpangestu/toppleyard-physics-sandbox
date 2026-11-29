// The screenshot scenes behind ?shot=cover|bridge|build|win. Each one rebuilds a real scene,
// plays scripted player actions through the real simulation for a fixed number of steps, and
// stops on a frame that shows the sandbox mid-action. Same seed, same frame, every time.

import { STEP } from './config.js';
import { wake } from './physics.js';

function run(game, seconds, script) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    if (script) script(i * STEP, game);
    game.step(STEP);
  }
}

/** The cover: tower mid-collapse, wrecking ball swinging through, rocket climbing, cart rolling in. */
function stageCover(game) {
  game.loadScene('tower');
  // A cart rolling in from the left; the rocket lights late so it is mid-sky in the frame.
  const cart = game.buildCart(300, 594);
  cart.wheels.forEach((w) => { w.motor = 1; });
  const rocket = game.spawn('rocket', 250, 560);
  rocket.thrust = 0;
  // Swing the wrecking ball into the tower.
  const ball = game.world.bodies.find((b) => b.kind === 'ball');
  ball.vx = 430; ball.vy = -40;
  wake(ball);
  run(game, 1.15, (t, g) => {
    g.drive(1);
    if (t > 0.7 && rocket.thrust <= 0) { rocket.thrust = 3.2; wake(rocket); }
  });
  return { tool: 'grab' };
}

/** Bridge Run mid-crossing: plank bridge pinned over the chasm, cart halfway to the flag. */
function stageBridge(game) {
  game.loadScene('bridge');
  const p1 = game.spawn('plank', 490, 526, { w: 170, angle: 0.02 });
  const p2 = game.spawn('plank', 660, 528, { w: 170, angle: -0.01 });
  const p3 = game.spawn('plank', 830, 526, { w: 170, angle: 0.01 });
  // Two pins per splice (top and bottom anchors) so the bridge resists folding under the cart.
  for (const dy of [-5, 5]) {
    game.world.addJoint('pin', game.bankL, p1, 208, -30 + dy, -82, dy);
    game.world.addJoint('pin', p1, p2, 82, dy, -82, dy);
    game.world.addJoint('pin', p2, p3, 82, dy, -82, dy);
    game.world.addJoint('pin', p3, game.bankR, 82, dy, -198, -30 + dy);
  }
  // A crate hangs from the middle plank on a spring, showing the link tools at work.
  const crate = game.spawn('crate', 660, 550);
  game.world.addJoint('spring', p2, crate, 0, 8, 0, -22);
  run(game, 4.0, (t, g) => {
    if (t > 0.8) g.drive(1);
  });
  return { tool: 'pin' };
}

/** Build mode: the tower standing, a plank ghost mid-drag, every tool family on show. */
function stageBuild(game) {
  game.loadScene('tower');
  const rocket = game.spawn('rocket', 1080, 600);
  rocket.thrust = 0;
  game.spawn('bomb', 1140, 618);
  game.spawn('wheel', 1010, 614);
  const c1 = game.world.bodies.find((b) => b.kind === 'crate' && b.x === 400);
  const c2 = game.spawn('crate', 430, 470);
  game.world.addJoint('spring', c1, c2, 20, -10, -20, -10);
  run(game, 0.6);
  return {
    tool: 'plank',
    ghost: { kind: 'plank', x: 640, y: 300, w: 230, h: 16, angle: -0.32 },
  };
}

/** The win frame: crown crate down, banner up, confetti in the air. */
function stageWin(game) {
  game.loadScene('tower');
  const ball = game.world.bodies.find((b) => b.kind === 'ball');
  ball.vx = 520; ball.vy = -60;
  wake(ball);
  // Run until the challenge completes, then a beat longer so the confetti is mid-air.
  let afterWin = 0;
  for (let i = 0; i < 60 * 8; i++) {
    const t = i * STEP;
    if (t > 1.6 && !game.challengeDone) {
      // A second shove so the crown reliably reaches the ground.
      const b = game.world.bodies.find((x) => x.kind === 'ball');
      if (b) { wake(b); b.vx += 260; }
    }
    game.step(STEP);
    if (game.challengeDone && ++afterWin > 40) break;
  }
  return { tool: 'grab' };
}

const STAGERS = { cover: stageCover, bridge: stageBridge, build: stageBuild, win: stageWin };

/** Stage the named screenshot scene on `game`; returns the UI state main.js should show. */
export function stageShot(name, game) {
  const stager = STAGERS[name] || stageCover;
  return stager(game);
}
