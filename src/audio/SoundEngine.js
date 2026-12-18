import { CHRISTMAS_TRACKS } from '../config/tracks.js';
import { MUSIC_TRACKS, musicTrackUrl } from '../config/music-tracks.js';

const FIREWORK_SAMPLE_BASE = './audio/fireworks/';
const FIREWORK_SAMPLE_FILES = {
  lift: ['lift1.mp3', 'lift2.mp3', 'lift3.mp3'],
  burst: ['burst1.mp3', 'burst2.mp3'],
  burstSmall: ['burst-sm-1.mp3', 'burst-sm-2.mp3'],
  crackle: ['crackle1.mp3'],
  crackleSmall: ['crackle-sm-1.mp3'],
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const IOS_SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAAAA';

function decodeAudioCompat(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    const maybePromise = ctx.decodeAudioData(arrayBuffer, resolve, reject);
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(resolve, reject);
    }
  });
}

export class SoundEngine {
  constructor(options = {}) {
    this.onChange = options.onChange || (() => {});
    this.enabled = true;
    this.readyToPlay = !options.deferStart;
    this.currentTrackIdx = 0;
    this.noteStep = 0;
    this.musicTimer = 0;
    this.suspendedByPage = false;
    this._musicEnded = false;

    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;
    this.samples = {
      lift: [],
      burst: [],
      burstSmall: [],
      crackle: [],
      crackleSmall: [],
    };
    this._samplesPromise = null;
    this._preloadTimer = 0;
    this._duckRestoreTimer = 0;
    this._lastLiftMs = 0;
    this.lastSparkMs = 0;
    this.sparkIndex = 0;
    this._iosHtmlAudio = null;

    // 文件背景音乐（public/music），优先于合成圣诞曲
    this.fileTracks = options.fileTracks ?? (typeof globalThis.document !== 'undefined' ? MUSIC_TRACKS : []);
    this._musicEl = null;
    this._musicElSrc = null;
    this._musicSourceNode = null;
  }

  get _hasFileTracks() {
    return Array.isArray(this.fileTracks) && this.fileTracks.length > 0;
  }

  get isPlaying() {
    return Boolean(
      this.enabled &&
      this.ctx &&
      this.ctx.state === 'running' &&
      !this.suspendedByPage &&
      (this._hasFileTracks ? this._musicEl && !this._musicEl.paused : this.musicTimer)
    );
  }

  get isPendingUnlock() {
    return Boolean(this.enabled && !this.suspendedByPage && !this.isPlaying);
  }

  get currentTrack() {
    if (this._hasFileTracks) {
      return this.fileTracks[this.currentTrackIdx % this.fileTracks.length];
    }
    return CHRISTMAS_TRACKS[this.currentTrackIdx] || CHRISTMAS_TRACKS[0];
  }

  setOnChange(cb) {
    this.onChange = cb || (() => {});
  }

  _emitChange() {
    this.onChange(this.isPlaying);
  }

  _getAudioContextCtor() {
    return globalThis.AudioContext || globalThis.webkitAudioContext || null;
  }

