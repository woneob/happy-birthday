import * as THREE from 'three';
import { matchboxTexture, strikerTexture } from './textures.js';
import { Flame } from './flame.js';
import { clamp, rng } from './util.js';

export const LEN = 1.05;
const CURL = 1.55, BURN_TIME = 14, BURN_LEN = 0.8; // 다 타는 시간(초), 타 들어가는 비율

export const BOX = { w: 1.16, h: 0.28, d: 0.66 };
export const SPOT = { x: 1.5, z: 2.62, turn: 0.2 }; // 성냥갑이 놓인 자리. 첫 화면의 구도도 여기에 맞춘다
export const DRAWER = { min: 0.17, max: 0.68, take: 0.4 }; // 서랍이 열린 길이: 가장 닫힘(처음), 가장 열림, 성냥을 꺼낼 수 있는 정도
const COUNT = 12; // 한 갑에 든 성냥 수

export class Match {
  constructor(scene) {
    // 성냥갑
    this.box = new THREE.Group();
    const label = matchboxTexture(), strike = strikerTexture();
    const paper = new THREE.MeshStandardMaterial({ color: '#7d1a18', roughness: 0.8 });
    const mouth = new THREE.MeshStandardMaterial({ color: '#1c100a', roughness: 1 }); // 서랍이 나온 어두운 입구
    const side = new THREE.MeshStandardMaterial({ map: strike, roughness: 0.95 });
    const top = new THREE.MeshStandardMaterial({ map: label, roughness: 0.65 });
    const card = new THREE.MeshStandardMaterial({ color: '#cdb48c', roughness: 0.9 });
    const { w, h, d } = BOX;
    this.drawer = new THREE.Group(); this.box.add(this.drawer);
    const slab = (x, y, z, px, py, pz, m, to = this.drawer) => { const q = new THREE.Mesh(new THREE.BoxGeometry(x, y, z, ...[x, y, z].map((n) => Math.ceil(n / 0.08))), m); q.position.set(px, py, pz); q.castShadow = q.receiveShadow = true; to.add(q); };
    slab(w, h, d, 0, h / 2, 0, [paper, mouth, top, paper, side, side], this.box);
    const th = h - 0.04, tz = d - 0.05;
    slab(w, 0.02, tz, 0, 0.025, 0, card);
    for (const z of [-1, 1]) slab(w, th, 0.018, 0, 0.015 + th / 2, (z * tz) / 2, card);
    for (const x of [-1, 1]) slab(0.018, th, tz, (x * w) / 2, 0.015 + th / 2, 0, card);
    this.box.position.set(SPOT.x, 0, SPOT.z); this.box.rotation.y = SPOT.turn; this.box.updateMatrixWorld(true);
    scene.add(this.box);

    // 성냥개비: 원점은 손잡이 끝, +y 가 머리
    this.group = new THREE.Group();
    this.char = { value: 9 };
    const wood = new THREE.MeshStandardMaterial({ color: '#d9b27a', roughness: 0.85 });
    wood.onBeforeCompile = (s) => {
      s.uniforms.uChar = this.char;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLY; uniform float uChar;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vLY = position.y;
        float past = max(0., position.y - uChar); // 탄 부분은 가늘어지며 활처럼 휜다
        if (past > 0.) {
          transformed.xz *= 1. - .34 * smoothstep(0., .12, past);
          float th = past * ${CURL}, ox = transformed.x;
          transformed.x = -(1. - cos(th)) / ${CURL} + ox * cos(th);
          transformed.y = uChar + sin(th) / ${CURL} + ox * sin(th);
          transformed.z += .035 * sin(past * 7.);
        }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLY; uniform float uChar;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat ch = smoothstep(uChar - .07, uChar, vLY); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018,.014,.012), ch);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.,.22,.03) * smoothstep(.05,.0,abs(vLY - uChar)) * .7;');
    };
    const stick = new THREE.Mesh(new THREE.BoxGeometry(0.042, LEN, 0.042, 1, 24, 1).translate(0, LEN / 2, 0), wood);
    this.headMat = new THREE.MeshStandardMaterial({ color: '#a3241c', roughness: 0.75 });
    const head = (this.head = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12).scale(1, 1.65, 1), this.headMat));
    stick.castShadow = head.castShadow = true;
    // 서랍 안에 누운 성냥들. 위 칸 5개를 먼저 쓴다
    const r = rng(31), right = new THREE.Vector3(1, 0, 0);
    const slots = [-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24, -0.19, -0.1, 0.01, 0.1, 0.2].map((z, n) => {
      return new THREE.Matrix4().compose(
        new THREE.Vector3(-BOX.w / 2 + 0.11 + LEN + (r() - 0.5) * 0.04, n < 7 ? 0.125 : 0.178, z),
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, (r() - 0.5) * 0.05).normalize()), new THREE.Vector3(1, 1, 1));
    });
    this.slots = slots;
    this.slide = right.clone().negate().applyQuaternion(this.box.quaternion); // 서랍에서 뽑히는 방향
    const rest = (geo, m) => { const q = new THREE.InstancedMesh(geo, m, COUNT); slots.forEach((x, n) => q.setMatrixAt(n, x)); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.drawer.add(q); return q; };
    this.rest = [
      rest(new THREE.BoxGeometry(0.042, LEN, 0.042, 1, 12, 1).translate(0, LEN / 2, 0), new THREE.MeshStandardMaterial({ color: '#d9b27a', roughness: 0.85 })),
      rest(new THREE.SphereGeometry(0.042, 14, 10).scale(1, 1.65, 1).translate(0, LEN, 0), new THREE.MeshStandardMaterial({ color: '#a3241c', roughness: 0.75 })),
    ];
    this.fuel = [...[paper, mouth, side, top].map((material) => ({ material, holes: 1 })), { material: card, holes: 0.9 }, ...this.rest.map((q) => ({ material: q.material, holes: 0.3 }))];
    this.left = COUNT;
    this.group.add(stick, head);
    scene.add(this.group);
    this.flame = new Flame(scene, 1.25);
    this.flame.resist = 0.45;
    this.tip = new THREE.Vector3(); this.base = new THREE.Vector3();
    this.home = new THREE.Vector3(); this.homeQuat = new THREE.Quaternion();
    this.renew();
  }

  /** 서랍을 연다. 꽂혀 있는 성냥도 함께 움직인다 */
  setOpen(v) {
    this.open = clamp(v, DRAWER.min, DRAWER.max);
    this.drawer.position.x = -this.open; this.drawer.updateMatrixWorld(true);
    new THREE.Matrix4().multiplyMatrices(this.drawer.matrixWorld, this.slots[this.left - 1]).decompose(this.home, this.homeQuat, new THREE.Vector3());
    if (this.resting) { this.group.position.copy(this.home); this.group.quaternion.copy(this.homeQuat); }
  }

  /** 다음 성냥을 준비한다. 다 쓰면 새로 채운다 */
  renew() {
    if (this.lost) { this.flame.kill(); this.used = false; this.hot = this.burn = 0; this.resting = true; this.group.visible = false; return; } // 성냥갑이 타 버렸다
    if (this.used && --this.left < 1) this.left = COUNT;
    for (const q of this.rest) q.count = this.left - 1;
    this.resting = true; this.setOpen(this.open ?? DRAWER.min);
    this.flame.kill(); this.burn = 0; this.used = false; this.hot = 0; this.smokeAcc = 0; this.heat = 0;
    this.char.value = 9; this.headMat.color.set('#a3241c');
    this.group.visible = true;
    this.refresh();
  }

  /** 새 성냥갑. 떨어지는 동안(falling)은 만질 수 없다 */
  restock() { this.lost = this.used = false; this.falling = true; this.left = COUNT; this.open = DRAWER.min; this.renew(); }

  /** 손잡이 끝에서 불 붙는 끝까지. 타면서 짧아진다 */
  get reach() { return LEN - clamp(this.burn / BURN_TIME) * LEN * BURN_LEN; }

  refresh() {
    this.group.updateMatrixWorld();
    const y = this.reach;
    this.tip.set(0, y, 0).applyMatrix4(this.group.matrixWorld);
    this.base.setFromMatrixPosition(this.group.matrixWorld);
    if (this.used) this.char.value = y + 0.01;
    // 머리도 휘어진 끝에 붙어 있게
    const past = Math.max(0, LEN - this.char.value), th = past * CURL;
    this.head.position.set(-(1 - Math.cos(th)) / CURL, past ? this.char.value + Math.sin(th) / CURL : LEN, 0.035 * Math.sin(past * 7));
    this.head.rotation.z = th; this.head.scale.setScalar(1 - 0.25 * clamp(past * 6));
  }

  ignite(fx) {
    if (this.used) return;
    this.used = true; this.flame.ignite(0.5); this.flame.flare = 1;
    this.headMat.color.set('#1a1210');
    fx.particles.sparks(this.tip, 34);
  }
  warm(dt, fx) { if (this.used) return false; this.heat += dt * 4; if (this.heat > 1) { this.ignite(fx); return true; } return false; }

  update(dt, t, wind, dark, fx) {
    this.refresh();
    if (this.flame.update(dt, t, this.tip, wind, dark)) fx.sound('puff');
    if (this.flame.lit) {
      this.hot = 1; this.burn += dt;
      if (this.burn >= BURN_TIME) { this.flame.kill(); fx.sound('puff'); }
    } else if (this.hot > 0) {
      this.hot = Math.max(0, this.hot - dt / 2);
      this.smokeAcc += dt * 45;
      while (this.smokeAcc > 1) { this.smokeAcc--; fx.particles.smoke(this.tip, this.hot, wind); }
    }
  }
}
