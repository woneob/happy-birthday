import * as THREE from 'three';
import { grid, herb, lathe, leafGeometry, scatter } from './shapes.js';
import { bananaTexture, creamBump, strawberryCutTexture, strawberryMaps } from './textures.js';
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

/** 바닥 t=0 에서 끝 t=1 까지 딸기의 굵기 */
const berryWidth = (t) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.62))), 0.75) * 0.8;

function strawberryGeometry(g = new THREE.SphereGeometry(1, 28, 22)) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = clamp((y + 1) / 2), a = Math.atan2(z, x);
    const r = berryWidth(t) * (1 + 0.035 * Math.sin(a * 3 + 1));
    p.setXYZ(i, Math.cos(a) * r, t * 2.0, Math.sin(a) * r);
  }
  g.computeVertexNormals();
  return g;
}

/** 세로로 자른 딸기 반쪽. 단면은 +z 를 본다 */
function halfStrawberry() {
  const skin = strawberryGeometry(new THREE.SphereGeometry(1, 16, 22, Math.PI, Math.PI)), uv = skin.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2);
  const U = 24, V = 8, pos = [], cut = [];
  for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
    const t = i / U, u = (j / V) * 2 - 1;
    pos.push(u * berryWidth(t) * (1 + 0.035 * Math.sin(u > 0 ? 1 : Math.PI * 3 + 1)), t * 2, 0); cut.push(j / V, t);
  }
  return { skin, face: grid(U, V, pos, { uv: cut }) };
}

/** 도톰하게 썬 바나나 한 조각. 살짝 세모지고 납작한 면은 ±y 를 본다 */
function bananaGeometry() {
  const h = 0.17, g = lathe([[0, -h], [0.86, -h], [0.95, -h + 0.02], [1, -h + 0.08], [1, h - 0.08], [0.95, h - 0.02], [0.86, h], [0, h]], 36);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), k = 1 + 0.035 * Math.cos(Math.atan2(z, x) * 3);
    uv.setXY(i, x * 0.49 + 0.5, z * 0.49 + 0.5);
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  return g;
}

/** 가루를 묻힌 울퉁불퉁한 트러플 */
function truffleGeometry() {
  const tg = new THREE.IcosahedronGeometry(1, 8), tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(tp, i);
    const n = (f) => (noise2(v.x * f + 40, v.y * f + 40) + noise2(v.y * f + 70, v.z * f + 40) + noise2(v.z * f + 90, v.x * f + 40)) / 3 - 0.5;
    v.multiplyScalar(1 + n(3) * 0.16 + n(13) * 0.07);
    tp.setXYZ(i, v.x, v.y, v.z);
  }
  tg.computeVertexNormals();
  return tg;
}

