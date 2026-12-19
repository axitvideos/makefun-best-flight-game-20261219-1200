// render.js — draws the world: sky, sun or aurora, layered ridges, the valley
// floor rushing underneath, target rings, the runway, and the mail plane in
// chase view or from the cockpit. Canvas 2D pseudo-3D, no assets.

import { clamp, lerp, seededRandom } from './world.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

const stars = (() => {
  const rnd = seededRandom(4242);
  return Array.from({ length: 220 }, () => ({ x: rnd(), y: rnd() * 0.62, r: rnd() * 1.6 + 0.4, tw: rnd() * 6 }));
})();
const clouds = (() => {
  const rnd = seededRandom(9182);
  return Array.from({ length: 26 }, () => ({
    x: rnd() * 2 - 0.5, y: 0.08 + rnd() * 0.4, s: 0.6 + rnd() * 1.5, drift: 0.4 + rnd(),
  }));
})();

// Project a course-space point (ahead metres, lateral metres, altitude metres)
// into screen space relative to the aircraft. Returns null behind the camera.
export function project(f, ahead, lateral, alt) {
  if (ahead < 12) return null;
  const scale = 620 / ahead;
  const horizon = VIEW_H * 0.46 - f.pitch * 7;
  return {
    x: VIEW_W / 2 + (lateral - f.lateral) * scale * 2.1,
    y: horizon + (f.alt - alt) * scale * 2.1,
    scale,
  };
}

export function drawScene(ctx, f, camera, time) {
  const p = f.mission.palette;
  const horizon = VIEW_H * 0.46 - f.pitch * 7;
  ctx.save();
  // The whole world rolls against the bank, the way a real horizon does.
  ctx.translate(VIEW_W / 2, horizon);
  ctx.rotate(-f.roll * Math.PI / 180 * 0.55);
  ctx.translate(-VIEW_W / 2, -horizon);

  drawSky(ctx, p, horizon, time, f);
  drawRidges(ctx, f, horizon);
  drawValleyFloor(ctx, f, horizon);
  drawRunway(ctx, f);
  drawRings(ctx, f, time);
  drawClouds(ctx, f, horizon, time);
  ctx.restore();

  if (camera === 'cockpit') drawCockpit(ctx, f);
  else drawPlaneChase(ctx, f, time);
}

