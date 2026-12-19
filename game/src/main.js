// main.js — Aurora Mail Run: game state, the frame loop, mission flow,
// screenshot poses, and wiring between input, physics, rendering and sound.

import { MISSIONS, buildCourse } from './world.js';
import { newFlight, stepFlight, say } from './aircraft.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { VIEW_W, VIEW_H, drawScene } from './render.js';
import { drawHud, drawMenu, drawDebrief, drawPaused } from './hud.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const game = {
  mode: 'menu',                 // menu | flying | paused | debrief
  selected: 0,
  camera: 'chase',
  flight: null,
  best: loadBest(),
  lastRingCount: 0,
  lastDamage: 0,
  warnCooldown: 0,
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('aurora-mail-best') || '{}'); }
  catch { return {}; }
}

function saveBest() {
  try { localStorage.setItem('aurora-mail-best', JSON.stringify(game.best)); } catch { /* private mode */ }
}

function startMission(index) {
  const mission = MISSIONS[index];
  const course = buildCourse(mission, 7);
  game.flight = newFlight(mission, course);
  game.selected = index;
  game.mode = 'flying';
  game.camera = 'chase';
  game.lastRingCount = 0;
  game.lastDamage = 0;
  say(game.flight, `${mission.name} — thread ${mission.rings} rings, then land on Runway 09`);
  status.textContent = `${mission.name}. ${mission.tagline}`;
  audio.unlock();
}

function backdropFlight(index) {
  const mission = MISSIONS[index];
  const f = newFlight(mission, buildCourse(mission, 7));
  f.dist = mission.courseLength * 0.34;
  f.alt = 430;
  f.speed = 104;
  f.roll = -9;
  f.pitch = 3;
  const next = f.course.rings.find((r) => r.dist > f.dist);
  if (next) { f.lateral = next.lateral - 60; f.alt = next.alt + 26; }
  f.ringsHit = 3;
  f.score = 640;
  f.time = 58;
  return f;
}

// Deterministic poses for the entry screenshots (?shot=cover|cockpit|canyon|menu).
function setupShot(name) {
  if (name === 'menu') {
    game.mode = 'menu';
    game.selected = 2;
    game.flight = backdropFlight(2);
  } else if (name === 'cockpit') {
    startMission(2);
    const f = game.flight;
    f.dist = f.mission.courseLength - 1500;
    f.alt = 150;
    f.speed = 82;
    f.throttle = 0.34;
    f.gear = true;
    f.flaps = 2;
    f.pitch = -3;
    f.roll = 4;
    f.ringsHit = 6;
    f.score = 1180;
    f.time = 121;
    for (const r of f.course.rings) r.taken = true;
    game.camera = 'cockpit';
    say(f, 'Runway 09 in sight — gear down, flaps full');
  } else if (name === 'canyon') {
    startMission(1);
    const f = game.flight;
    const ring = f.course.rings[4];
    f.dist = ring.dist - 620;
    f.lateral = ring.lateral - 90;
    f.alt = ring.alt + 30;
    f.speed = 112;
    f.roll = 16;
    f.pitch = 2;
    f.ringsHit = 4;
    f.score = 880;
    f.time = 74;
    f.fuel = 61;
    for (let i = 0; i < 4; i++) f.course.rings[i].taken = true;
    say(f, 'Canyon gate ahead — mind the gusts');
  } else { // cover
    startMission(0);
    const f = game.flight;
    const ring = f.course.rings[2];
    f.dist = ring.dist - 540;
    f.lateral = ring.lateral - 40;
    f.alt = ring.alt + 18;
    f.speed = 101;
    f.roll = -11;
    f.pitch = 4;
    f.ringsHit = 2;
    f.score = 470;
    f.time = 43;
    f.course.rings[0].taken = true;
    f.course.rings[1].taken = true;
    say(f, 'Ring 3 ahead — line her up');
  }
}

