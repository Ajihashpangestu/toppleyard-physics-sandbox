// Canvas renderer: sky, hills, the yard, every part with its own drawn style, joints, and
// particles. The HTML bars carry text and buttons; this file only paints the playfield.

import { FIELD, PALETTE, FONT } from './config.js';
import { boxCorners, anchorPoint } from './physics.js';

const CLOUDS = [[140, 70, 46], [420, 46, 34], [760, 84, 52], [1080, 52, 38], [930, 130, 26]];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.65, PALETTE.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sun with a soft halo.
  ctx.fillStyle = 'rgba(255,217,77,0.35)';
  ctx.beginPath(); ctx.arc(1170, 86, 52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath(); ctx.arc(1170, 86, 34, 0, Math.PI * 2); ctx.fill();
  // Clouds drift slowly; in shot mode time is fixed, so frames stay reproducible.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const [cx, cy, r] of CLOUDS) {
    const x = ((cx + time * 4) % (FIELD.width + 160)) - 80;
    ctx.beginPath();
    ctx.arc(x, cy, r * 0.55, 0, Math.PI * 2);
    ctx.arc(x + r * 0.5, cy + 4, r * 0.42, 0, Math.PI * 2);
    ctx.arc(x - r * 0.5, cy + 5, r * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Two hill layers.
  ctx.fillStyle = PALETTE.hillFar;
  ctx.beginPath();
  ctx.moveTo(0, FIELD.groundY);
  ctx.quadraticCurveTo(240, 470, 520, FIELD.groundY);
  ctx.quadraticCurveTo(820, 440, 1100, FIELD.groundY);
  ctx.quadraticCurveTo(1220, 520, 1280, FIELD.groundY);
  ctx.fill();
  ctx.fillStyle = PALETTE.hillNear;
  ctx.beginPath();
  ctx.moveTo(0, FIELD.groundY);
  ctx.quadraticCurveTo(360, 540, 720, FIELD.groundY);
  ctx.quadraticCurveTo(1020, 560, 1280, FIELD.groundY);
  ctx.fill();
}

function drawGround(ctx, body) {
  const [x1, y1] = [body.x - body.w / 2, body.y - body.h / 2];
  ctx.fillStyle = PALETTE.ground;
  ctx.fillRect(x1, y1, body.w, body.h);
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(x1, y1, body.w, 12);
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let x = Math.max(0, x1 + 14); x < Math.min(FIELD.width, x1 + body.w); x += 46) {
    ctx.fillRect(x, y1 + 26, 18, 4);
  }
}

