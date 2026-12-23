// Staged screenshot scenes and the headless playthrough test.
//
// Each scene builds a real Race and arranges the field into a moment worth
// photographing — mid-race action, the starting grid, a shortcut drift on
// the final lap, and the results podium — then main.js renders one frame
// of the ordinary game code. Nothing is composited or drawn specially for
// the camera. The autopilot below also drives the ?test=1 playthrough,
// which proves a full race can be finished (and won) under the real rules.

import { Race } from './race.js';
import { TRACKS } from './tracks.js';
import { useItem } from './items.js';

function place(kart, z, x, speed) {
  kart.z = z;
  kart.x = x;
  kart.speed = speed;
}

function arrangeField(race, playerZ, gaps) {
  // gaps: [distance ahead of player, lateral x] per rival, in roster order.
  const rivals = race.karts.filter((k) => !k.isPlayer);
  rivals.forEach((kart, i) => {
    const [gap, x] = gaps[i % gaps.length];
    place(kart, playerZ + gap, x, 5900 + (i % 3) * 220);
  });
  race.updatePositions();
}

/** Cover: lap 2 on Lantern Reef, drifting with boost, boxes and rivals ahead. */
function coverScene() {
  const race = new Race(TRACKS[0], 41);
  race.phase = 'race';
  race.time = 47.3;
  const playerZ = race.track.length + 17200;
  place(race.player, playerZ, -0.48, 6980);
  race.player.lap = 2;
  race.player.lapStart = race.time - 13.2;
  race.player.bestLap = 24.6;
  race.player.item = 'seeker';
  race.player.steer = 0.72;
  race.player.driftDir = 1;
  race.player.driftTime = 1.72; // orange mini-turbo sparks
  race.player.boostTime = 0.9;
  race.player.boostPower = 2200;
  arrangeField(race, playerZ, [
    [980, 0.42], [1820, -0.22], [2950, 0.52], [4400, -0.48],
    [-1250, 0.5], [-2200, -0.45], [-3400, 0.1],
  ]);
  const rivals = race.karts.filter((k) => !k.isPlayer);
  rivals[1].shield = true;
  rivals[2].novaTime = 3;
  race.projectiles.push({
    kind: 'bolt', owner: rivals[0], z: playerZ + 1420, x: 0.05, speed: 11000, life: 2,
  });
  race.hazards.push({ z: playerZ + 2250, x: -0.62, life: 20, owner: rivals[1], grace: 0 });
  race.updatePositions();
  return { race, screen: 'race' };
}

/** The starting grid under the gantry, countdown lights lit. */
function gridScene() {
  const race = new Race(TRACKS[0], 41);
  race.phase = 'countdown';
  race.countdown = 1.45;
  return { race, screen: 'race' };
}

/** Final lap on Ember Dunes: orange drift into the glowing shortcut lane. */
function driftScene() {
  const race = new Race(TRACKS[1], 97);
  race.phase = 'race';
  race.time = 96.8;
  const shortcutZ = race.track.shortcutStart * 200;
  const playerZ = race.track.length * 2 + shortcutZ - 2700;
  place(race.player, playerZ, 0.72, 7260);
  race.player.lap = 3;
  race.player.lapStart = race.time - 18.4;
  race.player.bestLap = 25.1;
  race.player.item = 'boost';
  race.player.steer = 0.85;
  race.player.driftDir = 1;
  race.player.driftTime = 1.85;
  race.player.boostTime = 1.1;
  race.player.boostPower = 2300;
  race.say('FINAL LAP!', 2);
  arrangeField(race, playerZ, [
    [1150, -0.38], [2300, 0.18], [-980, -0.55], [-1750, 0.45],
    [-2600, -0.1], [-3600, 0.55], [-4700, -0.5],
  ]);
  race.projectiles.push({
    kind: 'seeker', owner: race.player, target: null,
    z: playerZ + 1080, x: -0.12, speed: 11500, life: 3,
  });
  race.updatePositions();
  return { race, screen: 'race' };
}

