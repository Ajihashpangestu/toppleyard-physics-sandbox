// Game state on top of the physics world: scenes, spawning, particles, challenges and score.
// Scenes are plain builder functions so the screenshot staging can rebuild any of them and
// step the real simulation forward to a reproducible frame.

import { FIELD, MAX_BODIES, PARTS } from './config.js';
import { World, makeBody, wake } from './physics.js';

/** Deterministic RNG (mulberry32) for particle spread and spawn tint jitter. */
export function makeRng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export class Game {
  constructor(seed = 1) {
    this.world = new World();
    this.rng = makeRng(seed);
    this.particles = [];
    this.scene = 'tower';
    this.score = 0;
    this.best = 0;
    this.challengeDone = false;
    this.challengeTime = 0;
    this.partsUsed = 0;
    this.banner = null;      // {big, sub} while a win banner shows
    this.bannerTime = 0;
    this.crown = null;
    this.cart = null;
    this.payload = null;
    this.flagX = 0;
    this.altitudeY = 0;
    this.progress = 0;       // 0..1 challenge progress for the HUD bar
    this.events = [];        // sound cues drained by main.js: 'thud' | 'boom' | 'launch' | 'win' | 'pop'
    this.loadScene('tower');
  }

  /** Spawn a part of `kind` at (x, y); returns the body or null when the yard is full. */
  spawn(kind, x, y, opts = {}) {
    if (this.world.bodies.length >= MAX_BODIES) return null;
    const spec = PARTS[kind];
    const body = makeBody({
      kind,
      shape: spec.shape,
      x, y,
      w: opts.w ?? spec.w, h: opts.h ?? spec.h, r: spec.r,
      angle: opts.angle || 0,
      vx: opts.vx || 0, vy: opts.vy || 0,
      density: spec.density,
      friction: spec.friction,
      restitution: spec.restitution,
      isStatic: kind === 'wall',
    });
    if (kind === 'balloon') body.lift = 2600; // enough to lift one crate, gently
    if (kind === 'rocket') { body.thrust = 2.6; this.events.push('launch'); }
    if (kind === 'bomb') body.fuse = 2.2;
    this.world.add(body);
    this.partsUsed++;
    this.burst(x, y, 6, '#ffffff', 60);
    return body;
  }

  addGround() {
    const g = makeBody({
      kind: 'ground', shape: 'box',
      x: FIELD.width / 2, y: FIELD.groundY + 40,
      w: FIELD.width + 400, h: 80, density: 0, friction: 0.9, restitution: 0.05,
    });
    this.world.add(g);
    const left = makeBody({ kind: 'ground', shape: 'box', x: -30, y: FIELD.height / 2, w: 60, h: FIELD.height * 2, density: 0, friction: 0.4, restitution: 0.2 });
    const right = makeBody({ kind: 'ground', shape: 'box', x: FIELD.width + 30, y: FIELD.height / 2, w: 60, h: FIELD.height * 2, density: 0, friction: 0.4, restitution: 0.2 });
    this.world.add(left);
    this.world.add(right);
  }

  /** A crate stack: `rows` of crates with a plank roof, crown crate on top when asked.
   *  Tower parts start asleep so the stack stands perfectly still until something hits it. */
  buildTower(x, rows, withCrown) {
    const size = PARTS.crate.w;
    for (let row = 0; row < rows; row++) {
      const count = rows - row;
      for (let i = 0; i < count; i++) {
        const cx = x + (i - (count - 1) / 2) * (size + 2);
        const cy = FIELD.groundY - size / 2 - row * (size + 1);
        this.spawn('crate', cx, cy).sleeping = true;
      }
    }
    const topY = FIELD.groundY - rows * (size + 1) - 8;
    this.spawn('plank', x, topY, { w: 190 }).sleeping = true;
    if (withCrown) {
      this.crown = this.spawn('crate', x, topY - 30);
      this.crown.crown = true;
      this.crown.sleeping = true;
      this.crownStartY = this.crown.y;
    }
  }

  /** A little two-wheel cart: plank chassis pinned to two motor wheels. */
  buildCart(x, y) {
    const chassis = this.spawn('plank', x, y, { w: 130 });
    const w1 = this.spawn('wheel', x - 44, y + 22);
    const w2 = this.spawn('wheel', x + 44, y + 22);
    this.world.addJoint('pin', chassis, w1, -44, 22, 0, 0);
    this.world.addJoint('pin', chassis, w2, 44, 22, 0, 0);
    this.cart = { chassis, wheels: [w1, w2] };
    return this.cart;
  }

  loadScene(id) {
    this.scene = id;
    this.world = new World();
    this.particles = [];
    this.score = 0;
    this.challengeDone = false;
    this.challengeTime = 0;
    this.partsUsed = 0;
    this.banner = null;
    this.crown = null;
    this.cart = null;
    this.payload = null;
    this.progress = 0;
    this.addGround();

    if (id === 'tower') {
      this.buildTower(900, 5, true);
      // A wrecking ball on a long rope from a wall anchor, swung into the tower's upper crates.
      const anchor = this.spawn('wall', 760, 120, { w: 90 });
      const ball = this.spawn('ball', 660, 420);
      ball.r = 30;
      this.world.addJoint('rope', anchor, ball, 0, 10, 0, 0);
      this.spawn('crate', 400, FIELD.groundY - 22);
      this.spawn('crate', 400, FIELD.groundY - 66);
      this.spawn('balloon', 290, 300);
      const liftCrate = this.spawn('crate', 290, 380);
      this.world.addJoint('rope', this.world.bodies[this.world.bodies.length - 2], liftCrate, 0, 20, 0, -22);
    } else if (id === 'bridge') {
      // Chasm: two raised banks (tops at y=520) with the pit floor far below.
      this.bankL = makeBody({ kind: 'ground', shape: 'box', x: 200, y: FIELD.groundY - 90, w: 420, h: 60, density: 0, friction: 0.9, restitution: 0.05 });
      this.bankR = makeBody({ kind: 'ground', shape: 'box', x: 1090, y: FIELD.groundY - 90, w: 400, h: 60, density: 0, friction: 0.9, restitution: 0.05 });
      this.world.add(this.bankL);
      this.world.add(this.bankR);
      this.buildCart(230, 474);
      this.flagX = 1140;
      // Starter planks lying ready behind the cart on the left bank.
      this.spawn('plank', 110, 512, { w: 170 });
      this.spawn('plank', 110, 494, { w: 170 });
      this.spawn('crate', 1010, 498);
      this.spawn('crate', 1054, 498);
    } else if (id === 'rocket') {
      this.altitudeY = 170;
      const rocket = this.spawn('rocket', 640, FIELD.groundY - 40);
      rocket.thrust = 0; // waits for the player (or the shot script) to light it
      this.payload = this.spawn('crate', 640, FIELD.groundY - 110);
      this.world.addJoint('rope', rocket, this.payload, 0, -28, 0, 22);
      this.buildTower(250, 3, false);
      this.spawn('balloon', 980, 280);
      const c = this.spawn('crate', 980, 356);
      this.world.addJoint('rope', this.world.bodies[this.world.bodies.length - 2], c, 0, 20, 0, -22);
      this.spawn('bomb', 1080, FIELD.groundY - 18);
    } else if (id === 'domino') {
      for (let i = 0; i < 9; i++) {
        // Dominoes stand asleep until the chain reaches them.
        this.spawn('plank', 300 + i * 72, FIELD.groundY - 46, { w: 92, angle: Math.PI / 2 }).sleeping = true;
      }
      const ball = this.spawn('ball', 180, 300);
      ball.r = 26;
      this.buildTower(1080, 3, true);
    } else {
      // Free yard: a friendly starter pile.
      this.buildTower(640, 3, false);
      this.buildCart(300, FIELD.groundY - 60);
      this.spawn('ball', 900, 300);
      this.spawn('balloon', 1020, 260);
    }
  }

  burst(x, y, count, color, speed) {
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const v = speed * (0.3 + this.rng() * 0.7);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        life: 0.5 + this.rng() * 0.6, age: 0, color, size: 2 + this.rng() * 3,
      });
    }
  }

  confetti(x, y) {
    const colors = ['#ff7a45', '#2f9e8f', '#f2b63c', '#e5534b', '#4fc3f7'];
    for (let i = 0; i < 70; i++) {
      this.particles.push({
        x: x + (this.rng() - 0.5) * 220, y: y + (this.rng() - 0.5) * 30,
        vx: (this.rng() - 0.5) * 160, vy: -120 - this.rng() * 180,
        life: 1.4 + this.rng(), age: 0, color: colors[i % colors.length], size: 3 + this.rng() * 3,
      });
    }
  }

  completeChallenge(sub) {
    if (this.challengeDone) return;
    this.challengeDone = true;
    const timeBonus = Math.max(0, 600 - Math.floor(this.challengeTime) * 5);
    const partBonus = Math.max(0, 300 - this.partsUsed * 4);
    this.score = 500 + timeBonus + partBonus;
    this.best = Math.max(this.best, this.score);
    this.banner = { big: 'Challenge complete!', sub: `${sub} · Score ${this.score}` };
    this.bannerTime = 0;
    this.confetti(FIELD.width / 2, 220);
    this.events.push('win');
  }

  step(dt) {
    this.challengeTime += dt;
    // Rocket burn-down and smoke.
    for (const b of this.world.bodies) {
      if (b.kind === 'rocket' && b.thrust > 0) {
        b.thrust -= dt;
        const bx = b.x - Math.sin(b.angle) * 30;
        const by = b.y + Math.cos(b.angle) * 30;
        this.particles.push({
          x: bx + (this.rng() - 0.5) * 8, y: by,
          vx: -Math.sin(b.angle) * 60 + (this.rng() - 0.5) * 30,
          vy: Math.cos(b.angle) * 140,
          life: 0.7, age: 0, color: '#dfe9f2', size: 4 + this.rng() * 4,
        });
        if (b.thrust <= 0) this.events.push('pop');
      }
      if (b.kind === 'bomb' && b.fuse > 0) {
        b.fuse -= dt;
        if (b.fuse <= 0) {
          this.world.explode(b.x, b.y, 190, 26);
          this.burst(b.x, b.y, 42, '#ffb03a', 320);
          this.burst(b.x, b.y, 24, '#5b6b84', 180);
          this.events.push('boom');
          this.world.remove(b);
          break;
        }
      }
    }
    this.world.step(dt);
    for (const hit of this.world.impacts) {
      if (hit.strength > 260) {
        this.burst(hit.x, hit.y, 4, '#cbb98a', 90);
        this.events.push('thud');
      }
    }
    // Particles.
    for (const p of this.particles) {
      p.age += dt;
      p.vy += 300 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
    if (this.banner) {
      this.bannerTime += dt;
      if (this.bannerTime > 5) this.banner = null;
    }
    this.checkChallenge();
  }

  checkChallenge() {
    if (this.scene === 'tower' || this.scene === 'domino') {
      if (this.crown) {
        const startY = this.crownStartY ?? 180;
        const drop = Math.max(0, Math.min(1, (this.crown.y - startY) / (FIELD.groundY - 34 - startY)));
        this.progress = drop;
        if (this.crown.y > FIELD.groundY - 34) this.completeChallenge('The crown crate is down');
      }
    } else if (this.scene === 'bridge') {
      if (this.cart) {
        this.progress = Math.max(0, Math.min(1, (this.cart.chassis.x - 230) / (this.flagX - 230)));
        if (this.cart.chassis.x > this.flagX - 30) this.completeChallenge('The cart reached the flag');
      }
    } else if (this.scene === 'rocket') {
      if (this.payload) {
        this.progress = Math.max(0, Math.min(1, (FIELD.groundY - 110 - this.payload.y) / (FIELD.groundY - 110 - this.altitudeY)));
        if (this.payload.y < this.altitudeY) this.completeChallenge('Payload above the line');
      }
    }
  }

  /** Drive every motor wheel (keyboard A/D or the shot script). */
  drive(dir) {
    for (const b of this.world.bodies) if (b.kind === 'wheel') b.motor = dir;
  }

  /** Light every rocket that is still waiting (Space in the rocket scene, or a click on it). */
  ignite() {
    for (const b of this.world.bodies) {
      if (b.kind === 'rocket' && b.thrust <= 0) {
        b.thrust = 3.2;
        wake(b);
        this.events.push('launch');
      }
    }
  }
}
