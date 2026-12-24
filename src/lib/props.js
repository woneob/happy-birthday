import * as THREE from 'three';
import { clamp, rng, smooth } from './util.js';
import { Terrain } from './terrain.js';
import { chairTexture, pizzaTexture, steakTexture } from './textures.js';
import { dish, grid, herb, lathe, leafGeometry, scatter } from './shapes.js';
import { lobster, mangoRice, padThai, tomYum } from './feast.js';
import { parts } from './cake.js';
import { READ } from './soot.js';
import { PREMULTIPLIED } from './glsl.js';

/** 조명 계산 없이 가장자리, 창 반사, 촛불 반짝임만 그리는 가벼운 유리 */
function glassMaterial(u) {
  return new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN, vP, vSoot; void main(){ vSoot = (modelMatrix * vec4(position, 1.)).xyz; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform float uRoom, uFire; uniform vec3 uFlame; varying vec3 vN, vP; ${READ}
      void main(){
        vec3 v = normalize(-vP), n = normalize(vN); if (dot(n, v) < 0.) n = -n;
        float rim = pow(1. - dot(n, v), 2.4);
        vec3 r = reflect(-v, n);
        float win = smoothstep(.09, .05, abs(r.x + .62)) * smoothstep(.36, .3, abs(r.y - .3)) + .5 * smoothstep(.05, .02, abs(r.x - .7)) * smoothstep(.3, .22, abs(r.y - .3));
        float glint = pow(max(dot(r, normalize(uFlame - vP)), 0.), 260.) * uFire;
        vec3 edge = mix(vec3(.62, .40, .22) * min(1., uFire + .15), vec3(.95, .93, .88), uRoom);
        float a = .03 + rim * .5;
        vec3 c = edge * a + vec3(1., .98, .94) * win * (.62 * uRoom + .03) + vec3(1., .74, .38) * glint;
        float s = smoothstep(.1, .95, soot()) * .85; // 유리에는 거뭇한 그을음이 낀다
        gl_FragColor = vec4(c * (1. - s) + vec3(.02, .016, .013) * s, mix(clamp(a + win * .5 * uRoom + glint, 0., 1.), 1., s));
      }`,
    ...PREMULTIPLIED,
  });
}

function wineGlass(glass, wine) {
  const g = new THREE.Group();
  const bowl = [[0.0, 1.32], [0.1, 1.34], [0.34, 1.46], [0.58, 1.72], [0.69, 2.02], [0.68, 2.35], [0.6, 2.72], [0.52, 3.05]];
  const curve = new THREE.CatmullRomCurve3(bowl.map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(26).map((v) => [Math.max(0, v.x), v.y]);
  const body = new THREE.Mesh(lathe([[0.62, 0.014], [0.63, 0.026], [0.3, 0.06], [0.08, 0.13], [0.046, 0.3], [0.042, 0.8], [0.05, 1.2], ...curve]), glass);
  body.renderOrder = 3; // 받침 밑면은 만들지 않는다. 식탁과 같은 높이로 겹쳐 깜빡인다
  const level = 2.08;
  const inside = curve.filter(([, y]) => y < level).map(([x, y]) => [Math.max(0, x - 0.025), y + 0.02]);
  inside.push([0.655, level], [0.64, level + 0.006], [0, level]);
  const liquid = new THREE.Mesh(lathe(inside), wine);
  liquid.renderOrder = 2; liquid.castShadow = true;
  g.add(body, liquid);
  return g;
}

function salad(china) {
  const g = new THREE.Group(), r = rng(31);
  const plate = dish([[0, 0.05], [0.5, 0.05], [0.55, 0], [0.62, 0.02], [0.95, 0.24], [1.18, 0.33], [1.2, 0.36], [1.17, 0.365], [0.94, 0.28], [0.6, 0.1], [0, 0.09]], china);
  const greens = ['#4f8a2b', '#6da53a', '#3c7426', '#8abb4c', '#2f6424', '#7a2f45'];
  const leaves = Array.from({ length: 46 }, (_, i) => {
    const q = Math.sqrt(r()) * 0.72, a = i * 2.4, h = 0.2 + (0.72 - q) * 0.5 + r() * 0.1;
    return { p: [Math.cos(a) * q, h, Math.sin(a) * q], r: [-Math.PI / 2 + (r() - 0.5) * 1.3, (r() - 0.5) * 1.1, a + r() * 2], s: 0.55 + r() * 0.3, c: greens[Math.floor(r() * (r() < 0.8 ? 5 : 6))] };
  });
  g.add(plate, scatter(leafGeometry(), herb(), leaves));
  const on = (q, a, h) => [Math.cos(a) * q, h + (0.72 - q) * 0.42, Math.sin(a) * q];
  const glossy = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  g.add(scatter(new THREE.SphereGeometry(1, 24, 18), glossy, [
    ...[0.4, 1.7, 2.9, 4.1, 5.3].map((a, i) => ({ p: on(0.3 + (i % 2) * 0.27, a, 0.38), s: 0.135, c: i === 2 ? '#e8861e' : '#c81e14' })),
    ...[1.1, 3.5, 5.9].map((a) => ({ p: on(0.46, a, 0.37), s: [0.085, 0.075, 0.085], c: '#241a2c' })),
  ]));
  // 페타 치즈
  g.add(scatter(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#fbf5e6', roughness: 0.85 }),
    Array.from({ length: 9 }, (_, i) => ({ p: on(0.12 + r() * 0.5, i * 0.7 + 0.2, 0.4), r: [r() * 3, r() * 3, r() * 3], s: 0.1 + r() * 0.05 }))));
  return g;
}

function grapes(china) {
  const g = new THREE.Group(), r = rng(12), list = [];
  const plate = dish([[0, 0.05], [0.6, 0.05], [0.64, 0], [0.7, 0.03], [1.05, 0.16], [1.07, 0.185], [1.03, 0.19], [0.7, 0.08], [0, 0.08]], china, 72);
  for (const [n, y, rad] of [[17, 0.24, 0.62], [11, 0.27, 0.36], [12, 0.48, 0.47], [6, 0.5, 0.2], [7, 0.7, 0.28], [2, 0.88, 0.1]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + y * 5, s = 0.155 + r() * 0.02;
      list.push({ p: [Math.cos(a) * rad * 1.18, y + (r() - 0.5) * 0.05, Math.sin(a) * rad * 0.85], s: [s, s * 1.1, s], c: ['#4a1b38', '#5b2444', '#3a1630', '#6b2d49'][Math.floor(r() * 4)] });
    }
  }
  const skin = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  const stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.8, 0], [0.08, 1.05, 0.02], [0.26, 1.2, 0.05], [0.4, 1.19, 0.02]].map((a) => new THREE.Vector3(...a))), 14, 0.028, 7), new THREE.MeshStandardMaterial({ color: '#6b5a2c', roughness: 0.9 }));
  stem.castShadow = true;
  g.add(plate, scatter(new THREE.SphereGeometry(1, 20, 16), skin, list), stem);
  return g;
}

/** 접어 둔 린넨 냅킨과 포크 */
const steel = () => new THREE.MeshStandardMaterial({ color: '#d9d6d0', metalness: 1, roughness: 0.24, envMapIntensity: 1.5 });
function forkMesh() {
  // 포크: 외곽선을 돌출시킨 뒤 옆에서 본 곡선으로 휜다 (+y 가 갈퀴 끝)
  const s = new THREE.Shape(), W = 0.2, tine = W * 2 / 7;
  s.moveTo(-0.075, 0); s.quadraticCurveTo(0, -0.05, 0.075, 0);
  s.lineTo(0.04, 1.35); s.quadraticCurveTo(0.05, 1.52, 0.16, 1.62); s.quadraticCurveTo(W, 1.68, W, 1.8);
  for (let i = 0; i < 4; i++) {
    const r = W - i * tine * 2, l = r - tine;
    s.lineTo(r - 0.006, 2.3); s.quadraticCurveTo((r + l) / 2, 2.38, l + 0.006, 2.3); s.lineTo(l, 1.84);
    if (i < 3) s.quadraticCurveTo(l - tine / 2, 1.79, l - tine, 1.84);
  }
  s.quadraticCurveTo(-W, 1.68, -0.16, 1.62); s.quadraticCurveTo(-0.05, 1.52, -0.04, 1.35); s.lineTo(-0.075, 0);
  const f = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 6 });
  const q = f.attributes.position;
  for (let i = 0; i < q.count; i++) { const y = q.getY(i); q.setZ(i, q.getZ(i) + 0.09 * smooth(0.7, 1.5, y) - 0.1 * smooth(1.55, 1.95, y) + 0.12 * smooth(1.95, 2.4, y)); }
  f.computeVertexNormals();
  const fork = new THREE.Mesh(f, steel());
  fork.rotation.x = -Math.PI / 2; fork.castShadow = fork.receiveShadow = true;
  return fork;
}
/** 식탁에 바로 놓는 포크와 나이프. 손잡이가 보는 사람 쪽이고, 가운데가 원점 */
function fork() { const g = new THREE.Group(), m = forkMesh(); m.position.set(0, 0.03, 1.18); g.add(m); return g; }
function knife() {
  const s = new THREE.Shape();
  s.moveTo(-0.07, 0.02); s.quadraticCurveTo(0, -0.05, 0.07, 0.02); s.lineTo(0.05, 1.08); s.quadraticCurveTo(0.05, 1.14, 0.085, 1.18);
  s.lineTo(0.085, 2.2); s.quadraticCurveTo(0.07, 2.42, -0.03, 2.5); s.quadraticCurveTo(-0.125, 2.2, -0.12, 1.32); s.quadraticCurveTo(-0.11, 1.18, -0.05, 1.12); s.lineTo(-0.07, 0.02);
  const f = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 2, curveSegments: 8 });
  const g = new THREE.Group(), m = new THREE.Mesh(f, steel());
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.03, 1.22); m.castShadow = m.receiveShadow = true; g.add(m);
  return g;
}
function cutlery() {
  const g = new THREE.Group();
  const cloth = new THREE.BoxGeometry(1.0, 0.05, 2.75, 20, 1, 50), p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, 0.03 + 0.012 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 1.3) + 0.01 * Math.sin(p.getZ(i) * 5));
  cloth.computeVertexNormals();
  const napkin = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ color: '#a9aeac', roughness: 0.95 }));
  napkin.position.y = 0.012;
  const hem = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 2.72), new THREE.MeshStandardMaterial({ color: '#5f6664', roughness: 0.9 }));
  hem.position.set(0.41, 0.062, 0);
  const fork = forkMesh();
  fork.position.set(-0.04, 0.07, 1.16);
  for (const m of [napkin, fork]) m.castShadow = m.receiveShadow = true;
  hem.receiveShadow = true;
  g.add(napkin, hem, fork);
  return g;
}

/** 나무 도마 위의 페퍼로니 피자 */
function pizza() {
  const g = new THREE.Group(), r = rng(3);
  const board = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.52, 0.1, 72), new THREE.MeshStandardMaterial({ color: '#6e4a2c', roughness: 0.7 }));
  board.position.y = 0.05; board.userData.still = true;
  const top = new THREE.CircleGeometry(1.24, 64); top.rotateX(-Math.PI / 2);
  const face = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ map: pizzaTexture(), roughness: 0.42 }));
  face.position.y = 0.175;
  // 울퉁불퉁하게 부푼 도우
  const c = new THREE.TorusGeometry(1.25, 0.115, 12, 110), p = c.attributes.position, col = [], a = new THREE.Color('#e0ab66'), b = new THREE.Color('#9a5a26'), m = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = Math.atan2(y, x), n = 1 + 0.14 * Math.sin(t * 9) * Math.sin(t * 4 + 1) + 0.07 * Math.sin(t * 23);
    const cx = Math.cos(t) * 1.25, cy = Math.sin(t) * 1.25;
    p.setXYZ(i, cx + (x - cx) * n, cy + (y - cy) * n, z * n);
    m.copy(a).lerp(b, clamp(z * 5 * n + 0.25 * Math.sin(t * 13) + 0.1 * Math.sin(t * 31))); col.push(m.r, m.g, m.b);
  }
  c.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); c.rotateX(-Math.PI / 2); c.computeVertexNormals();
  const crust = new THREE.Mesh(c, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })); crust.position.y = 0.19;
  for (const o of [board, face, crust]) { o.castShadow = o !== face; o.receiveShadow = true; g.add(o); }
  g.add(scatter(leafGeometry(), herb(), Array.from({ length: 6 }, (_, i) => ({
    p: [Math.cos(i * 1.05 + 0.3) * (0.3 + (i % 3) * 0.28), 0.215, Math.sin(i * 1.05 + 0.3) * (0.3 + (i % 3) * 0.28)], r: [-Math.PI / 2 + 0.12, 0.1, r() * 6], s: 0.34, c: '#3f7d2c',
  }))));
  return g;
}

/** 스파게티: 토마토 미트볼 또는 크림 버섯 베이컨 */
function pasta(china, cream = false) {
  const g = new THREE.Group(), r = rng(cream ? 58 : 44);
  const plate = dish([[0, 0.05], [0.5, 0.05], [0.55, 0], [0.6, 0.02], [0.76, 0.2], [1.15, 0.3], [1.18, 0.33], [1.14, 0.34], [0.78, 0.25], [0.55, 0.1], [0, 0.09]], china); g.add(plate);
  const mat = new THREE.MeshStandardMaterial({ color: cream ? '#f0dcae' : '#e9b45c', roughness: 0.38 });
  // 돌돌 말린 면 한 가닥을 만들어 여러 각도로 겹친다
  for (let k = 0; k < 3; k++) {
    const pts = [], R0 = 0.5 + k * 0.08;
    for (let i = 0; i <= 60; i++) { const t = (i / 60) * Math.PI * 2 * 3.4, q = R0 * (0.62 + 0.38 * Math.sin(t * 0.37 + k * 2)); pts.push(new THREE.Vector3(Math.cos(t) * q, 0.05 * Math.sin(t * 2.3 + k), Math.sin(t) * q)); }
    const strand = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 170, 0.028, 5);
    g.add(scatter(strand, mat, Array.from({ length: 7 }, (_, i) => ({ p: [(r() - 0.5) * 0.12, 0.27 + i * 0.036 + k * 0.012, (r() - 0.5) * 0.12], r: [(r() - 0.5) * 0.12, r() * 6.3, (r() - 0.5) * 0.12], s: 1.0 - i * 0.08, c: i % 3 ? '#ffffff' : '#ffd9b0' }))));
  }
  const lump = new THREE.IcosahedronGeometry(1, 5), p = lump.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), n = 1 + 0.07 * Math.sin(v.x * 9 + v.y * 5) * Math.sin(v.z * 8 + v.y * 3); p.setXYZ(i, v.x * n, v.y * n, v.z * n); }
  lump.computeVertexNormals();
  const sauce = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 });
  g.add(scatter(lump, sauce, cream ? [
    { p: [0, 0.5, 0], s: [0.42, 0.09, 0.38], c: '#fbf0d6' }, { p: [0.3, 0.42, 0.14], s: [0.24, 0.07, 0.2], c: '#f7e9c9' }, { p: [-0.28, 0.42, -0.12], s: [0.24, 0.07, 0.24], c: '#fdf4de' },
    // 베이컨과 버섯
    ...Array.from({ length: 11 }, (_, i) => { const a = i * 2.4, q = 0.08 + i * 0.034; return { p: [Math.cos(a) * q, 0.62 - q * 0.35, Math.sin(a) * q], r: [r() * 0.8, r() * 6, r() * 0.8], s: i % 2 ? [0.1, 0.026, 0.05] : [0.1, 0.035, 0.085], c: i % 2 ? '#a8432f' : '#c9a57c' }; }),
  ] : [
    { p: [0, 0.5, 0], s: [0.4, 0.1, 0.36], c: '#b3260f' }, { p: [0.27, 0.45, 0.16], s: [0.2, 0.07, 0.16], c: '#c02f14' }, { p: [-0.25, 0.45, -0.14], s: [0.2, 0.07, 0.2], c: '#a82410' },
    { p: [0.12, 0.62, 0.1], s: 0.15, c: '#6b2c16' }, { p: [-0.19, 0.6, 0.06], s: 0.145, c: '#743018' }, { p: [0.02, 0.61, -0.2], s: 0.15, c: '#652914' },
  ]), scatter(leafGeometry(), herb(), [
    { p: [0.02, 0.76, -0.02], r: [-1.2, 0.2, 0.6], s: 0.32, c: '#3f7d2c' }, { p: [-0.07, 0.75, 0.04], r: [-1.3, -0.3, 2.6], s: 0.28, c: '#4c8f35' },
  ]), scatter(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#fbf0d2', roughness: 0.85 }), Array.from({ length: 26 }, () => {
    const a = r() * 6.3, q = r() * 0.42; return { p: [Math.cos(a) * q, 0.62 - q * 0.3 + r() * 0.03, Math.sin(a) * q], r: [r() * 3, r() * 3, r() * 3], s: [0.05, 0.012, 0.025] };
  })));
  return g;
}

/** 마카롱과 딸기를 올린 2단 트레이 */
function dessertStand(china) {
  const g = new THREE.Group(), r = rng(5), { berry, berryMat: ripe } = parts(), berryMat = ripe.clone(); // 케이크의 딸기와 달리 들어 올려지지 않는다
  const metal = new THREE.MeshStandardMaterial({ color: '#c9b48a', metalness: 1, roughness: 0.28, envMapIntensity: 1.3 });
  const tier = (R, y) => { const m = new THREE.Mesh(lathe([[0, 0], [R * 0.94, 0], [R, 0.05], [R * 0.98, 0.075], [R * 0.92, 0.035], [0, 0.035]], 72), china); m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); };
  tier(1.12, 0.3); tier(0.76, 1.42);
  const pole = new THREE.Mesh(lathe([[0, 0], [0.42, 0], [0.42, 0.03], [0.06, 0.08], [0.032, 0.3], [0.032, 2.25], [0.075, 2.3], [0.075, 2.37], [0, 2.42]], 28), metal);
  pole.castShadow = pole.userData.still = true; g.add(pole);
  g.userData.stiff = true; // 위층까지 한 묶음이라 눌리면 접시에 파묻힌다
  const shell = lathe([[0, 0], [0.17, 0], [0.2, 0.03], [0.205, 0.065], [0.19, 0.08], [0.17, 0.085], [0.17, 0.13], [0.19, 0.135], [0.205, 0.15], [0.2, 0.185], [0.165, 0.215], [0.08, 0.235], [0, 0.24]], 28);
  const cols = ['#f2a7b5', '#b9d6a3', '#f5dc9a', '#c9b3e0', '#f0b48c', '#9fcfd6'], list = [];
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; list.push({ p: [Math.cos(a) * 0.82, 0.34, Math.sin(a) * 0.82], r: [0, r() * 6, 0], s: 1.1, c: cols[i % 6] }); }
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * 6.283; list.push({ p: [Math.cos(a) * 0.64, 0.6, Math.sin(a) * 0.64], r: [0.05, r() * 6, 0.05], s: 1.1, c: cols[(i + 3) % 6] }); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.4; list.push({ p: [Math.cos(a) * 0.48, 1.46, Math.sin(a) * 0.48], r: [0, r() * 6, 0], s: 1.05, c: cols[(i + 1) % 6] }); }
  g.add(scatter(shell, new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.62 }), list));
  g.add(scatter(berry, berryMat, Array.from({ length: 4 }, (_, i) => { const a = (i / 4) * 6.283 + 1.2; return { p: [Math.cos(a) * 0.46, 1.45, Math.sin(a) * 0.46], r: [0, r() * 6, 0], s: 0.19 }; })));
  return g;
}

/** 썰어 놓은 스테이크와 가니시 */
function steak(china) {
  const g = new THREE.Group(), r = rng(71);
  const plate = dish([[0, 0.05], [0.6, 0.05], [0.65, 0], [0.72, 0.03], [1.2, 0.17], [1.22, 0.195], [1.18, 0.2], [0.74, 0.09], [0, 0.08]], china); g.add(plate);
  const s = new THREE.Shape(), w = 0.4, h = 0.13;
  s.moveTo(-w + 0.1, -h); s.lineTo(w - 0.1, -h); s.quadraticCurveTo(w + 0.02, -h, w, 0); s.quadraticCurveTo(w, h, w - 0.12, h); s.lineTo(-w + 0.12, h); s.quadraticCurveTo(-w, h, -w, 0); s.quadraticCurveTo(-w - 0.02, -h, -w + 0.1, -h);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.125, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 8 });
  geo.translate(0, 0, -0.06);
  const uv = geo.attributes.uv, p = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / (2 * w) + 0.5, p.getY(i) / (2 * h) + 0.5);
  const mats = [new THREE.MeshStandardMaterial({ map: steakTexture(), roughness: 0.36 }), new THREE.MeshStandardMaterial({ color: '#4b2617', roughness: 0.55 })];
  g.add(scatter(geo, mats, Array.from({ length: 9 }, (_, i) => {
    const t = i / 8, k = 0.62 + 0.42 * Math.sin(Math.PI * (0.12 + t * 0.78));
    return { p: [-0.18 + 0.16 * Math.sin(t * 3), 0.25, -0.66 + i * 0.165], r: [-0.95, 0, 0.05 * Math.sin(t * 9)], s: [k, 1, 1] };
  })));
  // 아스파라거스, 감자, 방울토마토
  const spear = lathe([[0, 0], [0.036, 0], [0.034, 0.85], [0.05, 0.93], [0.045, 1.05], [0.018, 1.16], [0, 1.18]], 10);
  g.add(scatter(spear, new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.5 }), Array.from({ length: 6 }, (_, i) => ({ p: [0.5 + (i % 3) * 0.085, 0.13 + (i > 2 ? 0.07 : 0), 0.6 + r() * 0.06], r: [-Math.PI / 2, 0, (r() - 0.5) * 0.16], s: 0.98, c: i % 2 ? '#5f8f35' : '#4f7f2e' }))));
  g.add(scatter(new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.65 }), Array.from({ length: 7 }, (_, i) => ({ p: [-0.62 + (r() - 0.5) * 0.24, 0.16 + (i > 4 ? 0.12 : 0), -0.3 + i * 0.13 - (i > 4 ? 0.5 : 0)], r: [r() * 0.5, r() * 3, r() * 0.5], s: [0.2, 0.13, 0.13], c: ['#e2ab4c', '#d1933a', '#ecc06a'][i % 3] }))));
  g.add(scatter(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#c3200f', roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.15 }), [[-0.55, 0.55], [-0.36, 0.7], [0.2, -0.86]].map(([x, z]) => ({ p: [x, 0.21, z], s: 0.115 }))));
  return g;
}

/** 크루아상과 둥근 빵 */
function breads() {
  const g = new THREE.Group(), r = rng(23);
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 1.6), new THREE.MeshStandardMaterial({ color: '#7a5433', roughness: 0.7 }));
  const linen = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.02, 1.35), new THREE.MeshStandardMaterial({ color: '#e8e0d0', roughness: 0.95 }));
  board.position.y = 0.05; linen.position.y = 0.11; linen.rotation.y = 0.07;
  for (const m of [board, linen]) { m.castShadow = m.receiveShadow = m.userData.still = true; g.add(m); }
  const lit = new THREE.Color('#e6a552'), dark = new THREE.Color('#93511f'), c = new THREE.Color();
  const shape = (U, V, fn) => {
    const pos = [], col = [];
    for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) { const [x, y, z, k] = fn(i / U, (j / V) * Math.PI * 2); pos.push(x, y, z); c.copy(lit).lerp(dark, clamp(k)); col.push(c.r, c.g, c.b); }
    return grid(U, V, pos, { col });
  };
  const croissant = shape(84, 22, (u, a) => {
    const seg = u * 7, f = seg - Math.floor(seg), t = (u - 0.5) * 2.5, R = 0.5;
    const q = 0.235 * Math.pow(Math.sin(Math.PI * (0.03 + u * 0.94)), 0.75) * (0.86 + 0.2 * Math.sqrt(Math.min(1, f * 1.25)) * (f > 0.92 ? (1 - f) / 0.08 : 1));
    const out = Math.cos(a) * q;
    return [Math.sin(t) * (R + out), Math.max(-0.16, Math.sin(a) * q * 0.92), Math.cos(t) * (R + out) - R, 0.75 - f * 0.7 + (Math.sin(a) > 0.4 ? 0.2 : -0.1)];
  });
  const roll = shape(30, 40, (u, a) => {
    const e = u * Math.PI, y = Math.cos(e), q = Math.sin(e), cut = Math.exp(-Math.pow(Math.cos(a) * q / 0.09, 2)) * (y > 0.25 ? 1 : 0);
    return [Math.cos(a) * q * 0.36, Math.max(-0.12, y * 0.27 - cut * 0.035), Math.sin(a) * q * 0.36, y > 0 ? 0.35 + y * 0.45 - cut * 0.75 : 0.15];
  });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
  g.add(scatter(croissant, mat, [{ p: [-0.52, 0.28, 0.36], r: [0, 0.3, 0], s: 1 }, { p: [0.42, 0.28, 0.52], r: [0, -0.5, 0], s: 0.96 }, { p: [-0.05, 0.56, 0.32], r: [0.12, 2.4, 0.1], s: 0.94 }]));
  g.add(scatter(roll, mat, [{ p: [-0.55, 0.24, -0.36], s: 1 }, { p: [0.18, 0.24, -0.4], r: [0, 1, 0], s: 1.02 }, { p: [0.75, 0.24, -0.1], r: [0, 2.1, 0], s: 0.95 }]));
  return g;
}

/** 초코칩 쿠키 */
function cookies(china) {
  const g = new THREE.Group(), r = rng(67);
  const plate = dish([[0, 0.05], [0.6, 0.05], [0.64, 0], [0.7, 0.03], [0.98, 0.13], [1, 0.155], [0.96, 0.16], [0.7, 0.08], [0, 0.08]], china, 72); g.add(plate);
  const geo = lathe([[0, 0], [0.27, 0], [0.315, 0.03], [0.31, 0.065], [0.25, 0.092], [0.12, 0.1], [0, 0.098]], 36), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), n = 1 + 0.035 * Math.sin(a * 5) + 0.02 * Math.sin(a * 11 + 1); p.setXYZ(i, x * n, p.getY(i) * (1 + 0.16 * Math.sin(x * 23) * Math.sin(z * 21)), z * n); }
  geo.computeVertexNormals();
  const list = [], chips = [], o = new THREE.Object3D(), v = new THREE.Vector3();
  for (const [n, q, y] of [[6, 0.52, 0.1], [4, 0.36, 0.2], [3, 0.22, 0.3], [1, 0, 0.4]]) for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + y * 9, t = { p: [Math.cos(a) * q, y, Math.sin(a) * q], r: [(r() - 0.5) * 0.14, r() * 6, (r() - 0.5) * 0.14], s: 1, c: ['#d59a55', '#c98a45', '#dda662'][Math.floor(r() * 3)] };
    list.push(t); o.position.set(...t.p); o.rotation.set(...t.r); o.updateMatrix();
    for (let k = 0; k < 9; k++) { const b = r() * 6.3, m = Math.sqrt(r()) * 0.25; v.set(Math.cos(b) * m, 0.093, Math.sin(b) * m).applyMatrix4(o.matrix); chips.push({ p: v.toArray(), r: [r() * 3, r() * 3, 0], s: 0.026 + r() * 0.016 }); }
  }
  g.add(scatter(geo, new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.85 }), list), scatter(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#2e170c', roughness: 0.4 }), chips));
  return g;
}

/** 만져도 움직이지 않는 식기 */
const still = (o) => { o.userData.still = true; return o; };

export const FOOD = { half: 7.9, near: 2.1 }; // 양 끝 음식의 바깥쪽까지의 폭 (빈 테이블 여백 포함), 앞으로 나온 거리. more() 의 양 끝 접시를 옮기면 함께 고친다

export class Props {
  constructor(scene, soot) {
    this.casters = []; this.dishes = []; this.hops = new Map(); this.terrain = new Terrain();
    const china = new THREE.MeshPhysicalMaterial({ color: '#efe9df', roughness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.12 });
    this.glass = { uRoom: { value: 1 }, uFire: { value: 0 }, uFlame: { value: new THREE.Vector3() }, tSoot: soot.u.tSoot };
    const glass = glassMaterial(this.glass);
    const wine = new THREE.MeshStandardMaterial({ color: '#42040f', roughness: 0.1, envMapIntensity: 0.45 });
    this.china = china;
    const put = this.put = (o, x, z, ry = 0, s = 1) => { this.plate(o); o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); scene.add(o); this.terrain.add(o); if (!o.userData.bare) soot.coat(o); o.traverse((m) => { if (m.castShadow) { this.casters.push(m); m.castShadow = false; } }); return o; };
    put(still(wineGlass(glass, wine)), -1.75, -4.9, 0, 0.84);
    put(pizza(), -2.85, -2.15, 0.5, 0.96);
    put(dessertStand(china), 2.15, -4.5, 0.3);
    // 내 앞자리: 오른쪽이 스테이크, 그 왼쪽에 포크와 오른쪽에 나이프, 곁들임 스파게티는 왼쪽
    put(pasta(china), -1.8, 4.7, 0.4, 0.8);
    put(steak(china), 0.56, 4.7, 0.15, 0.78);
    put(still(fork()), -0.62, 4.7, 0, 0.6);
    put(still(knife()), 1.74, 4.7, 0, 0.6);
    put(lobster(china), 3.27, -2.35, -0.95);
    put(salad(china), -3.15, 2.95, 0.3);
    // 건너편 두 자리: 맞은편 사람 쪽에서 본 방향이라 포크가 화면 오른쪽, 나이프가 왼쪽이다
    for (const x of [-3.95, 5]) {
      put(steak(china), x, -4.8, Math.PI + 0.1, 0.78);
      put(still(cutlery()), x + 1.2, -4.8, Math.PI - 0.03, 0.74);
      put(still(knife()), x - 1.12, -4.8, Math.PI, 0.66);
    }

    // 테이블 너머 의자: 초점이 나간 배경
    const tex = chairTexture();
    this.chairMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    for (const [x, ry] of [[1.95, -0.1], [-3.9, 0.12], [8.6, -0.16], [-10.4, 0.16]]) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 5.6), this.chairMat);
      c.position.set(x, -1.75, -8.2); c.rotation.y = ry; c.renderOrder = -0.5;
      scene.add(c);
    }
  }

  /** 바깥쪽 음식. 가로 화면에서는 첫 장면에도 보이지만, 로딩을 늦추지 않도록 첫 안내창이 떠 있는 동안 하나씩 차린다. */
  *more() {
    const { put, china } = this;
    yield put(tomYum(china), -4.0, 0.5, 0.4);
    yield put(grapes(china), 3.95, 0.35, 0.4, 0.95);
    yield put(breads(), 4.4, 2.8, -0.4);
    yield put(padThai(china), -5.8, 2.7, 0.2);
    yield put(mangoRice(china), 6.2, 1.0, -0.4);
    yield put(pasta(china, true), -6.4, -0.1, 0.8, 0.98);
    yield put(cookies(china), 6.1, -1.5);
  }

  /** 소품 그림자는 방 조명에만 필요하다. 촛불 그림자(6면)를 그릴 때는 빼서 비용을 줄인다. */
  cast(on) { for (const m of this.casters) m.castShadow = on; }

  /** 접시와 도마는 두고 담긴 음식만 한 묶음으로 만든다. 음식이 없는 식기는 빈 채로 둔다 */
  plate(o) {
    const parts = o.children.filter((m) => m.material !== this.china && !m.userData.still);
    if (o.userData.still || !parts.length) return;
    const food = new THREE.Group(), base = new THREE.Box3();
    for (const m of parts) base.expandByObject(m);
    food.position.y = base.min.y; // 바닥을 기준으로 눌리게
    for (const m of parts) { m.position.y -= base.min.y; food.add(m); }
    o.add(food); o.userData.food = food; o.userData.base = base.min.y; this.dishes.push(o);
  }

  /** 만진 음식을 접시 위에서 살짝 들썩이게 한다 */
  poke(o) { this.hops.set(o, { t: 0, turn: (Math.random() < 0.5 ? -1 : 1) * 0.025 }); }

  /** 들썩이는 동작을 진행한다. 움직이는 것이 있으면 true */
  bounce(dt) {
    for (const [o, h] of this.hops) {
      const { food, base, stiff } = o.userData, { t, turn } = h, UP = 0.18, END = 0.6;
      h.t += dt;
      if (h.t >= END) { food.position.y = base; food.scale.setScalar(1); food.rotation.y = 0; this.hops.delete(o); this.moved = true; continue; }
      const u = Math.min(1, t / UP), v = Math.max(0, t - UP);
      // 살짝 떠올랐다가, 내려앉으며 조금 눌리고 잦아든다
      const squash = stiff ? 1 : 1 - 0.05 * Math.exp(-10 * v) * Math.sin(26 * v), wide = 1 + (1 - squash) * 0.4;
      food.position.y = base + 0.055 * 4 * u * (1 - u); food.scale.set(wide, squash, wide);
      food.rotation.y = turn * Math.sin(u * Math.PI);
    }
    const on = this.hops.size > 0 || this.moved; this.moved = false;
    return on;
  }

  /** room: 방 밝기 0..1, fire: 촛불 총량 */
  update(room, fire, flame, camera) {
    this.glass.uRoom.value = room; this.glass.uFire.value = Math.min(1, fire * 0.4);
    this.glass.uFlame.value.copy(flame).applyMatrix4(camera.matrixWorldInverse);
    const f = Math.min(0.3, fire * 0.055) * (1 - room * 0.7);
    this.chairMat.color.setRGB(0.8 * room + 0.02 + f, 0.8 * room + 0.018 + f * 0.62, 0.8 * room + 0.02 + f * 0.36);
  }
}
