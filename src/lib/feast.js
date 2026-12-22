// 랍스터와 태국 음식: 똠얌꿍, 팟타이, 망고 찰밥
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dish, grid, herb, lathe, leafGeometry, scatter } from './shapes.js';
import { citrusTexture, soupTexture } from './textures.js';
import { clamp, rng, smooth } from './util.js';

const V3 = (a) => new THREE.Vector3(...a);
const glossy = (o = {}) => new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.22, ...o });

/**
 * 굵기가 변하는 휜 몸통. rad(u, a) 는 굵기, flat 은 위아래로 눌린 정도, tint(u, a) 는 colors 사이의 위치 0..1
 */
function limb(pts, rad, { flat = 1, U = 24, V = 12, colors = ['#fff', '#fff'], tint = () => 0 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(V3)), up = new THREE.Vector3(0, 1, 0);
  const pos = [], col = [], [c0, c1] = colors.map((c) => new THREE.Color(c)), c = new THREE.Color(), side = new THREE.Vector3(), top = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i <= U; i++) {
    const u = i / U, o = curve.getPoint(u), t = curve.getTangent(u);
    side.crossVectors(up, t).normalize(); top.crossVectors(t, side);
    for (let j = 0; j <= V; j++) {
      const a = (j / V) * Math.PI * 2, q = i === 0 || i === U ? 0.001 : rad(u, a);
      p.copy(o).addScaledVector(side, Math.cos(a) * q).addScaledVector(top, Math.sin(a) * q * flat); pos.push(p.x, p.y, p.z);
      c.copy(c0).lerp(c1, clamp(tint(u, a))); col.push(c.r, c.g, c.b);
    }
  }
  return grid(U, V, pos, { col });
}
const mirror = (pts, k) => pts.map(([x, y, z]) => [x * k, y, z]);
const ball = (p, s, color) => {
  const g = new THREE.SphereGeometry(1, 14, 10).scale(...(Array.isArray(s) ? s : [s, s, s])).translate(...p), c = new THREE.Color(color);
  g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  return g;
};

/** 레몬(라임) 조각들 */
function slices(list, lime = false) {
  const skin = new THREE.MeshStandardMaterial({ color: lime ? '#5f9a2f' : '#f0c02c', roughness: 0.5 }), face = new THREE.MeshStandardMaterial({ map: citrusTexture(lime), roughness: 0.35 });
  return scatter(new THREE.CylinderGeometry(1, 1, 0.34, 32), [skin, face, face], list);
}

/** 구운 새우: 마디가 있는 C 자 몸통과 꼬리 */
function prawn() {
  const arc = Array.from({ length: 9 }, (_, i) => { const t = -0.5 + (i / 8) * 4.1; return [Math.cos(t) * 0.17, 0, Math.sin(t) * 0.17]; }), end = arc[8];
  const body = limb(arc, (u) => { const f = (u * 6) % 1; return 0.085 * Math.pow(1 - u * 0.86, 0.6) * (0.9 + 0.14 * f) * smooth(0, 0.08, u + 0.03); }, { U: 60, V: 12, colors: ['#ffe6d2', '#ee6a34'], tint: (u, a) => ((u * 6) % 1 > 0.62 ? 0.95 : 0.35) + 0.25 * Math.cos(a) });
  const fin = (d) => limb([end, [end[0] - 0.05 + d * 0.02, 0.01, end[2] - 0.06 - d * 0.03], [end[0] - 0.07 + d * 0.07, 0.02, end[2] - 0.13 - d * 0.03]], (u) => 0.036 * Math.sin(Math.PI * (0.15 + u * 0.75)), { flat: 0.3, U: 8, V: 8, colors: ['#e2481f', '#f08a4a'], tint: (u) => u });
  return mergeGeometries([body, fin(1), fin(-1)]);
}

