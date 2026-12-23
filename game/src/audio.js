// Sound and music, synthesised live with WebAudio — no audio files.
//
// An engine hum tracks the player's speed, drift tyres squeal, and short
// jingles cover pickups, boosts, hits, countdown lights and the finish. A
// tiny step-sequencer loops a bass line and a bright arpeggio under the
// race. Everything starts on the first user gesture (browser policy) and
// M mutes the lot.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicStep = 0;
    this.nextNoteAt = 0;
  }

  /** Create the context on first gesture; safe to call repeatedly. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);

      // Engine: two detuned saws through a lowpass, pitch follows speed.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineSub = this.ctx.createOscillator();
      this.engineSub.type = 'square';
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 700;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineSub.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();
      this.engineSub.start();

      // Drift squeal: filtered noise, gain follows drift charge.
      const noiseLen = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
      this.squeal = this.ctx.createBufferSource();
      this.squeal.buffer = buffer;
      this.squeal.loop = true;
      this.squealFilter = this.ctx.createBiquadFilter();
      this.squealFilter.type = 'bandpass';
      this.squealFilter.frequency.value = 1400;
      this.squealFilter.Q.value = 6;
      this.squealGain = this.ctx.createGain();
      this.squealGain.gain.value = 0;
      this.squeal.connect(this.squealFilter);
      this.squealFilter.connect(this.squealGain);
      this.squealGain.connect(this.master);
      this.squeal.start();
    } catch {
      this.ctx = null; // audio is decoration; never break the game for it
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, seconds, { type = 'sine', gain = 0.22, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  noise(seconds, { gain = 0.2, from = 400, to = 2400, delay = 0 } = {}) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + seconds);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + seconds + 0.02);
  }

  // --- one-shot effects -------------------------------------------------------
  countBeep() { this.tone(440, 0.16, { type: 'square', gain: 0.16 }); }
  goBeep() { this.tone(880, 0.42, { type: 'square', gain: 0.2 }); }
  pickup() {
    this.tone(784, 0.1, { type: 'triangle', gain: 0.2 });
    this.tone(1175, 0.14, { type: 'triangle', gain: 0.2, delay: 0.07 });
  }
  itemReady() { this.tone(1568, 0.12, { type: 'sine', gain: 0.16 }); }
  boost() { this.noise(0.55, { gain: 0.24, from: 500, to: 3200 }); }
  miniTurbo(tier) {
    this.noise(0.4, { gain: 0.2, from: 700, to: tier >= 2 ? 3800 : 2600 });
    this.tone(tier >= 2 ? 1047 : 880, 0.18, { type: 'triangle', gain: 0.14 });
  }
  launch() { this.tone(300, 0.28, { type: 'sawtooth', gain: 0.12, slideTo: 900 }); }
  hit() {
    this.tone(160, 0.3, { type: 'sawtooth', gain: 0.24, slideTo: 60 });
    this.noise(0.25, { gain: 0.18, from: 900, to: 200 });
  }
  shieldPop() { this.tone(1320, 0.2, { type: 'sine', gain: 0.2, slideTo: 660 }); }
  bump() { this.tone(110, 0.12, { type: 'sine', gain: 0.26, slideTo: 70 }); }
  lap() {
    this.tone(659, 0.12, { type: 'triangle', gain: 0.18 });
    this.tone(988, 0.18, { type: 'triangle', gain: 0.18, delay: 0.1 });
  }
  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => this.tone(f, 0.34, { type: 'triangle', gain: 0.22, delay: i * 0.16 }));
  }

  /** Per-frame: engine pitch, drift squeal, and the music sequencer. */
  update(race, racing) {
    if (!this.ctx) return;
    const player = race.player;
    const speedPct = Math.min(1.25, player.speed / 6720);
    const targetGain = racing && !this.muted ? 0.045 + speedPct * 0.05 : 0;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
    const rpm = 62 + speedPct * 196 + (player.boostTime > 0 ? 26 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, now, 0.05);
    this.engineSub.frequency.setTargetAtTime(rpm * 0.5 + 2, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedPct * 1500, now, 0.08);

    const squealGain = racing && player.driftDir !== 0 ? 0.05 : 0;
    this.squealGain.gain.setTargetAtTime(squealGain, now, 0.05);
    if (player.driftDir !== 0) {
      this.squealFilter.frequency.setTargetAtTime(
        1200 + Math.min(1.6, player.driftTime) * 500, now, 0.05);
    }

    if (racing && !this.muted) this.playMusic(now);
  }

  playMusic(now) {
    // 8th notes at 132bpm: bass root pattern + pentatonic arpeggio.
    const stepDur = 60 / 132 / 2;
    if (this.nextNoteAt < now) this.nextNoteAt = now + 0.05;
    const bass = [131, 0, 131, 0, 175, 0, 131, 0, 147, 0, 147, 0, 196, 0, 175, 0];
    const arp = [523, 659, 784, 659, 880, 784, 659, 587, 523, 659, 784, 1047, 880, 784, 659, 587];
    while (this.nextNoteAt < now + 0.18) {
      const delay = this.nextNoteAt - now;
      const step = this.musicStep % 16;
      if (bass[step]) this.tone(bass[step], stepDur * 0.92, { type: 'triangle', gain: 0.13, delay });
      this.tone(arp[step], stepDur * 0.8, { type: 'square', gain: 0.035, delay });
      if (step % 4 === 2) this.noise(0.05, { gain: 0.03, from: 6000, to: 7000, delay });
      this.musicStep += 1;
      this.nextNoteAt += stepDur;
    }
  }
}