function drawJoint(ctx, j) {
  const [ax, ay] = anchorPoint(j.a, j.ax, j.ay);
  const [bx, by] = anchorPoint(j.b, j.bx, j.by);
  if (j.kind === 'rope') {
    ctx.strokeStyle = PALETTE.rope;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    const sag = Math.max(0, (j.rest - Math.hypot(bx - ax, by - ay)) * 0.25);
    ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (j.kind === 'spring') {
    ctx.strokeStyle = PALETTE.spring;
    ctx.lineWidth = 3;
    const dx = bx - ax, dy = by - ay;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist, uy = dy / dist;
    const px = -uy, py = ux;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    const coils = 9;
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const off = (i % 2 === 0 ? 1 : -1) * 8;
      ctx.lineTo(ax + dx * t + px * off, ay + dy * t + py * off);
    }
    ctx.lineTo(bx, by);
    ctx.stroke();
  } else {
    ctx.strokeStyle = PALETTE.pin;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = PALETTE.text;
  ctx.lineWidth = 1.5;
  for (const [x, y] of [[ax, ay], [bx, by]]) {
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function drawBody(ctx, b, time) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  // Pop-in scale for freshly spawned parts.
  const age = time - b.born;
  if (age < 0.16) {
    const s = 0.7 + (age / 0.16) * 0.3;
    ctx.scale(s, s);
  }
  if (b.kind === 'crate') {
    ctx.fillStyle = b.crown ? PALETTE.crown : PALETTE.crate;
    ctx.strokeStyle = b.crown ? PALETTE.crownEdge : PALETTE.crateEdge;
    ctx.lineWidth = 3;
    roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 4);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-b.w / 2 + 4, -b.h / 2 + 4); ctx.lineTo(b.w / 2 - 4, b.h / 2 - 4);
    ctx.moveTo(b.w / 2 - 4, -b.h / 2 + 4); ctx.lineTo(-b.w / 2 + 4, b.h / 2 - 4);
    ctx.stroke();
    if (b.crown) {
      ctx.fillStyle = PALETTE.crownEdge;
      ctx.beginPath();
      ctx.moveTo(-12, -b.h / 2 - 2); ctx.lineTo(-12, -b.h / 2 - 12); ctx.lineTo(-4, -b.h / 2 - 5);
      ctx.lineTo(0, -b.h / 2 - 14); ctx.lineTo(4, -b.h / 2 - 5); ctx.lineTo(12, -b.h / 2 - 12);
      ctx.lineTo(12, -b.h / 2 - 2); ctx.closePath(); ctx.fill();
    }
  } else if (b.kind === 'plank') {
    ctx.fillStyle = PALETTE.plank;
    ctx.strokeStyle = PALETTE.plankEdge;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 3);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,104,58,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-b.w / 2 + 8, -2); ctx.lineTo(b.w / 2 - 8, -2);
    ctx.moveTo(-b.w / 2 + 14, 3); ctx.lineTo(b.w / 2 - 14, 3);
    ctx.stroke();
    ctx.fillStyle = PALETTE.plankEdge;
    for (const nx of [-b.w / 2 + 9, b.w / 2 - 9]) {
      ctx.beginPath(); ctx.arc(nx, 0, 2.4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (b.kind === 'ball') {
    const grad = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.35, b.r * 0.2, 0, 0, b.r);
    grad.addColorStop(0, '#ff9a8a');
    grad.addColorStop(1, PALETTE.ball);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b23a32';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, b.r - 1, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(0, 0, b.r * 0.62, 0.4, 2.4); ctx.stroke();
  } else if (b.kind === 'wheel') {
    ctx.fillStyle = PALETTE.wheel;
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#dfe9f2';
    ctx.beginPath(); ctx.arc(0, 0, b.r * 0.66, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.wheel;
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
      ctx.lineTo(Math.cos(a) * b.r * 0.62, Math.sin(a) * b.r * 0.62);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.pin;
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
  } else if (b.kind === 'rocket') {
    if (b.thrust > 0) {
      const flicker = 26 + Math.sin(time * 40 + b.id) * 7;
      ctx.fillStyle = '#ffb03a';
      ctx.beginPath();
      ctx.moveTo(-8, b.h / 2); ctx.lineTo(0, b.h / 2 + flicker); ctx.lineTo(8, b.h / 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff7a45';
      ctx.beginPath();
      ctx.moveTo(-5, b.h / 2); ctx.lineTo(0, b.h / 2 + flicker * 0.62); ctx.lineTo(5, b.h / 2);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = PALETTE.rocketFin;
    ctx.beginPath();
    ctx.moveTo(-b.w / 2, b.h / 2); ctx.lineTo(-b.w / 2 - 9, b.h / 2); ctx.lineTo(-b.w / 2, b.h / 2 - 20);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(b.w / 2, b.h / 2); ctx.lineTo(b.w / 2 + 9, b.h / 2); ctx.lineTo(b.w / 2, b.h / 2 - 20);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.rocket;
    ctx.strokeStyle = '#9db2c8';
    ctx.lineWidth = 2;
    roundRect(ctx, -b.w / 2, -b.h / 2 + 10, b.w, b.h - 10, 7);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.rocketFin;
    ctx.beginPath();
    ctx.moveTo(-b.w / 2, -b.h / 2 + 12); ctx.lineTo(0, -b.h / 2 - 6); ctx.lineTo(b.w / 2, -b.h / 2 + 12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4fc3f7';
    ctx.beginPath(); ctx.arc(0, -4, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9db2c8'; ctx.stroke();
  } else if (b.kind === 'bomb') {
    ctx.fillStyle = PALETTE.bomb;
    ctx.beginPath(); ctx.arc(0, 2, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(-6, -4, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6b48';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -b.r); ctx.quadraticCurveTo(6, -b.r - 8, 11, -b.r - 9); ctx.stroke();
    if (b.fuse > 0) {
      ctx.fillStyle = '#ffb03a';
      ctx.beginPath(); ctx.arc(11, -b.r - 9, 3.4 + Math.sin(time * 30) * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `800 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(Math.ceil(b.fuse), 0, 7);
    }
  } else if (b.kind === 'balloon') {
    const grad = ctx.createRadialGradient(-7, -9, 4, 0, 0, b.r + 4);
    grad.addColorStop(0, '#ffc09a');
    grad.addColorStop(1, PALETTE.balloon);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, -3, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d95f2e';
    ctx.beginPath();
    ctx.moveTo(-4, b.r - 4); ctx.lineTo(4, b.r - 4); ctx.lineTo(0, b.r + 3);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-6, -9, 7, 0.6, 2.2); ctx.stroke();
  } else if (b.kind === 'wall') {
    ctx.fillStyle = PALETTE.wall;
    ctx.strokeStyle = '#66788f';
    ctx.lineWidth = 2.5;
    roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 3);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.5;
    for (let x = -b.w / 2 + 16; x < b.w / 2 - 6; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, -b.h / 2 + 3); ctx.lineTo(x, b.h / 2 - 3); ctx.stroke();
    }
  }
  ctx.restore();
}

/** Draw the whole playfield for `game`. `ui` carries drag/ghost state from input.js. */
export function draw(ctx, game, ui) {
  const time = game.world.time;
  drawSky(ctx, time);
  // Challenge markers under the bodies.
  if (game.scene === 'bridge' && game.flagX) {
    const base = FIELD.groundY - 120; // the right bank's top
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(game.flagX, base); ctx.lineTo(game.flagX, base - 90); ctx.stroke();
    ctx.fillStyle = '#e5534b';
    ctx.beginPath();
    ctx.moveTo(game.flagX, base - 90);
    ctx.lineTo(game.flagX + 44, base - 76);
    ctx.lineTo(game.flagX, base - 62);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('GOAL', game.flagX + 10, base - 100);
  }
  if (game.scene === 'rocket' && game.altitudeY) {
    ctx.strokeStyle = '#e5534b';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.moveTo(40, game.altitudeY); ctx.lineTo(FIELD.width - 40, game.altitudeY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e5534b';
    ctx.font = `800 14px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('LIFT THE PAYLOAD ABOVE THIS LINE', 48, game.altitudeY - 10);
  }
  for (const b of game.world.bodies) if (b.kind === 'ground') drawGround(ctx, b);
  for (const j of game.world.joints) drawJoint(ctx, j);
  for (const b of game.world.bodies) if (b.kind !== 'ground') drawBody(ctx, b, time);
  // Drag spring line.
  if (ui && ui.dragBody) {
    ctx.strokeStyle = 'rgba(23,35,59,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(ui.mouseX, ui.mouseY);
    ctx.lineTo(ui.dragBody.x, ui.dragBody.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Link-tool first pick highlight.
  if (ui && ui.linkFirst) {
    ctx.strokeStyle = PALETTE.pin;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ui.linkFirst.x, ui.linkFirst.y, 30 + Math.sin(time * 6) * 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Ghost preview while sizing a plank or wall.
  if (ui && ui.ghost) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.translate(ui.ghost.x, ui.ghost.y);
    ctx.rotate(ui.ghost.angle);
    ctx.fillStyle = ui.ghost.kind === 'wall' ? PALETTE.wall : PALETTE.plank;
    roundRect(ctx, -ui.ghost.w / 2, -ui.ghost.h / 2, ui.ghost.w, ui.ghost.h, 3);
    ctx.fill();
    ctx.restore();
  }
  // Particles on top.
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