/** 통째로 찐 랍스터. 머리와 집게가 +z 쪽 */
export function lobster(china) {
  const g = new THREE.Group(), r = rng(91);
  const platter = dish([[0, 0.05], [1.0, 0.05], [1.05, 0], [1.12, 0.02], [1.5, 0.15], [1.55, 0.19], [1.5, 0.2], [1.1, 0.09], [0, 0.08]], china, 96); platter.scale.set(0.74, 1, 1); g.add(platter);
  // 밑에 깐 상추
  g.add(scatter(leafGeometry(), herb(), Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * 6.283, k = i % 2 ? 0.92 : 0.72;
    return { p: [Math.cos(a) * 0.72 * k, 0.13 + r() * 0.03, Math.sin(a) * 1.08 * k], r: [-Math.PI / 2 + 0.16, (r() - 0.5) * 0.4, -a - Math.PI / 2 + (r() - 0.5)], s: 0.54 + r() * 0.1, c: ['#5f9a34', '#74aa40', '#457d28'][i % 3] };
  })));
  const shell = ['#c92a12', '#f0733a'], dark = ['#c92a12', '#7e1409'];
  const speck = (u, a) => 0.16 * Math.sin(u * 61 + a * 5) * Math.sin(a * 9 + u * 23);
  const Y = 0.41, geos = [];
  // 머리가슴: 앞이 뾰족하고 목 뒤에 홈이 있다
  geos.push(limb([[0, Y - 0.02, 0.62], [0, Y + 0.03, 0.4], [0, Y + 0.05, 0.1], [0, Y + 0.02, -0.2]], (u, a) => 0.245 * Math.pow(Math.sin(Math.PI * Math.min(0.62, u * 0.62 + 0.03)), 0.7) * (1 - 0.09 * Math.exp(-Math.pow((u - 0.6) / 0.03, 2))) * (1 + 0.05 * Math.pow(Math.max(0, Math.sin(a)), 8)), { flat: 0.95, U: 48, V: 28, colors: dark, tint: (u, a) => 0.1 + 0.5 * Math.pow(Math.max(0, Math.sin(a)), 3) + speck(u, a) + 0.7 * Math.exp(-Math.pow((u - 0.6) / 0.03, 2)) }));
  geos.push(limb([[0, Y + 0.1, 0.5], [0, Y + 0.13, 0.66], [0, Y + 0.17, 0.82]], (u) => 0.05 * (1 - u) + 0.004, { U: 8, V: 8, colors: dark, tint: () => 0.2 }));
  // 꼬리: 겹쳐진 여섯 마디
  geos.push(limb([[0, Y + 0.02, -0.14], [0, Y + 0.05, -0.45], [0, Y, -0.8], [0, Y - 0.12, -1.06]], (u) => { const f = (u * 6) % 1; return 0.24 * (1 - u * 0.42) * (0.88 + 0.17 * Math.sqrt(f) * (f > 0.9 ? (1 - f) / 0.1 : 1)); }, { flat: 0.82, U: 84, V: 26, colors: shell, tint: (u, a) => ((u * 6) % 1 > 0.72 ? 0.75 : 0.08) + 0.35 * Math.max(0, -Math.sin(a) + 0.2) + speck(u, a) }));
  for (const [x, z, w] of [[0, -1.36, 0.1], [0.15, -1.32, 0.11], [-0.15, -1.32, 0.11], [0.29, -1.2, 0.1], [-0.29, -1.2, 0.1]]) geos.push(limb([[x * 0.2, Y - 0.13, -1.0], [x * 0.7, Y - 0.14, -1.14], [x, Y - 0.17, z]], (u) => w * Math.pow(Math.sin(Math.PI * (0.12 + u * 0.72)), 0.8), { flat: 0.22, U: 14, V: 12, colors: shell, tint: (u) => u * 0.9 - 0.1 }));
  for (const k of [1, -1]) {
    // 팔과 집게: 굵은 손바닥에서 이어진 고정 집게와 안쪽의 움직이는 집게
    geos.push(limb(mirror([[0.14, Y - 0.08, 0.38], [0.4, Y - 0.04, 0.42], [0.55, Y, 0.56], [0.52, Y, 0.72]], k), (u) => 0.062 + 0.026 * Math.abs(Math.sin(u * 9.4)), { U: 26, V: 12, colors: shell, tint: (u, a) => 0.15 + speck(u, a) + 0.4 * Math.max(0, -Math.sin(a)) }));
    const big = k > 0 ? 1.08 : 0.96;
    geos.push(limb(mirror([[0.52, Y, 0.66], [0.58, Y + 0.02, 0.88], [0.55, Y + 0.02, 1.14], [0.36, Y + 0.02, 1.38]], k), (u) => big * (0.055 + 0.135 * smooth(0, 0.3, u)) * Math.pow(1 - smooth(0.42, 1.04, u), 0.75), { flat: 0.58, U: 40, V: 20, colors: dark, tint: (u, a) => 0.05 + speck(u, a) + 0.75 * smooth(0.86, 1, u) }));
    geos.push(limb(mirror([[0.44, Y + 0.02, 0.92], [0.34, Y + 0.03, 1.04], [0.3, Y + 0.03, 1.18], [0.32, Y + 0.03, 1.31]], k), (u) => big * 0.08 * Math.pow(1 - u, 0.6) * smooth(-0.15, 0.2, u), { flat: 0.7, U: 22, V: 14, colors: dark, tint: (u) => 0.1 + 0.6 * smooth(0.8, 1, u) }));
    // 걷는 다리 네 쌍, 더듬이, 눈
    for (let i = 0; i < 4; i++) { const z = 0.24 - i * 0.13, s = 1 - i * 0.05; geos.push(limb(mirror([[0.16, Y - 0.08, z], [0.42 * s, Y + 0.02, z - 0.03 * i], [0.62 * s, Y - 0.12, z - 0.08 - 0.05 * i], [0.74 * s, Y - 0.2, z - 0.05 - 0.07 * i]], k), (u) => 0.032 * (1 - u * 0.7) * (1 + 0.25 * Math.abs(Math.sin(u * 9.4))), { U: 20, V: 8, colors: shell, tint: (u) => 0.1 + u * 0.5 })); }
    geos.push(limb(mirror([[0.07, Y + 0.05, 0.6], [0.2, Y + 0.3, 0.72], [0.52, Y + 0.42, 0.4], [0.7, Y + 0.3, -0.3], [0.66, Y + 0.08, -0.95]], k), (u) => 0.017 * (1 - u * 0.75), { U: 44, V: 6, colors: shell, tint: () => 0.1 }));
    geos.push(ball([0.1 * k, Y + 0.13, 0.58], 0.036, '#120806'));
  }
  const body = new THREE.Mesh(mergeGeometries(geos), glossy({ vertexColors: true, roughness: 0.38 })); body.castShadow = body.receiveShadow = true; g.add(body);
  g.add(slices([{ p: [0.66, 0.3, -0.62], r: [0.5, 0, -0.5], s: 0.17 }, { p: [0.72, 0.3, -0.38], r: [0.3, 1, -0.6], s: 0.17 }, { p: [-0.68, 0.3, -0.6], r: [0.5, 0.4, 0.5], s: 0.17 }]));
  return g;
}

