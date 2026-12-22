import * as THREE from 'three';
import { candleTexture, foilRoom } from './textures.js';
import { Flame } from './flame.js';
import { CANDLE_COLORS } from './catalog.js';
import { lathe } from './shapes.js';
import { clamp, damp, noise2, rand, smooth } from './util.js';

const RADIUS = 0.043;
export const BURY = 0.17; // 케이크 속에 묻힌 길이
const LONG = 1.75, SHORT = 1.08;
// [바탕색, 줄무늬색]
const PALETTES = CANDLE_COLORS.map((c) => [c, '#fbf6ee']);
const textures = [];
const geos = {};

function waxGeometry(L) {
  if (geos[L]) return geos[L];
  const p = [[0, 0], [RADIUS * 0.9, 0], [RADIUS, 0.02]];
  for (let i = 1; i <= 16; i++) p.push([RADIUS, 0.02 + ((L - 0.04) * i) / 16]);
  p.push([RADIUS * 0.93, L - 0.006], [RADIUS * 0.8, L], [RADIUS * 0.55, L - 0.01], [0, L - 0.018]); // 녹아서 살짝 팬 윗면
  const g = lathe(p, 24);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / 1.75);
  return (geos[L] = g);
}
const wickGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0.001, 0.035, 0], [0.007, 0.065, 0.002], [0.016, 0.085, 0.004]].map((a) => new THREE.Vector3(...a))), 8, 0.0065, 6);
const emberGeo = new THREE.SphereGeometry(0.0095, 8, 6);
const dripGeo = new THREE.SphereGeometry(1, 12, 10);

const FOIL = 0.145; // 밑동을 감싼 은박지의 높이. 꽂혀 있을 때는 케이크 속에 다 묻혀 뽑을 때만 보인다
let foil;
/** 구겨진 은박지. 꺾인 면마다 밝고 어두운 곳을 따로 비춰 번쩍인다 */
function foilMesh() {
  if (!foil) {
    const g = new THREE.CylinderGeometry(1, 1, FOIL, 18, 7, true).translate(0, FOIL / 2, 0), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k), y = p.getY(k), v = y / FOIL;
      const crease = noise2(x * 3.1 + 40, z * 3.1 + y * 40 + 40) - 0.5, fine = noise2(x * 7 + 90, z * 7 + y * 90 + 90) - 0.5;
      const rad = RADIUS * (1.2 + 0.26 * crease + 0.2 * fine);
      // 맨 아랫줄은 오므려 초 바닥을 감싼다
      const end = v < 0.01, near = v < 0.2, w = end ? rad * 0.08 : rad;
      p.setXYZ(k, x * w, end ? -0.02 : near ? -0.008 : y + v * v * (noise2(x * 4 + 20, z * 4 + 20) - 0.5) * 0.024, z * w);
    }
    const m = new THREE.MeshStandardMaterial({ color: '#f3f5f8', metalness: 1, roughness: 0.13, flatShading: true, envMap: foilRoom(), side: THREE.DoubleSide });
    foil = { g, m };
  }
  const mesh = new THREE.Mesh(foil.g, foil.m);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** 불꽃 가까운 쪽의 왁스가 빛을 머금도록 한다 */
function waxMaterial(tex, glow, len) {
  const m = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = glow; s.uniforms.uLen = len;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLY = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLY; uniform float uGlow, uLen;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (diffuseColor.rgb * vec3(1.0,.55,.24) + vec3(.10,.035,.0)) * uGlow * (exp(-(uLen - vLY) * 7.0) * 1.5 + exp(-(uLen - vLY) * 2.2) * .22);');
  };
  return m;
}