  _isIOS() {
    const nav = globalThis.navigator;
    if (!nav) return false;
    const ua = nav.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1);
  }

  _configureAudioSession() {
    try {
      const session = globalThis.navigator?.audioSession;
      if (session && session.type !== 'playback') {
        session.type = 'playback';
      }
    } catch {}
  }

  _primeIOSAudio(ctx) {
    if (!globalThis.navigator?.audioSession && typeof globalThis.Audio === 'function') {
      try {
        if (!this._iosHtmlAudio) {
          const el = new globalThis.Audio(IOS_SILENT_WAV);
          el.playsInline = true;
          el.setAttribute?.('playsinline', '');
          el.setAttribute?.('webkit-playsinline', '');
          this._iosHtmlAudio = el;
        }
        const p = this._iosHtmlAudio.play?.();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {}
    }
    if (ctx && typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {}
    }
  }

  ensureAudio() {
    if (!this.ctx) {
      const AudioCtx = this._getAudioContextCtor();
      if (!AudioCtx) return null;

      this._configureAudioSession();
      const ctx = new AudioCtx();
      this.ctx = ctx;

      ctx.addEventListener?.('statechange', () => {
        if (this.enabled && this.readyToPlay && ctx.state === 'running' && !this.suspendedByPage && !this.isPlaying && !this._musicEnded) {
          this.startMusicPlayback();
        } else {
          this._emitChange();
        }
      });

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(ctx.destination);

      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0.9;
      this.musicGain.connect(this.masterGain);

      const sfxOut = typeof ctx.createDynamicsCompressor === 'function'
        ? (() => {
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -10;
            comp.knee.value = 16;
            comp.ratio.value = 4;
            comp.attack.value = 0.003;
            comp.release.value = 0.18;
            comp.connect(this.masterGain);
            return comp;
          })()
        : this.masterGain;

      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = 0.95;
      this.sfxGain.connect(sfxOut);

      const rate = ctx.sampleRate || 44100;
      const len = Math.max(1, Math.floor(rate * 0.2));
      const buf = ctx.createBuffer(1, len, rate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    return this.ctx;
  }

  _scheduleFireworkPreload() {
    if (this._samplesPromise || this._preloadTimer) return;
    this._preloadTimer = globalThis.setTimeout(() => {
      this._preloadTimer = 0;
      this.preloadFireworkSamples();
    }, 600);
  }

  preloadFireworkSamples() {
    if (this._samplesPromise) return this._samplesPromise;
    const ctx = this.ctx;
    if (!ctx || typeof ctx.decodeAudioData !== 'function' || typeof globalThis.fetch !== 'function') {
      return Promise.resolve(this.samples);
    }

    const tasks = [];
    for (const [group, files] of Object.entries(FIREWORK_SAMPLE_FILES)) {
      for (const file of files) {
        tasks.push(
          globalThis.fetch(FIREWORK_SAMPLE_BASE + file)
            .then((res) => (res.ok ? res.arrayBuffer() : null))
            .then((buf) => (buf && this.ctx ? decodeAudioCompat(this.ctx, buf) : null))
            .then((audioBuffer) => {
              if (audioBuffer) this.samples[group].push(audioBuffer);
            })
            .catch(() => {
              // 忽略单条样本网络或解码失败，保留兜底合成音
            })
        );
      }
    }

    this._samplesPromise = Promise.all(tasks).then(() => this.samples);
    return this._samplesPromise;
  }

  _playSample(group, { pan = 0, volume = 0.75, rateMin = 0.92, rateMax = 1.10, delay = 0 } = {}) {
    const ctx = this.ctx;
    const pool = this.samples[group];
    if (!ctx || !this.sfxGain || !pool?.length) return false;

    const buffer = pool[Math.floor(Math.random() * pool.length)];
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (src.playbackRate) {
      src.playbackRate.value = rateMin + Math.random() * (rateMax - rateMin);
    }

    const gain = ctx.createGain();
    gain.gain.value = volume;

    src.connect(gain);
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -0.85, 0.85);
      gain.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      gain.connect(this.sfxGain);
    }

    src.start(ctx.currentTime + delay);
    return true;
  }

  _duckMusic(durationSec = 2.4) {
    if (this.ctx && this.musicGain) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
      this.musicGain.gain.linearRampToValueAtTime(0.48, now + 0.14);
    }

    globalThis.clearTimeout(this._duckRestoreTimer);
    this._duckRestoreTimer = globalThis.setTimeout(() => {
      if (!this.ctx || !this.musicGain) return;
      const t = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(t);
      this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, t);
      this.musicGain.gain.linearRampToValueAtTime(0.9, t + 0.8);
    }, durationSec * 1000);
  }

  // 主音色：sine 基频 + 2× triangle 双振荡器钟琴音色
  playBellNote(freq, duration = 0.45, volume = 0.14, delay = 0, destination = this.musicGain, pan = 0) {
    const ctx = this.ctx;
    if (!ctx || !freq || !destination) return [];
    const start = ctx.currentTime + delay;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -0.85, 0.85);
      env.connect(panner);
      panner.connect(destination);
    } else {
      env.connect(destination);
    }

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, start);
    osc1.connect(env);
    osc1.start(start);
    osc1.stop(start + duration + 0.02);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, start);
    const overGain = ctx.createGain();
    overGain.gain.value = 0.24;
    osc2.connect(overGain);
    overGain.connect(env);
    osc2.start(start);
    osc2.stop(start + duration + 0.02);
    return [osc1, osc2];
  }

  // 每 8 拍叠一个 triangle 三和弦铺底（Warm Pad）
  playWarmPad(chord, duration = 1.9, volume = 0.045) {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !chord?.length) return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + Math.min(0.28, duration * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    filter.connect(env);
    env.connect(this.musicGain);

    for (const freq of chord) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }
  }

  // 每 2 拍叠一段 5800 Hz 高通滤波短白噪声模拟雪橇铃沙锤
  playSleighShaker(duration = 0.065, volume = 0.045) {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(5800, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(volume, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(hp);
    hp.connect(env);
    env.connect(this.musicGain);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  _ensureMusicElement() {
    if (this._musicEl || typeof globalThis.Audio !== 'function') return this._musicEl;
    const el = new globalThis.Audio();
    el.loop = false;
    el.preload = 'auto';
    el.playsInline = true;
    el.setAttribute?.('playsinline', '');
    el.setAttribute?.('webkit-playsinline', '');
    el.addEventListener?.('play', () => { this._musicEnded = false; this._emitChange(); });
    el.addEventListener?.('pause', () => this._emitChange());
    // 列表循环：一首放完自动接下一首，最后一首放完回到第一首
    el.addEventListener?.('ended', () => {
      if (!this.enabled || this.suspendedByPage) {
        this._musicEnded = true;
        this._emitChange();
        return;
      }
      const total = this.fileTracks.length;
      if (total > 1) this.currentTrackIdx = (this.currentTrackIdx + 1) % total;
      this.noteStep = 0;
      this._musicEnded = false;
      this._startFileMusic();
    });
    this._musicEl = el;
    // 接入 WebAudio 音乐总线：烟花时可以统一压低背景音乐音量
    try {
      if (this.ctx && typeof this.ctx.createMediaElementSource === 'function' && this.musicGain) {
        this._musicSourceNode = this.ctx.createMediaElementSource(el);
        this._musicSourceNode.connect(this.musicGain);
      }
    } catch {
      this._musicSourceNode = null;
    }
    return el;
  }

  _startFileMusic() {
    const el = this._ensureMusicElement();
    if (!el) return false;
    const url = musicTrackUrl(this.currentTrack);
    if (this._musicElSrc !== url) {
      this._musicElSrc = url;
      el.src = url;
    } else if (el.ended) {
      // 同曲重播（单曲列表或循环回到原曲）：从头开始
      try {
        el.currentTime = 0;
      } catch {}
    }
    const p = el.play?.();
    if (p && typeof p.catch === 'function') {
      p.catch(() => this._emitChange());
    }
    this._scheduleFireworkPreload();
    this._emitChange();
    return true;
  }

  startMusicPlayback() {
    this.stopMusicPlayback();
    if (!this.enabled || !this.readyToPlay || this.suspendedByPage || !this.ctx || this.ctx.state !== 'running') return;

    if (this._hasFileTracks) {
      this._startFileMusic();
      return;
    }

    const track = this.currentTrack;
    const tick = () => {
      if (!this.enabled || this.suspendedByPage || !this.ctx || this.ctx.state !== 'running') return;
      const freq = track.melody[this.noteStep % track.melody.length];
      if (freq > 0) {
        this.playBellNote(freq, (track.tempoMs / 1000) * 1.9, 0.14);
      }
      if (this.noteStep % 8 === 0) {
        const barIdx = Math.floor((this.noteStep % track.melody.length) / 8);
        this.playWarmPad(track.chords[barIdx % track.chords.length], (track.tempoMs * 8) / 1000, 0.045);
        this.playBellNote(track.bass[barIdx % track.bass.length], (track.tempoMs * 6) / 1000, 0.075);
      }
      if (track.sleighBell && this.noteStep % 2 === 0) {
        this.playSleighShaker();
      }
      this.noteStep++;
    };

    tick();
    this.musicTimer = globalThis.setInterval(tick, track.tempoMs);
    this._scheduleFireworkPreload();
    this._emitChange();
  }

  stopMusicPlayback() {
    if (this.musicTimer) {
      globalThis.clearInterval(this.musicTimer);
      this.musicTimer = 0;
    }
    if (this._musicEl && !this._musicEl.paused) {
      this._musicEl.pause();
    }
  }

  // 真实录制烟花音效：升空呼啸（lift）
  playFireworkLaunch({ pan = 0, big = false } = {}) {
    if (!this.enabled || this.suspendedByPage || !this.ctx || this.ctx.state !== 'running') return false;
    if (!this._samplesPromise) this.preloadFireworkSamples();
    const nowMs = globalThis.performance?.now?.() ?? Date.now();
    if (nowMs - this._lastLiftMs < 45) return false;
    this._lastLiftMs = nowMs;

    const played = this._playSample('lift', {
      pan,
      volume: big ? 0.56 : 0.42,
      rateMin: 0.90,
      rateMax: 1.12,
    });
    if (played) this._duckMusic(2.2);
    return played;
  }

  // 真实录制烟花音效：空中炸响（burst）+ 延迟散落噼啪（crackle）
  playFireworkBurst({ pan = 0, big = false } = {}) {
    if (!this.enabled || this.suspendedByPage || !this.ctx || this.ctx.state !== 'running') return false;
    if (!this._samplesPromise) this.preloadFireworkSamples();
    const primary = big ? 'burst' : 'burstSmall';
    const fallback = big ? 'burstSmall' : 'burst';
    const played =
      this._playSample(primary, {
        pan,
        volume: big ? 0.95 : 0.72,
        rateMin: 0.88,
        rateMax: 1.10,
      }) ||
      this._playSample(fallback, {
        pan,
        volume: big ? 0.95 : 0.72,
        rateMin: 0.88,
        rateMax: 1.10,
      });

    if (played) {
      this._duckMusic(2.6);
      if (big || Math.random() < 0.65) {
        const crackleGroup = big ? 'crackle' : 'crackleSmall';
        const crackleFallback = big ? 'crackleSmall' : 'crackle';
        const crackleOpts = {
          pan: clamp(pan + (Math.random() - 0.5) * 0.35, -0.85, 0.85),
          volume: big ? 0.52 : 0.34,
          rateMin: 0.92,
          rateMax: 1.08,
          delay: 0.14 + Math.random() * 0.12,
        };
        this._playSample(crackleGroup, crackleOpts) || this._playSample(crackleFallback, crackleOpts);
      }
      return true;
    }

    this.playSfx('firework');
    return false;
  }

  // 合成音效：共 5 种（flip / explode / gather / theme / firework 兜底）
  playSfx(type) {
    if (!this.enabled || this.suspendedByPage) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfxGain) return;

    if (type === 'flip') {
      this.playBellNote(1046.5, 0.24, 0.12, 0, this.sfxGain);
      this.playBellNote(1318.5, 0.30, 0.12, 0.07, this.sfxGain);
    } else if (type === 'explode') {
      [659.3, 783.99, 1046.5, 1318.5, 2093].forEach((f, idx) => {
        this.playBellNote(f, 0.42, 0.12, idx * 0.055, this.sfxGain);
      });
    } else if (type === 'gather') {
      [1568, 1318.5, 1046.5, 659.3].forEach((f, idx) => {
        this.playBellNote(f, 0.38, 0.12, idx * 0.06, this.sfxGain);
      });
    } else if (type === 'theme') {
      [784, 1046.5, 1318.5, 1568].forEach((f, idx) => {
        this.playBellNote(f, 0.35, 0.11, idx * 0.055, this.sfxGain);
      });
    } else if (type === 'firework') {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.25);

      [1568, 1975.5, 2349.3].forEach((f, idx) => {
        this.playBellNote(f, 0.42, 0.12, 0.04 + idx * 0.055, this.sfxGain);
      });
    }
  }

  playFireworkEvent(type, detail = {}) {
    if (type === 'launch') this.playFireworkLaunch(detail);
    else if (type === 'burst') this.playFireworkBurst(detail);
    else if (type === 'chime') this.playSfx('theme');
  }

  playSpark() {
    if (!this.enabled || this.suspendedByPage || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = globalThis.performance?.now?.() ?? Date.now();
    if (nowMs - this.lastSparkMs < 75) return;
    this.lastSparkMs = nowMs;
    const scale = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
    this.playBellNote(scale[this.sparkIndex++ % scale.length], 0.28, 0.08, 0, this.sfxGain);
  }

  markSceneReady() {
    if (this.readyToPlay) return;
    this.readyToPlay = true;
    if (!this.enabled || this.suspendedByPage) return;
    if (this.ctx?.state === 'running') {
      if (!this.isPlaying) this.startMusicPlayback();
      return;
    }
    this.unlock({ fromGesture: false });
  }

  async unlock({ fromGesture = true } = {}) {
    if (!this.enabled || this.suspendedByPage) return false;
    if (this.isPlaying) return true;

    const isIOS = this._isIOS();
    if (isIOS && !fromGesture && !this.ctx) {
      return false;
    }

    this._configureAudioSession();
    const ctx = this.ensureAudio();
    if (isIOS && fromGesture && ctx && ctx.state !== 'running') {
      this._primeIOSAudio(ctx);
    }
    // iOS/Safari 要求 play() 发生在用户手势的同步调用栈里，不能等 ctx.resume() 的 await 之后
    let fileStartedInGesture = false;
    if (
      fromGesture &&
      ctx &&
      this.enabled &&
      this.readyToPlay &&
      !this.suspendedByPage &&
      this._hasFileTracks &&
      !(this._musicEl && !this._musicEl.paused)
    ) {
      fileStartedInGesture = this._startFileMusic();
    }
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && typeof ctx.resume === 'function') {
      try {
        await ctx.resume();
      } catch {
        // 浏览器尚未解锁音频时等待下次交互
      }
    }
    if (!this.enabled || this.suspendedByPage) return false;
    if (this.readyToPlay && ctx?.state === 'running' && !this.isPlaying && !fileStartedInGesture) {
      this.startMusicPlayback();
    }
    this._emitChange();
    return this.isPlaying;
  }

  async nextTrack() {
    const total = this._hasFileTracks ? this.fileTracks.length : CHRISTMAS_TRACKS.length;
    this.currentTrackIdx = (this.currentTrackIdx + 1) % total;
    this.noteStep = 0;
    this.enabled = true;
    this.readyToPlay = true;
    this.stopMusicPlayback();
    if (this._hasFileTracks && this._musicEl) this._musicEl.currentTime = 0;
    await this.unlock({ fromGesture: true });
    if (this.enabled && this.ctx?.state === 'running' && !this.isPlaying) {
      this.startMusicPlayback();
    }
    this._emitChange();
    return this.currentTrack;
  }

  async toggle() {
    if (this.isPlaying) {
      this.enabled = false;
      this.stopMusicPlayback();
      this._emitChange();
      return false;
    }

    this.enabled = true;
    this.readyToPlay = true;
    await this.unlock({ fromGesture: true });
    return this.isPlaying;
  }

  async setPageHidden(hidden) {
    this.suspendedByPage = Boolean(hidden);

    if (this.suspendedByPage) {
      this.stopMusicPlayback();
      if (this.ctx?.state === 'running' && typeof this.ctx.suspend === 'function') {
        try {
          await this.ctx.suspend();
        } catch {}
      }
      this._emitChange();
      return;
    }

    if (this.enabled) {
      this._configureAudioSession();
      if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed' && typeof this.ctx.resume === 'function') {
        try {
          await this.ctx.resume();
        } catch {}
      }
      if (this.readyToPlay && this.ctx?.state === 'running' && !this._musicEnded) {
        this.startMusicPlayback();
      }
    }
    this._emitChange();
  }

  dispose() {
    this.stopMusicPlayback();
    if (this._musicEl) {
      this._musicEl.removeAttribute?.('src');
      this._musicEl.src = '';
      this._musicEl = null;
    }
    this._musicElSrc = null;
    this._musicSourceNode = null;
    this._iosHtmlAudio = null;
    globalThis.clearTimeout(this._preloadTimer);
    this._preloadTimer = 0;
    globalThis.clearTimeout(this._duckRestoreTimer);
    if (this.ctx && typeof this.ctx.close === 'function') {
      try {
        this.ctx.close();
      } catch {}
    }
    this.ctx = null;
  }
}
