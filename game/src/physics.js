// A small rigid-body engine written for Toppleyard: circles and oriented boxes, sequential
// impulses with friction and restitution, sleeping bodies so stacks can stand, and three joint
// kinds (pin, rope, spring). Fixed-step and free of Math.random, so a seeded scene always
// replays the same way — that is what makes the screenshot scenes reproducible.

const SLOP = 0.4;            // penetration forgiven before positional correction bites
const CORRECTION = 0.72;     // share of excess penetration pushed out per iteration
const ITERATIONS = 10;       // impulse iterations per substep
const SUBSTEPS = 2;          // substeps per fixed step
const SLEEP_SPEED = 9;       // px/s below which a body may fall asleep
const SLEEP_SPIN = 0.18;     // rad/s below which a body may fall asleep
const SLEEP_TIME = 0.45;     // seconds of stillness before sleeping

let nextId = 1;

/** One rigid body. Boxes carry w/h, circles carry r; statics never move. */
export function makeBody(opts) {
  const shape = opts.shape;
  const density = opts.density ?? 1;
  const isStatic = !!opts.isStatic || density === 0;
  let mass = 0, inertia = 0;
  if (!isStatic) {
    if (shape === 'circle') {
      mass = density * Math.PI * opts.r * opts.r / 900;
      inertia = 0.5 * mass * opts.r * opts.r;
    } else {
      mass = density * opts.w * opts.h / 900;
      inertia = mass * (opts.w * opts.w + opts.h * opts.h) / 12;
    }
  }
  return {
    id: nextId++,
    kind: opts.kind || 'crate',
    shape,
    x: opts.x, y: opts.y,
    vx: opts.vx || 0, vy: opts.vy || 0,
    angle: opts.angle || 0, angVel: opts.angVel || 0,
    w: opts.w || 0, h: opts.h || 0, r: opts.r || 0,
    mass, invMass: isStatic ? 0 : 1 / mass,
    inertia, invInertia: isStatic ? 0 : 1 / inertia,
    friction: opts.friction ?? 0.5,
    restitution: opts.restitution ?? 0.1,
    isStatic,
    sleeping: false, sleepTimer: 0,
    // Gameplay extras, interpreted by world.js:
    thrust: 0,          // rocket burn seconds left
    fuse: -1,           // bomb fuse seconds left (-1 = unlit)
    motor: 0,           // wheel drive: -1, 0, 1
    lift: 0,            // balloon lift force
    crown: false,       // the golden target crate
    born: 0,            // world time when spawned (for pop-in animation)
  };
}

/** World-space corners of a box body, clockwise from top-left. */
export function boxCorners(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hw = b.w / 2, hh = b.h / 2;
  const local = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return local.map(([lx, ly]) => [b.x + lx * c - ly * s, b.y + lx * s + ly * c]);
}

/** Velocity of a point fixed on body b at world offset (rx, ry) from its centre. */
function pointVel(b, rx, ry) {
  return [b.vx - b.angVel * ry, b.vy + b.angVel * rx];
}

/** Apply impulse (ix, iy) at world point (px, py). */
function applyImpulse(b, ix, iy, px, py) {
  if (b.isStatic) return;
  b.vx += ix * b.invMass;
  b.vy += iy * b.invMass;
  const rx = px - b.x, ry = py - b.y;
  b.angVel += (rx * iy - ry * ix) * b.invInertia;
}

function wake(b) {
  if (!b.isStatic) { b.sleeping = false; b.sleepTimer = 0; }
}

/** Contact between two circles, or null. Normal points from a to b. */
function circleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 0.001;
  const nx = dx / d, ny = dy / d;
  return { a, b, nx, ny, px: a.x + nx * a.r, py: a.y + ny * a.r, pen: rr - d };
}

/** Contact between circle c and box bx, normal from circle to box. */
function circleBox(c, bx) {
  const cos = Math.cos(-bx.angle), sin = Math.sin(-bx.angle);
  const dx = c.x - bx.x, dy = c.y - bx.y;
  const lx = dx * cos - dy * sin, ly = dx * sin + dy * cos;
  const hw = bx.w / 2, hh = bx.h / 2;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  const ddx = lx - qx, ddy = ly - qy;
  const d2 = ddx * ddx + ddy * ddy;
  if (d2 > c.r * c.r) return null;
  let lnx, lny, pen;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    lnx = ddx / d; lny = ddy / d; pen = c.r - d;
  } else {
    // Centre inside the box: push out along the shallowest axis.
    if (hw - Math.abs(lx) < hh - Math.abs(ly)) { lnx = lx >= 0 ? 1 : -1; lny = 0; pen = c.r + hw - Math.abs(lx); }
    else { lnx = 0; lny = ly >= 0 ? 1 : -1; pen = c.r + hh - Math.abs(ly); }
  }
  const bc = Math.cos(bx.angle), bs = Math.sin(bx.angle);
  // (lnx, lny) points from box toward circle; the manifold normal must point circle -> box.
  const nx = -(lnx * bc - lny * bs), ny = -(lnx * bs + lny * bc);
  const px = bx.x + qx * bc - qy * bs, py = bx.y + qx * bs + qy * bc;
  return { a: c, b: bx, nx, ny, px, py, pen };
}

