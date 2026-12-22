import * as THREE from 'three';
import { radial } from './textures.js';
import { N2, PREMULTIPLIED } from './glsl.js';
import { damp, ease } from './util.js';

const COLS = 44, ROWS = 14, TOP = 1.7; // 불길 한 장의 가로·세로 칸 수, 평균 높이의 몇 배까지 혀가 닿는지

const vertexShader = /* glsl */`
  attribute vec2 aCol; // 이 자리 불길의 높이, 바닥의 y
  uniform vec3 uFrom, uRight; uniform vec2 uLean;
  varying vec3 vF; varying float vH;
  void main() {
    float up = position.y * ${TOP}, y = up * aCol.x;
    vec3 p = uFrom + uRight * position.x; p.y = aCol.y + y; p.xz += uLean * y * up;
    vF = vec3(position.x, y, up); vH = aCol.x;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;
const fragmentShader = /* glsl */`
  uniform float uTime, uSeed, uFine; varying vec3 vF; varying float vH;
  float h2(vec2 p) { p = fract(p * vec2(.1031, .1147)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }${N2}
  void main() {
    if (vH < .02) discard;
    float up = vF.z, t = uTime;
    vec2 p = vec2(vF.x * 3.4 * uFine + uSeed, vF.y * 1.9 * uFine - t * 2.7 + uSeed);
    // 위로 갈수록 크게 휘감겨 혀끝이 갈라지고 끊어진다
    p.x += (n2(vec2(p.x * .8, p.y * .9 + 7.)) - .5) * (.5 + 1.9 * up) + (n2(p * 2.1 + 3.) - .5) * .5 * up;
    float n = n2(p * vec2(1.15, .8)) * .56 + n2(p * vec2(2.5, 1.7) - vec2(0., t * .9)) * .29 + n2(p * vec2(5.3, 3.6) - vec2(0., t * 2.)) * .15;
    float f = mix(.02, 1.62, smoothstep(.2, .8, n)) - up;
    float body = smoothstep(0., .3, f);
    if (body <= .003) discard;
    float heat = f * (1.15 - .4 * up);
    vec3 c = mix(vec3(.78, .13, .015), vec3(1., .38, .05), smoothstep(.02, .3, heat));
    c = mix(c, vec3(1., .67, .17), smoothstep(.25, .68, heat));
    c = mix(c, vec3(1., .88, .52), smoothstep(.62, 1.25, heat));
    float a = body * smoothstep(0., .1, up + .02) * smoothstep(.02, .16, vH * uFine) * (1. - smoothstep(1.35, 1.7, up));
    gl_FragColor = vec4(c * a * .9, a * .72);
  }`;

const right = new THREE.Vector3(), fwd = new THREE.Vector3(), mid = new THREE.Vector3(), v = new THREE.Vector3();
let glowTex;

/** 넓게 번지는 큰 불. 타는 자리(spots)를 따라 높낮이가 이어지는 불길 여러 장을 앞뒤로 겹친다 */
export class Fire {
  /** width: 불길이 덮는 폭, blur: 한 자리의 불이 옆으로 번지는 폭, fine: 불길의 결. 작은 불일수록 잘게 */
  constructor(scene, { width, sheets = 3, blur = 0.12, fine = 1 }) {
    Object.assign(this, { width, blur, power: 0, pos: new THREE.Vector3(), lean: new THREE.Vector2() });
    this.sheets = Array.from({ length: sheets }, (_, i) => {
      const geo = new THREE.PlaneGeometry(width, 1, COLS, ROWS).translate(0, 0.5, 0), col = new THREE.BufferAttribute(new Float32Array((COLS + 1) * (ROWS + 1) * 2), 2).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aCol', col);
      const u = { uFrom: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uLean: { value: this.lean }, uTime: { value: 0 }, uFine: { value: fine }, uSeed: { value: 11.7 * (i + 1) } };
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, ...PREMULTIPLIED }));
      mesh.frustumCulled = false; mesh.renderOrder = 5 + i * 0.1; mesh.visible = false; scene.add(mesh);
      return { mesh, u, col, h: new Float32Array(COLS + 1), y: new Float32Array(COLS + 1) };
    });
    glowTex ||= radial([[0, 'rgba(255,170,80,.5)'], [0.2, 'rgba(255,140,55,.22)'], [0.5, 'rgba(255,115,35,.06)'], [1, 'rgba(255,100,25,0)']]);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    this.glow.renderOrder = 6; this.glow.visible = false; scene.add(this.glow);
  }

  /** spots: { p: 월드 좌표, h: 그 자리 불길의 높이 } */
  update(dt, t, spots, camera, wind, dark) {
    if (!spots.length && !this.power) return;
    camera.getWorldDirection(fwd).setY(0).normalize(); right.set(-fwd.z, 0, fwd.x);
    if (spots.length) { v.set(0, 0, 0); for (const s of spots) v.add(s.p); v.divideScalar(spots.length); if (this.power) mid.copy(this.mid).lerp(v, ease(4, dt)); else mid.copy(v); (this.mid ||= new THREE.Vector3()).copy(mid); } else mid.copy(this.mid);
    let lo = Infinity, hi = -Infinity;
    const list = spots.map((s) => { v.copy(s.p).sub(mid); const d = v.dot(fwd); lo = Math.min(lo, d); hi = Math.max(hi, d); return { u: v.dot(right), d, y: s.p.y, h: s.h }; });
    this.lean.set(damp(this.lean.x, wind.x * 0.5, 6, dt), damp(this.lean.y, wind.y * 0.5, 6, dt));
    const n = this.sheets.length, span = Math.max(0.05, hi - lo); let sum = 0, tall = 0;
    this.sheets.forEach((s, i) => {
      const d = spots.length ? hi - (span * (i + 0.5)) / n : s.d || 0, mine = list.filter((q) => Math.abs(q.d - d) < (span / n) * 0.75); s.d = d; // 뒤쪽 장부터
      for (let c = 0; c <= COLS; c++) {
        const x = (c / COLS - 0.5) * this.width; let h = 0, y = 0, w = 0;
        for (const q of mine) { const e = (x - q.u) / this.blur, k = Math.exp(-e * e); if (k < 0.01) continue; h = Math.max(h, q.h * k); y += q.y * k; w += k; }
        s.h[c] = damp(s.h[c], h, h > s.h[c] ? 9 : 5, dt); if (w) s.y[c] = s.h[c] < 0.03 ? y / w : damp(s.y[c], y / w, 8, dt);
        sum += s.h[c]; tall = Math.max(tall, s.h[c]);
        for (let r = 0; r <= ROWS; r++) s.col.setXY(r * (COLS + 1) + c, s.h[c], s.y[c]);
      }
      s.col.needsUpdate = true; s.mesh.visible = true;
      s.u.uFrom.value.copy(mid).addScaledVector(fwd, d); s.u.uRight.value.copy(right); s.u.uTime.value = t;
    });
    const flick = 1 + 0.09 * Math.sin(t * 11) * Math.sin(t * 4.3) + 0.05 * Math.sin(t * 23);
    this.power = ((sum * this.width) / COLS / n) * flick; // 불길 한 장의 평균 넓이
    if (!spots.length && tall < 0.02) { this.power = 0; for (const s of this.sheets) { s.h.fill(0); s.mesh.visible = false; } }
    this.pos.copy(mid).setY(mid.y + tall * 0.55);
    this.glow.visible = this.power > 0; this.glow.position.copy(this.pos).setY(mid.y + tall * 0.4); this.glow.scale.setScalar(1.2 + tall * 2.6);
    this.glow.material.opacity = Math.min(1, this.power * 2.5) * (0.25 + 0.5 * dark) * flick;
  }
}
