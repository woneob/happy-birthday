// 질감 이미지를 public/textures 로 굽는다: pnpm bake
import fs from 'node:fs';
import sharp from 'sharp';
import { noise2, smooth } from '../src/lib/util.js';

fs.mkdirSync('public/textures', { recursive: true });
async function bake(name, w, h, fn, quality = 88) {
  const d = Buffer.alloc(w * h * 3);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++) for (const c of fn(x / w, y / h)) d[i++] = Math.max(0, Math.min(255, c));
  await sharp(d, { raw: { width: w, height: h, channels: 3 } }).webp({ quality, smartSubsample: true }).toFile(`public/textures/${name}.webp`);
}

// 생크림: 스패출러가 지나간 결 + 잔 기포
await bake('cream-bump', 512, 256, (u, v) => {
  const n = noise2(u * 10, v * 42, 10, 42) * 0.55 + noise2(u * 40, v * 30, 40, 30) * 0.25 + noise2(u * 128, v * 64, 128, 64) * 0.2;
  const g = 90 + n * 120;
  return [g, g, g];
}, 94);

await bake('wood', 1024, 1024, (u, v) => {
  const plank = Math.floor(v * 5), pv = v * 5 - plank, off = plank * 17.3;
  const warp = noise2(u * 3 + off, v * 9) * 2.4;
  const grain = noise2(u * 5 + off, v * 120 + warp * 6);
  const fine = noise2(u * 26 + off, v * 420);
  const ring = 0.5 + 0.5 * Math.sin((v * 46 + warp * 3.2 + off) * 2);
  let k = 0.42 + grain * 0.3 + fine * 0.18 + ring * 0.16 + (noise2(plank * 3.1, 2) - 0.5) * 0.22;
  k = 0.62 + k * 0.42;
  k *= 1 - 0.4 * (1 - smooth(0, 0.018, Math.min(pv, 1 - pv)));
  return [196 * k, 148 * k, 100 * k];
});

const seed = (u, v) => { // 가장 가까운 씨앗까지의 거리
  const r = Math.floor(v * 12), fv = v * 12 - r - 0.5, uu = u * 15 + (r % 2 ? 0.5 : 0), fu = uu - Math.floor(uu) - 0.5;
  return Math.hypot(fu * Math.max(0.25, Math.sin(Math.PI * v)) * 2, fv * 1.15); // 극점 압축 보정
};
await bake('strawberry', 512, 512, (u, v) => {
  const d = seed(u, v), m = noise2(u * 8, v * 8, 8, 8), pale = smooth(0.8, 1, v);
  if (d < 0.17) return [226, 172, 78];
  const pit = 1 - (1 - smooth(0.2, 0.42, d)) * 0.3;
  return [(188 + m * 34 + pale * 40) * pit, (14 + m * 16 + pale * 120) * pit, (20 + m * 10 + pale * 90) * pit];
});
await bake('strawberry-bump', 512, 512, (u, v) => {
  const d = seed(u, v), h = d < 0.17 ? 130 : 60 + smooth(0.14, 0.46, d) * 170;
  return [h, h, h];
}, 94);