/** Project box corners on an axis; returns [min, max]. */
function project(corners, ax, ay) {
  let min = Infinity, max = -Infinity;
  for (const [x, y] of corners) {
    const p = x * ax + y * ay;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return [min, max];
}

/** Deepest corner of `inner` inside box `outer` (local test), with its depth; null if none. */
function deepestVertex(inner, outer) {
  const cos = Math.cos(-outer.angle), sin = Math.sin(-outer.angle);
  const hw = outer.w / 2, hh = outer.h / 2;
  let best = null;
  for (const [x, y] of boxCorners(inner)) {
    const dx = x - outer.x, dy = y - outer.y;
    const lx = dx * cos - dy * sin, ly = dx * sin + dy * cos;
    if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) {
      const depth = Math.min(hw - Math.abs(lx), hh - Math.abs(ly));
      if (!best || depth > best.depth) best = { x, y, depth };
    }
  }
  return best;
}

/** Contact between two boxes via SAT; normal from a to b. */
function boxBox(a, b) {
  const ca = boxCorners(a), cb = boxCorners(b);
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    axes.push([c, s], [-s, c]);
  }
  let bestPen = Infinity, bestAxis = null;
  for (const [ax, ay] of axes) {
    const [minA, maxA] = project(ca, ax, ay);
    const [minB, maxB] = project(cb, ax, ay);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) return null;
    if (overlap < bestPen) { bestPen = overlap; bestAxis = [ax, ay]; }
  }
  let [nx, ny] = bestAxis;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  const va = deepestVertex(a, b);
  const vb = deepestVertex(b, a);
  let px, py;
  if (va && vb) { px = (va.x + vb.x) / 2; py = (va.y + vb.y) / 2; }
  else if (va) { px = va.x; py = va.y; }
  else if (vb) { px = vb.x; py = vb.y; }
  else { px = (a.x + b.x) / 2; py = (a.y + b.y) / 2; }
  return { a, b, nx, ny, px, py, pen: bestPen };
}

function collide(a, b) {
  let m = null;
  if (a.shape === 'circle' && b.shape === 'circle') m = circleCircle(a, b);
  else if (a.shape === 'circle') m = circleBox(a, b);
  else if (b.shape === 'circle') {
    const hit = circleBox(b, a);
    if (hit) m = { a, b, nx: -hit.nx, ny: -hit.ny, px: hit.px, py: hit.py, pen: hit.pen };
  } else m = boxBox(a, b);
  if (m) { m.jnAcc = 0; m.jtAcc = 0; m.vn0 = 0; }
  return m;
}

/** Solve one contact with accumulated impulses (clamped across iterations, so friction keeps
 *  its grip and stacks stay calm). Positional correction runs on the first iteration only. */
function solveContact(m, impacts, firstIteration) {
  const { a, b, nx, ny, px, py, pen } = m;
  const invMassSum = a.invMass + b.invMass;
  if (invMassSum === 0) return;
  const rax = px - a.x, ray = py - a.y;
  const rbx = px - b.x, rby = py - b.y;
  const [vax, vay] = pointVel(a, rax, ray);
  const [vbx, vby] = pointVel(b, rbx, rby);
  const rvx = vbx - vax, rvy = vby - vay;
  const vn = rvx * nx + rvy * ny;
  if (firstIteration) m.vn0 = vn;
  const raCrossN = rax * ny - ray * nx;
  const rbCrossN = rbx * ny - rby * nx;
  const kn = invMassSum + raCrossN * raCrossN * a.invInertia + rbCrossN * rbCrossN * b.invInertia;
  const restitution = Math.max(a.restitution, b.restitution);
  const e = m.vn0 < -60 ? restitution : 0;
  const lambda = -(vn + e * m.vn0) / kn;
  const newJn = Math.max(0, m.jnAcc + lambda);
  const jn = newJn - m.jnAcc;
  m.jnAcc = newJn;
  applyImpulse(a, -jn * nx, -jn * ny, px, py);
  applyImpulse(b, jn * nx, jn * ny, px, py);
  // Friction along the tangent, clamped by the accumulated normal impulse.
  const tx = -ny, ty = nx;
  const [wax, way] = pointVel(a, rax, ray);
  const [wbx, wby] = pointVel(b, rbx, rby);
  const vt = (wbx - wax) * tx + (wby - way) * ty;
  const raCrossT = rax * ty - ray * tx;
  const rbCrossT = rbx * ty - rby * tx;
  const kt = invMassSum + raCrossT * raCrossT * a.invInertia + rbCrossT * rbCrossT * b.invInertia;
  const mu = Math.sqrt(a.friction * b.friction);
  const lambdaT = -vt / kt;
  const maxF = mu * m.jnAcc;
  const newJt = Math.max(-maxF, Math.min(maxF, m.jtAcc + lambdaT));
  const jt = newJt - m.jtAcc;
  m.jtAcc = newJt;
  applyImpulse(a, -jt * tx, -jt * ty, px, py);
  applyImpulse(b, jt * tx, jt * ty, px, py);
  if (firstIteration) {
    if (m.jnAcc > 40) { wake(a); wake(b); }
    if (impacts && m.jnAcc > 120) impacts.push({ x: px, y: py, strength: m.jnAcc });
    // Positional correction, split by inverse mass.
    const excess = Math.max(0, pen - SLOP);
    if (excess > 0) {
      const corr = CORRECTION * excess / invMassSum;
      if (!a.isStatic && !a.sleeping) { a.x -= corr * a.invMass * nx; a.y -= corr * a.invMass * ny; }
      if (!b.isStatic && !b.sleeping) { b.x += corr * b.invMass * nx; b.y += corr * b.invMass * ny; }
    }
  }
}