/** Results podium on Frostberry Pines after a win. */
function finishScene() {
  const race = new Race(TRACKS[2], 53);
  race.phase = 'results';
  race.time = 74.6;
  const finishZ = race.finishZ;
  place(race.player, finishZ + 300, 0, 5200);
  race.player.finished = true;
  race.player.finishTime = 74.6;
  race.player.lap = 3;
  race.player.bestLap = 23.8;
  race.player.lapTimes = [25.9, 24.9, 23.8];
  const rivals = race.karts.filter((k) => !k.isPlayer);
  rivals.forEach((kart, i) => {
    place(kart, finishZ - 2800 - i * 2400, (i % 2 ? 0.4 : -0.4), 4200);
    if (i < 2) {
      kart.finished = true;
      kart.finishTime = 75.4 + i * 0.6;
    }
  });
  race.burstConfetti();
  for (let i = 0; i < 70; i++) race.updateConfetti(1 / 60);
  race.updatePositions();
  return { race, screen: 'results' };
}

export function stageShot(name) {
  switch (name) {
    case 'grid': return gridScene();
    case 'drift': return driftScene();
    case 'finish': return finishScene();
    case 'menu': {
      const race = new Race(TRACKS[0], 41);
      return { race, screen: 'menu' };
    }
    case 'cover':
    default:
      return coverScene();
  }
}

/**
 * A competent autopilot for the player kart: holds the racing line, brakes
 * for hairpins, drifts the tight bends, grabs boxes and fires items.
 * Used by ?demo=1 and the headless test.
 */
export function autopilotControls(race) {
  const player = race.player;
  const track = race.track;
  let curveAhead = 0;
  for (let d = 600; d <= 4200; d += 600) {
    const c = track.curveAt(player.z + d);
    if (Math.abs(c) > Math.abs(curveAhead)) curveAhead = c;
  }
  const curveHere = track.curveAt(player.z + 500);
  let targetX = -Math.sign(curveAhead) * Math.min(0.6, Math.abs(curveAhead) * 0.13);
  const seg = track.segmentAt(player.z + 900);
  if (seg.shortcut) targetX = 1.05;
  for (const h of race.hazards) {
    const gap = h.z - player.z;
    if (gap > 300 && gap < 2600 && Math.abs(h.x - player.x) < 0.45) {
      targetX = h.x + (player.x >= h.x ? 0.75 : -0.75);
    }
  }
  if (!player.item && player.rouletteTime <= 0) {
    for (const box of race.boxes) {
      let gap = box.z - (player.z % track.length);
      if (gap < -track.length / 2) gap += track.length;
      if (box.timer <= 0 && gap > 400 && gap < 5200) { targetX = box.x; break; }
    }
  }
  const speedPct = player.speed / 6720;
  let steer = (targetX - player.x) * 2.2 + curveHere * speedPct * 0.16;
  steer = Math.max(-1, Math.min(1, steer));
  const cornerLimit = 6720 * (1.06 - Math.abs(curveAhead) * 0.07);
  return {
    steer,
    accel: player.speed < cornerLimit + 1500,
    brake: player.speed > cornerLimit + 600 && Math.abs(curveAhead) >= 3.4,
    drift: Math.abs(curveHere) >= 3.4 && speedPct > 0.55
      && Math.sign(steer) === Math.sign(curveHere),
  };
}

/**
 * Run a whole race headlessly with the autopilot driving and items firing.
 * Returns a one-line summary; ?test=1 puts it in the page for verification.
 */
export function runHeadlessTest(trackIndex = 0, seed = 7) {
  const race = new Race(TRACKS[trackIndex], seed);
  const dt = 1 / 30;
  let itemCooldown = 0;
  for (let step = 0; step < 30 * 300; step++) {
    const controls = autopilotControls(race);
    if (race.phase === 'countdown') controls.accel = true;
    race.step(dt, controls);
    itemCooldown -= dt;
    if (race.phase === 'race' && race.player.item && itemCooldown <= 0) {
      useItem(race, race.player);
      itemCooldown = 2.5;
    }
    if (race.phase === 'results') break;
  }
  const p = race.player;
  return `TEST track=${race.def.id} phase=${race.phase} position=${p.position} `
    + `time=${race.time.toFixed(1)} bestLap=${p.bestLap.toFixed(1)} `
    + `laps=${p.lapTimes.map((t) => t.toFixed(1)).join(',')} `
    + `standings=${race.standings().map((k) => k.racer.name).join('>')}`;
}