/** 똠얌꿍: 새우, 버섯, 라임, 고추가 든 붉은 국 */
export function tomYum(china) {
  const g = new THREE.Group(), r = rng(37), L = 0.56;
  g.add(dish([[0, 0.12], [0.36, 0.12], [0.4, 0], [0.5, 0.02], [0.82, 0.24], [1.04, 0.62], [1.08, 0.72], [1.05, 0.73], [0.98, 0.6], [0.6, 0.2], [0, 0.18]], china));
  const soup = new THREE.Mesh(new THREE.CircleGeometry(0.965, 64).rotateX(-Math.PI / 2), glossy({ map: soupTexture(), roughness: 0.16, clearcoat: 0.9 })); soup.position.y = L; soup.receiveShadow = soup.userData.still = true; g.add(soup);
  g.add(scatter(prawn(), glossy({ vertexColors: true }), [[0.1, 0.42, 0.2], [-0.42, 0.12, 2.4], [0.38, -0.14, 4.3], [-0.12, -0.42, 5.6]].map(([x, z, a], i) => ({ p: [x, L + 0.05, z], r: [0.22 * (i % 2 ? 1 : -1), a, 0.2], s: 1.35 }))));
  // 반으로 가른 초고버섯
  const cap = lathe([[0, 0], [0.05, 0], [0.055, 0.1], [0.12, 0.12], [0.135, 0.17], [0.1, 0.24], [0, 0.27]], 22);
  g.add(scatter(cap, new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.5 }), [[0.5, 0.36], [-0.62, -0.3], [0.1, 0.02], [-0.2, 0.7], [0.62, -0.42]].map(([x, z], i) => ({ p: [x, L, z], r: [1.2 + r() * 0.5, r() * 6, 0.3], s: 1.05, c: i % 2 ? '#e9d8bd' : '#d8bf9b' }))));
  g.add(slices([{ p: [0.68, L + 0.06, 0.06], r: [0.25, 0, -0.25], s: 0.15 }, { p: [-0.36, L + 0.05, -0.62], r: [-0.2, 0.6, 0.15], s: 0.15 }], true));
  g.add(scatter(new THREE.TorusGeometry(0.042, 0.016, 8, 16), glossy(), Array.from({ length: 13 }, (_, i) => { const a = i * 2.4, q = 0.16 + i * 0.056; return { p: [Math.cos(a) * q, L + 0.02, Math.sin(a) * q], r: [Math.PI / 2 + (r() - 0.5) * 0.5, 0, 0], s: 0.9 + r() * 0.3, c: i % 4 ? '#cf1f12' : '#3f8a2a' }; })));
  // 레몬그라스와 고수
  g.add(scatter(new THREE.CylinderGeometry(0.035, 0.042, 0.52, 10), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.55 }), [{ p: [-0.05, L + 0.04, -0.12], r: [Math.PI / 2, 0, 0.9], s: 1, c: '#d6dca0' }, { p: [0.24, L + 0.05, 0.62], r: [Math.PI / 2, 0, -1.2], s: 0.9, c: '#c3d08a' }]));
  g.add(scatter(leafGeometry(), herb(), Array.from({ length: 12 }, (_, i) => { const c = i < 6 ? [0.05, 0.08] : [-0.5, 0.45]; return { p: [c[0] + (r() - 0.5) * 0.24, L + 0.09 + r() * 0.05, c[1] + (r() - 0.5) * 0.24], r: [-1.35 + r() * 0.4, (r() - 0.5) * 0.6, r() * 6], s: 0.19, c: i % 2 ? '#3f8a2c' : '#59a53a' }; })));
  return g;
}

