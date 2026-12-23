// Items: what the floating boxes grant, and what happens when they are used.
//
// The set is built for comebacks. The leader mostly draws defence (a slick
// to drop, a shield), the back of the field draws speed and seekers, and
// every hit spins its victim exactly once: a spin grants brief invulnerability
// afterwards, and a bubble shield eats one hit whole.

export const ITEMS = {
  boost:  { id: 'boost',  name: 'Comet Boost',  icon: '»', colour: '#ff9f43' },
  bolt:   { id: 'bolt',   name: 'Bubble Bolt',  icon: '●', colour: '#54a0ff' },
  seeker: { id: 'seeker', name: 'Seeker Pearl', icon: '◎', colour: '#f368e0' },
  slick:  { id: 'slick',  name: 'Kelp Slick',   icon: '≈', colour: '#1dd1a1' },
  shield: { id: 'shield', name: 'Bubble Shield', icon: '○', colour: '#48dbfb' },
  nova:   { id: 'nova',   name: 'Nova Bloom',   icon: '✦', colour: '#feca57' },
};

// Draw weights by race position (1st..8th): defence up front, chaos at back.
const WEIGHTS = [
  { slick: 34, shield: 30, bolt: 20, boost: 16 },
  { slick: 24, shield: 24, bolt: 26, boost: 26 },
  { bolt: 28, boost: 30, shield: 16, seeker: 16, slick: 10 },
  { boost: 32, seeker: 24, bolt: 24, shield: 10, slick: 10 },
  { boost: 34, seeker: 28, bolt: 18, nova: 8, shield: 12 },
  { boost: 36, seeker: 30, nova: 14, bolt: 12, shield: 8 },
  { boost: 38, seeker: 28, nova: 22, bolt: 12 },
  { boost: 40, seeker: 26, nova: 26, bolt: 8 },
];

/** Roll an item for a kart in the given position (1..8). */
export function rollItem(position, rng) {
  const table = WEIGHTS[Math.max(0, Math.min(7, position - 1))];
  let total = 0;
  for (const w of Object.values(table)) total += w;
  let pick = rng() * total;
  for (const [id, w] of Object.entries(table)) {
    pick -= w;
    if (pick <= 0) return id;
  }
  return 'boost';
}

/**
 * Spin a kart out — exactly once per hit. Returns false when the hit was
 * absorbed (shield, Nova Bloom, or the post-spin grace window) so callers
 * can play the right sound.
 */
export function spinKart(race, kart, cause) {
  if (kart.finished || kart.spinTime > 0 || kart.invulnTime > 0) return false;
  if (kart.novaTime > 0) return false;
  if (kart.shield) {
    kart.shield = false;
    race.events.push({ type: 'shieldPop', kart });
    return false;
  }
  kart.spinTime = 1.15;
  kart.spinAngle = 0;
  kart.invulnTime = 2.4; // outlasts the spin: no chain hits
  kart.driftDir = 0;
  kart.driftTime = 0;
  race.events.push({ type: 'spin', kart, cause });
  return true;
}

/** Use the item a kart is holding. Projectiles and slicks join the race. */
export function useItem(race, kart) {
  const id = kart.item;
  if (!id || kart.rouletteTime > 0 || kart.spinTime > 0) return false;
  kart.item = null;
  race.events.push({ type: 'itemUse', kart, item: id });
  switch (id) {
    case 'boost':
      kart.boostTime = Math.max(kart.boostTime, 1.7);
      kart.boostPower = Math.max(kart.boostPower, 2400);
      break;
    case 'shield':
      kart.shield = true;
      break;
    case 'nova':
      kart.novaTime = 5.5;
      kart.boostTime = Math.max(kart.boostTime, 5.5);
      kart.boostPower = Math.max(kart.boostPower, 1700);
      break;
    case 'bolt':
      race.projectiles.push({
        kind: 'bolt', owner: kart,
        z: kart.z + 420, x: kart.x, speed: kart.speed + 5200, life: 3.2,
      });
      break;
    case 'seeker': {
      // Lock the nearest kart ahead; the pearl steers toward it in flight.
      let target = null;
      let bestGap = Infinity;
      for (const other of race.karts) {
        const gap = other.z - kart.z;
        if (other !== kart && gap > 200 && gap < bestGap) { bestGap = gap; target = other; }
      }
      race.projectiles.push({
        kind: 'seeker', owner: kart, target,
        z: kart.z + 420, x: kart.x, speed: kart.speed + 4600, life: 6,
      });
      break;
    }
    case 'slick':
      race.hazards.push({ z: kart.z - 520, x: kart.x, life: 26, owner: kart, grace: 1.2 });
      break;
    default:
      break;
  }
  return true;
}

