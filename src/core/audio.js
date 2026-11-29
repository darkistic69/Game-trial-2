/* Procedural audio: everything is synthesised with the Web Audio API.
   No downloads, no licences to track, no network calls at runtime. */

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.mode = 'none';
    this.step = 0;
    this.nextNote = 0;
    this.time = 0;
    this.birdTimer = 5;
    this.ready = false;
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;

    this.master = c.createGain();
    this.master.gain.value = this.settings.volume;
    this.master.connect(c.destination);

    this.musicBus = c.createGain(); this.musicBus.gain.value = 0.5; this.musicBus.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);

    // Shared noise buffer for wind, footsteps and impacts.
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }

    // Persistent wind bed.
    this.windSrc = c.createBufferSource();
    this.windSrc.buffer = this.noise; this.windSrc.loop = true;
    this.windFilter = c.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 380;
    this.windGain = c.createGain(); this.windGain.gain.value = 0.045;
    this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.windSrc.start();

    this.ready = true;
    this.nextNote = c.currentTime + 0.1;
    this.resume();
  }

  resume() { if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {}); }
  setVolume(v) { if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  tone(freq, when, dur, type = 'sine', vol = 0.1, bus = this.musicBus, endFreq = null) {
    if (!this.ready) return;
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, when);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), when + dur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), when + Math.min(0.04, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(bus); o.start(when); o.stop(when + dur + 0.02);
  }

  burst(when, dur, vol, filterFreq, type = 'lowpass') {
    if (!this.ready) return;
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.5;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    s.start(when); s.stop(when + dur + 0.02);
  }

  sfx(name) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.005;
    switch (name) {
      case 'ui':       this.tone(660, t, 0.08, 'triangle', 0.09, this.sfxBus); break;
      case 'confirm':  this.tone(523, t, 0.12, 'triangle', 0.1, this.sfxBus); this.tone(784, t + 0.09, 0.2, 'triangle', 0.09, this.sfxBus); break;
      case 'swing':    this.burst(t, 0.2, 0.11, 1800, 'bandpass'); break;
      case 'heavy':    this.burst(t, 0.34, 0.16, 900, 'bandpass'); this.tone(180, t, 0.24, 'sawtooth', 0.05, this.sfxBus, 90); break;
      case 'hit':      this.burst(t, 0.13, 0.24, 620); this.tone(120, t, 0.14, 'square', 0.1, this.sfxBus, 65); break;
      case 'flesh':    this.burst(t, 0.11, 0.2, 380); break;
      case 'block':    this.tone(1200, t, 0.14, 'square', 0.07, this.sfxBus, 600); this.burst(t, 0.1, 0.1, 3200, 'highpass'); break;
      case 'hurt':     this.tone(220, t, 0.28, 'sawtooth', 0.13, this.sfxBus, 90); break;
      case 'dodge':    this.burst(t, 0.22, 0.07, 1100, 'bandpass'); break;
      case 'jump':     this.burst(t, 0.09, 0.05, 700); break;
      case 'land':     this.burst(t, 0.14, 0.1, 260); break;
      case 'potion':   [523, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.07, 0.3, 'sine', 0.09, this.sfxBus)); break;
      case 'level':    [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.1, 0.5, 'triangle', 0.1, this.sfxBus)); break;
      case 'pickup':   this.tone(880, t, 0.1, 'sine', 0.1, this.sfxBus); this.tone(1320, t + 0.07, 0.18, 'sine', 0.08, this.sfxBus); break;
      case 'enemyDie': this.tone(180, t, 0.5, 'sawtooth', 0.1, this.sfxBus, 45); this.burst(t, 0.4, 0.12, 500); break;
      case 'bossRoar': this.tone(90, t, 1.1, 'sawtooth', 0.2, this.sfxBus, 42); this.burst(t, 1.0, 0.15, 330); break;
      case 'telegraph':this.tone(300, t, 0.5, 'triangle', 0.08, this.sfxBus, 620); break;
      case 'shock':    this.burst(t, 0.6, 0.2, 280); this.tone(70, t, 0.6, 'sine', 0.16, this.sfxBus, 35); break;
      case 'quest':    [587, 740, 880].forEach((f, i) => this.tone(f, t + i * 0.12, 0.45, 'sine', 0.1, this.sfxBus)); break;
      case 'deny':     this.tone(190, t, 0.16, 'square', 0.07, this.sfxBus, 130); break;
      case 'bird':     { const f = 1500 + Math.random() * 900; this.tone(f, t, 0.09, 'sine', 0.035, this.sfxBus, f * 1.5); this.tone(f * 1.15, t + 0.12, 0.07, 'sine', 0.025, this.sfxBus, f * 1.7); break; }
    }
  }

  footstep() { if (this.ready) this.burst(this.ctx.currentTime, 0.08, 0.045, 450 + Math.random() * 220); }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.step = 0;
    if (this.ready) this.nextNote = this.ctx.currentTime + 0.05;
  }

  update(dt) {
    if (!this.ready) return;
    this.time += dt;
    const now = this.ctx.currentTime;
    this.windGain.gain.value = (this.mode === 'boss' ? 0.07 : 0.045) * (0.75 + 0.25 * Math.sin(this.time * 0.23));

    if (this.mode === 'explore' || this.mode === 'menu') {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) { this.sfx('bird'); this.birdTimer = 5 + Math.random() * 8; }
    }

    const patterns = {
      menu:    { step: 0.62, notes: [293.7, null, 440, null, 349.2, null, 392, null] },
      explore: { step: 0.58, notes: [293.7, 440, 523.3, 440, 349.2, 523.3, 392, 587.3] },
      combat:  { step: 0.29, notes: [146.8, 220, 293.7, 220, 174.6, 261.6, 196, 261.6] },
      boss:    { step: 0.25, notes: [110, 110, 164.8, 110, 130.8, 110, 196, 164.8] }
    };
    const p = patterns[this.mode];
    if (!p) return;
    let guard = 0;
    while (this.nextNote < now + 0.2 && guard++ < 8) {
      const n = p.notes[this.step % p.notes.length];
      if (n) {
        const vol = this.mode === 'boss' ? 0.075 : this.mode === 'combat' ? 0.05 : 0.035;
        this.tone(n, this.nextNote, p.step * 1.5, this.mode === 'boss' ? 'sawtooth' : 'triangle', vol, this.musicBus);
        if (this.step % 4 === 0) this.tone(n / 2, this.nextNote, p.step * 3, 'sine', vol * 0.8, this.musicBus);
      }
      if (this.mode === 'combat' || this.mode === 'boss') this.burst(this.nextNote, 0.06, this.mode === 'boss' ? 0.05 : 0.03, 220);
      this.step++;
      this.nextNote += p.step;
    }
  }
}