/** 팟타이: 볶은 쌀국수 위에 새우, 땅콩, 숙주, 쪽파 */
export function padThai(china) {
  const g = new THREE.Group(), r = rng(29);
  g.add(dish([[0, 0.05], [0.62, 0.05], [0.66, 0], [0.74, 0.03], [1.16, 0.19], [1.2, 0.22], [1.16, 0.23], [0.76, 0.1], [0, 0.08]], china));
  for (let k = 0; k < 4; k++) {
    const pts = Array.from({ length: 46 }, (_, i) => { const t = (i / 45) * 17, q = (0.7 + k * 0.05) * (0.55 + 0.42 * Math.sin(t * 0.41 + k * 2)); return [Math.cos(t) * q, 0.05 * Math.sin(t * 1.9 + k), Math.sin(t) * q * 0.86]; });
    const strand = limb(pts, () => 0.036, { flat: 0.45, U: 190, V: 6 });
    g.add(scatter(strand, new THREE.MeshStandardMaterial({ color: '#dd9a55', roughness: 0.36 }), Array.from({ length: 8 }, (_, i) => ({ p: [(r() - 0.5) * 0.16, 0.16 + i * 0.036 + k * 0.01, (r() - 0.5) * 0.14], r: [(r() - 0.5) * 0.14, r() * 6.3, (r() - 0.5) * 0.14], s: 1.06 - i * 0.075, c: ['#ffffff', '#ffe2bd', '#e9b98c'][i % 3] }))));
  }
  g.add(scatter(prawn(), glossy({ vertexColors: true }), [[0.02, 0.5, 0.2, 0.4], [-0.3, 0.44, -0.12, 2.6], [0.26, 0.45, -0.2, 4.4]].map(([x, y, z, a]) => ({ p: [x, y, z], r: [0.25, a, 0.1], s: 1.5 }))));
  const strew = (n, R, y) => Array.from({ length: n }, () => { const a = r() * 6.3, q = Math.sqrt(r()) * R; return [Math.cos(a) * q, y - q * 0.3 + r() * 0.02, Math.sin(a) * q * 0.9]; });
  g.add(scatter(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.7 }), strew(46, 0.6, 0.47).map((p, i) => ({ p, r: [r() * 3, r() * 3, 0], s: 0.024 + r() * 0.018, c: i % 3 ? '#d9a55e' : '#b97b3a' }))));
  g.add(scatter(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 7), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.5 }), strew(18, 0.52, 0.5).map((p, i) => ({ p, r: [Math.PI / 2 + (r() - 0.5) * 0.4, 0, r() * 6], s: 1, c: i % 3 ? '#4f9a35' : '#9ccb62' }))));
  // 곁들인 숙주와 라임
  const sprout = limb([[0, 0, 0], [0.12, 0.03, 0.03], [0.24, 0, 0.1], [0.34, 0.02, 0.08]], (u) => 0.017 + 0.022 * smooth(0.82, 0.95, u), { U: 16, V: 7, colors: ['#fbf8ec', '#ecd27a'], tint: (u) => smooth(0.8, 0.9, u) });
  g.add(scatter(sprout, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), Array.from({ length: 22 }, () => ({ p: [-0.86 + (r() - 0.5) * 0.2, 0.18 + r() * 0.12, 0.2 + (r() - 0.5) * 0.4], r: [(r() - 0.5) * 0.5, r() * 6.3, (r() - 0.5) * 0.5], s: 0.9 }))));
  g.add(slices([{ p: [0.8, 0.25, 0.4], r: [0.6, 0, -0.5], s: 0.17 }, { p: [0.88, 0.24, 0.14], r: [0.35, 0.8, -0.5], s: 0.17 }], true));
  return g;
}

