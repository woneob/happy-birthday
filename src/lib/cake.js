import * as THREE from 'three';
import { grid, scatter } from './shapes.js';
import { creamBump, strawberryMaps } from './textures.js';
import { noise2, rng, smooth, clamp } from './util.js';

export const CAKE = { R: 1.65, H: 1.15, baseY: 0.2 };
CAKE.topY = CAKE.baseY + CAKE.H;

/*
 * 케이크를 만드는 함수들은 제너레이터다. 무거운 겉면 계산 중간중간 yield 하므로 화면을 멈추지 않고 나눠 만들 수 있다.
 */

/** 중심→윗면→둥근 모서리→옆면 순서의 단면을 회전시키고 disp 만큼 부풀린다. */
function* shell({ R, H, bevel = 0.13, seg = 200, side = 30, disp }) {
  const prof = [];
  const top = R - bevel;
  for (let i = 0; i <= 12; i++) prof.push([(top * i) / 12, H, 0, 1]);
  for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; prof.push([top + Math.sin(a) * bevel, H - bevel + Math.cos(a) * bevel, Math.sin(a), Math.cos(a)]); }
  for (let i = 1; i <= side; i++) prof.push([R, (H - bevel) * (1 - i / side), 1, 0]);
  const pos = [], uv = [];
  let s = 0;
  for (const [j, [r, y, nr, ny]] of prof.entries()) {
    if (j % 6 === 5) yield;
    if (j) s += Math.hypot(r - prof[j - 1][0], y - prof[j - 1][1]);
    for (let i = 0; i <= seg; i++) {
      const a = (i % seg) / seg * Math.PI * 2;
      const d = disp(a, s, r, y);
      const rr = r + nr * d;
      pos.push(Math.cos(a) * rr, y + ny * d, Math.sin(a) * rr);
      uv.push((i / seg) * 3, s * 0.6);
    }
  }
  yield;
  const n = seg + 1;
  const g = grid(prof.length - 1, seg, pos, { uv });
  // 이음매 법선 맞추기
  const N = g.attributes.normal;
  for (let j = 0; j < prof.length; j++) {
    const a = j * n, b = a + seg;
    const v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** 별 깍지로 짠 크림 한 송이 */
function dollopGeometry() {
  const U = 42, V = 20, pos = [], idx = [];
  for (let j = 0; j <= V; j++) {
    const v = j / V;
    const coil = 1 + 0.075 * Math.cos(v * Math.PI * 2 * 2.6);
    const r = Math.pow(1 - v, 0.62) * coil * (0.86 + 0.14 * smooth(0, 0.12, v));
    for (let i = 0; i < U; i++) {
      const a = (i / U) * Math.PI * 2;
      const ridge = 1 + 0.13 * (1 - v * 0.5) * Math.cos(a * 7 + v * 8);
      const lean = Math.pow(v, 4) * 0.12;
      pos.push(Math.cos(a) * r * ridge + lean, v * 1.12, Math.sin(a) * r * ridge);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const a = j * U + i, b = j * U + ((i + 1) % U), c = a + U, d = b + U;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function strawberryGeometry() {
  const g = new THREE.SphereGeometry(1, 28, 22);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = clamp((y + 1) / 2), a = Math.atan2(z, x);
    const r = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.62))), 0.75) * 0.8 * (1 + 0.035 * Math.sin(a * 3 + 1));
    p.setXYZ(i, Math.cos(a) * r, t * 2.0, Math.sin(a) * r);
  }
  g.computeVertexNormals();
  return g;
}

const instances = (geo, mat, list) => scatter(geo, mat, list.map(({ p, s, rx = 0, ry = 0, rz = 0 }) => ({ p, s, r: [rx, ry, rz] })), 'YXZ');

const ring = (n, r, fn, off = 0) => Array.from({ length: n }, (_, i) => {
  const a = ((i + off) / n) * Math.PI * 2;
  return fn(Math.cos(a) * r, Math.sin(a) * r, a, i);
});

let shared;
export function parts() {
  if (shared) return shared;
  const s = strawberryMaps();
  shared = {
    bump: creamBump(),
    dollop: dollopGeometry(),
    berry: strawberryGeometry(),
    berryMat: new THREE.MeshPhysicalMaterial({ map: s.map, bumpMap: s.bump, bumpScale: 2.2, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.16 }),
  };
  return shared;
}

const wobble = (amp) => (a, s) => (noise2((a / (Math.PI * 2)) * 14, s * 5, 14) - 0.5) * amp * smooth(0, 0.4, s);

