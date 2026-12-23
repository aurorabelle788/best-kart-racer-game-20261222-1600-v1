// Computer racers: racing lines, corner braking, item timing, rubber-banding.
//
// Each rival has a skill (top speed and corner nerve), a preferred line
// offset so the field spreads across the road, and a small wander so no two
// laps look identical. Rubber-banding is gentle and capped: a rival far
// behind the player gains a little top speed, one far ahead loses a little,
// so the pack stays in the race without ever feeling scripted.

import { useItem } from './items.js';

export const BASE_TOP_SPEED = 6550;

export function makeDriver(rng, slot) {
  return {
    // Pole-sitters are a touch quicker; the back of the grid is scrappier.
    skill: 0.900 + rng() * 0.034 - slot * 0.0016,
    lineOffset: (rng() * 2 - 1) * 0.42,
    wanderPhase: rng() * Math.PI * 2,
    wanderRate: 0.25 + rng() * 0.4,
    aggression: 0.35 + rng() * 0.6,   // how eagerly items get fired
    itemDelay: 1 + rng() * 3,
    shortcutFan: rng() < 0.45,        // some rivals know the glowing lane
    driftSkill: rng(),
  };
}

/**
 * Decide one rival's controls for this step. Returns the same control shape
 * the player's keyboard produces: { steer, accel, brake, drift }.
 */
export function driveAI(race, kart, dt) {
  const ai = kart.ai;
  const track = race.track;
  const speedPct = kart.speed / BASE_TOP_SPEED;

  // Look ahead: the sharpest curve in the next stretch sets braking and the
  // racing line (apex on the inside of the bend).
  let curveAhead = 0;
  for (let d = 600; d <= 4200; d += 600) {
    const c = track.curveAt(kart.z + d);
    if (Math.abs(c) > Math.abs(curveAhead)) curveAhead = c;
  }
  const curveHere = track.curveAt(kart.z + 500);

  // Target lateral position: inside of the coming bend, personal offset,
  // slow wander, and a swerve away from any slick dead ahead.
  let targetX = -Math.sign(curveAhead) * Math.min(0.62, Math.abs(curveAhead) * 0.13)
    + ai.lineOffset * 0.55
    + Math.sin(race.time * ai.wanderRate + ai.wanderPhase) * 0.16;

  const seg = track.segmentAt(kart.z + 900);
  if (seg.shortcut && ai.shortcutFan) targetX = 1.05; // ride the glowing lane

  for (const h of race.hazards) {
    const gap = h.z - kart.z;
    if (gap > 300 && gap < 2600 && Math.abs(h.x - kart.x) < 0.45) {
      targetX = h.x + (kart.x >= h.x ? 0.75 : -0.75);
    }
  }
  // Aim at a live item box when empty-handed and one is coming up.
  if (!kart.item && kart.rouletteTime <= 0) {
    for (const box of race.boxes) {
      const gap = box.z - kart.z;
      if (box.timer <= 0 && gap > 400 && gap < 5200) { targetX = box.x; break; }
    }
  }
  // Don't drive through the kart ahead: offset to pass.
  for (const other of race.karts) {
    if (other === kart) continue;
    const gap = other.z - kart.z;
    if (gap > 200 && gap < 1500 && Math.abs(other.x - kart.x) < 0.4) {
      targetX = other.x + (kart.x >= other.x ? 0.72 : -0.72);
    }
  }
  targetX = Math.max(-0.92, Math.min(1.18, targetX));

  // Steering: proportional toward the target, plus countering the bend's
  // centrifugal push so rivals hold their line through corners.
  let steer = (targetX - kart.x) * 2.1 + curveHere * speedPct * 0.16;
  steer = Math.max(-1, Math.min(1, steer));

  // Corner speed: brake for the sharp stuff, lift for the rest. Skilled
  // drivers carry more speed and drift the tight bends for a mini-turbo.
  const cornerLimit = BASE_TOP_SPEED * (1.06 - Math.abs(curveAhead) * 0.098 * (1.15 - ai.skill));
  const brake = kart.speed > cornerLimit + 500 && Math.abs(curveAhead) >= 3.4;
  const accel = kart.speed < cornerLimit + 1400;
  const drift = Math.abs(curveHere) >= 3.6 && speedPct > 0.55 && ai.driftSkill > 0.35
    && Math.sign(steer) === Math.sign(curveHere);

  // Item timing: seekers and bolts when someone is in range ahead, slicks
  // when chased, boosts on straights, defence the moment it arrives.
  if (kart.item && kart.rouletteTime <= 0 && race.phase === 'race') {
    ai.itemDelay -= dt;
    if (ai.itemDelay <= 0) {
      const ahead = race.karts.some((o) => o !== kart && o.z - kart.z > 500 && o.z - kart.z < 9000);
      const behind = race.karts.some((o) => o !== kart && kart.z - o.z > 300 && kart.z - o.z < 5000);
      const want = {
        boost: Math.abs(curveHere) < 2.5,
        bolt: ahead,
        seeker: ahead,
        slick: behind || kart.position <= 2,
        shield: true,
        nova: kart.position >= 4 || Math.abs(curveHere) < 3,
      }[kart.item];
      if (want && race.rng() < ai.aggression + 0.35) {
        useItem(race, kart);
        ai.itemDelay = 2 + race.rng() * 4;
      } else {
        ai.itemDelay = 0.4;
      }
    }
  }

  return { steer, accel, brake, drift };
}

/** Top-speed multiplier for a rival, with capped rubber-banding. */
export function rivalTopSpeed(race, kart) {
  const player = race.player;
  const gap = kart.z - player.z; // positive: rival ahead of the player
  let band = 1;
  if (gap > 7000) band = 0.952;        // runaway leader eases off a touch
  else if (gap < -14000) band = 1.035; // straggler gets a tow back to the pack
  else if (gap < -7000) band = 1.018;
  return BASE_TOP_SPEED * kart.ai.skill * band;
}
