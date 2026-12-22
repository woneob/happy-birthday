import { clamp, damp, smooth } from './util.js';

export const FFT = 4096; // 낮은 목소리의 배음(약 100Hz 간격)까지 갈라 볼 수 있는 해상도

/**
 * 입김 감지기. 입김이 마이크를 때리는 소리는 저역이 강한 '잡음'이고,
 * 말소리와 음악은 배음이 뾰족한 '음'이다. 좁은 대역마다 스펙트럼 평탄도를 재서 둘을 가른다.
 */
export class BlowDetector {
  constructor() { this.floor = -65; this.flat = 0; this.value = 0; this.hold = 0; }

  /** db: AnalyserNode.getFloatFrequencyData 결과. 반환: 바람 세기 0..1 */
  process(db, sampleRate, dt) {
    const hz = sampleRate / FFT;
    let sum = 0, flat = 0, bands = 0;
    for (let f = 60; f < 1100; f += 210) {
      const a = Math.max(1, Math.round(f / hz)), b = Math.round((f + 210) / hz);
      let lin = 0, log = 0;
      for (let i = a; i < b; i++) { const v = Math.max(-140, db[i]); lin += 10 ** (v / 10); log += v; }
      const n = b - a;
      flat += 10 ** (log / n / 10) / (lin / n + 1e-15);
      sum += lin; bands++;
    }
    const level = 10 * Math.log10(sum + 1e-14);
    this.flat = damp(this.flat, flat / bands, 14, dt);
    const noisy = smooth(0.27, 0.4, this.flat);

    // 주변 소음 바닥: 내려갈 땐 빠르게, 오를 땐 천천히
    const up = level > this.floor;
    this.floor = clamp(damp(this.floor, level, up ? (this.value > 0.05 ? 0.02 : 0.25) : 3, dt), -90, -38);

    const lo = Math.max(-46, this.floor + 11);
    const hi = Math.max(lo + 18, -20);
    const raw = clamp((level - lo) / (hi - lo)) * noisy;
    // 짧은 충격음(화면 두드림)은 무시
    this.hold = raw > 0.04 ? this.hold + dt : 0;
    const target = this.hold > 0.09 ? raw : 0;
    this.value = damp(this.value, target, target > this.value ? 11 : 7, dt);
    this.level = level;
    return this.value < 0.01 ? 0 : this.value;
  }
}
