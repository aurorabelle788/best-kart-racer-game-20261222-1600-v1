// Race simulation: kart physics, drift mini-turbos, laps, positions, finish.
//
// One fixed-step update drives every kart the same way. The player and the
// rivals differ only in where their controls come from (keyboard/mouse in
// input.js, driveAI in ai.js), which keeps the race honest and lets the
// screenshot scenes and the headless test run the real rules.

import { buildTrack, mulberry32, SEGMENT_LENGTH } from './tracks.js';
import { makeKart, gridOrder, PLAYER_INDEX } from './kart.js';
import { driveAI, makeDriver, rivalTopSpeed, BASE_TOP_SPEED } from './ai.js';
import { updateItems, spinKart } from './items.js';

export const PLAYER_TOP_SPEED = 6860;
const ACCEL = 3100;
const BRAKE = 5600;
const COAST = 1050;
const OFFROAD_LIMIT = 2350;
const WALL_X = 2.05;
const CENTRIFUGAL = 0.30;

export class Race {
  constructor(trackDef, seed = 7) {
    this.track = buildTrack(trackDef);
    this.def = trackDef;
    this.rng = mulberry32(seed * 7919 + trackDef.seed);
    this.phase = 'countdown'; // countdown -> race -> finished -> results
    this.countdown = 3.6;
    this.time = 0;
    this.finishTimer = 0;
    this.events = [];
    this.projectiles = [];
    this.hazards = [];
    this.confetti = [];
    this.message = '';
    this.messageTime = 0;

    const order = gridOrder(this.rng);
    this.karts = order.map((entry, slot) => {
      const kart = makeKart(entry.racer, slot, entry.index === PLAYER_INDEX);
      if (!kart.isPlayer) kart.ai = makeDriver(this.rng, slot);
      return kart;
    });
    this.player = this.karts.find((k) => k.isPlayer);

    // Live item boxes, three across each marked row.
    this.boxes = [];
    for (const seg of this.track.segments) {
      if (!seg.boxRow) continue;
      for (const x of [-0.55, 0, 0.55]) {
        this.boxes.push({ z: seg.z1 + SEGMENT_LENGTH / 2, x, timer: 0, rowZ: seg.z1 });
      }
    }
    // Boxes repeat every lap: their z is compared modulo the track length
    // in items.js, so one set serves all three laps.
    this.updatePositions();
  }

  get totalLaps() { return this.def.laps; }
  get finishZ() { return this.track.length * this.totalLaps; }

  say(message, seconds = 2.2) {
    this.message = message;
    this.messageTime = seconds;
  }

