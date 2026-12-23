// Track definitions and road building for Lantern Reef Kart GP.
//
// A track is a loop of fixed-length segments. Each segment carries a curve
// (how hard the road bends), the road height at both ends (hills), roadside
// scenery, and flags for item-box rows, boost pads and the glowing shortcut
// lane. Three hand-laid circuits ship with the game, each with its own
// palette, scenery set and corner rhythm.

export const SEGMENT_LENGTH = 200;   // world units per segment
export const ROAD_HALF_WIDTH = 1150; // world units from centre line to edge
export const RUMBLE_EVERY = 3;       // segments per red/white rumble band

/** Small deterministic PRNG so scenery is identical on every load. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Section shorthand: [enter, hold, leave, curve, hill]
// enter/hold/leave are segment counts, curve bends -6..6, hill is the total
// height gained across the section in world units.
export const TRACKS = [
  {
    id: 'lantern-reef',
    name: 'Lantern Reef',
    tagline: 'Sunset pier, coral bends, a glowing dock shortcut',
    laps: 3,
    seed: 1103,
    scenery: ['lantern', 'palm', 'coral', 'rock', 'lantern', 'palm'],
    shortcutAt: 0.62, // fraction of the lap where the dock lane opens
    palette: {
      skyTop: '#2b3a8f', skyMid: '#7a4fa3', skyLow: '#ff9a5c',
      sun: '#ffd98a', sunCore: '#fff3c4',
      far: '#4a3a7d', near: '#2e5f6e', sea: '#1d7f8c',
      grassA: '#2f9e6e', grassB: '#2a8f63',
      roadA: '#5b5f73', roadB: '#565a6e',
      rumbleA: '#f4f1e6', rumbleB: '#e64545',
      lane: '#ffe9a8', fog: '#c97b8a',
    },
    sections: [
      [25, 25, 25, 0, 0],      // start straight past the lanterns
      [30, 30, 30, 2, 900],    // gentle right climbing off the pier
      [25, 25, 25, -3, -500],  // left sweeper down to the coral
      [20, 20, 20, 4, 0],      // tight right hairpin
      [30, 30, 30, -2, 1400],  // long left up the headland
      [20, 20, 20, 5, -900],   // steep right drop (shortcut country)
      [25, 25, 25, -4, 300],   // left kink
      [30, 30, 30, 1, -300],   // easing right onto the home straight
    ],
  },
  {
    id: 'ember-dunes',
    name: 'Ember Dunes',
    tagline: 'Dusk desert, mesa slaloms, a cactus-cut shortcut',
    laps: 3,
    seed: 2207,
    scenery: ['cactus', 'mesa', 'rock', 'cactus', 'lantern', 'mesa'],
    shortcutAt: 0.38,
    palette: {
      skyTop: '#3a2a6e', skyMid: '#a03d63', skyLow: '#ff7e47',
      sun: '#ffb347', sunCore: '#ffe6b0',
      far: '#6e3455', near: '#8a4a3a', sea: '#c96f3f',
      grassA: '#e0a458', grassB: '#d6994e',
      roadA: '#6b5a52', roadB: '#65554e',
      rumbleA: '#fff2d9', rumbleB: '#d94f30',
      lane: '#ffd98a', fog: '#c96a5a',
    },
    sections: [
      [25, 25, 25, 0, 600],
      [20, 20, 20, -5, 0],     // hard left around the first mesa
      [25, 25, 25, 3, -800],
      [18, 18, 18, 6, 400],     // tightest right on the calendar
      [30, 30, 30, -1, 1600],  // climb to the dune crest
      [22, 22, 22, -4, -1400], // plunging left
      [25, 25, 25, 2, 0],
      [28, 28, 28, -2, -400],
    ],
  },
  {
    id: 'frostberry-pines',
    name: 'Frostberry Pines',
    tagline: 'Aurora night, snowy pines, boost-pad straights',
    laps: 3,
    seed: 3313,
    scenery: ['pine', 'crystal', 'pine', 'snowman', 'lantern', 'pine'],
    shortcutAt: -1, // no shortcut here; the boost pads are the fast line
    palette: {
      skyTop: '#0b1030', skyMid: '#173a5e', skyLow: '#2e7f86',
      sun: '#cfe8ff', sunCore: '#ffffff',
      far: '#1d2c52', near: '#24425e', sea: '#2a5f7a',
      grassA: '#dfeaf2', grassB: '#d2e2ee',
      roadA: '#4a5568', roadB: '#454f61',
      rumbleA: '#f4f8ff', rumbleB: '#3f7fd9',
      lane: '#bfe3ff', fog: '#5a7d9e',
    },
    sections: [
      [30, 30, 30, 0, 0],
      [25, 25, 25, 3, 1100],
      [20, 20, 20, -4, 0],
      [25, 25, 25, 2, -700],
      [20, 20, 20, -5, 900],
      [30, 30, 30, 4, -1200],
      [25, 25, 25, -2, 0],
      [25, 25, 25, 1, -100],
    ],
  },
];

/**
 * Build the segment loop for a track definition. Heights are eased so the
 * road rolls instead of stepping, and the loop is closed by easing the final
 * height back to the start height.
 */
