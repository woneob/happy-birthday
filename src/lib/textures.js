import * as THREE from 'three';
import { rng, clamp } from './util.js';

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
const setup = (t, srgb, repeat) => {
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  t.anisotropy = 8;
  return t;
};
export const toTexture = (c, srgb = true) => setup(new THREE.CanvasTexture(c), srgb);
const loader = new THREE.TextureLoader();
/** scripts/bake-textures.mjs 가 미리 구워 둔 이미지 */
const baked = (name, srgb, repeat) => setup(loader.load(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/textures/${name}.webp`), srgb, repeat);
export const creamBump = () => baked('cream-bump', false, [2, 1]);
export const wood = () => baked('wood', true);
export const strawberryMaps = () => ({ map: baked('strawberry', true), bump: baked('strawberry-bump', false) });

/** 나선 줄무늬 생일초 */
export function candleTexture(a, b) {
  const [c, g] = canvas(64, 512);
  g.fillStyle = a; g.fillRect(0, 0, 64, 512);
  g.strokeStyle = b; g.lineWidth = 13;
  for (let y = -128; y < 640; y += 64) {
    g.beginPath(); g.moveTo(-8, y + 72); g.lineTo(72, y - 8); g.stroke();
  }
  return toTexture(c);
}

/** 은박지에만 비치는 방: 어두운 바탕에 센 조명 몇 개라 면마다 명암이 뚜렷이 갈린다 */
export function foilRoom() {
  const [c, g] = canvas(256, 128);
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#8b929c'); sky.addColorStop(0.45, '#3a3f47'); sky.addColorStop(0.55, '#1b1c20'); sky.addColorStop(1, '#5c4a38');
  g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#fff';
  for (const [x, y, w, h] of [[8, 14, 20, 46], [52, 30, 10, 60], [88, 8, 26, 34], [134, 40, 9, 50], [160, 12, 22, 44], [204, 34, 12, 56], [232, 10, 16, 30]]) g.fillRect(x, y, w, h);
  g.fillStyle = '#ffc27a'; for (const x of [38, 118, 190]) g.fillRect(x, 52, 9, 22);
  const t = toTexture(c); t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

export function matchboxTexture() {
  const [c, g] = canvas(512, 320);
  g.fillStyle = '#8f1d1a'; g.fillRect(0, 0, 512, 320);
  g.strokeStyle = '#e8c88a'; g.lineWidth = 6; g.strokeRect(18, 18, 476, 284);
  g.lineWidth = 2; g.strokeRect(30, 30, 452, 260);
  g.fillStyle = '#f0d49a'; g.textAlign = 'center';
  g.font = '700 84px Georgia, serif'; g.fillText('MATCHES', 256, 150, 420);
  g.font = 'italic 34px Georgia, serif'; g.fillText('for a happy birthday', 256, 210);
  g.beginPath(); g.moveTo(256, 226); g.quadraticCurveTo(284, 262, 256, 276); g.quadraticCurveTo(228, 262, 256, 226); g.fill();
  const img = g.getImageData(0, 0, 512, 320);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = 0.86 + 0.14 * Math.random();
    img.data[i] *= n; img.data[i + 1] *= n; img.data[i + 2] *= n;
  }
  g.putImageData(img, 0, 0);
  return toTexture(c);
}

export function strikerTexture() {
  const [c, g] = canvas(256, 64), r = rng(4);
  for (let y = 0; y < 64; y += 2) for (let x = 0; x < 256; x += 2) { const k = 40 + r() * 50; g.fillStyle = `rgb(${k} ${k * 0.72} ${k * 0.66})`; g.fillRect(x, y, 2, 2); }
  return toTexture(c);
}

/** 초점이 나간 느낌: 절반씩 줄였다가 다시 키운다 (Safari 는 canvas filter 를 믿을 수 없다) */
function defocus(src, steps) {
  let a = src;
  const half = (w, h) => { const [d, g] = canvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, d.width, d.height); a = d; };
  for (let n = 0; n < steps; n++) half(a.width / 2, a.height / 2);
  for (let n = 0; n < steps - 1; n++) half(a.width * 2, a.height * 2);
  return a;
}

/** 모던 카페 벽: 미장한 흰 벽과 아래쪽 오크 루버. 월드 44x22 를 1056x528 에 그린다. */
export function roomTexture() {
  const [c, g] = canvas(1056, 528), Y = (y) => (13.5 - y) * 24;
  const w = g.createLinearGradient(0, Y(8), 0, Y(-3));
  w.addColorStop(0, '#d9d3c8'); w.addColorStop(0.5, '#cbc4b7'); w.addColorStop(1, '#a39a8b');
  g.fillStyle = w; g.fillRect(0, 0, 1056, 528);
  for (let x = 0; x < 1056; x += 11) {
    const q = g.createLinearGradient(x, 0, x + 11, 0);
    q.addColorStop(0, '#b08a60'); q.addColorStop(0.62, '#96724c'); q.addColorStop(0.7, '#4a3826'); q.addColorStop(1, '#4a3826');
    g.fillStyle = q; g.fillRect(x, Y(0.2), 11, 400);
  }
  const low = g.createLinearGradient(0, Y(0.4), 0, Y(-4));
  low.addColorStop(0, 'rgba(24,17,11,.1)'); low.addColorStop(1, 'rgba(24,17,11,.7)');
  g.fillStyle = low; g.fillRect(0, Y(0.2), 1056, 400);
  return toTexture(defocus(c, 2));
}

/** 창밖 야경. 화면에 고정해 그리므로 아주 멀리 있는 것처럼 보인다. */
export function cityTexture() {
  const S = 1024, [c, g] = canvas(S, S), r = rng(21);
  const s = g.createLinearGradient(0, 0, 0, S);
  s.addColorStop(0, '#080d20'); s.addColorStop(0.28, '#141d3a'); s.addColorStop(0.45, '#2b2a45'); s.addColorStop(0.56, '#4a3440'); s.addColorStop(1, '#17141f');
  g.fillStyle = s; g.fillRect(0, 0, S, S);
  // 흐릿한 건물
  for (let i = 0; i < 26; i++) {
    const w = 40 + r() * 80, x = r() * S - 40, top = 180 + r() * 250;
    const q = g.createLinearGradient(x, 0, x + w, 0), col = `${10 + r() * 14},${13 + r() * 14},${28 + r() * 20}`;
    q.addColorStop(0, `rgba(${col},0)`); q.addColorStop(0.2, `rgba(${col},.6)`); q.addColorStop(0.8, `rgba(${col},.6)`); q.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = q; g.fillRect(x, top, w, S - top);
  }
  const cols = ['255,184,104', '255,214,150', '255,132,84', '150,186,255', '255,238,206', '255,96,80'];
  for (let i = 0; i < 330; i++) {
    const y = 215 + Math.pow(r(), 0.85) * 600, x = r() * S, rad = 6 + r() * 15, col = cols[Math.floor(Math.pow(r(), 1.3) * cols.length)], a = 0.1 + Math.pow(r(), 2) * 0.6;
    const q = g.createRadialGradient(x, y, 0, x, y, rad);
    q.addColorStop(0, `rgba(${col},${a * 0.7})`); q.addColorStop(0.84, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = q; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
  const x = toTexture(c); x.wrapS = x.wrapT = THREE.MirroredRepeatWrapping;
  return x;
}

/** 얇은 검정 철제 통창. 유리 부분은 비어 있다. 월드 12.6x13 을 756x780 에 그린다. */
export function windowFrameTexture() {
  const W = 756, H = 780, [c, g] = canvas(W, H);
  g.fillStyle = '#1d1e1f';
  for (const x of [0, W / 3 - 4, (W / 3) * 2 - 4, W - 10]) g.fillRect(x, 0, 10, H);
  for (const y of [0, H * 0.3, H - 12]) g.fillRect(0, y, W, 9);
  g.fillStyle = 'rgba(255,255,255,.16)'; // 모서리에 걸린 빛
  for (const x of [0, W / 3 - 4, (W / 3) * 2 - 4, W - 10]) g.fillRect(x, 0, 2, H);
  return toTexture(defocus(c, 1));
}

/** 창가의 화분 */
export function plantTexture() {
  const [c, g] = canvas(384, 640), r = rng(8);
  g.fillStyle = '#e4dfd6'; g.beginPath(); g.moveTo(130, 500); g.lineTo(254, 500); g.lineTo(238, 640); g.lineTo(146, 640); g.fill();
  const cols = ['#2f4f35', '#3f6a44', '#578556', '#254030', '#6b9a63'];
  for (let i = 0; i < 46; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 2.5, len = 110 + r() * 270, x = 192 + Math.cos(a) * len * 0.36, y = 500 + Math.sin(a) * len;
    g.strokeStyle = '#4b5b38'; g.lineWidth = 3; g.beginPath(); g.moveTo(192, 505); g.quadraticCurveTo(192 + (x - 192) * 0.2, y + 60, x, y); g.stroke();
    g.save(); g.translate(x, y); g.rotate(a + Math.PI / 2 + (r() - 0.5));
    const q = g.createLinearGradient(-24, 0, 24, 0), k = cols[Math.floor(r() * cols.length)];
    q.addColorStop(0, k); q.addColorStop(0.5, '#7fa873'); q.addColorStop(0.54, k); q.addColorStop(1, '#1f3527');
    g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, 21 + r() * 13, 46 + r() * 22, 0, 0, 7); g.fill(); g.restore();
  }
  return toTexture(defocus(c, 2));
}

/** 검정 돔 펜던트 조명 */
export function pendantTexture() {
  const [c, g] = canvas(192, 512);
  g.fillStyle = '#161616'; g.fillRect(94, 0, 3, 390);
  g.fillStyle = '#fff4d8'; g.beginPath(); g.ellipse(96, 452, 62, 13, 0, 0, 7); g.fill();
  const q = g.createLinearGradient(26, 0, 166, 0);
  q.addColorStop(0, '#0e0e0f'); q.addColorStop(0.3, '#4a4a4a'); q.addColorStop(0.55, '#1e1e1f'); q.addColorStop(1, '#0c0c0d');
  g.fillStyle = q; g.beginPath(); g.moveTo(26, 452); g.bezierCurveTo(28, 402, 62, 380, 96, 380); g.bezierCurveTo(130, 380, 164, 402, 166, 452);
  g.ellipse(96, 452, 70, 7, 0, 0, Math.PI, false); g.fill();
  return toTexture(defocus(c, 2));
}

export function radial(stops, size = 256) {
  const [c, g] = canvas(size, size);
  const q = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([p, col]) => q.addColorStop(clamp(p), col));
  g.fillStyle = q; g.fillRect(0, 0, size, size);
  return toTexture(c, false);
}

/** 벽 스위치. 일부러 낮은 해상도로 그려 배경처럼 살짝 흐리게 보인다. */
export function switchTexture(on) {
  const [c, g] = canvas(128, 192);
  const box = (x, y, w, h, r, fill, blur = 0, dy = 0, sh = 'rgba(30,16,6,.55)') => {
    g.save(); g.shadowColor = sh; g.shadowBlur = blur; g.shadowOffsetY = dy;
    g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.restore();
  };
  const v = (y0, y1, ...cs) => { const q = g.createLinearGradient(0, y0, 0, y1); cs.forEach((k, i) => q.addColorStop(i / (cs.length - 1), k)); return q; };
  box(18, 16, 92, 156, 9, v(16, 172, '#fbf4e6', '#e9dfcc'), 13, 6);
  box(33, 38, 62, 112, 5, '#a59b88');
  // 로커: 켜면 아래쪽이, 끄면 위쪽이 튀어나온다
  box(35, 40, 58, 108, 4, on ? v(40, 148, '#cfc4af', '#ddd3c0', '#e9e0cf', '#fffaf0', '#fffdf6') : v(40, 148, '#fffdf6', '#fff8ec', '#e2d8c5', '#cbbfa9', '#b5aa95'));
  box(35, on ? 141 : 40, 58, 7, 3, on ? '#bfb39d' : '#fffefa');
  return toTexture(c);
}

/** 패브릭을 씌운 둥근 등받이의 모던한 의자 */
export function chairTexture() {
  const [c, g] = canvas(280, 350);
  g.strokeStyle = '#1b1b1c'; g.lineWidth = 9;
  for (const x of [66, 214]) { g.beginPath(); g.moveTo(x, 150); g.lineTo(x, 350); g.stroke(); }
  const q = g.createLinearGradient(20, 30, 230, 200);
  q.addColorStop(0, '#a9b3a0'); q.addColorStop(0.4, '#8b9784'); q.addColorStop(1, '#5a6557');
  g.fillStyle = q; g.beginPath(); g.roundRect(22, 28, 236, 168, 74); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 5; g.beginPath(); g.roundRect(28, 33, 224, 158, 70); g.stroke();
  return toTexture(defocus(c, 2));
}

export function pizzaTexture() {
  const S = 512, [c, g] = canvas(S, S), r = rng(17), blob = (x, y, rad, fill, k = 0.25) => {
    g.fillStyle = fill; g.beginPath();
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2, q = rad * (1 + (i % 14 ? (r() - 0.5) * k : 0)); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.fill();
  };
  g.fillStyle = '#b8381c'; g.fillRect(0, 0, S, S);
  const at = (m) => { const a = r() * 6.28, q = Math.sqrt(r()) * m; return [256 + Math.cos(a) * q, 256 + Math.sin(a) * q]; };
  for (let i = 0; i < 260; i++) blob(...at(236), 8 + r() * 22, `rgba(${205 + r() * 30},${70 + r() * 50},${30 + r() * 20},.35)`);
  for (let i = 0; i < 46; i++) { const [x, y] = at(205), q = 16 + r() * 22; blob(x, y, q + 4, 'rgba(240,190,110,.8)'); blob(x, y, q, '#f8e6bd'); blob(x + 3, y - 2, q * 0.6, '#fff4d9'); }
  for (let i = 0; i < 34; i++) blob(...at(225), 3 + r() * 6, 'rgba(110,50,16,.5)'); // 노릇하게 탄 자국
  for (const [q, a] of [[0, 0], [105, 0.4], [112, 1.6], [104, 2.9], [110, 4.1], [100, 5.3], [186, 1], [190, 2.2], [184, 3.5], [188, 4.7], [186, 5.9]]) {
    const x = 256 + Math.cos(a) * q, y = 256 + Math.sin(a) * q, d = g.createRadialGradient(x - 6, y - 6, 3, x, y, 29);
    d.addColorStop(0, '#c9402c'); d.addColorStop(0.8, '#a32a1c'); d.addColorStop(1, '#6f170f');
    g.fillStyle = d; g.beginPath(); g.arc(x, y, 28, 0, 7); g.fill();
    for (let i = 0; i < 9; i++) blob(x + (r() - 0.5) * 38, y + (r() - 0.5) * 38, 2 + r() * 2.5, 'rgba(240,170,140,.55)');
  }
  return toTexture(c);
}

/** 레몬·라임 단면 */
export function citrusTexture(lime) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = lime ? '#6da53a' : '#f2c531'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = lime ? '#eef5cf' : '#fdf6d8'; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.fill();
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2, b = a + 0.6, q = g.createRadialGradient(128, 128, 10, 128, 128, 106);
    q.addColorStop(0, lime ? '#dceba0' : '#fdeb9a'); q.addColorStop(1, lime ? '#a9cf56' : '#f6cf3f'); g.fillStyle = q; g.strokeStyle = q; g.lineWidth = 6; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(128 + Math.cos((a + b) / 2) * 16, 128 + Math.sin((a + b) / 2) * 16); g.arc(128, 128, 100, a, b); g.closePath(); g.fill(); g.stroke();
  }
  return toTexture(c);
}
/** 세로로 자른 딸기 단면. 가로는 폭에 맞춰 늘어나므로 양 끝이 껍질이다 */
export function strawberryCutTexture() {
  const [c, g] = canvas(256, 256), r = rng(41);
  g.fillStyle = '#c4141f'; g.fillRect(0, 0, 256, 256);
  const oval = (rx, ry, stops) => {
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const s of stops) q.addColorStop(...s);
    g.save(); g.translate(128, 138); g.scale(rx, ry); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  };
  oval(118, 122, [[0, '#f58a86'], [0.6, '#ee6466'], [0.86, '#dc343c'], [1, 'rgb(196 20 31 / 0)']]);
  // 심에서 씨 쪽으로 뻗는 결
  for (let k = 0; k < 54; k++) {
    const a = (k / 54) * Math.PI * 2 + (r() - 0.5) * 0.06, e = 0.78 + r() * 0.16;
    g.strokeStyle = `rgb(255 214 204 / ${0.2 + r() * 0.25})`; g.lineWidth = 1.5 + r() * 2;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * 36, 138 + Math.sin(a) * 60); g.lineTo(128 + Math.cos(a) * 118 * e, 138 + Math.sin(a) * 122 * e); g.stroke();
  }
  oval(50, 84, [[0, '#fff0e8'], [0.45, '#fcd3ca'], [1, 'rgb(245 138 134 / 0)']]);
  return toTexture(c);
}
/** 바나나 단면: 세 갈래로 갈라진 속과 작은 씨 */
export function bananaTexture() {
  const [c, g] = canvas(256, 256), r = rng(43), q = g.createRadialGradient(128, 128, 8, 128, 128, 126);
  q.addColorStop(0, '#f3d98c'); q.addColorStop(0.42, '#f8e6a8'); q.addColorStop(0.5, '#fdf2c8'); q.addColorStop(0.88, '#fcedb8'); q.addColorStop(1, '#f0d27a');
  g.fillStyle = q; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 60; k++) {
    const a = (k / 60) * Math.PI * 2 + (r() - 0.5) * 0.05;
    g.strokeStyle = `rgb(222 182 96 / ${0.12 + r() * 0.2})`; g.lineWidth = 1 + r() * 1.5;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * 62, 128 + Math.sin(a) * 62); g.lineTo(128 + Math.cos(a) * (96 + r() * 18), 128 + Math.sin(a) * (96 + r() * 18)); g.stroke();
  }
  g.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    g.strokeStyle = 'rgb(196 146 62 / .6)'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 46, 128 + Math.sin(a) * 46); g.stroke();
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const d = 16 + i * 10, b = a + side * (0.42 - i * 0.04);
      g.fillStyle = '#6b4218'; g.beginPath(); g.ellipse(128 + Math.cos(b) * d, 128 + Math.sin(b) * d, 4.6, 2.6, b, 0, 7); g.fill();
    }
  }
  return toTexture(c);
}
/** 고추기름이 뜬 똠얌 국물 */
export function soupTexture() {
  const [c, g] = canvas(512, 512), r = rng(17), q = g.createRadialGradient(256, 256, 40, 256, 256, 256);
  q.addColorStop(0, '#e58a3c'); q.addColorStop(0.75, '#d8672a'); q.addColorStop(1, '#a93d14'); g.fillStyle = q; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 14; k++) { g.fillStyle = 'rgb(246 186 116 / .16)'; g.beginPath(); g.ellipse(r() * 512, r() * 512, 40 + r() * 60, 18 + r() * 30, r() * 3, 0, 7); g.fill(); }
  for (let k = 0; k < 170; k++) { const x = r() * 512, y = r() * 512, m = 2 + r() * r() * 15; g.fillStyle = `rgb(${190 + r() * 40} ${40 + r() * 30} 10 / .5)`; g.beginPath(); g.arc(x, y, m, 0, 7); g.fill(); g.strokeStyle = 'rgb(255 190 110 / .5)'; g.lineWidth = 1.2; g.stroke(); }
  return toTexture(c);
}

/** 미디엄 레어 스테이크 단면 */
export function steakTexture() {
  const [c, g] = canvas(256, 96), r = rng(9);
  const q = g.createLinearGradient(0, 0, 0, 96);
  q.addColorStop(0, '#4a2415'); q.addColorStop(0.1, '#7d4a35'); q.addColorStop(0.26, '#b5594f'); q.addColorStop(0.5, '#bf3f45'); q.addColorStop(0.74, '#b5594f'); q.addColorStop(0.9, '#7d4a35'); q.addColorStop(1, '#4a2415');
  g.fillStyle = q; g.fillRect(0, 0, 256, 96);
  for (let i = 0; i < 150; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(255,205,190,.16)' : 'rgba(90,16,20,.18)'; g.lineWidth = 1 + r() * 1.5; const x = r() * 256, y = 8 + r() * 80; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + r() * 14, y + (r() - 0.5) * 7); g.stroke(); }
  return toTexture(c);
}
