/* Generative soundscape and Persian voice system. All sounds are synthesized
   with Web Audio, so the game needs no audio downloads and no backend. */
(function () {
  'use strict';

  const LINES = {
    spotted: [
      'دیدمت. کجا فرار می‌کنی؟',
      'همین‌جایی. صدای قدم‌هایت را شنیدم.',
      'دیر شده. زیرزمین مال من است.'
    ],
    lost: [
      'صدای نفست را می‌شنوم...',
      'از دست من بیرون نمی‌روی.',
      'کجایی؟ بوی ترست را حس می‌کنم.'
    ],
    search: [
      'سراغ کدام اتاق بروم؟',
      'صدایت را شنیدم. نزدیک‌تری.',
      'در تاریکی، هرجا بروی مال من است.'
    ],
    key: [
      'کلید را پیدا کردی؟ پس سریع‌تر بدو.',
      'قفل خروج به تو فرصت نمی‌دهد.'
    ],
    keyFoundByHim: [
      'کلید را دارى؟ پس وقت بازی تمام است.'
    ],
    near: [
      'نفس‌هایت را می‌شنوم.',
      'فقط چند قدم مانده.',
      'نگذار به تو برسم.'
    ],
    hidden: [
      'پنهان شدی؟ فرقی نمی‌کند.',
      'صدای نفس‌هایت از پشت آن در می‌آید.'
    ]
  };

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.ambientGain = null;
      this.chaseGain = null;
      this.tensionOsc = null;
      this.breathGain = null;
      this.breathFilter = null;
      this.noiseBuffer = null;
      this.brownBuffer = null;
      this.enabled = true;
      this.volume = 0.8;
      this.paused = false;
      this.started = false;
      this.heartTimer = 0;
      this.nextSilence = 24 + Math.random() * 34;
      this.silenceEnd = 0;
      this.silenced = false;
      this.lastVoice = -999;
      this.chaseLevel = 0;
      this.proximity = 0;
      this.danger = 0;
      this.stage = 0;
      this.hidden = false;
      this.speech = window.speechSynthesis || null;
      this.voice = null;
      this.voiceWarned = false;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume();
        this._pickVoice();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch (err) {
        this.ctx = null;
        return;
      }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(ctx.destination);

      this._makeNoise();
      this._buildAmbient();
      this._buildBreath();
      this.started = true;
      this._pickVoice();
    }

    _makeNoise() {
      const ctx = this.ctx;
      const sr = ctx.sampleRate;
      const white = ctx.createBuffer(1, sr * 2, sr);
      const w = white.getChannelData(0);
      for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
      this.noiseBuffer = white;

      const brown = ctx.createBuffer(1, sr * 3, sr);
      const b = brown.getChannelData(0);
      let last = 0;
      for (let i = 0; i < b.length; i++) {
        const whiteV = Math.random() * 2 - 1;
        last = (last + 0.02 * whiteV) / 1.02;
        b[i] = last * 3.2;
      }
      this.brownBuffer = brown;
    }

    _loopNoise(buffer, filterType, frequency, q, gainValue, detune) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = frequency;
      filter.Q.value = q || 0.7;
      const g = ctx.createGain();
      g.gain.value = gainValue;
      src.connect(filter);
      filter.connect(g);
      src.start(0);
      return { src: src, filter: filter, gain: g };
    }

    _buildAmbient() {
      const ctx = this.ctx;
      this.ambientGain = ctx.createGain();
      this.ambientGain.gain.value = 0.24;
      this.ambientGain.connect(this.master);

      // low, oppressive room drone
      const low = ctx.createGain();
      low.gain.value = 0.34;
      low.connect(this.ambientGain);
      const osc1 = ctx.createOscillator();
      osc1.type = 'sine'; osc1.frequency.value = 41;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle'; osc2.frequency.value = 61.5;
      const oGain = ctx.createGain(); oGain.gain.value = 0.17;
      osc1.connect(oGain); osc2.connect(oGain); oGain.connect(low);
      osc1.start(); osc2.start();

      // slow beat between two oscillators makes the room feel unsteady
      const lfo = ctx.createOscillator();
      lfo.type = 'sine'; lfo.frequency.value = 0.075;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.12;
      lfo.connect(lfoGain); lfoGain.connect(low.gain);
      lfo.start();

      // distant air / basement rumble
      this.ambientNoise = this._loopNoise(this.brownBuffer, 'lowpass', 160, 0.8, 0.62);
      this.ambientNoise.gain.connect(this.ambientGain);

      // a fragile higher tone, like a broken light in the distance
      this.whine = ctx.createOscillator();
      this.whine.type = 'sine';
      this.whine.frequency.value = 733;
      const whineGain = ctx.createGain();
      whineGain.gain.value = 0.008;
      const whineLfo = ctx.createOscillator();
      whineLfo.frequency.value = 0.17;
      const whineLfoGain = ctx.createGain();
      whineLfoGain.gain.value = 0.006;
      whineLfo.connect(whineLfoGain); whineLfoGain.connect(whineGain.gain);
      this.whine.connect(whineGain); whineGain.connect(this.ambientGain);
      this.whineGain = whineGain;
      this.whine.start(); whineLfo.start();

      // chase layer: pulsing dissonance, brought in as he gets closer
      this.chaseGain = ctx.createGain();
      this.chaseGain.gain.value = 0.0001;
      this.chaseGain.connect(this.master);
      const cOsc = ctx.createOscillator();
      cOsc.type = 'sawtooth'; cOsc.frequency.value = 48;
      const cFilter = ctx.createBiquadFilter();
      cFilter.type = 'lowpass'; cFilter.frequency.value = 150; cFilter.Q.value = 5;
      const cGain = ctx.createGain(); cGain.gain.value = 0.14;
      cOsc.connect(cFilter); cFilter.connect(cGain); cGain.connect(this.chaseGain);
      this.chaseOsc = cOsc;
      cOsc.start();

      const cOsc2 = ctx.createOscillator();
      cOsc2.type = 'sawtooth'; cOsc2.frequency.value = 51.4;
      const c2Gain = ctx.createGain(); c2Gain.gain.value = 0.08;
      cOsc2.connect(c2Gain); c2Gain.connect(this.chaseGain);
      this.chaseOsc2 = cOsc2;
      cOsc2.start();

      const cLfo = ctx.createOscillator();
      cLfo.type = 'sine'; cLfo.frequency.value = 0.45;
      const cLfoGain = ctx.createGain(); cLfoGain.gain.value = 0.07;
      cLfo.connect(cLfoGain); cLfoGain.connect(cGain.gain);
      cLfo.start();

      const cNoise = this._loopNoise(this.brownBuffer, 'bandpass', 280, 0.7, 0.3);
      cNoise.gain.connect(this.chaseGain);
      this.chaseNoise = cNoise;
    }

    _buildBreath() {
      const ctx = this.ctx;
      this.breathGain = ctx.createGain();
      this.breathGain.gain.value = 0.0001;
      this.breathGain.connect(this.master);
      this.breathFilter = ctx.createBiquadFilter();
      this.breathFilter.type = 'bandpass';
      this.breathFilter.frequency.value = 520;
      this.breathFilter.Q.value = 0.9;

      const src = ctx.createBufferSource();
      src.buffer = this.brownBuffer;
      src.loop = true;
      src.connect(this.breathFilter);
      this.breathFilter.connect(this.breathGain);
      src.start();

      // slow breathing envelope
      const breathe = ctx.createOscillator();
      breathe.type = 'sine'; breathe.frequency.value = 0.31;
      const breatheGain = ctx.createGain();
      breatheGain.gain.value = 0.014;
      breathe.connect(breatheGain);
      breatheGain.connect(this.breathGain.gain);
      breathe.start();
      this.breatheOsc = breathe;
    }

    _pickVoice() {
      if (!this.speech) return;
      if (this.voice) return;
      try {
        const voices = this.speech.getVoices();
        this.voice = voices.find(function (v) { return /^fa/i.test(v.lang); }) ||
          voices.find(function (v) { return /persian|farsi/i.test(v.name); }) || null;
        if (!this.voice && !this.voiceWarned) {
          this.voiceWarned = true;
          console.info('Persian speech voice not found; Persian dialogue will show as subtitles only.');
        }
      } catch (err) { /* speech is optional */ }
      if (!this.voice) {
        try {
          this.speech.addEventListener('voiceschanged', () => {
            try {
              const voices = this.speech.getVoices();
              this.voice = voices.find(function (v) { return /^fa/i.test(v.lang); }) || null;
            } catch (e2) {}
          }, { once: true });
        } catch (e2) {}
      }
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.ctx && this.master) {
        this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.05);
      }
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (!this.enabled && this.speech) {
        try { this.speech.cancel(); } catch (err) {}
      }
      if (this.ctx && this.master) {
        this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.08);
      }
    }

    pauseAll() {
      this.paused = true;
      if (this.speech) { try { this.speech.cancel(); } catch (err) {} }
      if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(function () {});
    }

    resumeAll() {
      this.paused = false;
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(function () {});
    }

    update(dt, info) {
      if (!this.ctx || !this.started || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      this.proximity = Math.max(0, Math.min(1, info.proximity || 0));
      this.chaseLevel += ((info.chase ? 1 : 0) - this.chaseLevel) * Math.min(1, dt * 2.6);
      this.danger = Math.max(0, Math.min(1, info.danger || 0));
      this.stage = info.stage || 0;
      this.hidden = !!info.hidden;

      // Random, abrupt stretches of near-silence are one of the cheapest
      // and most effective ways to make a dark room feel wrong.
      if (!this.silenced && !info.chase && now > this.nextSilence) {
        this.silenced = true;
        this.silenceEnd = now + 1.35 + Math.random() * 1.5;
        this.nextSilence = now + 32 + Math.random() * 40;
        this._playSubDrop();
      }
      if (this.silenced && now > this.silenceEnd) this.silenced = false;

      const stageDim = 1 - this.stage * 0.11;
      const ambTarget = this.silenced ? 0.015 : (0.24 * stageDim + this.chaseLevel * 0.08);
      this.ambientGain.gain.setTargetAtTime(Math.max(0.006, ambTarget), now, 0.35);
      this.chaseGain.gain.setTargetAtTime(Math.max(0.0001, (this.chaseLevel * 0.95 + this.proximity * 0.15)), now, 0.25);
      this.chaseOsc.frequency.setTargetAtTime(46 + this.proximity * 7 + this.chaseLevel * 5, now, 0.5);
      this.chaseOsc2.frequency.setTargetAtTime(50.5 + this.proximity * 8 + this.chaseLevel * 5, now, 0.5);

      const breathTarget = info.hidden ? (0.07 + this.proximity * 0.48) :
        Math.min(0.55, this.proximity * 0.48 + this.chaseLevel * 0.16);
      this.breathGain.gain.setTargetAtTime(Math.max(0.0001, breathTarget), now, 0.2);
      this.breathFilter.frequency.setTargetAtTime(430 + this.proximity * 420, now, 0.3);
      this.breatheOsc.frequency.setTargetAtTime(0.24 + this.chaseLevel * 0.33, now, 0.4);

      // heartbeat: a double thump, quicker and louder as he gets close
      const heartNeed = Math.max(this.chaseLevel, this.proximity * 1.3, this.danger);
      if (heartNeed > 0.18) {
        this.heartTimer -= dt;
        if (this.heartTimer <= 0) {
          this.heartTimer = 1.08 - Math.min(0.68, heartNeed * 0.64);
          this._heartbeatThump(this.ctx.currentTime, 0.12 + heartNeed * 0.24, 54 - heartNeed * 10);
          this._heartbeatThump(this.ctx.currentTime + 0.19, 0.08 + heartNeed * 0.17, 48 - heartNeed * 9);
        }
      } else {
        this.heartTimer = Math.min(this.heartTimer, 0.25);
      }

      if (this.whineGain) {
        this.whineGain.gain.setTargetAtTime(0.007 + this.stage * 0.0035, now, 0.8);
      }
    }

    _heartbeatThump(when, amp, freq) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, when);
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freq * 0.58), when + 0.16);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.01, amp), when + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.27);
      osc.connect(g);
      g.connect(this.master);
      osc.start(when);
      osc.stop(when + 0.31);
    }

    _playSubDrop() {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(52, now);
      osc.frequency.exponentialRampToValueAtTime(23, now + 0.9);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.26, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      osc.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + 1.2);
    }

    _panner(pan) {
      const ctx = this.ctx;
      const p = Math.max(-1, Math.min(1, pan || 0));
      if (ctx.createStereoPanner) {
        const n = ctx.createStereoPanner();
        n.pan.value = p;
        return n;
      }
      return ctx.createGain();
    }

    playFootstep(options) {
      if (!this.ctx || this.ctx.state !== 'running' || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const o = options || {};
      const gain = Math.max(0, Math.min(1, o.gain == null ? 0.16 : o.gain));
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 0.72 + Math.random() * 0.3;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = o.enemy ? (260 + Math.random() * 90) : (300 + Math.random() * 170);
      filter.Q.value = 0.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(Math.max(0.005, gain), now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      const pan = this._panner(o.pan || 0);
      src.connect(filter); filter.connect(g); g.connect(pan); pan.connect(this.master);
      src.start(now, Math.random() * 1.4, 0.17);

      // low thump under the scuff so footsteps carry some weight
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(o.enemy ? 74 : 57, now);
      osc.frequency.exponentialRampToValueAtTime(37, now + 0.1);
      og.gain.setValueAtTime(gain * 0.35, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      osc.connect(og); og.connect(pan);
      osc.start(now); osc.stop(now + 0.16);
    }

    playDoor(locked, pan) {
      if (!this.ctx || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const p = this._panner(pan || 0);
      p.connect(this.master);
      if (locked) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square'; osc.frequency.value = 72;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        osc.connect(g); g.connect(p);
        osc.start(now); osc.stop(now + 0.25);
        return;
      }
      // creak: slowly moving resonant sweep
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(64, now);
      osc.frequency.linearRampToValueAtTime(108, now + 0.38);
      osc.frequency.linearRampToValueAtTime(83, now + 0.7);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 280; f.Q.value = 6;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.055, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      osc.connect(f); f.connect(g); g.connect(p);
      osc.start(now); osc.stop(now + 0.76);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass'; nf.frequency.value = 620; nf.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.exponentialRampToValueAtTime(0.035, now + 0.1);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      src.connect(nf); nf.connect(ng); ng.connect(p);
      src.start(now, Math.random(), 0.55);
    }

    playPickup(type) {
      if (!this.ctx || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const freqs = type === 'key' ? [392, 587.33, 784] :
        type === 'clue' ? [261.63, 329.63] : [659.25, 880];
      freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type === 'key' ? 'triangle' : 'sine';
        osc.frequency.value = f;
        const t = now + i * 0.09;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(type === 'key' ? 0.12 : 0.065, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        osc.connect(g); g.connect(this.master);
        osc.start(t); osc.stop(t + 0.65);
      });
    }

    playBump() {
      if (!this.ctx || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 210;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(now, Math.random(), 0.3);
    }

    playWhisper(pan) {
      if (!this.ctx || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 1.5 + Math.random() * .8;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 1700 + Math.random() * 1200; f.Q.value = 2.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.035, now + 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
      const p = this._panner(pan || (Math.random() * 1.4 - .7));
      src.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
      src.start(now, Math.random(), 0.9);
    }

    playStinger() {
      if (!this.ctx || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      // A sudden scrape of noise, a cluster of high strings, and a sub thump.
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass'; nf.frequency.setValueAtTime(1800, now);
      nf.frequency.exponentialRampToValueAtTime(320, now + 0.5);
      nf.Q.value = 1.3;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.exponentialRampToValueAtTime(0.22, now + 0.012);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      src.connect(nf); nf.connect(ng); ng.connect(this.master);
      src.start(now, 0, 0.7);

      [349, 415, 622, 831, 1244].forEach((f) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.47, now + 0.42);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.035, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
        osc.connect(g); g.connect(this.master);
        osc.start(now); osc.stop(now + 0.5);
      });

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(54, now);
      osc.frequency.exponentialRampToValueAtTime(27, now + 0.7);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.34, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
      osc.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + 0.95);
    }

    playJumpscare() {
      if (!this.ctx || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      this.playStinger();
      // shredding, rising scrape right behind the face
      const src = ctx.createBufferSource();
      src.buffer = this.brownBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass'; f.frequency.setValueAtTime(160, now);
      f.frequency.exponentialRampToValueAtTime(1400, now + 0.7);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.38, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(now, 0, 1.45);
    }

    speak(text, options) {
      if (!this.enabled || !this.speech || this.paused) return;
      const o = options || {};
      const now = performance.now() / 1000;
      // Never let two lines stomp on each other or repeat too often.
      if (now - this.lastVoice < (o.cooldown == null ? 8 : o.cooldown)) return;
      this.lastVoice = now;
      try {
        this.speech.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'fa-IR';
        u.rate = o.rate || 0.86;
        u.pitch = o.pitch || 0.52;
        u.volume = Math.max(0, Math.min(1, (this.volume + 0.15) * (o.volume || 1)));
        if (this.voice) u.voice = this.voice;
        this.speech.speak(u);
      } catch (err) { /* subtitles still carry the line */ }
    }

    speakLine(kind, options) {
      const line = this.pickLine(kind);
      if (line) this.speakText(line, options);
      return line;
    }

    pickLine(kind) {
      const arr = LINES[kind];
      return arr && arr.length ? pick(arr) : '';
    }

    speakText(text, options) {
      if (text) this.speak(text, options);
    }

    stopSpeech() {
      if (this.speech) { try { this.speech.cancel(); } catch (err) {} }
    }

    // tiny UI acknowledgement, only after the context has been unlocked
    uiClick() {
      if (!this.ctx || this.ctx.state !== 'running' || !this.enabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.value = 520;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.035, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + 0.08);
    }
  }

  window.HorrorAudio = new AudioEngine();
})();
