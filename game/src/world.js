// world.js — the three mail sorties: palettes, weather, ring courses and runways.
// Everything is data plus small pure helpers; no drawing and no flight physics here.

export const MISSIONS = [
  {
    id: 'dawn-valley',
    name: 'Dawn Valley Run',
    tagline: 'Eight rings over a waking river valley, then home to Runway 09.',
    difficulty: 'EASY',
    rings: 8,
    courseLength: 9200,          // metres from spawn to the runway threshold
    startAlt: 420,               // metres above the valley floor
    startSpeed: 96,              // knots
    fuel: 100,
    wind: 2,                     // knots of crosswind, gusting
    gust: 1.5,
    terrain: 90,                 // ridge height either side of the valley, metres
    ringRadius: 46,
    parTime: 150,
    palette: {
      skyTop: '#2b4a7a', skyMid: '#7fa8c9', skyLow: '#f6c98b', sun: '#ffe9b8',
      far: '#5d7ea6', mid: '#476b57', near: '#2f5240', floor: '#7d9b5a',
      floorAlt: '#93ad68', river: '#bfe3ef', cloud: 'rgba(255,244,224,0.85)',
      ring: '#ffd166', ringNext: '#fff3c4', accent: '#ffb454', night: 0,
    },
  },
  {
    id: 'ember-canyon',
    name: 'Ember Canyon Mail',
    tagline: 'Ten low rings threaded through a red-rock canyon at sunset.',
    difficulty: 'MEDIUM',
    rings: 10,
    courseLength: 10800,
    startAlt: 300,
    startSpeed: 104,
    fuel: 88,
    wind: 7,
    gust: 5,
    terrain: 260,
    ringRadius: 40,
    parTime: 165,
    palette: {
      skyTop: '#3a2a5e', skyMid: '#b85c5e', skyLow: '#ff9e5e', sun: '#ffd9a0',
      far: '#7a4a52', mid: '#8a4f3a', near: '#5e3428', floor: '#a06a44',
      floorAlt: '#b57e50', river: '#f2c48d', cloud: 'rgba(255,205,170,0.8)',
      ring: '#7ef0d4', ringNext: '#d8fff4', accent: '#7ef0d4', night: 0.25,
    },
  },
  {
    id: 'aurora-night',
    name: 'Aurora Night Landing',
    tagline: 'Six rings under the aurora, a crosswind, and a lit strip in the snow.',
    difficulty: 'HARD',
    rings: 6,
    courseLength: 8600,
    startAlt: 520,
    startSpeed: 92,
    fuel: 72,
    wind: 11,
    gust: 7,
    terrain: 150,
    ringRadius: 42,
    parTime: 145,
    palette: {
      skyTop: '#050a1e', skyMid: '#0d2340', skyLow: '#1d4a5e', sun: '#e8f4ff',
      far: '#27435e', mid: '#1d3547', near: '#14242f', floor: '#cfe0ea',
      floorAlt: '#b9cfdd', river: '#8fd8e8', cloud: 'rgba(190,220,240,0.55)',
      ring: '#8affc1', ringNext: '#e2ffef', accent: '#8affc1', night: 1,
    },
  },
];

// Deterministic pseudo-random from a seed, so a course is the same every flight.
export function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Build the ring course for a mission: rings strung along the course with
// lateral and altitude offsets the pilot must hunt for, never impossibly far
// from the previous one.
export function buildCourse(mission, seed = 7) {
  const rnd = seededRandom(seed * 977 + mission.rings * 131);
  const rings = [];
  let lateral = 0;
  let alt = mission.startAlt;
  for (let i = 0; i < mission.rings; i++) {
    const t = (i + 1) / (mission.rings + 1);
    lateral = clamp(lateral + (rnd() - 0.5) * 520, -420, 420);
    alt = clamp(alt + (rnd() - 0.5) * 300, 150, 760);
    rings.push({
      dist: mission.courseLength * t,
      lateral,
      alt,
      radius: mission.ringRadius,
      taken: false,
      missed: false,
      quality: 0,
    });
  }
  return {
    rings,
    runway: {
      dist: mission.courseLength,
      lateral: 0,
      heading: 90,
      length: 1400,
      width: 90,
    },
  };
}

// Ridge height under the aircraft: low over the valley centre line, rising
// steeply toward the walls. Used for terrain collision and the radar altimeter.
export function terrainHeight(mission, lateral, dist) {
  const wall = Math.pow(Math.min(1, Math.abs(lateral) / 900), 2.2);
  const undulation = 18 * Math.sin(dist / 700) + 12 * Math.sin(dist / 263 + 1.7);
  return Math.max(0, mission.terrain * wall + undulation * wall);
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Shortest signed turn from one heading to another, in degrees.
export function headingDelta(from, to) {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

export function compassName(heading) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(((heading % 360) + 360) % 360 / 45) % 8];
}
