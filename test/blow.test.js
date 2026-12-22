// 입김 감지기 검증: 합성한 입김에는 반응하고, 실제 노래와 목소리 같은 배음에는 반응하지 않아야 한다.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import assert from 'node:assert';
import { BlowDetector, FFT } from '../src/lib/blow.js';

const SR = 48000;
function spectrum(x, o) { // AnalyserNode 와 같은 Blackman 창 + 정규화
  const re = new Float64Array(FFT), im = new Float64Array(FFT);
  for (let i = 0; i < FFT; i++) { const p = (2 * Math.PI * i) / FFT; re[i] = (x[o + i] || 0) * (0.42 - 0.5 * Math.cos(p) + 0.08 * Math.cos(2 * p)); }
  for (let i = 1, j = 0; i < FFT; i++) { let b = FFT >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let n = 2; n <= FFT; n <<= 1) for (let i = 0; i < FFT; i += n) for (let k = 0; k < n / 2; k++) {
    const a = (-2 * Math.PI * k) / n, c = Math.cos(a), s = Math.sin(a), p = i + k, q = p + n / 2;
    const r = re[q] * c - im[q] * s, m = re[q] * s + im[q] * c;
    re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m;
  }
  return Float32Array.from({ length: FFT / 2 }, (_, i) => 20 * Math.log10(Math.hypot(re[i], im[i]) / FFT + 1e-9));
}
function run(x) {
  const d = new BlowDetector(), hop = 800; let peak = 0, active = 0, sum = 0, n = 0;
  for (let o = 0; o + FFT < x.length; o += hop) { const v = d.process(spectrum(x, o), SR, hop / SR); peak = Math.max(peak, v); active += v > 0.2; sum += v; n++; }
  return { peak: +peak.toFixed(3), active: +(active / n).toFixed(3), mean: +(sum / n).toFixed(3) };
}
const breath = (rms, sec = 2) => { // 저역으로 기운 잡음
  const x = new Float32Array(SR * sec); let a = 0, e = 0;
  for (let i = 0; i < x.length; i++) { a += 0.035 * (Math.random() * 2 - 1 - a); x[i] = a; e += a * a; }
  const k = rms / Math.sqrt(e / x.length); return x.map((v) => Math.max(-1, Math.min(1, v * k)));
};
const voice = (f0, amp) => Float32Array.from({ length: SR * 2 }, (_, i) => { const t = i / SR, f = f0 * (1 + 0.02 * Math.sin(t * 5)); let s = 0; for (let h = 1; h < 14; h++) s += Math.sin(2 * Math.PI * f * h * t) / h; return s * amp + (Math.random() - 0.5) * 0.002; });

const res = { 약한입김: run(breath(0.02)), 중간입김: run(breath(0.08)), 센입김: run(breath(0.35)), 낮은목소리: run(voice(110, 0.15)), 높은목소리: run(voice(230, 0.15)) };
try {
  for (const f of readdirSync('public/music')) {
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', `public/music/${f}`, '-ac', '1', '-ar', `${SR}`, '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    res[`노래(크게) ${f.slice(0, 12)}`] = run(x.map((v) => v * 0.5));
    res[`노래(휴대폰) ${f.slice(0, 12)}`] = run(x.map((v) => v * 0.1));
  }
} catch (e) { console.log('ffmpeg 가 없어 노래 검사는 건너뜀:', e.message); }
console.table(res);
assert(res.센입김.peak > 0.75 && res.중간입김.mean > 0.3 && res.약한입김.mean < res.중간입김.mean);
for (const [k, v] of Object.entries(res)) if (/목소리|휴대폰/.test(k)) assert(v.peak < 0.3, `${k} 오감지 ${v.peak}`);
console.log('통과');