/** World anchor point of a joint end: body + rotated local offset. */
function anchorPoint(body, ox, oy) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return [body.x + ox * c - oy * s, body.y + ox * s + oy * c];
}

/** Anchor-point distance constraint solved with impulses at the anchors, so links resist
 *  rotation as well as stretch. Pins with coincident anchors constrain both axes (an axle);
 *  ropes only pull, and only once taut. */
function solveDistance(joint, dt) {
  const { a, b } = joint;
  const invMassSum = a.invMass + b.invMass;
  if (invMassSum === 0) return;
  const [ax, ay] = anchorPoint(a, joint.ax, joint.ay);
  const [bx, by] = anchorPoint(b, joint.bx, joint.by);
  const rax = ax - a.x, ray = ay - a.y;
  const rbx = bx - b.x, rby = by - b.y;

  const applyAxis = (nx, ny, error, pullOnly) => {
    // Fresh anchor velocities every call: an impulse on one axis changes the other's
    // anchor velocity through angular velocity, and stale values pump energy in.
    const [vax, vay] = pointVel(a, rax, ray);
    const [vbx, vby] = pointVel(b, rbx, rby);
    const raCross = rax * ny - ray * nx;
    const rbCross = rbx * ny - rby * nx;
    const k = invMassSum + raCross * raCross * a.invInertia + rbCross * rbCross * b.invInertia;
    const vn = (vbx - vax) * nx + (vby - vay) * ny;
    let lambda = -vn / k;
    if (pullOnly && lambda > 0) lambda = 0;
    applyImpulse(a, -lambda * nx, -lambda * ny, ax, ay);
    applyImpulse(b, lambda * nx, lambda * ny, bx, by);
    // Split positional correction: move positions (and angles) toward satisfying the
    // constraint without touching velocities, so correction cannot pump energy in.
    if (!pullOnly || error > 0) {
      const lambdaP = -0.55 * error / k;
      if (!a.isStatic) {
        a.x -= lambdaP * nx * a.invMass;
        a.y -= lambdaP * ny * a.invMass;
        a.angle -= lambdaP * raCross * a.invInertia;
      }
      if (!b.isStatic) {
        b.x += lambdaP * nx * b.invMass;
        b.y += lambdaP * ny * b.invMass;
        b.angle += lambdaP * rbCross * b.invInertia;
      }
    }
  };

  if (joint.kind === 'pin' && joint.rest < 2) {
    applyAxis(1, 0, bx - ax, false);
    applyAxis(0, 1, by - ay, false);
    if (Math.hypot(bx - ax, by - ay) > 2) { wake(a); wake(b); }
    return;
  }
  let dx = bx - ax, dy = by - ay;
  const dist = Math.hypot(dx, dy) || 0.001;
  const error = dist - joint.rest;
  if (joint.kind === 'rope' && error <= 0) return;
  dx /= dist; dy /= dist;
  applyAxis(dx, dy, error, joint.kind === 'rope');
  if (Math.abs(error) > 2) { wake(a); wake(b); }
}

