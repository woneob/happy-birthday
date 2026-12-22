import * as THREE from 'three';
import { PREMULTIPLIED } from './glsl.js';
import { rand, damp } from './util.js';

const MAX = 2200;

/** 연기와 불똥을 함께 처리하는 CPU 파티클 */
export class Particles {
  constructor(scene) {
    this.items = Array.from({ length: MAX }, () => ({ life: 0 }));
    const g = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(MAX * 3); this.data = new Float32Array(MAX * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.data, 3).setUsage(THREE.DynamicDrawUsage)); // 크기, 투명도, 불똥 여부
    this.u = { uScale: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      ...PREMULTIPLIED,
      vertexShader: `attribute vec3 aData; uniform float uScale; varying vec2 vD;
        void main(){ vD = aData.yz; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_PointSize = aData.x * uScale / -p.z; }`,
      fragmentShader: `varying vec2 vD;
        void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
          float a = vD.x * pow(1. - d, 1.6);
          gl_FragColor = vD.y > .5 ? vec4(vec3(1.,.72,.32) * vD.x * (1. - d * .6), 0.) : vec4(a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false; this.points.renderOrder = 7;
    scene.add(this.points);
    this.cursor = 0;
  }

  spawn(o) { Object.assign(this.items[this.cursor], o, { age: 0 }); this.cursor = (this.cursor + 1) % MAX; }

  smoke(p, strength, wind) {
    this.spawn({
      spark: 0, life: rand(1.7, 2.8), x: p.x + rand(-0.006, 0.006), y: p.y, z: p.z + rand(-0.006, 0.006),
      vx: wind.x * 1.6, vy: rand(0.5, 0.6), vz: wind.y * 1.6, a: 0.15 * strength, s: 0.03, ph: p.x * 9 + p.z * 5,
    });
  }

  sparks(p, n) {
    for (let i = 0; i < n; i++) this.spawn({
      spark: 1, life: rand(0.15, 0.5), x: p.x, y: p.y, z: p.z, vx: rand(-1.6, 1.6), vy: rand(-0.3, 2.2), vz: rand(-1, 1), a: 1, s: rand(0.015, 0.035), ph: 0,
    });
  }

  update(dt, t, wind) {
    let n = 0;
    for (const q of this.items) {
      if (q.life <= 0) continue;
      q.age += dt;
      if (q.age >= q.life) { q.life = 0; continue; }
      const k = q.age / q.life;
      if (q.spark) { q.vy -= 6 * dt; } else {
        // 처음엔 곧게, 위로 갈수록 말려 올라간다
        const c = 0.9 * k;
        q.vx = damp(q.vx, Math.sin(q.y * 5.5 - t * 2.1 + q.ph) * c * 0.42 + wind.x * 2, 4, dt);
        q.vz = damp(q.vz, Math.cos(q.y * 4.6 - t * 1.7 + q.ph) * c * 0.3 + wind.y * 2, 4, dt);
        q.vy = damp(q.vy, 0.38, 1.2, dt);
      }
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      this.pos.set([q.x, q.y, q.z], n * 3);
      this.data.set([q.spark ? q.s : q.s + k * 0.26, q.spark ? 1 - k : q.a * Math.min(1, q.age * 9) * (1 - k) * (1 - k * 0.5), q.spark], n * 3);
      n++;
    }
    this.geo.setDrawRange(0, n);
    if (n) for (const a of [this.geo.attributes.position, this.geo.attributes.aData]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 3); a.needsUpdate = true; } // 쓰는 만큼만 올린다
  }
}
