import * as THREE from 'three';
import { clamp, rng } from './util.js';
import { CANDLE_COLORS as COLORS } from './catalog.js';
import { canvas, toTexture } from './textures.js';
import { call } from './call.js';
import { Burn } from './burn.js';

const W = 1.04, H = 0.764, AJAR = 0.07; // 위쪽이 접힌 카드를 눕혀 둔다. 겉장은 살짝 들떠 있다
const PAPER = '#fff6e6';

function sheet() {
  const [c, g] = canvas(1000, 735); g.fillStyle = PAPER; g.fillRect(0, 0, 1000, 735);
  return [c, g];
}
function confetti(g, seed, keep) {
  const r = rng(seed);
  for (let i = 0, n = 0; i < 400 && n < 46; i++) {
    const x = r() * 1000, y = r() * 735;
    if (keep(x, y)) continue;
    n++; g.save(); g.translate(x, y); g.rotate(r() * 6.3); g.fillStyle = COLORS[n % 5]; g.globalAlpha = 0.9;
    if (n % 3) g.fillRect(-11, -4, 22, 8); else { g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill(); }
    g.restore();
  }
}
/** 겉장: 나란히 켜진 다섯 개의 초 */
function cover() {
  const [c, g] = sheet();
  g.strokeStyle = '#d9b36a'; g.lineWidth = 5; g.strokeRect(34, 34, 932, 667);
  COLORS.forEach((col, i) => {
    const x = 260 + i * 120, h = [150, 195, 225, 195, 150][i], y = 440;
    g.save(); g.beginPath(); g.roundRect(x - 17, y - h, 34, h, 5); g.clip();
    g.fillStyle = col; g.fillRect(x - 17, y - h, 34, h);
    g.strokeStyle = PAPER; g.lineWidth = 9; for (let k = -h; k < 60; k += 40) { g.beginPath(); g.moveTo(x - 22, y + k + 20); g.lineTo(x + 22, y + k - 20); g.stroke(); }
    g.restore();
    const f = y - h - 14;
    g.fillStyle = '#f5a623'; g.beginPath(); g.moveTo(x, f - 58); g.bezierCurveTo(x + 24, f - 22, x + 18, f, x, f); g.bezierCurveTo(x - 18, f, x - 24, f - 22, x, f - 58); g.fill();
  });
  g.fillStyle = '#d9b36a'; g.fillRect(190, 440, 620, 5);
  g.fillStyle = '#3a2418'; g.textAlign = 'center'; g.font = 'italic 700 104px Georgia, serif'; g.fillText('Happy Birthday', 500, 588, 820);
  return c;
}
const inside = (seed, art) => { const [c, g] = sheet(); confetti(g, seed, (x, y) => x > 130 && x < 870 && y > 120 && y < 615); art?.(g); return c; };

/** 위쪽 면: 양쪽에 매단 삼각 깃발 */
function bunting(g) {
  const at = (t) => [60 + t * 880, 70 + Math.sin(t * Math.PI) * 95];
  for (let i = 0; i < 11; i++) {
    const [x, y] = at((i + 0.12) / 11), [u, v] = at((i + 0.88) / 11);
    g.fillStyle = COLORS[i % 5]; g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.lineTo((x + u) / 2, (y + v) / 2 + 74); g.fill();
  }
  g.strokeStyle = '#8a6a4a'; g.lineWidth = 4; g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(...at(i / 40)); g.stroke();
}
/** 아래쪽 면: 서 있는 조각들이 바닥에 드리운 그림자 */
function shade(g) {
  // 사파리는 캔버스 filter 가 없을 수 있어, 화면 밖에 그린 사각형의 그림자만 쓴다
  g.save(); g.shadowColor = 'rgb(80 45 20 / .36)'; g.shadowBlur = 34; g.shadowOffsetX = 2000;
  for (const [x, w, d] of [[235, 530, 250], [75, 130, 235], [805, 120, 225]]) g.fillRect(x - 2000, 0, w, d + 26);
  g.restore();
}