/** The physics world: bodies, joints, gravity and wind. */
export class World {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.gravity = 980;
    this.wind = 0;
    this.time = 0;
    this.impacts = [];
  }

  add(body) {
    body.born = this.time;
    this.bodies.push(body);
    return body;
  }

  remove(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
  }

  clearDynamic() {
    const keep = new Set(this.bodies.filter((b) => b.isStatic && b.kind === 'ground'));
    this.bodies = this.bodies.filter((b) => keep.has(b));
    this.joints = [];
  }

  addJoint(kind, a, b, ax = 0, ay = 0, bx = 0, by = 0) {
    const [pax, pay] = anchorPoint(a, ax, ay);
    const [pbx, pby] = anchorPoint(b, bx, by);
    const rest = kind === 'pin' ? 0 : Math.hypot(pbx - pax, pby - pay);
    const joint = { kind, a, b, ax, ay, bx, by, rest: kind === 'pin' ? Math.hypot(pbx - pax, pby - pay) : rest };
    this.joints.push(joint);
    wake(a); wake(b);
    return joint;
  }

  /** Radial explosion impulse with falloff; wakes everything it touches. */
  explode(x, y, radius, power) {
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius + (b.r || Math.max(b.w, b.h) / 2)) continue;
      const fall = Math.max(0, 1 - d / radius);
      const nx = d > 1 ? dx / d : 0, ny = d > 1 ? dy / d : -1;
      wake(b);
      b.vx += nx * power * fall * b.invMass * 60;
      b.vy += (ny * power * fall - power * 0.35 * fall) * b.invMass * 60;
      b.angVel += (nx * 2 - ny) * fall * 3;
    }
  }

  step(dt) {
    this.time += dt;
    this.impacts.length = 0;
    const sub = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.integrate(sub);
      const contacts = this.detect();
      for (let i = 0; i < ITERATIONS; i++) {
        for (const m of contacts) solveContact(m, i === 0 ? this.impacts : null, i === 0);
        for (const j of this.joints) if (j.kind !== 'spring') solveDistance(j, sub);
      }
    }
    this.updateSleep(dt);
  }

  integrate(dt) {
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue;
      let fx = this.wind * (b.shape === 'circle' ? b.r * 2 : b.w) * 0.02;
      let fy = this.gravity * b.mass;
      if (b.lift) fy -= b.lift;
      if (b.thrust > 0) {
        // Rocket thrust pushes along the body's up axis at 2600 px/s^2.
        fx += Math.sin(b.angle) * 2600 * b.mass;
        fy -= Math.cos(b.angle) * 2600 * b.mass;
      }
      b.vx += fx * b.invMass * dt;
      b.vy += fy * b.invMass * dt;
      // Gentle air drag keeps towers from jittering forever; balloons drag much harder
      // so their lift settles into a slow float instead of a launch.
      b.vx *= 0.999; b.vy *= 0.999; b.angVel *= 0.998;
      if (b.kind === 'balloon') { b.vy *= Math.max(0, 1 - 14 * dt); b.vx *= Math.max(0, 1 - 3 * dt); }
      if (b.motor !== 0) {
        const target = b.motor * 9;
        b.angVel += (target - b.angVel) * Math.min(1, dt * 6);
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
    }
    // Springs pull as forces, so they stay visibly bouncy.
    for (const j of this.joints) {
      if (j.kind !== 'spring') continue;
      const [ax, ay] = anchorPoint(j.a, j.ax, j.ay);
      const [bx, by] = anchorPoint(j.b, j.bx, j.by);
      let dx = bx - ax, dy = by - ay;
      const dist = Math.hypot(dx, dy) || 0.001;
      dx /= dist; dy /= dist;
      const stretch = dist - j.rest;
      const rvx = j.b.vx - j.a.vx, rvy = j.b.vy - j.a.vy;
      const damping = (rvx * dx + rvy * dy) * 6;
      const f = stretch * 900 - damping;
      wake(j.a); wake(j.b);
      if (!j.a.isStatic) { j.a.vx += f * dx * j.a.invMass * dt; j.a.vy += f * dy * j.a.invMass * dt; }
      if (!j.b.isStatic) { j.b.vx -= f * dx * j.b.invMass * dt; j.b.vy -= f * dy * j.b.invMass * dt; }
    }
  }

  detect() {
    const contacts = [];
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) {
      for (let k = i + 1; k < list.length; k++) {
        const a = list[i], b = list[k];
        if (a.isStatic && b.isStatic) continue;
        if (a.sleeping && b.sleeping) continue;
        const ra = a.shape === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
        const rb = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) continue;
        const m = collide(a, b);
        if (m) contacts.push(m);
      }
    }
    return contacts;
  }

  updateSleep(dt) {
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed < SLEEP_SPEED && Math.abs(b.angVel) < SLEEP_SPIN && b.thrust <= 0 && b.motor === 0) {
        b.sleepTimer += dt;
        if (b.sleepTimer > SLEEP_TIME) {
          b.sleeping = true;
          b.vx = 0; b.vy = 0; b.angVel = 0;
        }
      } else {
        b.sleepTimer = 0;
      }
    }
  }
}

export { wake, anchorPoint };
