// Boot and main loop: builds the toolbar and dock buttons, wires input to the game, runs the
// fixed-step simulation, and keeps the HUD honest. With ?shot=<name> it stages one
// deterministic screenshot scene and draws a single frame instead of starting the loop.

import { FIELD, FONT, GRAVITIES, SCENES, STEP, TOOLS, TOOL_LABELS, BEST_KEY } from './config.js';
import { Game } from './world.js';
import { draw } from './render.js';
import { createInput } from './input.js';
import { ensureAudio, playCue } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1);
const game = new Game(seed);
try { game.best = Number(localStorage.getItem(BEST_KEY) || 0); } catch { game.best = 0; }

let paused = false;
let slowmo = false;
let gravityIndex = 0;

const CHALLENGE_TEXT = {
  tower: ['Tower Topple', 'Knock the golden crown crate to the ground'],
  bridge: ['Bridge Run', 'Build a bridge, then drive the cart to the flag (A/D)'],
  rocket: ['Rocket Lift', 'Click the rocket to light it — lift the payload over the line'],
  domino: ['Domino Run', 'Start the chain and bring the crown crate down'],
  free: ['Free Yard', 'No goal — build, link, launch and wreck'],
};

// Small inline icons for the toolbar (drawn, not emoji).
const ICONS = {
  grab: '<path d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3M3 12l3 3M21 12l-3-3m3 3-3 3" stroke="currentColor" fill="none" stroke-width="1.8"/>',
  crate: '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 4l16 16M20 4L4 20" stroke="currentColor" stroke-width="1.4"/>',
  plank: '<rect x="2" y="9" width="20" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  ball: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  wheel: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="1.4"/>',
  rocket: '<path d="M12 2c3 3 4.5 7 4.5 11l-4.5 3-4.5-3C7.5 9 9 5 12 2z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="9" r="1.8" fill="currentColor"/>',
  bomb: '<circle cx="11" cy="14" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14 8c1-2 3-3 5-3" stroke="currentColor" fill="none" stroke-width="1.6"/>',
  balloon: '<circle cx="12" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 17v4" stroke="currentColor" stroke-width="1.6"/>',
  rope: '<path d="M4 5c5 8 11 8 16 0" stroke="currentColor" fill="none" stroke-width="1.8" stroke-dasharray="3 2"/>',
  spring: '<path d="M3 12l3-5 3 10 3-10 3 10 3-10 3 5" stroke="currentColor" fill="none" stroke-width="1.8"/>',
  pin: '<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="currentColor" stroke-width="1.6"/>',
  wall: '<rect x="3" y="7" width="18" height="10" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 7v10M15 7v10" stroke="currentColor" stroke-width="1.2"/>',
  erase: '<path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2"/>',
};

