// hud.js — everything drawn over the world: compass strip, speed and altitude
// tapes, throttle/fuel/damage bars, course minimap, warnings, the mission
// board and the debrief card. Reads flight state, never changes it.

import { VIEW_W, VIEW_H, roundRect } from './render.js';
import { clamp, compassName, headingDelta } from './world.js';
import { STALL_SPEED, debrief } from './aircraft.js';

const INK = '#f2f7fc';
const PANEL = 'rgba(9,15,26,0.62)';

export function drawHud(ctx, f, camera, time) {
  drawCompass(ctx, f);
  drawTape(ctx, 26, VIEW_H / 2 - 150, 'KT', f.speed, 20, STALL_SPEED, '#ffd166');
  drawTape(ctx, VIEW_W - 96, VIEW_H / 2 - 150, 'ALT m', f.alt, 100, null, '#8affc1');
  drawObjective(ctx, f);
  if (camera !== 'cockpit') {
    drawSystems(ctx, f);
    drawMinimap(ctx, f);
  }
  drawFlightPathMarker(ctx, f);
  if (f.warning && Math.sin(time * 7) > -0.35) {
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(120,10,10,0.72)';
    const w = ctx.measureText(f.warning).width + 44;
    roundRect(ctx, VIEW_W / 2 - w / 2, 96, w, 46, 10);
    ctx.fill();
    ctx.fillStyle = '#ffe1dc';
    ctx.fillText(f.warning, VIEW_W / 2, 129);
  }
  if (f.messageTime > 0) {
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.globalAlpha = clamp(f.messageTime, 0, 1);
    ctx.fillStyle = PANEL;
    const w = ctx.measureText(f.message).width + 40;
    roundRect(ctx, VIEW_W / 2 - w / 2, VIEW_H - 168, w, 40, 10);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(f.message, VIEW_W / 2, VIEW_H - 141);
    ctx.globalAlpha = 1;
  }
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(242,247,252,0.75)';
  ctx.fillText(camera === 'cockpit' ? 'COCKPIT · C chase view' : 'CHASE · C cockpit view', VIEW_W - 24, 34);
}

function drawCompass(ctx, f) {
  const w = 460;
  const x0 = VIEW_W / 2 - w / 2;
  ctx.fillStyle = PANEL;
  roundRect(ctx, x0, 16, w, 44, 10);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x0, 16, w, 44, 10);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const heading = Math.round((f.heading + d) / 5) * 5;
    const x = VIEW_W / 2 + headingDelta(f.heading, heading) * 3.6;
    const norm = ((heading % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(242,247,252,0.7)';
    ctx.lineWidth = norm % 30 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 48);
    ctx.lineTo(x, norm % 30 === 0 ? 36 : 42);
    ctx.stroke();
    if (norm % 45 === 0) {
      ctx.fillStyle = INK;
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText(compassName(norm), x, 33);
    } else if (norm % 30 === 0) {
      ctx.fillStyle = 'rgba(242,247,252,0.8)';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(String(norm / 10).padStart(2, '0'), x, 33);
    }
  }
  // Bug for the next ring or the runway.
  const target = nextTarget(f);
  if (target) {
    const bearing = 90 + Math.atan2(target.lateral - f.lateral, Math.max(1, target.dist - f.dist)) * 180 / Math.PI;
    const x = VIEW_W / 2 + clamp(headingDelta(f.heading, bearing), -62, 62) * 3.6;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(x, 54); ctx.lineTo(x - 7, 62); ctx.lineTo(x + 7, 62);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2, 62); ctx.lineTo(VIEW_W / 2 - 8, 50); ctx.lineTo(VIEW_W / 2 + 8, 50);
  ctx.closePath(); ctx.fill();
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.fillText(`${String(Math.round(f.heading)).padStart(3, '0')}°`, VIEW_W / 2, 84);
}

export function nextTarget(f) {
  return f.course.rings.find((r) => !r.taken && !r.missed) || f.course.runway;
}