  /** Standings, best first, by total progress (finished karts by time). */
  standings() {
    return [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.z - a.z;
    });
  }

  updatePositions() {
    this.standings().forEach((kart, i) => { kart.position = i + 1; });
  }

  /**
   * Advance the race by dt seconds. `playerControls` is
   * { steer, accel, brake, drift } from the input layer (or an autopilot).
   */
  step(dt, playerControls) {
    this.events.length = 0;
    if (this.messageTime > 0) this.messageTime -= dt;

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after >= 1) this.events.push({ type: 'countBeep', n: after });
      if (this.countdown <= 0) {
        this.phase = 'race';
        this.say('GO!', 1.1);
        this.events.push({ type: 'go' });
        // Launch boost for holding the throttle as the lights go out.
        if (playerControls.accel) {
          this.player.boostTime = 1.0;
          this.player.boostPower = 1500;
        }
      }
      // Karts may rev and shuffle on the grid but not leave it.
      for (const kart of this.karts) kart.steer *= 0.9;
      return;
    }

    if (this.phase === 'race' || this.phase === 'finished') {
      this.time += dt;
      for (const kart of this.karts) {
        const controls = kart.isPlayer ? playerControls : driveAI(this, kart, dt);
        this.driveKart(kart, controls, dt);
      }
      this.collideKarts(dt);
      updateItems(this, dt);
      this.updatePositions();
      this.updateConfetti(dt);

      if (this.phase === 'race' && this.player.finished) {
        this.phase = 'finished';
        this.finishTimer = 2.6;
        this.say(`FINISH — ${this.player.position === 1 ? 'YOU WIN!' : 'well raced!'}`, 2.6);
        this.events.push({ type: 'playerFinish', position: this.player.position });
        this.burstConfetti();
      } else if (this.phase === 'finished') {
        this.finishTimer -= dt;
        if (this.finishTimer <= 0) this.phase = 'results';
      }
    }
  }

  driveKart(kart, controls, dt) {
    const track = this.track;
    const seg = track.segmentAt(kart.z);
    const speedPct = kart.speed / PLAYER_TOP_SPEED;

    if (kart.invulnTime > 0) kart.invulnTime -= dt;
    if (kart.novaTime > 0) kart.novaTime -= dt;
    if (kart.bumpCooldown > 0) kart.bumpCooldown -= dt;

    // --- steering and drift -------------------------------------------------
    const steerTarget = kart.spinTime > 0 ? 0 : controls.steer;
    kart.steer += (steerTarget - kart.steer) * Math.min(1, dt * 9);

    const wantsDrift = controls.drift && Math.abs(controls.steer) > 0.25
      && kart.speed > PLAYER_TOP_SPEED * 0.42 && kart.spinTime <= 0;
    if (wantsDrift && kart.driftDir === 0) {
      kart.driftDir = Math.sign(controls.steer);
      kart.driftTime = 0;
      if (kart.isPlayer) this.events.push({ type: 'driftStart', kart });
    }
    if (kart.driftDir !== 0) {
      if (!controls.drift || kart.speed < PLAYER_TOP_SPEED * 0.3 || kart.spinTime > 0) {
        // Release: the mini-turbo pays out by tier — blue, then orange.
        if (kart.driftTime >= 1.55) {
          kart.boostTime = Math.max(kart.boostTime, 1.5);
          kart.boostPower = Math.max(kart.boostPower, 2300);
          this.events.push({ type: 'miniTurbo', kart, tier: 2 });
        } else if (kart.driftTime >= 0.7) {
          kart.boostTime = Math.max(kart.boostTime, 0.85);
          kart.boostPower = Math.max(kart.boostPower, 1600);
          this.events.push({ type: 'miniTurbo', kart, tier: 1 });
        }
        kart.driftDir = 0;
        kart.driftTime = 0;
      } else {
        kart.driftTime += dt;
      }
    }

    // Lateral motion: steering, drift slide, and the bend pushing wide.
    let lateral = kart.steer * (0.35 + 1.85 * speedPct);
    if (kart.driftDir !== 0) lateral += kart.driftDir * 0.85 * speedPct;
    kart.x += lateral * dt;
    kart.x -= seg.curve * speedPct * speedPct * CENTRIFUGAL * dt;

    // --- speed --------------------------------------------------------------
    let topSpeed = kart.isPlayer ? PLAYER_TOP_SPEED : rivalTopSpeed(this, kart);
    if (kart.boostTime > 0) {
      kart.boostTime -= dt;
      topSpeed += kart.boostPower;
      if (kart.boostTime <= 0) kart.boostPower = 0;
    }
    kart.onShortcut = seg.shortcut && kart.x > 0.5 && kart.x < 1.75;
    kart.offRoad = Math.abs(kart.x) > 1.04 && !kart.onShortcut;
    if (kart.offRoad) topSpeed = Math.min(topSpeed, OFFROAD_LIMIT);

    if (kart.spinTime > 0) {
      kart.spinTime -= dt;
      kart.spinAngle += dt * Math.PI * 2 * 1.6; // one full spin, then grip
      kart.speed = Math.max(0, kart.speed - 5200 * dt);
    } else if (controls.brake) {
      kart.speed = Math.max(0, kart.speed - BRAKE * dt);
    } else if (controls.accel) {
      const pull = ACCEL * (1 - kart.speed / (topSpeed * 1.35));
      kart.speed = Math.min(topSpeed, kart.speed + Math.max(420, pull) * dt);
    } else {
      kart.speed = Math.max(0, kart.speed - COAST * dt);
    }
    if (kart.speed > topSpeed) {
      kart.speed = Math.max(topSpeed, kart.speed - 2600 * dt);
    }

    // Boost pads: a chevron strip that kicks whoever crosses it.
    if (seg.boostPad && Math.abs(kart.x) < 0.62 && kart.speed > 1500) {
      if (kart.boostTime < 0.55) {
        kart.boostTime = 0.95;
        kart.boostPower = Math.max(kart.boostPower, 2100);
        this.events.push({ type: 'boostPad', kart });
      }
    }

    // Walls at the scenery line: a scrape, not a stop.
    if (Math.abs(kart.x) > WALL_X) {
      kart.x = Math.sign(kart.x) * WALL_X;
      if (kart.speed > 2600) {
        kart.speed *= 0.82;
        this.events.push({ type: 'wallScrape', kart });
      }
    }

    // --- progress, laps, finish --------------------------------------------
    const before = kart.z;
    let advance = kart.speed * dt;
    if (kart.onShortcut) advance *= 1.5; // the glowing lane cuts the corner
    kart.z += advance;

    const lapBefore = Math.floor(Math.max(0, before) / track.length);
    const lapAfter = Math.floor(Math.max(0, kart.z) / track.length);
    if (lapAfter > lapBefore && before > 0) {
      const lapTime = this.time - kart.lapStart;
      kart.lapTimes.push(lapTime);
      kart.bestLap = Math.min(kart.bestLap, lapTime);
      kart.lapStart = this.time;
      if (kart.isPlayer && lapAfter < this.totalLaps) {
        this.say(lapAfter === this.totalLaps - 1 ? 'FINAL LAP!' : `LAP ${lapAfter + 1}`, 2);
        this.events.push({ type: 'lap', kart, lap: lapAfter + 1 });
      }
    }
    kart.lap = Math.min(this.totalLaps, Math.floor(Math.max(0, kart.z) / track.length) + 1);

    if (!kart.finished && kart.z >= this.finishZ) {
      kart.finished = true;
      kart.finishTime = this.time;
      this.events.push({ type: 'kartFinish', kart });
    }
  }

  /** Kart-to-kart bumps: shove apart, trade a little speed, Nova spins. */
  collideKarts(dt) {
    void dt;
    for (let i = 0; i < this.karts.length; i++) {
      for (let j = i + 1; j < this.karts.length; j++) {
        const a = this.karts[i];
        const b = this.karts[j];
        const dz = a.z - b.z;
        if (Math.abs(dz) > 430) continue;
        const dx = a.x - b.x;
        if (Math.abs(dx) > 0.34) continue;
        const push = (0.34 - Math.abs(dx)) * 0.5 * (dx >= 0 ? 1 : -1);
        a.x += push;
        b.x -= push;
        if (a.novaTime > 0 && b.novaTime <= 0) spinKart(this, b, 'nova');
        else if (b.novaTime > 0 && a.novaTime <= 0) spinKart(this, a, 'nova');
        const behind = dz < 0 ? a : b;
        const ahead = dz < 0 ? b : a;
        if (behind.speed > ahead.speed) {
          const trade = (behind.speed - ahead.speed) * 0.35;
          behind.speed -= trade;
          ahead.speed += trade * 0.6;
        }
        if ((a.isPlayer || b.isPlayer) && a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
          a.bumpCooldown = b.bumpCooldown = 0.35;
          this.events.push({ type: 'bump', kart: a.isPlayer ? a : b });
        }
      }
    }
  }

  burstConfetti() {
    const colours = ['#ff4757', '#ffd166', '#2ed573', '#1e90ff', '#f368e0', '#ffffff'];
    for (let i = 0; i < 160; i++) {
      this.confetti.push({
        x: this.rng(), y: -0.05 - this.rng() * 0.4,
        vx: (this.rng() - 0.5) * 0.12, vy: 0.25 + this.rng() * 0.35,
        size: 5 + this.rng() * 7, rot: this.rng() * Math.PI,
        vr: (this.rng() - 0.5) * 9,
        colour: colours[i % colours.length],
      });
    }
  }

  updateConfetti(dt) {
    for (const c of this.confetti) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
    }
    this.confetti = this.confetti.filter((c) => c.y < 1.1);
  }

  /** Projected finish time for a kart still running (for the results). */
  projectedFinish(kart) {
    if (kart.finished) return kart.finishTime;
    const remaining = Math.max(0, this.finishZ - kart.z);
    return this.time + remaining / Math.max(2600, kart.speed);
  }
}

export { BASE_TOP_SPEED };