/** 망고 찰밥: 바나나 잎 위의 찰밥과 가지런한 망고 */
export function mangoRice(china) {
  const g = new THREE.Group(), r = rng(53);
  g.add(dish([[0, 0.05], [0.62, 0.05], [0.66, 0], [0.74, 0.03], [1.1, 0.14], [1.13, 0.17], [1.09, 0.18], [0.76, 0.09], [0, 0.08]], china));
  const leaf = scatter(leafGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide }), [{ p: [-0.05, 0.12, 0.02], r: [-Math.PI / 2, 0, 1.25], s: [1.7, 1.95, 0.12], c: '#2f7a34' }]); leaf.userData.still = true; g.add(leaf);
  // 밥알이 보이는 찰밥
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, 6.3, 0, 1.6).scale(0.42, 0.33, 0.36), new THREE.MeshStandardMaterial({ color: '#f1ead8', roughness: 0.6 })); dome.position.set(-0.4, 0.13, 0); dome.castShadow = dome.receiveShadow = true; g.add(dome);
  g.add(scatter(new THREE.SphereGeometry(1, 8, 6), glossy({ roughness: 0.45 }), Array.from({ length: 420 }, (_, i) => {
    const y = i / 420, q = Math.sqrt(1 - y * y), a = i * 2.39996;
    return { p: [-0.4 + Math.cos(a) * q * 0.425, 0.13 + y * 0.335, Math.sin(a) * q * 0.365], r: [r() * 3, r() * 3, r() * 3], s: [0.02, 0.044, 0.02], c: i % 5 ? '#fdf9ee' : '#eee6d2' };
  })));
  g.add(scatter(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.6 }), Array.from({ length: 26 }, (_, i) => { const a = r() * 6.3, q = Math.sqrt(r()) * 0.6; return { p: [-0.4 + Math.cos(a) * q * 0.42, 0.155 + Math.sqrt(1 - q * q) * 0.335, Math.sin(a) * q * 0.36], r: [0, r() * 6, 0], s: [0.012, 0.01, 0.02], c: i % 2 ? '#1c1512' : '#e8c878' }; })));
  // 망고: 비스듬히 썰어 기대어 놓은 조각
  const s = new THREE.Shape(); s.moveTo(-0.34, 0); s.quadraticCurveTo(-0.3, 0.26, 0.02, 0.27); s.quadraticCurveTo(0.3, 0.25, 0.36, 0); s.lineTo(-0.34, 0);
  const cut = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 2, curveSegments: 14 });
  g.add(scatter(cut, glossy({ roughness: 0.3 }), Array.from({ length: 9 }, (_, i) => { const t = i / 8, k = 0.68 + 0.36 * Math.sin(Math.PI * (0.12 + t * 0.76)); return { p: [0.42 + 0.05 * Math.sin(t * 3), 0.13, -0.56 + i * 0.125], r: [-0.62, 0.06, 0], s: [k, k, 1], c: i % 2 ? '#ffb52a' : '#fbab1c' }; })));
  g.add(scatter(leafGeometry(), herb(), [{ p: [-0.42, 0.5, 0.02], r: [-0.9, 0.2, 0.5], s: 0.24, c: '#3f8a2c' }, { p: [-0.36, 0.5, -0.04], r: [-1.1, -0.2, 2.4], s: 0.22, c: '#59a53a' }]));
  return g;
}
