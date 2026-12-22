import * as THREE from 'three';
import { pick, rand } from './util.js';

const SLOTS = 12, STARS = 110, TAIL = 4, PER = STARS * TAIL; // 한 발 = 별 110개 x 꼬리 4점
const DIST = 95; // 카메라에서 불꽃까지. 충분히 멀어 창틀과 시차가 생긴다
const COLORS = ['#ff5a4f', '#ffd36b', '#6fb7ff', '#8ff0a4', '#ff8ad4', '#c79bff', '#fff0c8', '#ff9a4a'];

/** 창밖 불꽃놀이. 별의 궤적은 셰이더가 시간으로 계산하므로, 쏘아 올릴 때만 버퍼를 갱신한다. */
export class Fireworks {
  constructor(scene, windows, wallZ) {
    this.windows = windows; // [[x0, x1, y0, y1], ...] 벽면 위의 유리 영역
    this.wallZ = wallZ;
    this.time = 0; this.next = 0; this.slot = 0; this.active = false;
    this.pending = [];
    this.flash = new THREE.Color(0, 0, 0);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const n = SLOTS * PER, g = (this.geo = new THREE.BufferGeometry());
    this.attr = {};
    for (const [k, size] of [['position', 3], ['aVel', 3], ['aCol', 3], ['aInfo', 4], ['aKind', 2]]) {
      this.attr[k] = new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, this.attr[k]);
    }
    this.attr.aInfo.array.fill(-1);
    this.u = { uTime: { value: 0 }, uPx: { value: 1 }, uWall: { value: this.wallZ }, uWin: { value: windows.map((w) => new THREE.Vector4(...w)) } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aVel, aCol; attribute vec4 aInfo; attribute vec2 aKind; // info: 시작, 수명, 꼬리 지연, 크기 / kind: 저항, 반짝임
        uniform float uTime, uPx, uWall; uniform vec4 uWin[${windows.length}];
        varying vec3 vCol;
        void main() {
          float age = uTime - aInfo.x - aInfo.z, k = age / max(aInfo.y, .001);
          gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vCol = vec3(0.);
          if (aInfo.y <= 0. || age < 0. || k > 1.) return;
          vec3 p = position + aVel * (1. - exp(-aKind.x * age)) / aKind.x; p.y -= 1.1 * age * age;
          vec3 d = p - cameraPosition, h = cameraPosition + d * ((uWall - cameraPosition.z) / d.z); // 창을 통해 보이는 것만
          bool seen = false;
          for (int i = 0; i < ${windows.length}; i++) if (h.x > uWin[i].x && h.x < uWin[i].y && h.y > uWin[i].z && h.y < uWin[i].w) seen = true;
          if (!seen || d.z > 0.) return;
          float fade = pow(1. - k, 1.25) * (1. - aInfo.z * 3.2);
          fade *= mix(1., step(.45, fract(sin(dot(aVel.xy, vec2(12.9, 78.2)) + floor(uTime * 16.)) * 4375.5)), aKind.y * smoothstep(.45, .7, k));
          vCol = mix(vec3(1., .96, .88), aCol, smoothstep(0., .22, age)) * max(fade, 0.) * 1.5;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
          gl_PointSize = aInfo.w * uPx * (1. - aInfo.z * 2.) * (.75 + .5 * exp(-age * 6.));
        }`,
      fragmentShader: `varying vec3 vCol; void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
        float a = pow(1. - d, 1.5) + .8 * smoothstep(.42, .2, d); gl_FragColor = vec4(vCol * a, 1.); }`,
    }));
    this.points.frustumCulled = false; this.points.renderOrder = -2.3; this.points.visible = false; // 유리(-2.5)와 창틀(-2) 사이
    scene.add(this.points);
  }

  start() { this.active = true; this.next = this.time + 1.1; }
  stop() { this.active = false; this.pending.length = 0; }

  /** 지금 화면에 보이는 창 안쪽에서 터질 자리를 고른다 */
  aim(camera) {
    const v = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      v.set(rand(-0.92, 0.92), rand(0.55, 0.92), 0.5).unproject(camera).sub(camera.position).normalize();
      if (v.z > -0.05) continue;
      const t = (this.wallZ - camera.position.z) / v.z, x = camera.position.x + v.x * t, y = camera.position.y + v.y * t;
      if (this.windows.some(([a, b, c, d]) => x > a + 0.5 && x < b - 0.5 && y > c + 1.2 && y < d)) return v.multiplyScalar(DIST).add(camera.position);
    }
    return null;
  }

  write(fn) {
    const base = this.slot * PER, A = this.attr;
    this.slot = (this.slot + 1) % SLOTS;
    for (let i = 0; i < STARS; i++) {
      const s = fn(i);
      for (let j = 0; j < TAIL; j++) {
        const o = base + i * TAIL + j;
        if (!s) { A.aInfo.setXYZW(o, -1, 0, 0, 0); continue; }
        A.position.setXYZ(o, s.o.x, s.o.y, s.o.z); A.aVel.setXYZ(o, s.v.x, s.v.y, s.v.z); A.aCol.setXYZ(o, s.c.r, s.c.g, s.c.b);
        A.aInfo.setXYZW(o, s.at, s.life, j * s.gap, s.size); A.aKind.setXY(o, s.drag, s.twinkle);
      }
    }
    for (const k in A) { A[k].addUpdateRange(base * A[k].itemSize, PER * A[k].itemSize); A[k].needsUpdate = true; }
  }

  launch(camera) {
    const p = this.aim(camera);
    if (!p) return;
    const rise = 0.85, h = 13, from = p.clone(); from.y -= h;
    const gold = new THREE.Color('#ffcf8a'), drag = 1.5, v = new THREE.Vector3(0, ((h + 1.1 * rise * rise) * drag) / (1 - Math.exp(-drag * rise)), 0);
    // 솟아오르는 꼬리
    this.write((i) => i < 5 && { o: from, v, c: gold, at: this.time + i * 0.05, life: rise - i * 0.05, gap: 0.022, size: 4.6 - i * 0.5, drag, twinkle: 0 });
    this.pending.push({ at: this.time + rise, p });
  }

  burst(p) {
    const kind = Math.random(), R = rand(8.5, 13);
    const c1 = new THREE.Color(pick(COLORS)), c2 = new THREE.Color(pick(COLORS));
    const willow = kind > 0.72, ring = kind < 0.2, drag = willow ? 1.1 : 1.9;
    const tilt = new THREE.Euler(rand(-1, 1), rand(-1, 1), 0);
    this.write((i) => {
      const d = new THREE.Vector3();
      const inner = !willow && i % 3 === 0;
      if (ring && !inner) { const a = (i / STARS) * Math.PI * 2; d.set(Math.cos(a), Math.sin(a), 0).applyEuler(tilt); } else d.randomDirection();
      return {
        o: p, v: d.multiplyScalar(R * drag * (inner ? 0.48 : rand(0.9, 1.04))), c: willow ? new THREE.Color('#ffc46a') : inner ? c2 : c1,
        at: this.time, life: willow ? rand(2.4, 3.2) : rand(1.6, 2.3), gap: willow ? 0.075 : 0.045, size: willow ? 3.8 : 5, drag, twinkle: willow || inner ? 1 : 0,
      };
    });
    if (!this.calm) this.flash.lerp(willow ? new THREE.Color('#ffc46a') : c1, 0.85);
  }

  update(dt, camera, height) {
    this.time += dt;
    if (this.active && this.time >= this.next) {
      this.launch(camera);
      if (!this.calm && Math.random() < 0.3) this.next = this.time + 0.22; // 가끔 연달아
      else this.next = this.time + (this.calm ? 2.6 : rand(0.6, 1.4));
    }
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.time >= this.pending[i].at) this.burst(this.pending.splice(i, 1)[0].p);
    if (this.active) this.quiet = this.time + 4;
    this.points.visible = this.time < (this.quiet || 0);
    this.flash.multiplyScalar(Math.exp(-dt * 3.2));
    this.u.uTime.value = this.time; this.u.uPx.value = height / 420;
  }
}
