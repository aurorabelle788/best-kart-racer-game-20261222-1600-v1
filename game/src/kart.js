// The eight racers and the kart state each one carries through a race.
//
// Every kart is the same shape of object whether a human or the AI drives
// it, so physics, items and rendering never special-case the player beyond
// reading its input. Colours are deliberately far apart so the field reads
// at a glance in a thumbnail.

export const RACERS = [
  { name: 'Pip',    colour: '#ff4757', trim: '#ffd166', helmet: '#fff3e0' }, // you
  { name: 'Miso',   colour: '#ffa502', trim: '#2f3542', helmet: '#ffeaa7' },
  { name: 'Juno',   colour: '#2ed573', trim: '#ffffff', helmet: '#dfe4ea' },
  { name: 'Basil',  colour: '#1e90ff', trim: '#ffd166', helmet: '#c7ecee' },
  { name: 'Tango',  colour: '#eccc68', trim: '#e84118', helmet: '#f5f6fa' },
  { name: 'Wren',   colour: '#a55eea', trim: '#7bed9f', helmet: '#f1f2f6' },
  { name: 'Pico',   colour: '#ff6b81', trim: '#1e90ff', helmet: '#ffffff' },
  { name: 'Sable',  colour: '#2f3542', trim: '#ff4757', helmet: '#a4b0be' },
];

export const PLAYER_INDEX = 0;
export const GRID_COLUMNS = [-0.45, 0.45]; // lateral grid slots, in road halves

/**
 * A fresh kart on the starting grid. `slot` is the grid position 0..7
 * (0 = pole); the player starts last so the whole field is in view at the
 * countdown and the race is a comeback drive.
 */
export function makeKart(racer, slot, isPlayer) {
  const row = Math.floor(slot / 2);
  return {
    racer,
    isPlayer,
    slot,
    // Position: z is total progress along the race (negative on the grid,
    // grows past the track length each lap); x is lateral, -1..1 on road.
    z: -900 - row * 620,
    x: GRID_COLUMNS[slot % 2],
    speed: 0,
    steer: 0,          // smoothed steering -1..1, also drives the lean
    driftDir: 0,       // -1/0/1 while drifting
    driftTime: 0,      // seconds held, decides the mini-turbo tier
    boostTime: 0,      // seconds of boost remaining
    boostPower: 0,     // extra top speed while boosting
    spinTime: 0,       // seconds of spin-out remaining (one spin per hit)
    spinAngle: 0,
    invulnTime: 0,     // brief grace after a spin so hits never chain
    shield: false,     // bubble shield up, blocks exactly one hit
    novaTime: 0,       // Nova Bloom invincibility remaining
    item: null,        // item id held, ready to use
    rouletteTime: 0,   // item roulette still spinning
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: Infinity,
    finished: false,
    finishTime: 0,
    position: slot + 1,
    offRoad: false,
    onShortcut: false,
    bumpCooldown: 0,
    // AI personality, filled in by ai.js for computer racers.
    ai: null,
  };
}

/** Grid order for a race: rivals shuffled by seed, player last. */
export function gridOrder(rng) {
  const rivals = RACERS.slice(1).map((racer, i) => ({ racer, index: i + 1 }));
  for (let i = rivals.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
  }
  return [...rivals, { racer: RACERS[PLAYER_INDEX], index: PLAYER_INDEX }];
}

export const ordinal = (n) => ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