function handleActions() {
  for (const action of input.takeActions()) {
    audio.unlock();
    if (game.mode === 'menu') {
      if (action === 'Digit1') game.selected = 0;
      else if (action === 'Digit2') game.selected = 1;
      else if (action === 'Digit3') game.selected = 2;
      else if (action === 'ArrowLeft') game.selected = (game.selected + 2) % 3;
      else if (action === 'ArrowRight') game.selected = (game.selected + 1) % 3;
      else if (action === 'Enter' || action === 'Space') startMission(game.selected);
      else if (action === 'PointerDown') {
        const i = missionCardAt(input.pointer.x, input.pointer.y);
        if (i !== null) {
          if (i === game.selected) startMission(i);
          else { game.selected = i; audio.click(); }
        }
      }
    } else if (game.mode === 'flying' || game.mode === 'paused') {
      if (action === 'KeyC') game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
      else if (action === 'KeyG' && game.mode === 'flying') {
        game.flight.gear = !game.flight.gear;
        audio.gear();
        say(game.flight, game.flight.gear ? 'Gear down and locked' : 'Gear up');
      } else if (action === 'KeyF' && game.mode === 'flying') {
        game.flight.flaps = (game.flight.flaps + 1) % 3;
        audio.click();
        say(game.flight, game.flight.flaps ? `Flaps ${game.flight.flaps}` : 'Flaps up');
      } else if (action === 'KeyP') game.mode = game.mode === 'paused' ? 'flying' : 'paused';
      else if (action === 'KeyM') say(game.flight, audio.toggleMute() ? 'Sound off' : 'Sound on');
      else if (action === 'KeyR') startMission(game.selected);
      else if (action === 'Escape') { game.mode = 'menu'; game.flight = backdropFlight(game.selected); }
    } else if (game.mode === 'debrief') {
      if (action === 'Enter' || action === 'Space' || action === 'KeyR') startMission(game.selected);
      else if (action === 'Escape') { game.mode = 'menu'; game.flight = backdropFlight(game.selected); }
      else if (action === 'PointerDown') startMission(game.selected);
    }
  }
}

function missionCardAt(px, py) {
  const w = 356 / VIEW_W;
  const gap = 18 / VIEW_W;
  const x0 = 0.5 - (w * 3 + gap * 2) / 2;
  const y0 = 224 / VIEW_H;
  const h = 252 / VIEW_H;
  if (py < y0 || py > y0 + h) return null;
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * (w + gap);
    if (px >= x && px <= x + w) return i;
  }
  return null;
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

if (shot) setupShot(shot);
else game.flight = backdropFlight(0);

let last = performance.now();
let shotFrames = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = now / 1000;
  if (!shot) handleActions();
  else input.takeActions();

  const f = game.flight;
  if (game.mode === 'flying' && !shot) {
    stepFlight(f, input.controls(), dt);
    if (f.ringsHit > game.lastRingCount) {
      game.lastRingCount = f.ringsHit;
      const ring = f.course.rings[f.ringsHit - 1];
      audio.ring(ring ? ring.quality : 0.5);
    }
    if (f.damage > game.lastDamage) { game.lastDamage = f.damage; audio.clip(); }
    game.warnCooldown -= dt;
    if (f.warning && game.warnCooldown <= 0) { audio.warn(); game.warnCooldown = 1.1; }
    if (f.outcome) {
      game.mode = 'debrief';
      if (f.outcome === 'landed') {
        audio.touchdown(f.landingGrade !== 'HEAVY — but down');
        const total = f.score;
        if (!game.best[f.mission.id] || total > game.best[f.mission.id]) {
          game.best[f.mission.id] = total;
          saveBest();
        }
      } else audio.crash();
      status.textContent = `${f.outcome === 'landed' ? 'Mail delivered.' : 'Sortie lost.'} ${f.outcomeReason}`;
    }
  }
  audio.update(f.throttle, f.speed, game.mode === 'flying' && !f.outcome);

  // Letterbox the 1280x720 stage into the window.
  const scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - VIEW_W * scale) / 2, (canvas.height - VIEW_H * scale) / 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_W, VIEW_H);
  ctx.clip();

  if (game.mode === 'menu') {
    const backdrop = backdropFlight(game.selected);
    backdrop.roll = Math.sin(time * 0.4) * 7;
    drawScene(ctx, backdrop, 'chase', time);
    drawMenu(ctx, MISSIONS, game.selected, game.best);
  } else {
    drawScene(ctx, f, game.camera, time);
    drawHud(ctx, f, game.camera, time);
    if (game.mode === 'paused') drawPaused(ctx);
    if (game.mode === 'debrief') drawDebrief(ctx, f);
  }
  ctx.restore();

  if (shot && ++shotFrames === 4) window.__shotReady = true;
}
requestAnimationFrame(frame);
