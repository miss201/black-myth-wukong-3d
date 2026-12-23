/* ===================== 程序化音效引擎 (WebAudio) =====================
 * 所有声音实时合成，无任何外部音频文件。
 * ================================================================ */

class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambient = null;
    this.drums = null;
    this.nextBeat = 0;
    this.beatIdx = 0;
    this.muted = false;
  }

  // 必须在用户手势后调用（浏览器自动播放策略）
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
  }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  /* ---------- 基础元件 ---------- */

  _noiseBuffer(dur) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _env(gainNode, t0, peak, attack, decay) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(peak, 0.0001), t0 + attack);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  _osc(type, freq, t0, dur, peak, freqEnd) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), t0 + dur);
    this._env(g, t0, peak, 0.008, dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  }

  _noise(t0, dur, peak, filterType, f0, f1, q) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(dur + 0.05);
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType || 'bandpass';
    flt.frequency.setValueAtTime(f0, t0);
    if (f1 !== undefined) flt.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t0 + dur);
    flt.Q.value = q || 1;
    const g = this.ctx.createGain();
    this._env(g, t0, peak, 0.01, dur);
    src.connect(flt); flt.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  /* ---------- 音效表 ---------- */

  play(name) {
    if (!this.ctx || this.muted) return;
    const t = this.now() + 0.01;
    switch (name) {
      case 'swing':        // 轻剑挥空
        this._noise(t, 0.14, 0.22, 'bandpass', 400, 2400, 2.5);
        break;
      case 'swingHeavy':   // 重剑挥出
        this._noise(t, 0.26, 0.3, 'bandpass', 180, 1100, 2);
        this._osc('sawtooth', 90, t, 0.22, 0.06, 45);
        break;
      case 'hit':          // 命中敌人
        this._osc('sine', 150, t, 0.12, 0.5, 55);
        this._noise(t, 0.07, 0.25, 'lowpass', 900, 300, 1);
        break;
      case 'hitHeavy':
        this._osc('sine', 120, t, 0.2, 0.7, 40);
        this._noise(t, 0.14, 0.4, 'lowpass', 700, 200, 1);
        this._osc('square', 70, t + 0.02, 0.1, 0.12, 30);
        break;
      case 'hurt':         // 玩家受击
        this._osc('sawtooth', 220, t, 0.22, 0.22, 90);
        this._noise(t, 0.16, 0.2, 'lowpass', 800, 250, 1);
        break;
      case 'roll':         // 翻滚
        this._noise(t, 0.3, 0.16, 'lowpass', 500, 120, 0.8);
        break;
      case 'dash':
        this._noise(t, 0.18, 0.14, 'bandpass', 300, 1400, 1.5);
        break;
      case 'ghostDie':     // 狼妖消散
        this._osc('sine', 640, t, 0.5, 0.16, 130);
        this._osc('sine', 950, t + 0.04, 0.4, 0.08, 200);
        this._noise(t, 0.4, 0.1, 'highpass', 1500, 3000, 1);
        break;
      case 'wail':         // 狼妖尖啸（前摇提示）
        this._wail(t, 0.55, 520, 0.1);
        break;
      case 'wailBig':
        this._wail(t, 1.0, 300, 0.16);
        break;
      case 'roar':         // 黑熊精怒吼
        this._roar(t, 1.4);
        break;
      case 'roarShort':
        this._roar(t, 0.7);
        break;
      case 'quake':        // 地震
        this._noise(t, 1.2, 0.5, 'lowpass', 120, 40, 0.5);
        this._osc('sine', 45, t, 1.1, 0.4, 28);
        break;
      case 'slam':         // 跳劈落地
        this._osc('sine', 100, t, 0.3, 0.6, 30);
        this._noise(t, 0.4, 0.45, 'lowpass', 400, 80, 0.7);
        break;
      case 'drink':        // 饮酒咕咚
        for (let i = 0; i < 3; i++) {
          this._osc('sine', 180 + i * 40, t + i * 0.16, 0.1, 0.18, 320 + i * 40);
        }
        break;
      case 'immobilize':   // 定身术铃音
        this._osc('sine', 880, t, 0.8, 0.16, 870);
        this._osc('sine', 1320, t, 0.7, 0.08, 1310);
        this._noise(t, 0.25, 0.08, 'highpass', 3000, 5000, 1);
        break;
      case 'heal':
        this._osc('sine', 520, t, 0.5, 0.12, 780);
        this._osc('sine', 660, t + 0.12, 0.5, 0.1, 990);
        break;
      case 'perfect':      // 闪身子弹时间
        this._osc('sine', 1200, t, 0.5, 0.14, 500);
        this._noise(t, 0.3, 0.1, 'highpass', 2000, 4000, 1);
        break;
      case 'chargeStart':
        this._chargeStart();
        break;
      case 'chargeLoop':
        break;
      case 'chargeRelease':
        this._chargeStop();
        break;
      case 'transform':    // 黑熊精魔化
        this._roar(t, 2.0);
        this._noise(t + 0.3, 1.6, 0.3, 'bandpass', 100, 2000, 1);
        break;
      case 'death':        // 玩家死亡锣声
        this._gong(t, 2.2);
        break;
      case 'victory':      // 胜利短旋律（宫调五声）
        this._melody(t);
        break;
      case 'ui':
        this._osc('sine', 660, t, 0.12, 0.1, 640);
        break;
    }
  }

  _wail(t, dur, base, peak) {
    // 正弦 + 颤音，妖气森森
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(base * 1.3, t);
    o.frequency.exponentialRampToValueAtTime(base, t + dur * 0.3);
    o.frequency.exponentialRampToValueAtTime(base * 0.55, t + dur);
    lfo.frequency.value = 7;
    lfoG.gain.value = base * 0.12;
    lfo.connect(lfoG); lfoG.connect(o.frequency);
    this._env(g, t, peak, 0.08, dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.1);
    lfo.start(t); lfo.stop(t + dur + 0.1);
  }

  _roar(t, dur) {
    // 低频锯齿 + 失真 + 噪声咆哮
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3); }
    shaper.curve = curve;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(85, t);
    o.frequency.exponentialRampToValueAtTime(38, t + dur);
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    lfo.frequency.value = 11;
    lfoG.gain.value = 14;
    lfo.connect(lfoG); lfoG.connect(o.frequency);
    this._env(g, t, 0.5, 0.06, dur);
    o.connect(shaper); shaper.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.1);
    lfo.start(t); lfo.stop(t + dur + 0.1);
    this._noise(t, dur * 0.8, 0.25, 'lowpass', 500, 150, 0.6);
  }

  _gong(t, dur) {
    [98, 147, 220, 340].forEach((f, i) => {
      this._osc('sine', f, t, dur * (1 - i * 0.15), 0.22 / (i * 0.6 + 1), f * 0.985);
    });
    this._noise(t, 0.5, 0.2, 'bandpass', 300, 200, 1);
  }

  _melody(t) {
    // 五声音阶上行，胜利凯歌
    const notes = [261.6, 311.1, 349.2, 392, 523.3, 392, 523.3];
    const step = 0.17;
    notes.forEach((f, i) => {
      this._osc('triangle', f, t + i * step, 0.35, 0.12, f);
      if (i % 2 === 0) this._osc('sine', f / 2, t + i * step, 0.35, 0.08, f / 2);
    });
  }

  /* ---------- 蓄力音 ---------- */

  _chargeStart() {
    if (this._chargeOsc) return;
    const t = this.now();
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(80, t);
    o.frequency.linearRampToValueAtTime(380, t + 1.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 1.6);
    o.connect(g); g.connect(this.master);
    o.start(t);
    this._chargeOsc = { o, g };
  }

  _chargeStop() {
    if (!this._chargeOsc) return;
    const { o, g } = this._chargeOsc;
    const t = this.now();
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.stop(t + 0.15);
    this._chargeOsc = null;
  }

  stopCharge() {
    if (this.ctx && this._chargeOsc) this._chargeStop();
  }

  /* ---------- 环境风声 ---------- */

  startAmbient() {
    if (!this.ctx || this.ambient) return;
    const t = this.now();
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(4);
    src.loop = true;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 400;
    flt.Q.value = 0.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 3);
    // 风声缓慢起伏
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    lfo.frequency.value = 0.13;
    lfoG.gain.value = 140;
    lfo.connect(lfoG); lfoG.connect(flt.frequency);
    src.connect(flt); flt.connect(g); g.connect(this.master);
    src.start(t); lfo.start(t);
    this.ambient = { src, g, lfo };
  }

  stopAmbient() {
    if (!this.ambient) return;
    const t = this.now();
    this.ambient.g.gain.linearRampToValueAtTime(0.0001, t + 0.8);
    this.ambient.src.stop(t + 1);
    this.ambient.lfo.stop(t + 1);
    this.ambient = null;
  }

  /* ---------- Boss 战鼓点 ---------- */

  startDrums() { this.nextBeat = this.now() + 0.2; this.beatIdx = 0; this._drumOn = true; }
  stopDrums() { this._drumOn = false; }

  // 每帧调用，按 audio 时钟调度鼓点（避免 setInterval 漂移）
  update() {
    if (!this.ctx || !this._drumOn || this.muted) return;
    const ahead = 0.25;
    while (this.nextBeat < this.now() + ahead) {
      const t = Math.max(this.nextBeat, this.now());
      const b = this.beatIdx % 16;
      // 阵鼓节奏：X..X..X.X..X..X.  重音在 0 和 8
      if (b === 0 || b === 8) this._drum(t, 0.5, 95);
      else if (b === 3 || b === 6 || b === 10 || b === 13) this._drum(t, 0.3, 80);
      else if (b === 4 || b === 12) this._drum(t, 0.22, 130);
      this.nextBeat += 60 / 128 / 2; // 128bpm 八分音符
      this.beatIdx++;
    }
  }

  _drum(t, peak, freq) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.4, t + 0.14);
    this._env(g, t, peak, 0.005, 0.18);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.25);
  }
}

window.AudioSys = AudioSys;