function* strawberryCream() {
  const { bump, dollop, berry, berryMat } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(7);
  const cream = new THREE.MeshPhysicalMaterial({ color: '#fff3e4', roughness: 0.56, bumpMap: bump, bumpScale: 1.1, sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#ffe6cc' });
  const piped = new THREE.MeshPhysicalMaterial({ color: '#fff5e8', roughness: 0.48, sheen: 0.35, sheenColor: '#ffe6cc' });
  const body = new THREE.Mesh(yield* shell({ R, H, disp: wobble(0.03) }), cream);
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  g.add(instances(dollop, piped, [
    ...ring(12, R - 0.25, (x, z, a) => ({ p: [x, H - 0.015, z], s: 0.2 + r() * 0.012, ry: r() * 6 })),
    ...ring(34, R + 0.03, (x, z, a) => ({ p: [x, -0.01, z], s: [0.15, 0.17, 0.15], ry: r() * 6 })),
  ]));
  g.add(instances(berry, berryMat, ring(12, R - 0.27, (x, z) => ({
    p: [x, H - 0.03, z], s: 0.185 + r() * 0.03, ry: r() * 6, rx: (r() - 0.5) * 0.35, rz: (r() - 0.5) * 0.35,
  }), 0.5)));
  // 블루베리
  const blue = new THREE.MeshPhysicalMaterial({ color: '#2b3566', roughness: 0.55, sheen: 0.8, sheenColor: '#8fa3e0', sheenRoughness: 0.6 });
  g.add(instances(new THREE.SphereGeometry(1, 24, 18), blue, ring(12, R - 0.49, (x, z) => ({ p: [x, H + 0.055, z], s: [0.075, 0.066, 0.075] }), 0.5)));
  const bumps = wobble(0.03);
  return { group: g, hole: '#cbb59c', top: (x, z) => H + bumps((Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2), Math.hypot(x, z)) };
}

function* chocolate() {
  const { bump, dollop, berry, berryMat } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(11);
  const frosting = new THREE.MeshPhysicalMaterial({ color: '#4a2716', roughness: 0.6, bumpMap: bump, bumpScale: 1.2, sheen: 0.25, sheenColor: '#a8704a' });
  const ganache = new THREE.MeshPhysicalMaterial({ color: '#1f0d07', roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.14, envMapIntensity: 0.28 });
  const body = new THREE.Mesh(yield* shell({ R, H, disp: wobble(0.03) }), frosting);
  // 흘러내린 가나슈: 띠와 세로 캡슐의 거리장을 부드럽게 합쳐 두께로 바꾼다
  const K = 22;
  const drips = Array.from({ length: K }, (_, i) => ({ a: ((i + (r() - 0.5) * 0.5) / K) * Math.PI * 2, len: 0.16 + r() * 0.48, w: 0.07 + r() * 0.035 }));
  const edge0 = R - 0.13 + 0.2;
  // 가나슈가 확실히 덮은 윗면과 확실히 닿지 않는 아래쪽은 계산을 건너뛰고, 물방울은 각도별로 가까운 것만 본다
  const nearby = new Map();
  const smax = (a, b, k) => { const h = clamp(0.5 + (0.5 * (a - b)) / k); return b + (a - b) * h + k * h * (1 - h); };
  const glaze = new THREE.Mesh(yield* shell({
    R, H, seg: 480, side: 90,
    disp: (a, s) => {
      if (s < edge0 - 0.25) return 0.048;
      if (s > edge0 + 0.95) return -0.03;
      let near = nearby.get(a);
      if (!near) nearby.set(a, (near = drips.filter((d) => Math.abs((((a - d.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * R) <= 0.3)));
      let sd = edge0 + 0.07 + 0.02 * Math.sin(a * 5) - s, bulb = 0;
      for (const d of near) {
        const dx = (((a - d.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * R;
        const end = edge0 + d.len, dy = Math.max(0, s - end);
        const cap = d.w - Math.hypot(dx, dy);
        sd = smax(sd, cap, 0.06);
        if (cap > 0) bulb = Math.max(bulb, (cap / d.w) * Math.exp(-(((s - end) / 0.09) ** 2)));
      }
      if (sd <= 0) return Math.max(-0.03, sd * 2);
      const k = 1 - Math.min(1, sd / 0.07);
      return 0.006 + 0.042 * Math.sqrt(1 - k * k) + bulb * 0.022;
    },
  }), ganache);
  for (const m of [body, glaze]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  const piped = new THREE.MeshPhysicalMaterial({ color: '#5b301b', roughness: 0.45, sheen: 0.3, sheenColor: '#b9805a' });
  g.add(instances(dollop, piped, [
    ...ring(12, R - 0.25, (x, z) => ({ p: [x, H + 0.03, z], s: 0.2, ry: r() * 6 })),
    ...ring(34, R + 0.03, (x, z) => ({ p: [x, -0.01, z], s: [0.15, 0.17, 0.15], ry: r() * 6 })),
  ]));
  // 딸기와 코코아 트러플을 번갈아
  const berries = [], truffles = [];
  ring(12, R - 0.27, (x, z, a, i) => {
    if (i % 2) berries.push({ p: [x, H + 0.02, z], s: 0.19 + r() * 0.02, ry: r() * 6, rx: (r() - 0.5) * 0.3 });
    else truffles.push({ p: [x, H + 0.17, z], s: 0.15, ry: r() * 6 });
  }, 0.5);
  g.add(instances(berry, berryMat, berries));
  const tg = new THREE.IcosahedronGeometry(1, 8), tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(tp, i);
    const n = (f) => (noise2(v.x * f + 40, v.y * f + 40) + noise2(v.y * f + 70, v.z * f + 40) + noise2(v.z * f + 90, v.x * f + 40)) / 3 - 0.5;
    v.multiplyScalar(1 + n(3) * 0.16 + n(13) * 0.07);
    tp.setXYZ(i, v.x, v.y, v.z);
  }
  tg.computeVertexNormals();
  g.add(instances(tg, new THREE.MeshStandardMaterial({ color: '#4d2a18', roughness: 0.95 }), truffles));
  return { group: g, hole: '#0d0503', top: () => H + 0.048 };
}

/** 이름과 썸네일은 catalog.js */
export const CAKES = { strawberry: strawberryCream, chocolate };