const cut = (w, h, draw) => { const [c, g] = canvas(w, h); draw(g, w, h); return c; };
const EDGE = '#fffaf0'; // 오려낸 종이의 흰 테두리
/** 크림이 흘러내리는 케이크 옆면 */
const tier = (n, cream, drip) => (g, w, h) => {
  g.fillStyle = cream; g.fillRect(0, 0, w, h);
  g.fillStyle = drip; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0);
  const s = w / n; for (let i = n; i > 0; i--) g.bezierCurveTo(i * s, h * (i % 2 ? 0.72 : 0.52), (i - 1) * s, h * (i % 2 ? 0.72 : 0.52), (i - 1) * s, h * 0.16);
  g.fill();
  g.fillStyle = EDGE; for (let i = 0; i <= n * 1.5; i++) { g.beginPath(); g.arc((i / (n * 1.5)) * w, h, 15, 0, 7); g.fill(); }
  const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, 'rgb(90 45 20 / .2)'); l.addColorStop(0.25, 'rgb(90 45 20 / 0)'); l.addColorStop(0.75, 'rgb(90 45 20 / 0)'); l.addColorStop(1, 'rgb(90 45 20 / .2)');
  g.fillStyle = l; g.fillRect(0, 0, w, h);
};
const berries = (n) => (g, w, h) => {
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * w, k = h / 60;
    g.save(); g.translate(x, h); g.scale(k, k); g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, -52); g.bezierCurveTo(26, -34, 28, -2, 0, 0); g.bezierCurveTo(-28, -2, -26, -34, 0, -52);
    g.strokeStyle = EDGE; g.lineWidth = 7; g.stroke(); g.fillStyle = '#d8323a'; g.fill();
    g.fillStyle = '#ffd9a0'; for (const [a, b] of [[-8, -12], [7, -10], [0, -24], [-6, -34], [9, -26]]) { g.beginPath(); g.ellipse(a, b, 1.6, 2.6, 0, 0, 7); g.fill(); }
    g.restore();
  }
};
const candles = (g, w, h) => {
  COLORS.forEach((col, i) => {
    const x = ((i + 0.5) / 5) * w, t = [0.46, 0.36, 0.3, 0.36, 0.46][i] * h;
    g.fillStyle = EDGE; g.beginPath(); g.roundRect(x - 13, t - 4, 26, h, 5); g.fill();
    g.save(); g.beginPath(); g.roundRect(x - 9, t, 18, h, 3); g.clip(); g.fillStyle = col; g.fillRect(x - 9, t, 18, h);
    g.strokeStyle = EDGE; g.lineWidth = 5; for (let k = t; k < h + 20; k += 22) { g.beginPath(); g.moveTo(x - 12, k + 10); g.lineTo(x + 12, k - 10); g.stroke(); }
    g.restore();
    const flame = (s, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, t - 6 - 44 * s); g.bezierCurveTo(x + 17 * s, t - 6 - 20 * s, x + 14 * s, t - 6, x, t - 6); g.bezierCurveTo(x - 14 * s, t - 6, x - 17 * s, t - 6 - 20 * s, x, t - 6 - 44 * s); g.fill(); };
    flame(1.16, EDGE); flame(0.95, '#f39a1f'); flame(0.52, '#ffe07a');
  });
};
const balloons = (list) => (g, w, h) => {
  for (const [x, y, col, end] of list) {
    g.strokeStyle = '#a58a6c'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y + 66); g.bezierCurveTo(x + 14, y + 180, end - 16, h - 160, end, h); g.stroke();
    const c = COLORS[col]; g.fillStyle = c; g.strokeStyle = EDGE; g.lineWidth = 9; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x, y + 58); g.lineTo(x + 12, y + 80); g.lineTo(x - 12, y + 80); g.closePath(); g.stroke(); g.fill();
    g.beginPath(); g.ellipse(x, y, 52, 64, 0, 0, 7); g.stroke(); g.fill();
    g.fillStyle = 'rgb(255 255 255 / .42)'; g.beginPath(); g.ellipse(x - 19, y - 24, 9, 18, 0.5, 0, 7); g.fill();
  }
};
const gift = (col, band) => (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); g.fillStyle = band; g.fillRect(w / 2 - 10, 0, 20, h); g.fillStyle = 'rgb(60 20 10 / .14)'; g.fillRect(0, 0, w, 12); };
const bow = (col) => (g, w, h) => {
  g.fillStyle = col; g.strokeStyle = EDGE; g.lineWidth = 5; g.lineJoin = 'round';
  for (const d of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, h - 4); g.bezierCurveTo(w / 2 + d * 14, h * 0.1, w / 2 + d * 52, h * 0.1, w / 2 + d * 42, h * 0.62); g.quadraticCurveTo(w / 2 + d * 32, h, w / 2, h - 4); g.stroke(); g.fill(); }
};
/*
 * 팝업 조각. 접힌 선에서 d 만큼 앞에 서고, 높이 a~b 를 차지하며 위쪽 면과 늘 나란하다 (진짜 팝업 카드의 평행 접기).
 * top 은 윗면 깊이와 색. 카드를 덮으면 모두 납작하게 접혀 종이 안에 들어간다: d + b <= 735
 */