function drawTape(ctx, x, y, label, value, step, dangerBelow, accent) {
  const h = 300;
  const w = 70;
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x, y, w, h, 10);
  ctx.clip();
  ctx.textAlign = 'center';
  const pxPerUnit = label === 'KT' ? 3.1 : 0.62;
  const first = Math.floor((value - h / 2 / pxPerUnit) / step) * step;
  for (let v = first; v < value + h / 2 / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    ctx.strokeStyle = dangerBelow !== null && v <= dangerBelow ? '#ff6b5e' : 'rgba(242,247,252,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + w - 18, yy);
    ctx.lineTo(x + w - 6, yy);
    ctx.stroke();
    ctx.fillStyle = dangerBelow !== null && v <= dangerBelow ? '#ffb3ab' : INK;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(String(v), x + 24, yy + 5);
  }
  ctx.restore();
  // Current value box in the middle.
  ctx.fillStyle = '#0a1220';
  roundRect(ctx, x - 4, y + h / 2 - 19, w + 8, 38, 8);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  roundRect(ctx, x - 4, y + h / 2 - 19, w + 8, 38, 8);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), x + w / 2, y + h / 2 + 7);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(label, x + w / 2, y - 8);
}

function drawObjective(ctx, f) {
  const m = f.mission;
  const target = nextTarget(f);
  const isRunway = target === f.course.runway;
  const distLeft = Math.max(0, Math.round(target.dist - f.dist));
  ctx.fillStyle = PANEL;
  roundRect(ctx, 22, 16, 330, 104, 12);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(m.name.toUpperCase(), 40, 44);
  ctx.fillStyle = INK;
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`Rings ${f.ringsHit} / ${m.rings}    Score ${f.score}`, 40, 70);
  ctx.fillText(isRunway
    ? `Land on Runway 09 · ${distLeft} m`
    : `Next ring ${distLeft} m · ${Math.round(target.alt)} m alt`, 40, 94);
  ctx.fillStyle = 'rgba(242,247,252,0.75)';
  ctx.font = '600 13px system-ui, sans-serif';
  const mins = Math.floor(f.time / 60);
  const secs = String(Math.floor(f.time % 60)).padStart(2, '0');
  ctx.fillText(`Time ${mins}:${secs} · par ${Math.floor(m.parTime / 60)}:${String(m.parTime % 60).padStart(2, '0')} · wind ${Math.round(f.windNow || m.wind)} kt`, 40, 114);
}

function drawSystems(ctx, f) {
  const x = 22;
  const y = VIEW_H - 148;
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, 252, 128, 12);
  ctx.fill();
  bar(ctx, x + 16, y + 18, 'THROTTLE', f.throttle, '#ffd166');
  bar(ctx, x + 16, y + 48, 'FUEL', f.fuel / 100, f.fuel < 14 ? '#ff6b5e' : '#8affc1');
  bar(ctx, x + 16, y + 78, 'DAMAGE', f.damage / 100, f.damage > 60 ? '#ff6b5e' : '#f2a65a');
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = f.gear ? '#8affc1' : 'rgba(242,247,252,0.55)';
  ctx.fillText(f.gear ? 'GEAR DOWN' : 'GEAR UP', x + 16, y + 116);
  ctx.fillStyle = f.flaps ? '#8affc1' : 'rgba(242,247,252,0.55)';
  ctx.fillText(`FLAPS ${f.flaps}/2`, x + 112, y + 116);
  ctx.fillStyle = 'rgba(242,247,252,0.8)';
  ctx.fillText(`V/S ${f.verticalSpeed >= 0 ? '+' : ''}${f.verticalSpeed.toFixed(1)}`, x + 182, y + 116);
}

function bar(ctx, x, y, label, frac, color) {
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(242,247,252,0.85)';
  ctx.fillText(label, x, y + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x + 78, y - 7, 138, 13, 6);
  ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) {
    roundRect(ctx, x + 78, y - 7, Math.max(8, 138 * clamp(frac, 0, 1)), 13, 6);
    ctx.fill();
  }
}