export function buildTrack(def) {
  const segments = [];
  const rng = mulberry32(def.seed);
  let y = 0;

  const addSegment = (curve, y1, y2) => {
    const index = segments.length;
    segments.push({
      index,
      curve,
      y1, y2,
      z1: index * SEGMENT_LENGTH,
      z2: (index + 1) * SEGMENT_LENGTH,
      band: Math.floor(index / RUMBLE_EVERY) % 2,
      sprites: [],
      boxRow: false,
      boostPad: false,
      shortcut: false,
      startLine: index < 2,
      screen: null,
      clip: 0,
      fog: 0,
    });
  };

  const addRoad = (enter, hold, leave, curve, hill) => {
    const startY = y;
    const endY = y + hill;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      addSegment(easeInOut(0, curve, n / enter),
        easeInOut(startY, endY, n / total),
        easeInOut(startY, endY, (n + 1) / total));
    }
    for (let n = 0; n < hold; n++) {
      addSegment(curve,
        easeInOut(startY, endY, (enter + n) / total),
        easeInOut(startY, endY, (enter + n + 1) / total));
    }
    for (let n = 0; n < leave; n++) {
      addSegment(easeInOut(curve, 0, n / leave),
        easeInOut(startY, endY, (enter + hold + n) / total),
        easeInOut(startY, endY, (enter + hold + n + 1) / total));
    }
    y = endY;
  };

  for (const [enter, hold, leave, curve, hill] of def.sections) {
    addRoad(enter, hold, leave, curve, hill);
  }
  // Close the loop: ease whatever height remains back to zero over a short
  // run-in so the start/finish straight is seamless.
  const closing = 24;
  for (let n = 0; n < closing; n++) {
    addSegment(0, easeInOut(y, 0, n / closing), easeInOut(y, 0, (n + 1) / closing));
  }

  const count = segments.length;
  const length = count * SEGMENT_LENGTH;

  // Roadside scenery: a piece every few segments on alternating sides,
  // denser near the start so the grid photographs busy. Offsets are in
  // road-half-widths from the centre line.
  for (let i = 4; i < count; i++) {
    const seg = segments[i];
    if (i % 4 === 0 || rng() < 0.16) {
      const side = rng() < 0.5 ? -1 : 1;
      const kind = def.scenery[Math.floor(rng() * def.scenery.length)];
      // Mesas are backdrop, never roadside: keep them well clear of the road.
      const clear = kind === 'mesa' ? 3.1 + rng() * 1.4 : 1.55 + rng() * 1.5;
      seg.sprites.push({
        kind,
        offset: side * clear,
        scale: 0.8 + rng() * 0.7,
        flip: rng() < 0.5,
      });
    }
    if (i % 9 === 0) { // far backdrop pieces for depth
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({
        kind: def.scenery[Math.floor(rng() * def.scenery.length)],
        offset: side * (3.8 + rng() * 2.2),
        scale: 1.5 + rng() * 0.9,
        flip: rng() < 0.5,
      });
    }
  }
  // Start gantry posts and flags.
  segments[2].sprites.push({ kind: 'gantry', offset: 0, scale: 1, flip: false });

  // Item-box rows: three boxes across the road, spaced around the lap and
  // kept off the start straight so the opening lap is about driving.
  for (let i = 46; i < count - 18; i += 52) segments[i].boxRow = true;
  // Boost pads on the exits of the slower corners.
  for (let i = 70; i < count - 10; i += 88) segments[i].boostPad = true;

  // The shortcut: a glowing lane beyond the right edge for a stretch of
  // segments. Riding it advances progress faster (see race.js); a sign
  // marks where it opens so it can be found by trying.
  let shortcutStart = -1;
  let shortcutEnd = -1;
  if (def.shortcutAt >= 0) {
    shortcutStart = Math.floor(count * def.shortcutAt);
    shortcutEnd = shortcutStart + 46;
    for (let i = shortcutStart; i < shortcutEnd && i < count; i++) {
      segments[i].shortcut = true;
    }
    segments[Math.max(0, shortcutStart - 3)].sprites.push(
      { kind: 'shortcutSign', offset: 1.95, scale: 0.82, flip: false });
  }

  return {
    def, segments, count, length,
    shortcutStart, shortcutEnd,
    segmentAt(z) {
      const idx = ((Math.floor(z / SEGMENT_LENGTH) % count) + count) % count;
      return segments[idx];
    },
    /** Road height at distance z, interpolated inside its segment. */
    heightAt(z) {
      const seg = this.segmentAt(z);
      const t = clamp((z - seg.z1) / SEGMENT_LENGTH, 0, 1);
      // z wraps each lap; use the in-segment fraction only.
      const frac = ((z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH / SEGMENT_LENGTH;
      void t;
      return seg.y1 + (seg.y2 - seg.y1) * frac;
    },
    curveAt(z) { return this.segmentAt(z).curve; },
  };
}
