import { BlowDetector, FFT } from './blow.js';
import { SONGS } from './catalog.js';

const url = (f) => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/music/${f}`;
export class Sound {
  constructor() { this.buffers = {}; this.detector = new BlowDetector(); this.mic = 'off'; this.token = 0; }

  /** 사용자 동작 안에서 호출해야 한다 */
  unlock() {
    if (!this.ctx) {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iOS: 무음 스위치가 켜져 있어도 들리게
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.out = this.ctx.createDynamicsCompressor(); this.out.connect(this.ctx.destination);
      const n = this.ctx.sampleRate * 2, b = (this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate)), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      // 거친 면에 긁히는 듯 1~3ms 마다 세기가 들쭉날쭉한 잡음
      const r = (this.rough = this.ctx.createBuffer(1, n, this.ctx.sampleRate)).getChannelData(0);
      for (let i = 0, left = 0, amp = 0; i < n; i++) { if (left-- <= 0) { left = this.ctx.sampleRate * (0.001 + Math.random() * 0.002); amp = 0.15 + 1.6 * Math.random() ** 3; } r[i] = d[i] * amp; }
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  /** 아이폰은 마이크를 켜거나 전화가 오면 소리의 시계를 멈추기도 한다. 멈춰 있으면 다시 돌린다 */
  keep(now) {
    if (!this.ctx || now < (this.checkAt || 0)) return;
    this.checkAt = now + 500;
    const t = this.ctx.currentTime;
    this.frozen = t === this.seen ? this.frozen + 1 : 0;
    this.seen = t;
    if (!this.frozen) return;
    if (this.ctx.state === 'running') { if (this.frozen < 2) return; this.ctx.suspend().catch(() => {}); } // 도는 척만 한다
    this.ctx.resume().catch(() => {});
  }

  /** 파일만 미리 받아 둔다 (해독은 소리가 허용된 뒤에) */
  prefetch(id) {
    this.files ||= {};
    const { file } = SONGS.find((s) => s.id === id);
    if (!file) return Promise.resolve(); // 음악 없음
    return (this.files[id] ||= fetch(url(file))
      .then((r) => { if (!r.ok) throw new Error(`음악 파일 응답 ${r.status}`); return r.arrayBuffer(); })
      .catch((e) => { delete this.files[id]; throw e; }));
  }

  /** 바로 틀 수 있게 준비한다. 소리가 허용되기 전에는 파일만 받는다 */
  ready(id) { return this.ctx && SONGS.find((s) => s.id === id).file ? this.load(id) : this.prefetch(id); }

  /** 풀어 놓은 소리는 한 곡에 수십 MB 라 지금 쓰는 곡만 남긴다 */
  load(id) {
    for (const k in this.buffers) if (k !== id) delete this.buffers[k];
    return (this.buffers[id] ||= this.prefetch(id)
      .then((a) => this.ctx.decodeAudioData(a.slice(0)))
      .catch((e) => { delete this.buffers[id]; throw e; }));
  }

  async play(id, delay = 0, onEnd) {
    this.stop(0.15);
    const token = ++this.token;
    const at = this.ctx.currentTime + delay;
    const buffer = await this.load(id);
    if (token !== this.token) return; // 불러오는 사이 멈췄다
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buffer; g.gain.value = 0.75;
    src.connect(g).connect(this.out);
    src.onended = () => { if (this.song?.src === src) { this.song = null; onEnd?.(); } };
    src.start(Math.max(at, this.ctx.currentTime));
    this.song = { src, g };
  }

  stop(fade = 0.8) {
    this.token++;
    if (!this.song) return;
    const { src, g } = this.song, t = this.ctx.currentTime;
    this.song = null;
    if (this.ctx.state !== 'running' || this.frozen) { g.disconnect(); src.stop(); return; } // 멈춰 있던 노래가 뒤늦게 터지지 않게
    g.gain.setTargetAtTime(0, t, fade / 3); src.stop(t + fade * 1.5);
  }

  /** 필터를 거친 잡음 한 번: 성냥, 스위치, 불 꺼지는 소리 */
  burst({ rough, type = 'bandpass', from, to = from, q = 0.8, gain, attack = 0.005, dur, at = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = rough ? this.rough : this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  /** 성냥이 은은하게 그어지며 켜지는 소리 */
  strike() { this.burst({ rough: true, from: 1800, to: 1400, q: 0.5, gain: 0.18, attack: 0.03, dur: 0.22 }); this.burst({ type: 'lowpass', from: 500, to: 900, q: 0.3, gain: 0.14, attack: 0.1, dur: 0.5, at: 0.12 }); }
  /** 종이 서랍이 미끄러지는 소리 */
  slide() { this.burst({ rough: true, from: 1300, to: 1000, q: 0.5, gain: 0.07, attack: 0.02, dur: 0.11 }); }
  catch() { this.burst({ type: 'lowpass', from: 500, to: 1000, q: 0.3, gain: 0.1, attack: 0.07, dur: 0.3 }); }
  puff() { this.burst({ type: 'lowpass', from: 1000, to: 500, q: 0.3, gain: 0.05, attack: 0.04, dur: 0.2 }); }
  /** 음높이가 미끄러지는 짧은 소리 */
  tone({ from, to, gain, attack = 0.005, dur, at = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  }
  /** 케이크가 접시에 놓이는 '턱' */
  thud() { this.tone({ from: 230, to: 110, gain: 0.5, attack: 0.003, dur: 0.09 }); this.burst({ from: 900, to: 500, q: 0.9, gain: 0.3, attack: 0.003, dur: 0.05 }); }
  /** 성냥이 한꺼번에 타오르는 소리 */
  whoosh() { this.burst({ type: 'lowpass', from: 260, to: 700, q: 0.3, gain: 0.13, attack: 0.16, dur: 0.75 }); this.burst({ rough: true, from: 1500, to: 1000, q: 0.5, gain: 0.05, attack: 0.05, dur: 0.35 }); }
  /** 종이가 타며 타닥거리는 소리 */
  crackle() { const v = 0.03 + Math.random() * 0.07; this.burst({ from: 1500 + Math.random() * 2500, q: 1.5, gain: v, attack: 0.001, dur: 0.02 + Math.random() * 0.03 }); this.burst({ rough: true, type: 'lowpass', from: 700, to: 500, q: 0.3, gain: 0.05, attack: 0.08, dur: 0.35 }); }
  /** 음식을 건드렸을 때의 부드러운 '퉁' */
  boing() { this.tone({ from: 170, to: 250, gain: 0.09, attack: 0.006, dur: 0.1 }); this.tone({ from: 190, to: 105, gain: 0.17, attack: 0.004, dur: 0.1, at: 0.17 }); }
  click() { this.burst({ from: 2600, gain: 0.5, dur: 0.03, q: 2 }); this.burst({ from: 700, gain: 0.5, dur: 0.05, q: 3, at: 0.012 }); }

  async openMic() {
    if (this.mic === 'on' || this.mic === 'pending') return this.mic;
    if (!navigator.mediaDevices?.getUserMedia) return (this.mic = 'unsupported');
    this.mic = 'pending';
    let stream;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; // iOS: 마이크를 켜도 노래가 나오게
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = FFT; this.analyser.smoothingTimeConstant = 0;
      this.stream = stream;
      this.source = this.ctx.createMediaStreamSource(stream);
      this.source.connect(this.analyser); // 스피커로는 연결하지 않는다
      this.bins = new Float32Array(this.analyser.frequencyBinCount);
      stream.getAudioTracks()[0].onended = () => this.closeMic(); // 전화가 오거나 장치가 빠졌다
      this.mic = 'on';
    } catch (e) {
      console.warn('마이크를 열 수 없음:', e.name);
      stream?.getTracks().forEach((t) => t.stop());
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      this.mic = e.name === 'NotAllowedError' ? 'denied' : 'unsupported';
    }
    return this.mic;
  }

  closeMic() {
    if (this.mic !== 'on') return;
    this.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.source.disconnect(); this.mic = 'off';
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  }

  wind(dt) {
    if (this.mic !== 'on' || this.ctx.state !== 'running') return 0;
    this.analyser.getFloatFrequencyData(this.bins);
    return this.detector.process(this.bins, this.ctx.sampleRate, dt);
  }
}