function drawMinimap(ctx, f) {
  const w = 252;
  const h = 128;
  const x = VIEW_W - w - 22;
  const y = VIEW_H - h - 20;
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(242,247,252,0.85)';
  ctx.fillText('COURSE', x + 14, y + 20);
  const plotX = (dist) => x + 16 + (dist / (f.mission.courseLength + 1400)) * (w - 32);
  const plotY = (lat) => y + h / 2 + 8 - clamp(lat, -700, 700) / 700 * (h / 2 - 26);
  ctx.strokeStyle = 'rgba(242,247,252,0.35)';
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(plotX(0), plotY(0));
  for (const ring of f.course.rings) ctx.lineTo(plotX(ring.dist), plotY(ring.lateral));
  ctx.lineTo(plotX(f.course.runway.dist), plotY(0));
  ctx.stroke();
  ctx.setLineDash([]);
  for (const ring of f.course.rings) {
    ctx.fillStyle = ring.taken ? '#8affc1' : ring.missed ? '#ff6b5e' : '#ffd166';
    ctx.beginPath();
    ctx.arc(plotX(ring.dist), plotY(ring.lateral), 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f2f7fc';
  ctx.fillRect(plotX(f.course.runway.dist) - 2, plotY(0) - 12, 16, 24);
  ctx.fillStyle = '#0a1220';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillText('09', plotX(f.course.runway.dist) + 1, plotY(0) + 4);
  // Aircraft triangle, rotated to heading.
  ctx.save();
  ctx.translate(plotX(clamp(f.dist, 0, f.mission.courseLength + 1400)), plotY(f.lateral));
  ctx.rotate((f.heading - 90) * Math.PI / 180);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(9, 0); ctx.lineTo(-7, -6); ctx.lineTo(-4, 0); ctx.lineTo(-7, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawFlightPathMarker(ctx, f) {
  const cx = VIEW_W / 2;
  const cy = VIEW_H * 0.46 - clamp(f.verticalSpeed, -14, 14) * 4;
  ctx.strokeStyle = 'rgba(138,255,193,0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 15, cy);
  ctx.moveTo(cx + 15, cy); ctx.lineTo(cx + 30, cy);
  ctx.moveTo(cx, cy - 24); ctx.lineTo(cx, cy - 15);
  ctx.stroke();
  // Pitch ladder ticks.
  ctx.strokeStyle = 'rgba(242,247,252,0.4)';
  ctx.lineWidth = 2;
  for (const deg of [-10, -5, 5, 10]) {
    const y = VIEW_H * 0.46 - (deg - f.pitch) * 7;
    const w = deg % 10 === 0 ? 64 : 40;
    ctx.beginPath();
    ctx.moveTo(cx - w - 46, y); ctx.lineTo(cx - 46, y);
    ctx.moveTo(cx + 46, y); ctx.lineTo(cx + w + 46, y);
    ctx.stroke();
  }
}

// ---- Menu and debrief -------------------------------------------------------

export function drawMenu(ctx, missions, selected, best) {
  ctx.fillStyle = 'rgba(6,10,20,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('✉  THE NORTHERN MAIL SERVICE PRESENTS', VIEW_W / 2, 78);
  ctx.fillStyle = INK;
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('AURORA MAIL RUN', VIEW_W / 2, 148);
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(242,247,252,0.92)';
  ctx.fillText('Thread the rings, mind the fuel and the weather, and bring her home to Runway 09.', VIEW_W / 2, 184);

  missions.forEach((m, i) => {
    const w = 356;
    const x = VIEW_W / 2 - (w * 3 + 36) / 2 + i * (w + 18);
    const y = 224;
    const h = 252;
    ctx.fillStyle = i === selected ? 'rgba(16,28,46,0.92)' : 'rgba(10,17,30,0.78)';
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = i === selected ? m.palette.accent : 'rgba(242,247,252,0.25)';
    ctx.lineWidth = i === selected ? 3.5 : 1.5;
    roundRect(ctx, x, y, w, h, 16);
    ctx.stroke();
    // Mini sky swatch in the mission's own colours.
    const g = ctx.createLinearGradient(x, y + 16, x, y + 96);
    g.addColorStop(0, m.palette.skyTop);
    g.addColorStop(0.6, m.palette.skyMid);
    g.addColorStop(1, m.palette.skyLow);
    ctx.fillStyle = g;
    roundRect(ctx, x + 16, y + 16, w - 32, 78, 10);
    ctx.fill();
    ctx.strokeStyle = m.palette.ringNext;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + 55, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff6e8';
    ctx.beginPath();
    ctx.moveTo(x + w / 2 - 44, y + 82);
    ctx.lineTo(x + w / 2, y + 66);
    ctx.lineTo(x + w / 2 + 44, y + 82);
    ctx.lineTo(x + w / 2 + 10, y + 88);
    ctx.lineTo(x + w / 2 - 10, y + 88);
    ctx.closePath(); ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.fillText(`${i + 1}. ${m.name}`, x + 20, y + 132);
    ctx.fillStyle = m.palette.accent;
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(`${m.difficulty} · ${m.rings} RINGS · WIND ${m.wind} KT · FUEL ${m.fuel}%`, x + 20, y + 156);
    ctx.fillStyle = 'rgba(242,247,252,0.88)';
    ctx.font = '500 15.5px system-ui, sans-serif';
    wrapText(ctx, m.tagline, x + 20, y + 182, w - 40, 21);
    if (best[m.id]) {
      ctx.fillStyle = '#ffd166';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(`Best: ${best[m.id]} pts`, x + 20, y + h - 18);
    }
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('Press 1–3 or click a sortie, then ENTER to take off', VIEW_W / 2, 528);
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(242,247,252,0.88)';
  ctx.fillText('Steer: ← → ↑ ↓ or WASD (pull ↓ to climb) · hold mouse to steer · Throttle: SHIFT / CTRL', VIEW_W / 2, 562);
  ctx.fillText('G gear · F flaps · C camera · P pause · M mute · R restart', VIEW_W / 2, 590);
  ctx.fillStyle = '#ffd166';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Slow + nose-up = stall. Gear down, under 108 kt, gentle sink — that is a landing.', VIEW_W / 2, 626);
}

export function drawDebrief(ctx, f) {
  const d = debrief(f);
  const landed = f.outcome === 'landed';
  ctx.fillStyle = 'rgba(6,10,20,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 560;
  const h = 430;
  const x = VIEW_W / 2 - w / 2;
  const y = VIEW_H / 2 - h / 2;
  ctx.fillStyle = 'rgba(12,20,34,0.95)';
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = landed ? '#8affc1' : '#ff6b5e';
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 18);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = landed ? '#8affc1' : '#ff8a7a';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(landed ? `✉ MAIL DELIVERED` : 'SORTIE LOST', VIEW_W / 2, y + 66);
  if (landed) {
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(`${f.landingGrade}  ${'★'.repeat(d.stars)}${'☆'.repeat(3 - d.stars)}`, VIEW_W / 2, y + 102);
  }
  ctx.fillStyle = 'rgba(242,247,252,0.92)';
  ctx.font = '500 16.5px system-ui, sans-serif';
  wrapText(ctx, f.outcomeReason, VIEW_W / 2, y + 136, w - 90, 22, true);

  const rows = [
    [`Rings threaded`, `${f.ringsHit} / ${f.mission.rings}`],
    [`Flight score`, `${f.score}`],
    [`Time bonus`, `+${d.timeBonus}`],
    [`Fuel remaining bonus`, `+${d.fuelBonus}`],
    [`Damage penalty (${Math.round(f.damage)}%)`, `−${d.damagePenalty}`],
  ];
  ctx.font = '600 18px system-ui, sans-serif';
  rows.forEach(([label, value], i) => {
    const ry = y + 196 + i * 32;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(242,247,252,0.85)';
    ctx.fillText(label, x + 70, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.fillText(value, x + w - 70, ry);
  });
  ctx.strokeStyle = 'rgba(242,247,252,0.3)';
  ctx.beginPath();
  ctx.moveTo(x + 60, y + 352);
  ctx.lineTo(x + w - 60, y + 352);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillText('TOTAL', x + 70, y + 388);
  ctx.textAlign = 'right';
  ctx.fillText(`${d.total} pts`, x + w - 70, y + 388);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('ENTER fly again · ESC mission board', VIEW_W / 2, y + h + 38);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(6,10,20,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('P resume · R restart sortie · ESC mission board', VIEW_W / 2, VIEW_H / 2 + 34);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, centre = false) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, centre ? x : x, yy);
      line = word;
      yy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}
