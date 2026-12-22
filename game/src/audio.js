// All sound is synthesised with WebAudio: a puttering kart engine whose
// pitch follows speed, item chimes, a spin-out wobble, countdown beeps,
// a finish fanfare, and a light marimba-ish race loop. No audio files.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.beat = 0;
    this.nextBeatAt = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch set per frame.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'square';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 620;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineSub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineSub.start();
  }

  setEngine(speed01, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 62 + speed01 * 168;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(420 + speed01 * 1500, t, 0.08);
    this.engineGain.gain.setTargetAtTime(this.muted || !racing ? 0 : 0.045 + speed01 * 0.05, t, 0.09);
  }

  tone(freq, dur = 0.16, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  pickup() { this.tone(880, 0.12, 'triangle', 0.18); this.tone(1318, 0.18, 'triangle', 0.18, null, 0.07); }
  boost() { this.tone(220, 0.42, 'sawtooth', 0.10, 880); }
  launch() { this.tone(520, 0.3, 'sine', 0.14, 1560); }
  spinOut() { this.tone(720, 0.55, 'square', 0.10, 140); }
  bump() { this.tone(120, 0.14, 'square', 0.16, 70); }
  beep(final) { this.tone(final ? 1046 : 523, final ? 0.5 : 0.2, 'square', 0.14); }
  lap() { this.tone(784, 0.14, 'triangle', 0.18); this.tone(1046, 0.22, 'triangle', 0.18, null, 0.1); }
  fanfare() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.2, null, i * 0.16)); }

  // A breezy pentatonic loop, scheduled a beat at a time while racing.
  musicTick(racing) {
    if (!this.ctx || this.muted || !racing) return;
    const now = this.ctx.currentTime;
    if (now < this.nextBeatAt) return;
    this.nextBeatAt = now + 0.24;
    const scale = [523, 587, 659, 784, 880, 784, 659, 587];
    const bass = [131, 131, 175, 196];
    if (this.beat % 2 === 0) this.tone(scale[(this.beat / 2) % scale.length | 0], 0.2, 'triangle', 0.055);
    if (this.beat % 8 === 0) this.tone(bass[(this.beat / 8) % bass.length | 0], 0.5, 'sine', 0.09);
    this.beat++;
  }
}