export class Candle {
  constructor(scene, long, x, z, topY, i) {
    this.long = long; this.len = long ? LONG : SHORT;
    this.home = new THREE.Vector3(x, topY - BURY, z);
    const pal = i % PALETTES.length;
    textures[pal] ||= candleTexture(...PALETTES[pal]);
    this.glow = { value: 0 };
    this.group = new THREE.Group();
    this.homeQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-0.035, 0.035), rand(0, 6), rand(-0.035, 0.035), 'XYZ'));
    this.group.position.copy(this.home); this.group.quaternion.copy(this.homeQuat);
    this.wax = new THREE.Mesh(waxGeometry(this.len), waxMaterial(textures[pal], this.glow, { value: this.len }));
    this.wax.castShadow = this.wax.receiveShadow = true;
    this.head = new THREE.Group();
    this.wickMat = new THREE.MeshStandardMaterial({ color: '#d9cdb8', roughness: 1 });
    this.emberMat = new THREE.MeshBasicMaterial({ color: '#000' });
    const ember = new THREE.Mesh(emberGeo, this.emberMat); ember.position.set(0.015, 0.084, 0.004);
    this.head.add(new THREE.Mesh(wickGeo, this.wickMat), ember);
    this.group.add(this.wax, this.head, foilMesh());
    this.drips = [0, 1].map(() => {
      const m = new THREE.Mesh(dripGeo, new THREE.MeshPhysicalMaterial({ color: PALETTES[pal][0], roughness: 0.3, clearcoat: 0.5, emissive: '#ff8a3a', emissiveIntensity: 0 }));
      const a = rand(0, 6.28); m.position.set(Math.cos(a) * RADIUS, 0, Math.sin(a) * RADIUS); m.visible = false; m.receiveShadow = true;
      this.group.add(m);
      return { m, at: rand(10, 45), y: 0, end: rand(0.15, 0.5) };
    });
    this.flame = new Flame(scene, long ? 1 : 0.92);
    this.burned = 0; this.hot = 0; this.heat = 0; this.smokeAcc = 0;
    this.tip = new THREE.Vector3(); this.base = new THREE.Vector3();
    scene.add(this.group);
    this.refresh();
  }

  get h() { return this.len * this.wax.scale.y; }
  /** 밑동에서 불 붙는 끝까지 */
  get reach() { return this.h + 0.052; }

  refresh() {
    this.head.position.y = this.h - 0.02;
    this.group.updateMatrixWorld();
    this.tip.set(0.013, this.h + 0.052, 0.003).applyMatrix4(this.group.matrixWorld);
    this.base.set(0, BURY, 0).applyMatrix4(this.group.matrixWorld);
  }

  update(dt, t, wind, dark, fx) {
    this.refresh();
    const f = this.flame;
    if (f.update(dt, t, this.tip, wind, dark)) { this.hot = 1; fx.sound('puff'); }
    if (f.lit) {
      this.hot = 1; this.burned += dt;
      this.wax.scale.y = 1 - Math.min(0.62, this.burned / (this.long ? 780 : 620));
      this.wickMat.color.lerp(new THREE.Color('#17100c'), Math.min(1, dt * 2));
      for (const d of this.drips) if (this.burned > d.at && d.y < d.end) {
        d.y += dt * 0.09 * (1 - d.y / d.end + 0.05);
        d.m.visible = true;
        d.m.scale.set(0.014, 0.02 + d.y * 0.1, 0.014);
      }
    } else if (this.hot > 0) {
      // 꺼진 심지: 불씨가 식으며 연기가 난다
      this.hot = Math.max(0, this.hot - dt / 4.5);
      this.smokeAcc += dt * 42 * smooth(0, 0.5, this.hot);
      while (this.smokeAcc > 1) { this.smokeAcc--; fx.particles.smoke(this.tip, 0.35 + 0.65 * this.hot, wind); }
    }
    const e = f.lit ? 1.3 : this.hot * this.hot;
    this.emberMat.color.setRGB(e * 1.0, e * 0.22, e * 0.03);
    foil.m.envMapIntensity = 2.3 - 1.2 * dark; // 방이 어두우면 비치는 빛도 준다
    this.glow.value = damp(this.glow.value, f.power * (0.35 + 0.65 * dark), 12, dt);
    for (const d of this.drips) { d.m.position.y = this.h - 0.03 - d.y; d.m.material.emissiveIntensity = this.glow.value * 0.3 * Math.exp(-d.y * 5); }
    // 불에 닿지 않으면 달아오른 정도가 식는다
    this.heat = Math.max(0, this.heat - dt * 0.8);
  }

  /** 다른 불꽃에 닿아 있는 동안 호출 */
  warm(dt) {
    this.heat += dt * (0.8 + 1 / (this.hot > 0.15 ? 0.22 : 0.6));
    if (this.heat >= 1) { this.heat = 0; this.flame.ignite(); return true; }
    return false;
  }

  dispose() {
    this.group.removeFromParent(); this.flame.dispose();
    this.wax.material.dispose(); this.wickMat.dispose(); this.emberMat.dispose();
    this.drips.forEach((d) => d.m.material.dispose());
  }
}

/** 긴 초는 가운데, 짧은 초는 바깥쪽. 긴 초가 다섯 개부터는 원이 커져서 짧은 초가 하나여도 더 바깥에 꽂는다 */
export function layout(long, short) {
  const out = [];
  const put = (n, r, off, isLong) => { for (let i = 0; i < n; i++) { const a = off + (i / n) * Math.PI * 2; out.push({ long: isLong, x: Math.cos(a) * r, z: Math.sin(a) * r }); } };
  put(long, long <= 1 ? 0 : clamp(0.24 + long * 0.035, 0.3, 0.54), Math.PI / 6, true);
  put(short, short <= 1 && !long ? 0 : short <= 1 && long < 5 ? 0.55 : long ? 0.88 : clamp(0.24 + short * 0.06, 0.34, 0.8), Math.PI / 2 + (short && short % 2 === 0 ? Math.PI / short : 0), false); // 짝수면 좌우로 벌려 앞뒤로 가리지 않게
  return out;
}
