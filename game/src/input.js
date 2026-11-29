// Pointer and keyboard input. Mouse: grab-and-fling with a spring, click to spawn, drag to
// size planks and walls, click two parts to link them. Keys: 1-9/0 tools, A/D drive,
// Space pause, G gravity, R reset. All coordinates are converted to the 1280x720 playfield.

import { FIELD, TOOLS } from './config.js';
import { wake } from './physics.js';

export function createInput(canvas, game, hooks) {
  const ui = {
    tool: 'grab',
    mouseX: 0, mouseY: 0,
    dragBody: null, dragDX: 0, dragDY: 0,
    linkFirst: null,
    ghost: null, ghostStart: null,
  };
  const keys = new Set();

  function toField(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * FIELD.width,
      y: (event.clientY - rect.top) / rect.height * FIELD.height,
    };
  }

  function bodyAt(x, y) {
    // Topmost dynamic body under the point (later bodies draw on top).
    const list = game.world.bodies;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      if (b.kind === 'ground') continue;
      const dx = x - b.x, dy = y - b.y;
      if (b.shape === 'circle') {
        if (dx * dx + dy * dy <= (b.r + 6) * (b.r + 6)) return b;
      } else {
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        if (Math.abs(lx) <= b.w / 2 + 4 && Math.abs(ly) <= b.h / 2 + 4) return b;
      }
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (event) => {
    hooks.onGesture();
    const { x, y } = toField(event);
    ui.mouseX = x; ui.mouseY = y;
    const tool = ui.tool;
    if (tool === 'grab') {
      const b = bodyAt(x, y);
      if (b && !b.isStatic) {
        ui.dragBody = b;
        ui.dragDX = b.x - x; ui.dragDY = b.y - y;
        wake(b);
        if (b.kind === 'rocket' && b.thrust <= 0) { b.thrust = 3.2; game.events.push('launch'); }
      }
    } else if (tool === 'plank' || tool === 'wall') {
      ui.ghostStart = { x, y };
      ui.ghost = { kind: tool, x, y, w: 60, h: tool === 'wall' ? 18 : 16, angle: 0 };
    } else if (tool === 'rope' || tool === 'spring' || tool === 'pin') {
      const b = bodyAt(x, y);
      if (b) {
        if (!ui.linkFirst) ui.linkFirst = b;
        else if (ui.linkFirst !== b) {
          game.world.addJoint(tool, ui.linkFirst, b);
          ui.linkFirst = null;
          game.events.push('pop');
        }
      } else ui.linkFirst = null;
    } else if (tool === 'erase') {
      const b = bodyAt(x, y);
      if (b && !b.isStatic) { game.burst(b.x, b.y, 10, '#dfe9f2', 120); game.world.remove(b); }
    } else {
      game.spawn(tool, x, y);
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const { x, y } = toField(event);
    ui.mouseX = x; ui.mouseY = y;
    if (ui.ghostStart && ui.ghost) {
      const dx = x - ui.ghostStart.x, dy = y - ui.ghostStart.y;
      ui.ghost.x = (x + ui.ghostStart.x) / 2;
      ui.ghost.y = (y + ui.ghostStart.y) / 2;
      ui.ghost.w = Math.max(40, Math.min(420, Math.hypot(dx, dy)));
      ui.ghost.angle = Math.atan2(dy, dx);
    }
  });

  canvas.addEventListener('pointerup', () => {
    if (ui.ghost && ui.ghostStart) {
      game.spawn(ui.ghost.kind, ui.ghost.x, ui.ghost.y, { w: ui.ghost.w, angle: ui.ghost.angle });
      ui.ghost = null; ui.ghostStart = null;
    }
    ui.dragBody = null;
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    keys.add(key);
    if (key === ' ') { event.preventDefault(); hooks.onPause(); }
    else if (key === 'g') hooks.onGravity();
    else if (key === 'r') hooks.onReset();
    else {
      const idx = '1234567890qwe'.indexOf(key);
      if (idx >= 0 && TOOLS[idx]) hooks.onTool(TOOLS[idx]);
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));

  /** Called every frame by main.js: drag spring + wheel drive. */
  function applyFrame(dt) {
    if (ui.dragBody) {
      const b = ui.dragBody;
      wake(b);
      const tx = ui.mouseX + ui.dragDX, ty = ui.mouseY + ui.dragDY;
      b.vx += ((tx - b.x) * 14 - b.vx * 2.2) * dt * 8;
      b.vy += ((ty - b.y) * 14 - b.vy * 2.2) * dt * 8;
      b.angVel *= 0.9;
    }
    const dir = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
    game.drive(dir);
  }

  return { ui, applyFrame };
}
