// aircraft.js — the mail plane's flight model: throttle, pitch, bank, stall,
// fuel, damage, ring scoring and the landing judgement. Pure state stepping;
// render.js and hud.js only read the result.

import { clamp, terrainHeight } from './world.js';

export const STALL_SPEED = 54;      // knots
export const MAX_SPEED = 168;
export const CEILING = 1400;        // metres

export function newFlight(mission, course) {
  return {
    dist: 0,                        // metres along the course
    lateral: 0,                     // metres right of the centre line
    alt: mission.startAlt,
    speed: mission.startSpeed,
    heading: 90,                    // course runs east
    pitch: 0,                       // degrees, + nose up
    roll: 0,                        // degrees, + bank right
    throttle: 0.62,
    fuel: mission.fuel,
    damage: 0,                      // 0..100
    gear: false,
    flaps: 0,                       // 0, 1 or 2 stages
    verticalSpeed: 0,               // m/s
    time: 0,
    score: 0,
    ringsHit: 0,
    stalled: false,
    warning: '',
    message: '',
    messageTime: 0,
    outcome: null,                  // null | 'landed' | 'crashed'
    outcomeReason: '',
    landingGrade: '',
    gustPhase: Math.random() * 10,
    course,
    mission,
  };
}

// controls: { pitch: -1..1, roll: -1..1, throttleDelta: -1..1 }
export function stepFlight(f, controls, dt) {
  if (f.outcome) return f;
  const m = f.mission;
  f.time += dt;
  f.gustPhase += dt;

  // Throttle and fuel. An empty tank means a glider with opinions.
  f.throttle = clamp(f.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  const burn = f.fuel > 0 ? (0.16 + f.throttle * 0.5) : 0;
  f.fuel = Math.max(0, f.fuel - burn * dt);
  const power = f.fuel > 0 ? f.throttle : 0;

  // Pitch and roll answer slower at low speed, crisper when fast.
  const authority = clamp(f.speed / 110, 0.35, 1.25);
  const targetPitch = controls.pitch * 17;
  const targetRoll = controls.roll * 52;
  f.pitch += clamp(targetPitch - f.pitch, -38 * authority * dt, 38 * authority * dt);
  f.roll += clamp(targetRoll - f.roll, -95 * authority * dt, 95 * authority * dt);
  if (controls.pitch === 0) f.pitch *= Math.pow(0.35, dt);
  if (controls.roll === 0) f.roll *= Math.pow(0.22, dt);

  // Speed: thrust against drag, gravity along the flight path, flap drag.
  const drag = 0.0016 * f.speed * f.speed + f.flaps * 1.1 + (f.gear ? 0.9 : 0);
  const thrust = power * 26;
  const gravity = -Math.sin(f.pitch * Math.PI / 180) * 34;
  f.speed = clamp(f.speed + (thrust - drag + gravity) * dt, 0, MAX_SPEED + 30);

  // Stall: too slow with the nose up, the wing lets go and the nose drops.
  f.stalled = f.speed < STALL_SPEED && f.pitch > -4;
  if (f.stalled) {
    f.pitch -= 26 * dt;
    f.roll += Math.sin(f.gustPhase * 7) * 14 * dt;
  }

  // Heading follows bank; the course only advances while roughly eastbound,
  // so a pilot who turns around really does fly back down the valley.
  const turnRate = Math.tan(f.roll * Math.PI / 180) * 22 * clamp(f.speed / 100, 0.4, 1.4);
  f.heading = (f.heading + turnRate * dt + 360) % 360;
  const rad = (f.heading - 90) * Math.PI / 180;
  const groundSpeed = f.speed * 0.514;                    // knots to m/s
  f.dist += Math.cos(rad) * groundSpeed * dt;
  f.lateral += Math.sin(rad) * groundSpeed * dt;

  // Crosswind and gusts shove the plane sideways; more when slow.
  const gust = Math.sin(f.gustPhase * 0.9) * m.gust + Math.sin(f.gustPhase * 2.7) * m.gust * 0.4;
  f.lateral += (m.wind + gust) * 0.514 * dt * clamp(120 / Math.max(40, f.speed), 0.7, 1.6);
  f.windNow = m.wind + gust;

  // Climb and sink from pitch and speed; flaps buy lift at low speed.
  const lift = clamp((f.speed - 46) / 60, 0, 1.15) + f.flaps * 0.14;
  f.verticalSpeed = Math.sin(f.pitch * Math.PI / 180) * groundSpeed * lift
    - (f.stalled ? 4.5 : 0) - Math.max(0, 62 - f.speed) * 0.09;
  // Ground effect: the wing cushions the last metres, so a flare can grease it.
  if (f.alt < 14 && f.verticalSpeed < 0 && !f.stalled) f.verticalSpeed *= 0.5;
  f.alt += f.verticalSpeed * dt;
  if (f.alt > CEILING) { f.alt = CEILING; f.pitch = Math.min(f.pitch, 0); }

  scoreRings(f);
  checkGround(f);
  updateWarnings(f);
  if (f.messageTime > 0) f.messageTime -= dt;
  return f;
}

function scoreRings(f) {
  for (const ring of f.course.rings) {
    if (ring.taken || ring.missed) continue;
    if (f.dist >= ring.dist) {
      const dy = f.alt - ring.alt;
      const dx = f.lateral - ring.lateral;
      const off = Math.hypot(dx, dy);
      if (off <= ring.radius) {
        ring.taken = true;
        ring.quality = 1 - off / ring.radius;
        f.ringsHit += 1;
        const points = Math.round(120 + ring.quality * 180);
        f.score += points;
        say(f, ring.quality > 0.82 ? `Dead centre! +${points}` : `Ring ${f.ringsHit} threaded +${points}`);
      } else if (off <= ring.radius * 1.35) {
        ring.missed = true;
        f.damage = clamp(f.damage + 9, 0, 100);
        say(f, 'Clipped the ring — airframe damage!');
      } else {
        ring.missed = true;
        say(f, 'Ring missed');
      }
    }
  }
}

function checkGround(f) {
  const ground = terrainHeight(f.mission, f.lateral, f.dist);
  const runway = f.course.runway;
  const overRunway = f.dist > runway.dist - 60 && f.dist < runway.dist + runway.length
    && Math.abs(f.lateral - runway.lateral) < runway.width / 2;
  f.agl = f.alt - (overRunway ? 0 : ground);

  if (f.alt > Math.max(ground, 0) + 1.5) return;

  // Touching down: judge it like a check pilot would.
  const sink = -f.verticalSpeed;
  const aligned = Math.abs(((f.heading - runway.heading + 540) % 360) - 180) < 24
    || Math.abs(f.heading - runway.heading) < 24;
  if (overRunway && f.gear && aligned && f.speed < 108 && sink < 7.5 && Math.abs(f.roll) < 14) {
    f.outcome = 'landed';
    const softness = clamp(1 - sink / 7.5, 0, 1);
    const centre = clamp(1 - Math.abs(f.lateral) / (runway.width / 2), 0, 1);
    const speedScore = clamp(1 - Math.abs(f.speed - 68) / 45, 0, 1);
    const landingPoints = Math.round(150 + softness * 220 + centre * 130 + speedScore * 100);
    f.score += landingPoints;
    f.landingGrade = landingPoints > 520 ? 'GREASED IT' : landingPoints > 420 ? 'SMOOTH'
      : landingPoints > 320 ? 'FIRM' : 'HEAVY — but down';
    f.outcomeReason = `Touchdown at ${Math.round(f.speed)} kt, sink ${sink.toFixed(1)} m/s. Landing +${landingPoints}.`;
    f.alt = 0;
    return;
  }
  f.outcome = 'crashed';
  f.alt = Math.max(0, ground);
  f.outcomeReason = !overRunway
    ? (ground > 40 ? 'Flew into the ridge. The valley walls are not a suggestion.' : 'Came down in the rough, short of the strip.')
    : !f.gear ? 'Belly landing with the gear up. The mail is fine; the plane is not.'
    : !aligned ? 'Touched down sideways across the strip.'
    : f.speed >= 108 ? `Too fast at ${Math.round(f.speed)} kt — ran out of runway and luck.`
    : `Slammed in at ${sink.toFixed(1)} m/s sink.`;
  f.damage = 100;
}

function updateWarnings(f) {
  if (f.damage >= 100 && !f.outcome) {
    f.outcome = 'crashed';
    f.outcomeReason = 'Airframe gave up. Too many hard knocks on one sortie.';
    return;
  }
  f.warning = f.stalled ? 'STALL'
    : f.fuel <= 0 ? 'TANK EMPTY — GLIDE!'
    : f.fuel < 14 ? 'LOW FUEL'
    : f.agl < 60 && !f.gear && f.dist > f.course.runway.dist - 2600 ? 'GEAR!'
    : f.agl < 45 && f.verticalSpeed < -4 ? 'SINK RATE'
    : f.damage > 65 ? 'AIRFRAME CRITICAL'
    : '';
}

export function say(f, text) {
  f.message = text;
  f.messageTime = 2.6;
}

// Final tally shown on the debrief card.
export function debrief(f) {
  const m = f.mission;
  const timeBonus = f.outcome === 'landed'
    ? Math.max(0, Math.round((m.parTime - f.time) * 2)) : 0;
  const fuelBonus = f.outcome === 'landed' ? Math.round(f.fuel * 2) : 0;
  const damagePenalty = Math.round(f.damage * 3);
  return {
    ringPoints: f.score - (f.outcome === 'landed' ? 0 : 0),
    timeBonus,
    fuelBonus,
    damagePenalty,
    total: Math.max(0, f.score + timeBonus + fuelBonus - damagePenalty),
    stars: f.outcome !== 'landed' ? 0
      : f.ringsHit === m.rings && f.damage < 15 ? 3
      : f.ringsHit >= Math.ceil(m.rings * 0.7) ? 2 : 1,
  };
}
