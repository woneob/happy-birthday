import * as THREE from 'three';
import { Fire } from './fire.js';
import { NOISE } from './glsl.js';
import { clamp, damp, pick, rand, smooth } from './util.js';

const HOLD = 0.7; // 불을 대고 있어야 하는 시간(초)
const START = -0.13; // 이만큼 안쪽에서 시작해, 구멍이 나기 전에 먼저 그을린다

// 불길이 고르지 않게 번지도록 거리를 일그러뜨린다. 셰이더와 불꽃 자리가 같은 식을 쓴다
const reach = (x, y, at) => {
  const d = Math.hypot(x - at.x, y - at.y), w = 0.045 * Math.sin(x * 11 + y * 5) + 0.03 * Math.sin(y * 17 - x * 7) + 0.018 * Math.sin(x * 31 + y * 23);
  return d - w * smooth(0, 0.25, d);
};
const HEAD = /* glsl */`
  uniform vec2 uAt; uniform float uEdge, uAsh, uGlow, uClock; varying vec3 vP;
  float reach(vec2 p) { float d = distance(p, uAt); return d - (.045*sin(p.x*11.+p.y*5.) + .03*sin(p.y*17.-p.x*7.) + .018*sin(p.x*31.+p.y*23.)) * smoothstep(0., .25, d); }
  ${NOISE}`;

/** 카드가 타들어 가는 일. 앞장은 타서 없어지고, 뒷장은 바스러진 재로 남는다 */
export class Burn {
  constructor(scene, w, h) {
    Object.assign(this, { w, h, heat: 0, lit: false, done: false, edge: START, clock: 0, smoke: 0, crack: 0 });
    this.at = new THREE.Vector2(9, 9);
    this.u = { uAt: { value: this.at }, uEdge: { value: START }, uGlow: { value: 0 }, uClock: { value: 0 } };
    this.flames = new Fire(scene, { width: 1.9, sheets: 2, blur: 0.07, fine: 2.7 }); this.fire = { power: 0, pos: this.flames.pos };
    this.spots = [];
    for (let i = 0; i < 22; i++) for (let j = 0; j < 16; j++) this.spots.push([((i + rand(0.1, 0.9)) / 22 - 0.5) * w, (-(j + rand(0.1, 0.9)) / 16) * h]);
  }

  /** 종이 재질이 타들어 가게 한다. ash 가 1 이면 탄 자리에 재가 남는다 */
  paper(m, ash) {
    const own = { ...this.u, uAsh: { value: ash } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>
        vP = position;
        float gone = uEdge - reach(position.xy); // 탄 자리는 말려 올라가고, 재는 쪼그라들어 구겨진다
        transformed.z += .05 * smoothstep(-.12, .02, gone) * (1. - smoothstep(.05, .4, gone)) + uAsh * smoothstep(0., .3, gone) * .06 * n2(position.xy * 9.);
        transformed.xy = mix(transformed.xy, vec2(0., -.38), uAsh * smoothstep(0., .7, gone) * (.12 + .22 * n2(position.xy * 5. + 3.)));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        float left = reach(vP.xy) - uEdge + uAsh * .05 + .012 * (n2(vP.xy * 40.) - .5), grain = n2(vP.xy * 13.) * .6 + n2(vP.xy * 37.) * .4;
        float rim = min(${(this.w / 2).toFixed(3)} - abs(vP.x), min(-vP.y, ${this.h.toFixed(3)} + vP.y)); // 재는 가장자리부터 부스러진다
        if (left < 0. && (uAsh < .5 || grain < .16 + .16 * smoothstep(0., .5, -left) + .42 * smoothstep(.2, 0., rim) * smoothstep(.05, .5, -left))) discard;
        diffuseColor.rgb *= mix(vec3(1.), vec3(.42, .2, .07), smoothstep(.13, .03, left));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.012), vec3(.13, .125, .12), smoothstep(.35, .8, grain) * smoothstep(0., -.3, left)), smoothstep(.04, .005, left));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ember = smoothstep(.018, 0., abs(left)) * 2.2 + step(left, 0.) * smoothstep(-.4, 0., left) * smoothstep(.5, .75, n2(vP.xy * 24. + uClock * .7)) * .9;
        totalEmissiveRadiance += vec3(1., .2, .025) * ember * uGlow;`);
    };
    return m;
  }

  /** 불을 (x, y) 에 대고 있다. 붙기 전에 떼면 아무 자국도 남지 않고, 한번 붙으면 끝까지 탄다. 다 달궈져 불이 붙는 순간 true */
  warm(x, y, dt) {
    if (this.lit || this.done) return false;
    if (Math.hypot(x - this.at.x, y - this.at.y) > 0.2) { this.at.set(x, y); this.heat = 0; } // 다른 데로 옮기면 처음부터
    this.heat += dt / HOLD;
    if (this.heat < 1) return false;
    return (this.lit = true);
  }

  /** panel: 남은 종이의 자리 */
  update(dt, t, panel, camera, wind, dark, fx) {
    this.clock += dt; this.u.uClock.value = this.clock; this.u.uEdge.value = this.edge;
    if (!this.lit && !this.done) return;
    const u = this.u.uGlow; u.value = damp(u.value, this.lit ? 1 : 0, this.lit ? 6 : 0.7, dt);
    const w = Math.hypot(wind.x, wind.y), front = [], hot = [];
    if (this.lit) {
      this.edge += dt * (this.edge < 0 ? 0.2 : 0.075 + 0.17 * smooth(0, 0.45, this.edge)) * (1 + w * 0.8); // 처음엔 천천히, 바람을 받으면 더 빨리
      let rest = 0;
      for (const s of this.spots) { const left = reach(s[0], s[1], this.at) - this.edge; if (left > -0.02) rest++; if (Math.abs(left) < 0.03) front.push(s); if (left < 0.04 && left > -0.22) hot.push({ p: panel.localToWorld(new THREE.Vector3(s[0], s[1], 0.02)), h: 0.25 * smooth(-0.04, 0.01, -left) * (1 - smooth(0.09, 0.22, -left)) * (1 + 0.35 * Math.sin(t * 4.1 + s[0] * 14) * Math.sin(t * 2.3 + s[1] * 17)) }); }
      if (!rest) { this.lit = false; this.done = true; this.cool = 3.5; }
    }
    this.flames.update(dt, t, hot, camera, wind, dark);
    this.fire.power = Math.min(2, this.flames.power * 7);
    // 연기, 불티, 타닥거리는 소리
    if (this.done) { this.cool = Math.max(0, this.cool - dt); if (this.cool) this.edge += dt * 0.16; } // 마지막에 탄 쪽도 마저 바스러진다
    const from = this.lit ? front : this.cool > 0 ? this.spots : [];
    this.smoke += dt * (this.lit ? 26 : 14 * clamp((this.cool ?? 0) / 3.5));
    while (this.smoke > 1) { this.smoke--; if (from.length) { const s = pick(from); fx.particles.smoke(panel.localToWorld(new THREE.Vector3(s[0], s[1], this.lit ? 0.3 : 0.04)), this.lit ? 0.55 : 0.4, wind); } }
    if (this.lit && (this.crack -= dt) < 0) { this.crack = rand(0.07, 0.3); fx.sound('crackle'); if (front.length && Math.random() < 0.5) { const s = pick(front); fx.particles.sparks(panel.localToWorld(new THREE.Vector3(s[0], s[1], 0.06)), 2); } }
  }
}