const toolsEl = document.getElementById('tools');
const toolButtons = {};
const TOOL_KEYS = '1234567890QWE';
TOOLS.forEach((tool, i) => {
  const btn = document.createElement('button');
  btn.className = 'tool';
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[tool]}</svg>${TOOL_LABELS[tool]}<small>${TOOL_KEYS[i]}</small>`;
  btn.addEventListener('click', () => setTool(tool));
  toolsEl.appendChild(btn);
  toolButtons[tool] = btn;
});

function setTool(tool) {
  input.ui.tool = tool;
  input.ui.linkFirst = null;
  for (const [name, btn] of Object.entries(toolButtons)) btn.classList.toggle('active', name === tool);
}

const gravityEl = document.getElementById('gravity-btns');
const gravityButtons = {};
GRAVITIES.forEach((g, i) => {
  const btn = document.createElement('button');
  btn.textContent = g.label;
  btn.className = 'alt';
  btn.addEventListener('click', () => setGravity(i));
  gravityEl.appendChild(btn);
  gravityButtons[g.id] = btn;
});

function setGravity(i) {
  gravityIndex = i;
  game.world.gravity = GRAVITIES[i].value;
  for (const [id, btn] of Object.entries(gravityButtons)) btn.classList.toggle('active', id === GRAVITIES[i].id);
  for (const b of game.world.bodies) if (!b.isStatic) { b.sleeping = false; b.sleepTimer = 0; }
  updateEnvLine();
}

const sceneEl = document.getElementById('scene-btns');
const sceneButtons = {};
SCENES.forEach((s) => {
  const btn = document.createElement('button');
  btn.textContent = s.label;
  btn.className = 'alt';
  btn.addEventListener('click', () => loadScene(s.id));
  sceneEl.appendChild(btn);
  sceneButtons[s.id] = btn;
});

function loadScene(id) {
  game.loadScene(id);
  game.world.gravity = GRAVITIES[gravityIndex].value;
  game.world.wind = Number(document.getElementById('wind').value) * 3;
  for (const [name, btn] of Object.entries(sceneButtons)) btn.classList.toggle('active', name === id);
  const [name, goal] = CHALLENGE_TEXT[id];
  document.getElementById('challenge-name').textContent = name;
  document.getElementById('challenge-goal').textContent = goal;
  document.getElementById('status').textContent = `${name}: ${goal}`;
}

function updateEnvLine() {
  const wind = Number(document.getElementById('wind').value);
  const windText = wind === 0 ? 'calm' : wind > 0 ? `east ${wind}` : `west ${-wind}`;
  document.getElementById('stat-env').textContent = `Gravity: ${GRAVITIES[gravityIndex].label} · Wind: ${windText}`;
}

document.getElementById('wind').addEventListener('input', (e) => {
  game.world.wind = Number(e.target.value) * 3;
  updateEnvLine();
});
document.getElementById('btn-pause').addEventListener('click', () => setPaused(!paused));
document.getElementById('btn-slow').addEventListener('click', () => {
  slowmo = !slowmo;
  document.getElementById('btn-slow').classList.toggle('active', slowmo);
});
document.getElementById('btn-clear').addEventListener('click', () => game.world.clearDynamic());

function setPaused(value) {
  paused = value;
  document.getElementById('btn-pause').textContent = paused ? 'Play' : 'Pause';
  document.getElementById('btn-pause').classList.toggle('active', paused);
}

const input = createInput(canvas, game, {
  onGesture: () => ensureAudio(),
  onPause: () => setPaused(!paused),
  onGravity: () => setGravity((gravityIndex + 1) % GRAVITIES.length),
  onReset: () => loadScene(game.scene),
  onTool: (tool) => setTool(tool),
});

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = FIELD.width * dpr;
  canvas.height = FIELD.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function updateHud(fps) {
  document.getElementById('stat-score').textContent = game.challengeDone ? game.score : game.best;
  document.getElementById('stat-bodies').textContent = game.world.bodies.filter((b) => b.kind !== 'ground').length;
  document.getElementById('stat-fps').textContent = Math.round(fps);
  document.getElementById('challenge-bar').style.width = `${Math.round(game.progress * 100)}%`;
  const banner = document.getElementById('banner');
  if (game.banner) {
    banner.style.display = 'block';
    document.getElementById('banner-big').textContent = game.banner.big;
    document.getElementById('banner-sub').textContent = game.banner.sub;
  } else {
    banner.style.display = 'none';
  }
}

setTool('grab');
setGravity(0);
loadScene('tower');
updateHud(60);

const shot = params.get('shot');
if (shot) {
  const uiState = stageShot(shot, game);
  game.world.gravity = GRAVITIES[gravityIndex].value;
  const [name, goal] = CHALLENGE_TEXT[game.scene];
  document.getElementById('challenge-name').textContent = name;
  document.getElementById('challenge-goal').textContent = goal;
  for (const [n, btn] of Object.entries(sceneButtons)) btn.classList.toggle('active', n === game.scene);
  if (uiState.tool) setTool(uiState.tool);
  if (uiState.ghost) input.ui.ghost = uiState.ghost;
  updateHud(60);
  draw(ctx, game, input.ui);
  document.title = `Toppleyard — ${shot}`;
} else {
  let last = performance.now();
  let acc = 0;
  let fpsSmooth = 60;
  function frame(now) {
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (elapsed > 0) fpsSmooth = fpsSmooth * 0.92 + (1 / elapsed) * 0.08;
    if (!paused) {
      acc += elapsed * (slowmo ? 0.35 : 1);
      let guard = 0;
      while (acc >= STEP && guard < 5) {
        input.applyFrame(STEP);
        game.step(STEP);
        acc -= STEP;
        guard++;
      }
      if (guard === 5) acc = 0;
    }
    for (const cue of game.events.splice(0)) playCue(cue);
    if (game.challengeDone) {
      try { localStorage.setItem(BEST_KEY, String(game.best)); } catch { /* private mode */ }
    }
    draw(ctx, game, input.ui);
    updateHud(fpsSmooth);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