/** Advance projectiles and slicks; resolve hits against every kart. */
export function updateItems(race, dt) {
  const trackLen = race.track.length;
  const wrapGap = (a, b) => {
    // Signed gap a-b along the loop, for entities that outlive a lap line.
    let gap = a - b;
    if (gap > trackLen / 2) gap -= trackLen;
    if (gap < -trackLen / 2) gap += trackLen;
    return gap;
  };

  for (const p of race.projectiles) {
    p.life -= dt;
    if (p.kind === 'seeker' && p.target && !p.target.finished) {
      const want = p.target.x;
      p.x += Math.max(-1.6 * dt, Math.min(1.6 * dt, (want - p.x) * 3.2 * dt));
      // A seeker that has drawn level keeps hunting rather than expiring.
      if (wrapGap(p.target.z, p.z) > 0) p.life = Math.max(p.life, 0.4);
    }
    p.z += p.speed * dt;
    for (const kart of race.karts) {
      if (kart === p.owner || kart.finished) continue;
      if (Math.abs(wrapGap(kart.z, p.z)) < 300 && Math.abs(kart.x - p.x) < 0.3) {
        if (spinKart(race, kart, p.kind)) p.life = 0;
        else if (kart.shield === false && kart.novaTime <= 0) p.life = 0;
        else p.life = 0; // absorbed hits still consume the projectile
        race.events.push({ type: 'hit', kart, kind: p.kind });
        break;
      }
    }
  }
  race.projectiles = race.projectiles.filter((p) => p.life > 0);

  for (const h of race.hazards) {
    h.life -= dt;
    if (h.grace > 0) h.grace -= dt;
    for (const kart of race.karts) {
      if (kart.finished) continue;
      if (h.grace > 0 && kart === h.owner) continue;
      if (Math.abs(wrapGap(kart.z, h.z)) < 260 && Math.abs(kart.x - h.x) < 0.3) {
        if (spinKart(race, kart, 'slick')) h.life = 0;
        else if (kart.novaTime > 0) h.life = 0;
        break;
      }
    }
  }
  race.hazards = race.hazards.filter((h) => h.life > 0);

  // Item boxes: a kart crossing a live box row in a box lane collects it.
  for (const box of race.boxes) {
    if (box.timer > 0) { box.timer -= dt; continue; }
    for (const kart of race.karts) {
      if (kart.finished || kart.item || kart.rouletteTime > 0) continue;
      if (Math.abs(wrapGap(kart.z, box.z)) < 320 && Math.abs(kart.x - box.x) < 0.34) {
        box.timer = 7; // respawn
        kart.rouletteTime = kart.isPlayer ? 0.75 : 0.25;
        kart.pendingItem = rollItem(kart.position, race.rng);
        race.events.push({ type: 'pickup', kart });
        break;
      }
    }
  }
  for (const kart of race.karts) {
    if (kart.rouletteTime > 0) {
      kart.rouletteTime -= dt;
      if (kart.rouletteTime <= 0) {
        kart.item = kart.pendingItem || 'boost';
        kart.pendingItem = null;
        race.events.push({ type: 'itemReady', kart, item: kart.item });
      }
    }
  }
}