/** 꼭지 쪽이 별 모양으로 팬 블루베리 */
function blueberryGeometry() {
  const g = new THREE.SphereGeometry(1, 20, 20), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = Math.hypot(x, z);
    const star = 0.36 + 0.07 * Math.cos(Math.atan2(z, x) * 5);
    const lip = y > 0 ? 0.09 * Math.exp(-(((d - star - 0.06) / 0.08) ** 2)) - 0.24 * (1 - smooth(star - 0.16, star, d)) : 0;
    p.setY(i, y * 0.88 + lip);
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

/** 윗면을 덮고 흘러내린 소스: 띠와 세로 캡슐의 거리장을 부드럽게 합쳐 두께로 바꾼다 */
function* dripping(drips) {
  const { R, H } = CAKE;
  const edge0 = R - 0.13 + 0.2;
  // 소스가 확실히 덮은 윗면과 확실히 닿지 않는 아래쪽은 계산을 건너뛰고, 물방울은 각도별로 가까운 것만 본다
  const nearby = new Map();
  const smax = (a, b, k) => { const h = clamp(0.5 + (0.5 * (a - b)) / k); return b + (a - b) * h + k * h * (1 - h); };
  return yield* shell({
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
  });
}

function* chocolate() {
  const { bump, dollop, berry, berryMat } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(11);
  const frosting = new THREE.MeshPhysicalMaterial({ color: '#4a2716', roughness: 0.6, bumpMap: bump, bumpScale: 1.2, sheen: 0.25, sheenColor: '#a8704a' });
  const ganache = new THREE.MeshPhysicalMaterial({ color: '#1f0d07', roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.14, envMapIntensity: 0.28 });
  const body = new THREE.Mesh(yield* shell({ R, H, disp: wobble(0.03) }), frosting);
  const drips = Array.from({ length: 22 }, (_, i) => ({ a: ((i + (r() - 0.5) * 0.5) / 22) * Math.PI * 2, len: 0.16 + r() * 0.48, w: 0.07 + r() * 0.035 }));
  const glaze = new THREE.Mesh(yield* dripping(drips), ganache);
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
  g.add(instances(truffleGeometry(), new THREE.MeshStandardMaterial({ color: '#4d2a18', roughness: 0.95 }), truffles));
  return { group: g, hole: '#0d0503', top: () => H + 0.048 };
}

/** 윗면과 옆면을 딸기로 가득 채운 딸기 크림 케이크 */
function* strawberryFull() {
  const { bump, dollop, berry, berryMat } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(23);
  const cream = new THREE.MeshPhysicalMaterial({ color: '#f7b3b8', roughness: 0.56, bumpMap: bump, bumpScale: 1.1, sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#ffd9dc' });
  const piped = new THREE.MeshPhysicalMaterial({ color: '#fff1ec', roughness: 0.48, sheen: 0.35, sheenColor: '#ffe0dc' });
  const body = new THREE.Mesh(yield* shell({ R, H, disp: wobble(0.03) }), cream);
  body.castShadow = body.receiveShadow = true;
  // 초가 꽂히는 가운데에는 딸기 소스를 얇게 편다. 가장자리는 딸기에 가린다
  const TOP = H + 0.03;
  const sauce = new THREE.Mesh(lathe([[1.36, H - 0.02], [1.35, H + 0.015], [1.31, TOP], [0, TOP]], 96), new THREE.MeshPhysicalMaterial({ color: '#a80f1c', roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 0.5 }));
  sauce.receiveShadow = true;
  g.add(body, sauce);
  yield;
  const whole = (n, at, off) => ring(n, at, (x, z) => ({ p: [x, H - 0.01, z], s: 0.178 + r() * 0.022, ry: r() * 6, rx: (r() - 0.5) * 0.4, rz: (r() - 0.5) * 0.4 }), off);
  g.add(instances(berry, berryMat, [...whole(28, R - 0.19, 0), ...whole(22, R - 0.48, 0.5)]));
  const { skin, face } = halfStrawberry();
  const halves = ring(23, R + 0.045, (x, z, a) => { const s = 0.29 + r() * 0.025; return { p: [x, 0.25, z], s: [s, s, s * 0.6], ry: Math.PI / 2 - a, rz: (r() - 0.5) * 0.14 }; });
  g.add(instances(skin, berryMat, halves));
  g.add(instances(face, new THREE.MeshPhysicalMaterial({ map: strawberryCutTexture(), roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.25 }), halves));
  g.add(instances(dollop, piped, ring(34, R + 0.05, (x, z) => ({ p: [x, -0.01, z], s: [0.15, 0.18, 0.15], ry: r() * 6 }))));
  return { group: g, hole: '#4d060d', top: () => TOP };
}

/** 바나나 크림에 캐러멜을 끼얹고 바나나 조각을 두른 케이크 */
function* banana() {
  const { bump, dollop } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(31);
  const cream = new THREE.MeshPhysicalMaterial({ color: '#ffe08a', roughness: 0.56, bumpMap: bump, bumpScale: 1.1, sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#fff0c0' });
  const caramel = new THREE.MeshPhysicalMaterial({ color: '#8a4a12', roughness: 0.24, clearcoat: 0.8, clearcoatRoughness: 0.14, envMapIntensity: 0.4 });
  const piped = new THREE.MeshPhysicalMaterial({ color: '#fff5e0', roughness: 0.48, sheen: 0.35, sheenColor: '#ffe6cc' });
  const body = new THREE.Mesh(yield* shell({ R, H, disp: wobble(0.03) }), cream);
  const drips = Array.from({ length: 24 }, (_, i) => ({ a: ((i + (r() - 0.5) * 0.5) / 24) * Math.PI * 2, len: 0.1 + r() * 0.2, w: 0.065 + r() * 0.03 }));
  const glaze = new THREE.Mesh(yield* dripping(drips), caramel);
  for (const m of [body, glaze]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  const flesh = new THREE.MeshPhysicalMaterial({ map: bananaTexture(), roughness: 0.5, sheen: 0.3, sheenColor: '#fff3c4' });
  g.add(instances(bananaGeometry(), flesh, [
    // 윗면에는 서로 기대어 포개고, 옆면에는 납작하게 붙인다
    ...ring(26, R - 0.25, (x, z, a) => ({ p: [x, H + 0.17, z], s: 0.21 + r() * 0.015, ry: -a, rx: 0.62 + (r() - 0.5) * 0.12, rz: -0.3 })),
    ...ring(22, R + 0.02, (x, z, a) => ({ p: [x, 0.42, z], s: 0.185 + r() * 0.015, ry: -a, rx: r() * 6, rz: -Math.PI / 2 })),
  ]));
  g.add(instances(dollop, piped, [
    ...ring(16, R - 0.52, (x, z) => ({ p: [x, H + 0.03, z], s: 0.15, ry: r() * 6 })),
    ...ring(34, R + 0.03, (x, z) => ({ p: [x, -0.01, z], s: [0.15, 0.17, 0.15], ry: r() * 6 })),
  ]));
  return { group: g, hole: '#4a2206', top: () => H + 0.048 };
}

/** 말차 크림에 화이트 초콜릿을 끼얹고 말차 트러플을 올린 케이크 */
function* matcha() {
  const { bump, dollop } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(47);
  const cream = new THREE.MeshPhysicalMaterial({ color: '#8fac52', roughness: 0.6, bumpMap: bump, bumpScale: 1.2, sheen: 0.3, sheenColor: '#d6e6a4' });
  const white = new THREE.MeshPhysicalMaterial({ color: '#fbf0d8', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.5 });
  const piped = new THREE.MeshPhysicalMaterial({ color: '#a5bf68', roughness: 0.5, sheen: 0.3, sheenColor: '#e0edb8' });
  const body = new THREE.Mesh(yield* shell({ R, H, disp: wobble(0.03) }), cream);
  const drips = Array.from({ length: 20 }, (_, i) => ({ a: ((i + (r() - 0.5) * 0.5) / 20) * Math.PI * 2, len: 0.14 + r() * 0.4, w: 0.07 + r() * 0.035 }));
  const glaze = new THREE.Mesh(yield* dripping(drips), white);
  for (const m of [body, glaze]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  g.add(instances(dollop, piped, [
    ...ring(12, R - 0.25, (x, z) => ({ p: [x, H + 0.03, z], s: 0.21, ry: r() * 6 })),
    ...ring(34, R + 0.03, (x, z) => ({ p: [x, -0.01, z], s: [0.15, 0.17, 0.15], ry: r() * 6 })),
  ]));
  g.add(instances(truffleGeometry(), new THREE.MeshStandardMaterial({ color: '#5f7d2a', roughness: 0.95 }), ring(12, R - 0.27, (x, z) => ({ p: [x, H + 0.17, z], s: 0.15, ry: r() * 6 }), 0.5)));
  return { group: g, hole: '#a8987a', top: () => H + 0.048 };
}

/** 연보라 크림에 블루베리 소스를 끼얹고 블루베리를 수북이 올린 케이크 */
function* blueberry() {
  const { bump, dollop } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(53);
  const cream = new THREE.MeshPhysicalMaterial({ color: '#c3b1e6', roughness: 0.56, bumpMap: bump, bumpScale: 1.1, sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#e6dcff' });
  const sauce = new THREE.MeshPhysicalMaterial({ color: '#2f1250', roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.14, envMapIntensity: 0.4 });
  const piped = new THREE.MeshPhysicalMaterial({ color: '#f6f0ff', roughness: 0.48, sheen: 0.35, sheenColor: '#e6dcff' });
  const body = new THREE.Mesh(yield* shell({ R, H, disp: wobble(0.03) }), cream);
  const drips = Array.from({ length: 24 }, (_, i) => ({ a: ((i + (r() - 0.5) * 0.5) / 24) * Math.PI * 2, len: 0.12 + r() * 0.42, w: 0.06 + r() * 0.035 }));
  const glaze = new THREE.Mesh(yield* dripping(drips), sauce);
  for (const m of [body, glaze]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  // 아래에 세 줄, 그 사이에 두 줄을 얹어 쌓는다
  const row = (n, at, y, off) => ring(n, at, (x, z) => { const s = 0.098 + r() * 0.014; return { p: [x, H + y, z], s, ry: r() * 6, rx: (r() - 0.5) * 1.8, rz: (r() - 0.5) * 1.8 }; }, off);
  g.add(instances(blueberryGeometry(), new THREE.MeshPhysicalMaterial({ color: '#2c3a74', roughness: 0.55, sheen: 0.8, sheenColor: '#9fb2ee', sheenRoughness: 0.6 }), [
    ...row(43, R - 0.17, 0.13, 0), ...row(37, R - 0.37, 0.13, 0.5), ...row(31, R - 0.57, 0.13, 0), ...row(40, R - 0.27, 0.27, 0.3), ...row(34, R - 0.47, 0.27, 0.7),
  ]));
  // 민트 잎
  const green = ['#4f8f3a', '#5c9c43', '#457f35'];
  g.add(scatter(leafGeometry(), herb(), ring(14, R - 0.36, (x, z, a, i) => ({ p: [x, H + 0.35, z], s: [0.26, 0.3, 0.26], r: [-1.1 + r() * 0.3, r() * 6, 0], c: green[i % 3] })), 'YXZ'));
  g.add(instances(dollop, piped, ring(34, R + 0.03, (x, z) => ({ p: [x, -0.01, z], s: [0.15, 0.17, 0.15], ry: r() * 6 }))));
  return { group: g, hole: '#14061f', top: () => H + 0.048 };
}

/** 옆면을 바르지 않아 붉은 시트와 크림 층이 그대로 보이는 레드벨벳 */
function* redVelvet() {
  const { bump, dollop } = parts();
  const { R, H } = CAKE, g = new THREE.Group(), r = rng(61);
  const cream = new THREE.MeshPhysicalMaterial({ color: '#fff3e4', roughness: 0.56, bumpMap: bump, bumpScale: 0.8, sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#ffe6cc' });
  const crumb = new THREE.MeshStandardMaterial({ color: '#6b0d17', roughness: 0.95 });
  // 스펀지의 거친 결
  const rough = (a, s) => { const u = a / (Math.PI * 2); return (noise2(u * 150, s * 16, 150) - 0.5) * 0.035 + (noise2(u * 60, s * 7, 60) - 0.5) * 0.03; };
  const sheet = new THREE.Mesh(yield* shell({ R: R - 0.02, H: H - 0.06, seg: 420, side: 60, disp: rough }), crumb);
  // 층 사이로 살짝 밀려 나온 크림. 높이 y 에서 두께 t
  const band = (y, t) => lathe(Array.from({ length: 9 }, (_, i) => { const k = (i / 8) * Math.PI - Math.PI / 2; return [R - 0.05 + Math.cos(k) * 0.085, y + Math.sin(k) * (t / 2)]; }), 160);
  const cap = [[R - 0.06, H - 0.17], [R + 0.01, H - 0.155]];
  for (let i = 0; i <= 8; i++) { const k = (i / 8) * Math.PI / 2; cap.push([R - 0.07 + Math.cos(k) * 0.1, H - 0.1 + Math.sin(k) * 0.1]); }
  cap.push([1, H], [0, H]);
  const layers = [band(0.33, 0.1), band(0.67, 0.1), lathe(cap, 160)].map((l) => new THREE.Mesh(l, cream));
  for (const m of [sheet, ...layers]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  yield;
  const piped = new THREE.MeshPhysicalMaterial({ color: '#fff5e8', roughness: 0.48, sheen: 0.35, sheenColor: '#ffe6cc' });
  g.add(instances(dollop, piped, ring(12, R - 0.27, (x, z) => ({ p: [x, H - 0.015, z], s: 0.23, ry: r() * 6 }))));
  // 시트를 뭉친 볼과 흩뿌린 부스러기. 초가 꽂히는 가운데는 비워 둔다
  const bits = Array.from({ length: 260 }, () => { const a = r() * Math.PI * 2, at = 0.98 + r() * 0.58, s = 0.012 + r() * 0.02; return { p: [Math.cos(a) * at, H + s * 0.5, Math.sin(a) * at], s, ry: r() * 6, rx: r() * 6 }; });
  const floor = Array.from({ length: 150 }, () => { const a = r() * Math.PI * 2, at = R + 0.03 + r() * r() * 0.2, s = 0.012 + r() * 0.022; return { p: [Math.cos(a) * at, s * 0.6, Math.sin(a) * at], s, ry: r() * 6, rx: r() * 6 }; });
  g.add(instances(truffleGeometry(), crumb, ring(12, R - 0.27, (x, z) => ({ p: [x, H + 0.12, z], s: 0.145, ry: r() * 6 }), 0.5)));
  g.add(instances(new THREE.DodecahedronGeometry(1), crumb, [...bits, ...floor]));
  return { group: g, hole: '#cbb59c', top: () => H };
}

/** 이름과 썸네일은 catalog.js */
export const CAKES = { strawberry: strawberryCream, chocolate, 'strawberry-full': strawberryFull, banana, matcha, blueberry, 'red-velvet': redVelvet };