const POPS = [
  { x: 30, w: 210, d: 45, a: 0, b: 600, art: balloons([[72, 150, 1, 118], [150, 75, 0, 124], [146, 262, 2, 120]]) },
  { x: 760, w: 210, d: 45, a: 0, b: 600, art: balloons([[62, 80, 3, 88], [142, 165, 4, 94], [58, 272, 2, 90]]) },
  { x: 85, w: 110, d: 235, a: 0, b: 92, art: gift(COLORS[1], '#fff1c9'), top: [90, '#6ea9dd'] },
  { x: 95, w: 90, d: 190, a: 92, b: 140, art: bow('#fff1c9') },
  { x: 815, w: 100, d: 225, a: 0, b: 116, art: gift(COLORS[3], '#ffd3da'), top: [90, '#7cc296'] },
  { x: 820, w: 90, d: 180, a: 116, b: 164, art: bow('#ffd3da') },
  { x: 240, w: 520, d: 250, a: 0, b: 150, art: tier(9, '#fff3dd', '#f3a6ae'), top: [250, '#f8bcc2'] },
  { x: 335, w: 330, d: 150, a: 150, b: 262, art: tier(6, '#fff3dd', '#e98592'), top: [150, '#f3a6ae'] },
  { x: 365, w: 270, d: 75, a: 262, b: 440, art: candles },
  { x: 345, w: 310, d: 138, a: 262, b: 308, art: berries(6) },
  { x: 255, w: 490, d: 236, a: 150, b: 204, art: berries(8) },
];
/** w x h 크기의 상자(가운데가 원점)를 화면의 네 점(왼쪽 위부터 시계 방향)에 딱 맞추는 원근 변환 */
function fit(w, h, p, k) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const D = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / D, i = (dx1 * sy - sx * dy1) / D;
  // 0..1 칸을 네 점으로 보내는 식에 x/w + 1/2, y/h + 1/2 를 넣는다
  const A = [x1 - x0 + g * x1, x3 - x0 + i * x3, x0], B = [y1 - y0 + g * y1, y3 - y0 + i * y3, y0], C = [g, i, 1];
  const row = ([a, b, c]) => [a / w, b / h, a / 2 + b / 2 + c], a = row(A), b = row(B), c = row(C), n = c[2];
  return `matrix3d(${[a[0], b[0], 0, c[0], a[1], b[1], 0, c[1], 0, 0, k * n, 0, a[2], b[2], 0, c[2]].map((v) => (v / n).toFixed(8)).join()})`;
}
const TILT = 50, OPEN = 122; // 아래쪽 면이 누운 각도, 두 면이 벌어진 각도