function drawSky(ctx, p, horizon, time, f) {
  const g = ctx.createLinearGradient(0, -160, 0, horizon + 60);
  g.addColorStop(0, p.skyTop);
  g.addColorStop(0.55, p.skyMid);
  g.addColorStop(1, p.skyLow);
  ctx.fillStyle = g;
  ctx.fillRect(-320, -320, VIEW_W + 640, horizon + 380);

  if (p.night > 0.4) {
    ctx.fillStyle = '#ffffff';
    for (const s of stars) {
      ctx.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + s.tw))) * p.night;
      ctx.beginPath();
      ctx.arc(s.x * VIEW_W, s.y * VIEW_H, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawAurora(ctx, time);
  }

  // Sun low over the valley (a pale moon on the night sortie).
  const sunX = VIEW_W * 0.72 - (f.heading - 90) * 4;
  const sunY = horizon - (p.night > 0.4 ? 210 : 96);
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
  glow.addColorStop(0, p.sun);
  glow.addColorStop(0.18, p.night > 0.4 ? 'rgba(210,235,255,0.5)' : 'rgba(255,214,150,0.75)');
  glow.addColorStop(1, 'rgba(255,214,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = p.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, p.night > 0.4 ? 24 : 34, 0, Math.PI * 2);
  ctx.fill();
  if (p.night > 0.4) {
    ctx.fillStyle = 'rgba(160,190,215,0.5)';
    ctx.beginPath(); ctx.arc(sunX - 8, sunY - 5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sunX + 9, sunY + 8, 3.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawAurora(ctx, time) {
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = -80; x <= VIEW_W + 80; x += 32) {
      const y = 66 + band * 44 + Math.sin(x / 260 + time * 0.35 + band * 1.4) * 34
        + Math.sin(x / 97 - time * 0.6) * 10;
      if (x === -80) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = band === 1 ? 'rgba(120,255,190,0.34)' : 'rgba(90,220,200,0.2)';
    ctx.lineWidth = 34 - band * 8;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

// Three ridge layers, each a seeded skyline that slides with heading and
// progress; nearer layers are darker and taller.
function drawRidges(ctx, f, horizon) {
  const p = f.mission.palette;
  const layers = [
    { color: p.far, base: 8, amp: 120, par: 0.6, seed: 11 },
    { color: p.mid, base: 26, amp: 170, par: 1.5, seed: 23 },
    { color: p.near, base: 58, amp: 230, par: 3.4, seed: 37 },
  ];
  for (const layer of layers) {
    const rnd = seededRandom(layer.seed);
    const peaks = Array.from({ length: 42 }, () => 0.25 + rnd() * 0.95);
    const shift = ((f.heading - 90) * layer.par * 3 + f.dist * layer.par * 0.012) % 160;
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(-340, horizon + 90);
    for (let i = 0; i <= 42; i++) {
      const x = -340 + i * ((VIEW_W + 680) / 42) - shift;
      const peak = peaks[i % peaks.length];
      const sideBoost = Math.pow(Math.abs(x - VIEW_W / 2) / (VIEW_W / 2), 1.6);
      const y = horizon + layer.base - peak * layer.amp * (0.35 + sideBoost)
        * (f.mission.terrain / 200 + 0.55);
      ctx.lineTo(x, y);
      ctx.lineTo(x + (VIEW_W + 680) / 84, horizon + layer.base - peak * layer.amp * 0.3);
    }
    ctx.lineTo(VIEW_W + 340, horizon + 90);
    ctx.closePath();
    ctx.fill();
    // Snow or sunlit caps on the far layer.
    if (layer.seed === 11 && f.mission.palette.night > 0.4) {
      ctx.fillStyle = 'rgba(235,245,255,0.8)';
      for (let i = 0; i <= 42; i += 3) {
        const x = -340 + i * ((VIEW_W + 680) / 42) - shift;
        const peak = peaks[i % peaks.length];
        const sideBoost = Math.pow(Math.abs(x - VIEW_W / 2) / (VIEW_W / 2), 1.6);
        const y = horizon + layer.base - peak * layer.amp * (0.35 + sideBoost) * 1.3;
        ctx.beginPath();
        ctx.moveTo(x - 13, y + 16); ctx.lineTo(x, y); ctx.lineTo(x + 13, y + 16);
        ctx.lineTo(x + 4, y + 10); ctx.lineTo(x, y + 15); ctx.lineTo(x - 5, y + 9);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

// The valley floor: perspective bands of field colour, a winding river, and
// scattered farm lights or trees streaming past to sell the speed.
function drawValleyFloor(ctx, f, horizon) {
  const p = f.mission.palette;
  const g = ctx.createLinearGradient(0, horizon, 0, VIEW_H + 200);
  g.addColorStop(0, p.floorAlt);
  g.addColorStop(1, p.floor);
  ctx.fillStyle = g;
  ctx.fillRect(-340, horizon + 34, VIEW_W + 680, VIEW_H - horizon + 260);

  const vanishX = VIEW_W / 2 - f.lateral * 0.35 - (f.heading - 90) * 6;
  // Field bands converging on the vanishing point.
  for (let i = 0; i < 15; i++) {
    const ahead = 90 * Math.pow(1.42, i) + (f.dist % 128);
    const pt = project(f, ahead, f.lateral, 0);
    if (!pt) continue;
    const y = Math.min(VIEW_H + 160, pt.y);
    ctx.strokeStyle = i % 2 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = Math.max(1, pt.scale * 26);
    ctx.beginPath();
    ctx.moveTo(-340, y + (VIEW_W / 2 + 340) * 0.02);
    ctx.lineTo(VIEW_W + 340, y - (VIEW_W / 2 + 340) * 0.02);
    ctx.stroke();
  }
  // The river, a bright ribbon meandering down the valley centre.
  ctx.beginPath();
  for (let i = 14; i >= 0; i--) {
    const ahead = 70 * Math.pow(1.45, i);
    const riverLat = Math.sin((f.dist + ahead) / 900) * 260;
    const pt = project(f, ahead, riverLat, 0);
    if (!pt) continue;
    const y = Math.min(VIEW_H + 120, pt.y);
    if (i === 14) ctx.moveTo(pt.x, y); else ctx.lineTo(pt.x, y);
  }
  ctx.strokeStyle = p.river;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Ground detail streaming past: trees by day, farm lights by night.
  const rnd = seededRandom(555);
  const spots = Array.from({ length: 90 }, () => ({ d: rnd() * 4200, lat: (rnd() - 0.5) * 2600 }));
  for (const s of spots) {
    const ahead = ((s.d - f.dist) % 4200 + 4200) % 4200 + 40;
    const pt = project(f, ahead, s.lat, 0);
    if (!pt || pt.y > VIEW_H + 60 || pt.x < -80 || pt.x > VIEW_W + 80) continue;
    const size = clamp(pt.scale * 15, 1, 17);
    if (p.night > 0.4) {
      ctx.fillStyle = 'rgba(255,205,120,0.95)';
      ctx.beginPath(); ctx.arc(pt.x, pt.y - size * 0.4, Math.max(1.2, size * 0.16), 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = p.near;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - size * 1.7);
      ctx.lineTo(pt.x - size * 0.55, pt.y);
      ctx.lineTo(pt.x + size * 0.55, pt.y);
      ctx.closePath(); ctx.fill();
    }
  }
  void vanishX;
}

function drawRunway(ctx, f) {
  const runway = f.course.runway;
  const aheadNear = runway.dist - f.dist;
  const aheadFar = runway.dist + runway.length - f.dist;
  if (aheadFar < 20 || aheadNear > 4500) return;
  const p = f.mission.palette;
  const nearL = project(f, Math.max(30, aheadNear), runway.lateral - runway.width / 2, 0);
  const nearR = project(f, Math.max(30, aheadNear), runway.lateral + runway.width / 2, 0);
  const farL = project(f, aheadFar, runway.lateral - runway.width / 2, 0);
  const farR = project(f, aheadFar, runway.lateral + runway.width / 2, 0);
  if (!nearL || !nearR || !farL || !farR) return;

  ctx.fillStyle = p.night > 0.4 ? '#2a3442' : '#3c4148';
  ctx.beginPath();
  ctx.moveTo(nearL.x, Math.min(VIEW_H + 120, nearL.y));
  ctx.lineTo(nearR.x, Math.min(VIEW_H + 120, nearR.y));
  ctx.lineTo(farR.x, farR.y);
  ctx.lineTo(farL.x, farL.y);
  ctx.closePath(); ctx.fill();

  // Threshold bars, centreline dashes and edge lights.
  ctx.fillStyle = '#f4f6f8';
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const x = lerp(nearL.x, nearR.x, 0.08 + t * 0.84);
    const w = Math.max(1.5, (nearR.x - nearL.x) * 0.07);
    ctx.fillRect(x - w / 2, Math.min(VIEW_H + 100, nearL.y) - Math.max(2, nearL.scale * 60), w, Math.max(2, nearL.scale * 60));
  }
  for (let d = 120; d < runway.length; d += 180) {
    const a = project(f, aheadNear + d, 0, 0);
    const b = project(f, aheadNear + d + 80, 0, 0);
    if (!a || !b) continue;
    ctx.strokeStyle = 'rgba(244,246,248,0.9)';
    ctx.lineWidth = Math.max(1, a.scale * 9);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let d = 0; d <= runway.length; d += 140) {
    for (const side of [-1, 1]) {
      const pt = project(f, aheadNear + d, side * runway.width / 2, 0);
      if (!pt) continue;
      ctx.fillStyle = p.night > 0.4 ? '#ffe9a8' : '#fff6d8';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, clamp(pt.scale * 7, 1.2, 6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // PAPI-style approach lights: two white, two red when on the glide path.
  const papi = project(f, aheadNear, -runway.width * 0.85, 0);
  if (papi && aheadNear > 60) {
    const onPath = Math.abs(f.alt - aheadNear * 0.052) < 26;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < (onPath ? 2 : f.alt > aheadNear * 0.052 ? 4 : 0) ? '#ffffff' : '#ff4444';
      ctx.beginPath();
      ctx.arc(papi.x + i * clamp(papi.scale * 26, 3, 16), papi.y, clamp(papi.scale * 8, 1.4, 6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRings(ctx, f, time) {
  const p = f.mission.palette;
  const next = f.course.rings.find((r) => !r.taken && !r.missed);
  const sorted = [...f.course.rings].sort((a, b) => b.dist - a.dist);
  for (const ring of sorted) {
    const ahead = ring.dist - f.dist;
    if (ahead < 15 || ahead > 5200) continue;
    const pt = project(f, ahead, ring.lateral, ring.alt);
    if (!pt) continue;
    const r = ring.radius * pt.scale * 2.1;
    if (r < 3) continue;
    const isNext = ring === next;
    const pulse = isNext ? 1 + Math.sin(time * 4) * 0.045 : 1;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(1, 0.92);
    ctx.strokeStyle = ring.taken ? 'rgba(140,255,170,0.35)'
      : ring.missed ? 'rgba(255,110,110,0.3)'
      : isNext ? p.ringNext : p.ring;
    ctx.lineWidth = clamp(r * 0.09, 2, 15);
    ctx.shadowColor = isNext ? p.ring : 'transparent';
    ctx.shadowBlur = isNext ? 26 : 0;
    ctx.beginPath();
    ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
    ctx.stroke();
    // Segment ticks so the ring reads as a built gate, not a soap bubble.
    ctx.shadowBlur = 0;
    ctx.lineWidth = clamp(r * 0.05, 1.5, 8);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + time * (isNext ? 0.25 : 0);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
      ctx.lineTo(Math.cos(a) * r * 1.1, Math.sin(a) * r * 1.1);
      ctx.stroke();
    }
    ctx.restore();
    if (isNext && ahead > 240) {
      ctx.fillStyle = 'rgba(10,16,28,0.55)';
      const label = `${Math.round(ahead)} m`;
      ctx.font = '600 15px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 16;
      roundRect(ctx, pt.x - w / 2, pt.y - r - 34, w, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(label, pt.x, pt.y - r - 19);
    }
  }
}

function drawClouds(ctx, f, horizon, time) {
  const p = f.mission.palette;
  ctx.fillStyle = p.cloud;
  for (const c of clouds) {
    const x = ((c.x * VIEW_W - f.dist * 0.02 * c.drift - (f.heading - 90) * 3) % (VIEW_W + 500) + VIEW_W + 500) % (VIEW_W + 500) - 250;
    const y = horizon - 60 - c.y * 330 + f.pitch * 4;
    const s = c.s * 46;
    ctx.globalAlpha = 0.3;
    for (const [dx, dy, r] of [[0, 0, 1], [-0.8, 0.18, 0.7], [0.85, 0.15, 0.75], [0.2, -0.3, 0.65]]) {
      ctx.beginPath();
      ctx.ellipse(x + dx * s, y + dy * s * 0.4, s * r, s * r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  void time;
}

// The mail plane from behind and slightly above: cream fuselage, teal wings,
// spinning prop blur, gear and flaps that show their state, nav lights.
export function drawPlaneChase(ctx, f, time) {
  const cx = VIEW_W / 2;
  const cy = VIEW_H * 0.66 + Math.sin(time * 2.1) * 3;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.roll * Math.PI / 180 * 0.8);
  const bob = clamp(-f.pitch, -14, 14);
  ctx.translate(0, bob * 0.7);

  // Tailplane and fin first, behind the fuselage.
  ctx.fillStyle = '#1f7a72';
  ctx.beginPath();
  ctx.moveTo(-86, 34); ctx.lineTo(-30, 18); ctx.lineTo(30, 18); ctx.lineTo(86, 34);
  ctx.lineTo(78, 46); ctx.lineTo(-78, 46); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(-10, 30); ctx.lineTo(-2, -72); ctx.lineTo(14, -66); ctx.lineTo(12, 30); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff6e8';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('M', 3, -38);

  // Main wing, swept slightly, with flap sections that droop when set.
  const flapDrop = f.flaps * 7;
  ctx.fillStyle = '#249e92';
  ctx.beginPath();
  ctx.moveTo(-214, -10); ctx.lineTo(-58, -30); ctx.lineTo(58, -30); ctx.lineTo(214, -10);
  ctx.lineTo(208, 6 + flapDrop); ctx.lineTo(60, -6 + flapDrop); ctx.lineTo(-60, -6 + flapDrop);
  ctx.lineTo(-208, 6 + flapDrop); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.fillRect(-214, -12, 32, 15);
  ctx.fillRect(182, -12, 32, 15);
  ctx.strokeStyle = 'rgba(10,40,44,0.35)';
  ctx.lineWidth = 2;
  for (const x of [-170, -110, 110, 170]) {
    ctx.beginPath(); ctx.moveTo(x, -18 + Math.abs(x) * 0.045); ctx.lineTo(x, 2 + flapDrop); ctx.stroke();
  }
  // Nav lights: red left, green right, strobing white on the tail.
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath(); ctx.arc(-212, -2, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2ee66b';
  ctx.beginPath(); ctx.arc(212, -2, 5, 0, Math.PI * 2); ctx.fill();
  if (Math.sin(time * 6) > 0.72) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(5, -70, 5, 0, Math.PI * 2); ctx.fill();
  }

  // Fuselage tapering to the tail, canopy glass, mail stripe.
  const body = ctx.createLinearGradient(0, -46, 0, 44);
  body.addColorStop(0, '#fff6e8');
  body.addColorStop(0.55, '#f2dfc2');
  body.addColorStop(1, '#c9a87c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.bezierCurveTo(30, -48, 38, -14, 34, 16);
  ctx.bezierCurveTo(30, 40, 14, 52, 0, 54);
  ctx.bezierCurveTo(-14, 52, -30, 40, -34, 16);
  ctx.bezierCurveTo(-38, -14, -30, -48, 0, -52);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.fillRect(-34, 8, 68, 9);
  const glass = ctx.createLinearGradient(0, -48, 0, -8);
  glass.addColorStop(0, '#bfe6f5');
  glass.addColorStop(1, '#2c5a78');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -28, 21, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-7, -38, 6, 11, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Landing gear legs and wheels when down.
  if (f.gear) {
    ctx.strokeStyle = '#39424e';
    ctx.lineWidth = 6;
    for (const x of [-52, 52]) {
      ctx.beginPath(); ctx.moveTo(x * 0.55, 26); ctx.lineTo(x, 58); ctx.stroke();
      ctx.fillStyle = '#1c2129';
      ctx.beginPath(); ctx.ellipse(x, 64, 11, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9fb2c4';
      ctx.beginPath(); ctx.arc(x, 64, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#39424e';
    ctx.beginPath(); ctx.moveTo(0, 44); ctx.lineTo(0, 66); ctx.stroke();
    ctx.fillStyle = '#1c2129';
    ctx.beginPath(); ctx.ellipse(0, 71, 8, 10, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Propeller blur disc ahead of the nose, hinted at the top of the frame.
  ctx.strokeStyle = 'rgba(240,248,255,0.28)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(0, -56, 66, 13, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Speed streaks at the frame edges when fast.
  if (f.speed > 122) {
    ctx.strokeStyle = `rgba(255,255,255,${clamp((f.speed - 122) / 160, 0, 0.3)})`;
    ctx.lineWidth = 2;
    const rnd = seededRandom(Math.floor(time * 24));
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1;
      const x = VIEW_W / 2 + side * (430 + rnd() * 190);
      const y = rnd() * VIEW_H;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + side * 46, y + 8); ctx.stroke();
    }
  }
}

// Cockpit: glareshield, six lit gauges, yoke and the nose over the valley.
export function drawCockpit(ctx, f) {
  const p = f.mission.palette;
  // Nose and prop arc.
  ctx.fillStyle = '#e8d9bc';
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 120, VIEW_H * 0.78);
  ctx.quadraticCurveTo(VIEW_W / 2, VIEW_H * 0.66, VIEW_W / 2 + 120, VIEW_H * 0.78);
  ctx.lineTo(VIEW_W / 2 + 90, VIEW_H * 0.86);
  ctx.lineTo(VIEW_W / 2 - 90, VIEW_H * 0.86);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,255,0.3)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(VIEW_W / 2, VIEW_H * 0.72, 170, 30, 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  // Panel.
  const panelY = VIEW_H * 0.8;
  const panel = ctx.createLinearGradient(0, panelY, 0, VIEW_H);
  panel.addColorStop(0, '#2b3442');
  panel.addColorStop(1, '#141a24');
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  ctx.lineTo(0, panelY + 46);
  ctx.quadraticCurveTo(VIEW_W / 2, panelY - 38, VIEW_W, panelY + 46);
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelY + 46);
  ctx.quadraticCurveTo(VIEW_W / 2, panelY - 38, VIEW_W, panelY + 46);
  ctx.stroke();

  const gauges = [
    { label: 'KT', value: f.speed / 180 },
    { label: 'ALT', value: f.alt / 1400 },
    { label: 'HDG', value: (f.heading % 360) / 360 },
    { label: 'FUEL', value: f.fuel / 100 },
    { label: 'RPM', value: f.throttle },
    { label: 'DMG', value: f.damage / 100 },
  ];
  gauges.forEach((g, i) => {
    const x = VIEW_W / 2 - 330 + i * 132;
    const y = panelY + 74;
    ctx.fillStyle = '#0c1119';
    ctx.beginPath(); ctx.arc(x, y, 46, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5b6b7e';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (let t = 0; t <= 10; t++) {
      const a = Math.PI * 0.75 + t / 10 * Math.PI * 1.5;
      ctx.strokeStyle = t > 8 ? '#ff6b5e' : '#cfe0ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 36, y + Math.sin(a) * 36);
      ctx.lineTo(x + Math.cos(a) * 42, y + Math.sin(a) * 42);
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(g.value, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34);
    ctx.stroke();
    ctx.fillStyle = '#e8f2fa';
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(g.label, x, y + 30);
  });

  // Yoke that turns with the bank.
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H - 26);
  ctx.rotate(f.roll * Math.PI / 180 * 0.7);
  ctx.strokeStyle = '#0c1119';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(-74, -34); ctx.quadraticCurveTo(0, 6, 74, -34);
  ctx.stroke();
  ctx.restore();

  // Windshield posts.
  ctx.fillStyle = 'rgba(16,22,32,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(52, 0); ctx.lineTo(150, panelY + 30); ctx.lineTo(0, panelY + 60);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(VIEW_W, 0); ctx.lineTo(VIEW_W - 52, 0); ctx.lineTo(VIEW_W - 150, panelY + 30); ctx.lineTo(VIEW_W, panelY + 60);
  ctx.closePath(); ctx.fill();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