export class Card {
  constructor(stage, to) {
    this.stage = stage;
    const art = cover(), map = toTexture(art);
    const paper = new THREE.MeshStandardMaterial({ color: '#d8cdb9', roughness: 0.9 }), print = new THREE.MeshStandardMaterial({ map, color: '#e0d8ca', roughness: 0.85 });
    this.group = new THREE.Group(); this.burn = new Burn(stage.scene, W, H);
    const under = this.burn.paper(paper.clone(), 1); this.burn.paper(paper, 0); this.burn.paper(print, 0);
    const panel = (y, lift, mats) => { const m = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.012, 36, 26, 1).translate(0, -H / 2, 0), mats); m.position.set(0, y, -H / 2); m.rotation.x = -Math.PI / 2 - lift; m.castShadow = m.receiveShadow = true; this.group.add(m); return m; };
    this.front = panel(0.026, AJAR, [paper, paper, paper, paper, print, paper]); this.under = panel(0.01, 0, under);
    this.group.userData.still = this.group.userData.bare = true; stage.props.put(this.group, -1.02, 2.92, 0.1);

    this.spot = document.querySelector('#card'); this.dialog = document.querySelector('#letter');
    const $ = (s) => this.dialog.querySelector(s);
    this.paper = $('.paper'); this.flap = $('.flap');
    this.dressing = this.dress(art); this.moves = [];
    this.pops = POPS.map((p) => {
      const el = document.createElement('div'), h = p.b - p.a, side = document.createElement('i'); el.className = 'pop';
      el.style.cssText = `left:${p.x / 10}%;width:${p.w / 10}%;top:${(p.d - p.b) / 7.35}%;height:${h / 7.35}%;transform-origin:50% ${(p.b / h) * 100}%`;
      el.append(side);
      if (p.top) { const lid = document.createElement('i'); lid.className = 'lid'; lid.style.cssText = `height:${(p.top[0] / h) * 100}%;background-color:${p.top[1]}`; el.append(lid); }
      this.flap.before(el); return el;
    });

    this.address(to);

    this.spot.addEventListener('click', () => this.open());
    this.dialog.addEventListener('click', () => this.close());
    this.dialog.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); });
    this.dialog.addEventListener('close', () => { if (!this.dialog.open) this.rested(); }); // 브라우저가 직접 닫을 때도 있다
  }

  /** 속그림을 한 장씩 입힌다. 그림을 파일로 굽는 일이 무거워 첫 화면이 뜬 뒤에 나눠서 한다 */
  *dress(art) {
    const paint = (el, c) => { el.style.backgroundImage = `url(${c.toDataURL('image/webp', 0.92)})`; }, $ = (s) => this.dialog.querySelector(s);
    yield paint($('.front'), art); yield paint($('.back'), inside(7, bunting)); yield paint($('.page'), inside(23, shade));
    for (const [i, p] of POPS.entries()) yield paint(this.pops[i].firstChild, cut(p.w, p.b - p.a, p.art));
  }

  /** 받는 사람. 이름이 없으면 인사말 한 줄만 쓴다 */
  address(to) {
    const c = call(to);
    this.dialog.querySelector('#to').textContent = c.to; this.dialog.querySelector('#wish').textContent = c.wish;
    document.fonts.load('60px "Nanum Pen Script"', c.to + c.wish).catch(() => {});
  }

  /** 식탁 위 카드 앞면의 화면 위치 */
  place() {
    const p = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([x, y]) => {
      const s = this.stage.screen(this.front.localToWorld(new THREE.Vector3((x * W) / 2, -y * H, 0.006)));
      return [s.x, s.y];
    });
    const [a, b, c, d] = p;
    return { p, x: (a[0] + b[0] + c[0] + d[0]) / 4, y: (a[1] + b[1] + c[1] + d[1]) / 4, w: Math.hypot(b[0] - a[0], b[1] - a[1]), h: Math.hypot(d[0] - a[0], d[1] - a[1]), };
  }

  /** 식탁 위 카드의 종이가 지금 화면에서 띠는 색을 종이 원래 색으로 나눈 값. 촛불 수나 방 불에 따라 달라진다 */
  tone() {
    const { renderer: r, scene, camera } = this.stage, gl = r.getContext(), px = new Uint8Array(4), sum = [0, 0, 0], spots = [[-0.4, 0.14], [0.4, 0.14], [-0.4, 0.5], [0.4, 0.5]];
    r.render(scene, camera); // 읽을 그림이 버퍼에 남아 있도록 바로 앞에서 한 번 그린다
    for (const [x, y] of spots) {
      const v = this.front.localToWorld(new THREE.Vector3(x * W, -y * H, 0.006)).project(camera);
      gl.readPixels(((v.x + 1) / 2) * gl.drawingBufferWidth, ((v.y + 1) / 2) * gl.drawingBufferHeight, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < 3; i++) sum[i] += px[i] / spots.length;
    }
    const paper = new THREE.Color(PAPER).getRGB({}, THREE.SRGBColorSpace);
    return `rgb(${['r', 'g', 'b'].map((k, i) => Math.min(255, Math.round(sum[i] / paper[k]))).join(' ')})`;
  }

  /** 불이 붙었거나 재가 되어 더는 펼칠 수 없다 */
  get lost() { return this.burn.lit || this.burn.done; }

  /** 손에 든 불(flame)이 카드에 닿아 있으면 달구고, 붙은 불을 번지게 한다 */
  scorch(dt, t, flame, tip, wind, dark, fx) {
    if (flame?.lit && !this.lost && !this.dialog.open) {
      // 보는 사람 눈에 겹쳐 보이는 자리에 불이 붙는다
      const eye = this.stage.camera.position, k = (tip.y - 0.05) / (eye.y - tip.y), p = this.under.worldToLocal(new THREE.Vector3(tip.x - (eye.x - tip.x) * k, 0.05, tip.z - (eye.z - tip.z) * k));
      if (tip.y < 1.1 && Math.abs(p.x) < W / 2 + 0.05 && p.y < 0.05 && p.y > -H - 0.05) {
        const x = clamp(p.x, -W / 2, W / 2), y = clamp(p.y, -H, 0);
        if (Math.random() < dt * 14) fx.particles.smoke(this.under.localToWorld(new THREE.Vector3(x, y, 0.08)), 0.5, wind);
        if (this.burn.warm(x, y, dt)) { fx.sound('catch'); this.spot.hidden = true; const c = this.stage.props.casters; c.splice(c.indexOf(this.front), 1); this.stage.dirty = true; }
      }
    }
    if (this.burn.lit) this.stage.soot.stamp(this.under.localToWorld(new THREE.Vector3((Math.random() - 0.5) * W, -Math.random() * H, 0)).setY(0), 0.2, dt * 0.9); // 밑의 식탁도 그을린다
    this.burn.update(dt, t, this.under, this.stage.camera, wind, dark, fx);
    if (this.burn.done && this.front.visible) { this.front.visible = false; this.stage.dirty = true; }
  }

  hit(x, y) { const r = this.at; return !!r && !this.lost && Math.abs(x - r.x) < r.w / 2 + 6 && Math.abs(y - r.y) < r.h / 2 + 6; }

  /** 투명한 버튼을 카드 위에 겹쳐 둔다 (키보드와 화면 낭독기용. 손가락은 캔버스가 받는다) */
  update() {
    const r = (this.at = this.place());
    const css = `width:${r.w.toFixed(1)}px;height:${r.h.toFixed(1)}px;transform:translate(${(r.x - r.w / 2).toFixed(1)}px,${(r.y - r.h / 2).toFixed(1)}px)`;
    if (css !== this.css) this.spot.style.cssText = this.css = css;
  }

  open() {
    if (this.dialog.open || this.lost) return;
    if (this.moves.length) this.rested(); // 브라우저가 닫은 것을 아직 정리하지 못했다
    this.onOpen?.(); for (const _ of this.dressing); // 아직 못 입힌 그림이 있으면 마저
    this.dialog.classList.toggle('dim', !this.stage.on);
    this.dialog.showModal(); this.dialog.focus();
    const tone = this.tone(), full = this.stage.on ? 'rgb(255 255 255)' : 'rgb(226 212 192)';
    this.group.visible = false; this.stage.dirty = true;
    const r = this.place(), box = this.paper.getBoundingClientRect(), quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 누운 카드는 원근 때문에 사다리꼴로 보인다. 그 모양 그대로 겹쳐 놓고 시작하고, 닫을 때도 그 모양으로 내려앉는다
    const from = (this.rest = fit(box.width, box.height, r.p.map(([x, y]) => [x - box.x - box.width / 2, y - box.y - box.height / 2]), r.w / box.width));
    this.quick = quick;
    const go = (el, frames, delay, duration, easing) => el.animate(frames, { delay: quick ? 0 : delay, duration: quick ? 1 : duration, easing, fill: 'both' });
    // 떠올라 커진 뒤 겉장이 넘어가면서 속의 조각들이 함께 일어선다
    const ease = 'cubic-bezier(.45,0,.2,1)', turn = (el, a, b) => go(el, [{ transform: `rotateX(${a}deg)` }, { transform: `rotateX(${b}deg)` }], 520, 1150, ease);
    this.moves = [
      go(this.paper, [{ transform: from }, { transform: 'none' }], 0, 620, 'cubic-bezier(.25,.8,.3,1)'),
      go(this.paper, [{ translate: '0 0', rotate: 'x 0deg' }, { translate: '0 48%', rotate: `x ${TILT}deg` }], 520, 1150, ease),
      go(this.flap, [{ transform: 'translateZ(2px) rotateX(0deg)' }, { transform: `translateZ(2px) rotateX(${OPEN}deg)` }], 520, 1150, ease),
      // 식탁에 놓여 있던 밝기에서 시작해 눈앞으로 오면서 서서히 밝아진다
      ...['.page', '.front', '.back'].map((s) => go(this.dialog.querySelector(s), [{ backgroundColor: tone }, { backgroundColor: full }], 0, 1300, 'ease-in-out')),
      ...this.pops.flatMap((el) => [turn(el, -180, OPEN - 180), ...[...el.querySelectorAll('.lid')].map((lid) => turn(lid, 180, 180 - OPEN))]),
    ];
    this.since = performance.now(); this.dialog.classList.add('on');
  }

  async close() {
    if (!this.dialog.open || this.closing || performance.now() - this.since < 500) return;
    this.closing = true; this.onClose?.(); this.dialog.classList.remove('on');
    // 다 펼쳐진 상태에서 되감아 접은 뒤, 식탁으로 천천히 내려앉는다
    const [rise, ...folds] = this.moves, k = this.quick ? 0 : 1;
    rise.finish(); for (const m of folds) { m.finish(); m.playbackRate = 1.35; m.reverse(); }
    const land = this.paper.animate([{ transform: 'none' }, { transform: this.rest }], { delay: 560 * k, duration: 760 * k + 1, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'both' });
    this.moves.push(land);
    await Promise.allSettled([...folds, land].map((m) => m.finished));
    if (!this.closing) return; // 그사이 브라우저가 닫았다
    // 진짜 카드를 그 아래에 그려 놓고 겹친 그림을 스르르 지운다
    this.group.visible = true; this.stage.dirty = true;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const fade = this.paper.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 * k + 1, fill: 'both' }); this.moves.push(fade);
    await fade.finished.catch(() => {});
    if (!this.closing) return;
    this.dialog.close(); this.rested();
  }

  /** 카드가 식탁에 놓인 상태로 되돌린다 */
  rested() {
    this.closing = false; this.dialog.classList.remove('on');
    this.moves.forEach((m) => m.cancel()); this.moves = [];
    this.group.visible = true; this.stage.dirty = true;
  }
}
