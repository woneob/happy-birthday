import * as THREE from 'three';
import { Fire } from './fire.js';
import { NOISE } from './glsl.js';
import { BOX } from './match.js';
import { clamp, damp, pick, rand, smooth } from './util.js';

const HOLD = 1.2, START = -0.1; // 불을 대고 있어야 하는 시간(초), 번지기 시작하는 값
const FUEL = 1.7; // 불길이 지나간 뒤에도 이만큼 더 번질 때까지 타오른다
const DROP = 0.46, SWEEP = 0.9, FALL = 6; // 새 성냥갑이 떨어지는 시간, 재가 흩어지는 시간, 떨어지는 높이

const spread = (x, y, z, at) => {
  const d = Math.hypot(x - at.x, y - at.y, z - at.z);
  return d - (0.05 * Math.sin(x * 9 + y * 7) + 0.035 * Math.sin(z * 13 - x * 6) + 0.02 * Math.sin(x * 27 + z * 19 + y * 11)) * smooth(0, 0.25, d);
};
const HEAD = /* glsl */`
  uniform vec3 uAt; uniform mat4 uInv; uniform float uEdge, uHoles, uGlow, uClock, uSweep; varying vec3 vB; ${NOISE}
  float spread(vec3 p) { float d = distance(p, uAt); return d - (.05*sin(p.x*9.+p.y*7.) + .035*sin(p.z*13.-p.x*6.) + .02*sin(p.x*27.+p.z*19.+p.y*11.)) * smoothstep(0., .25, d); }`;
const v = new THREE.Vector3(), w = new THREE.Vector3();

/** 성냥갑이 통째로 타는 일. 안의 성냥 머리에 불이 닿으면 한꺼번에 치솟는다. 다 타면 새 성냥갑이 온다 */
export class Blaze {
  constructor(stage, match) {
    Object.assign(this, { stage, match, phase: 'whole', heat: 0, edge: START, burst: 0, clock: 0, t: 0, smoke: 0, crack: 0, armed: false });
    this.u = { uAt: { value: new THREE.Vector3(9, 9, 9) }, uInv: { value: match.box.matrixWorld.clone().invert() }, uEdge: { value: START }, uGlow: { value: 0 }, uClock: { value: 0 }, uSweep: { value: 0 } };
    this.flames = new Fire(stage.scene, { width: 3, sheets: 3, blur: 0.11 }); this.fire = { power: 0, pos: this.flames.pos };
    for (const { material, holes } of match.fuel) for (const m of [material].flat()) this.paper(m, holes);
  }

  /** holes: 타면서 얼마나 부스러져 없어지는지 */
  paper(m, holes) {
    const own = { ...this.u, uHoles: { value: holes } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 at4 = vec4(position, 1.);
        #ifdef USE_INSTANCING
          at4 = instanceMatrix * at4;
        #endif
        vB = (uInv * modelMatrix * at4).xyz;
        // 힘을 잃은 갑은 주저앉는다
        float gone = uEdge - spread(vB), fall = smoothstep(.6, 1.9, gone);
        vec3 sink = vec3(0., mix(0., vB.y * -.86 + .05 * n2(vB.xz * 8.), fall) + .035 * smoothstep(-.1, .05, gone) * (n2(vB.xz * 6.) - .3) * step(.1, vB.y), 0.);
        #ifdef USE_INSTANCING
          sink = transpose(mat3(instanceMatrix)) * sink;
        #endif
        transformed += sink;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        float left = spread(vB) - uEdge; vec2 g2 = vB.xz + vB.y * vec2(1.7, 1.3);
        left += .015 * (n2(g2 * 40.) - .5);
        float grain = n2(g2 * 12.) * .6 + n2(g2 * 35.) * .4;
        if (left < 0. && grain < uHoles * (.12 + .42 * smoothstep(.3, 1.8, -left)) || grain < uSweep * 1.05) discard;
        diffuseColor.rgb *= mix(vec3(1.), vec3(.36, .18, .07), smoothstep(.16, .03, left));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.012), vec3(.13, .125, .12), smoothstep(.4, .8, grain) * smoothstep(-.5, -1.4, left)), smoothstep(.05, .005, left));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ember = smoothstep(.022, 0., abs(left)) * 2.2 + step(left, 0.) * smoothstep(-1.6, 0., left) * smoothstep(.5, .78, n2(g2 * 20. + uClock * .8)) * 1.3;
        totalEmissiveRadiance += vec3(1., .2, .025) * ember * uGlow;`);
    };
  }

  /** 손에 든 불이 성냥갑에 겹쳐 있는지. 방금 그어 켠 성냥은 한 번 떨어졌다 와야 한다 */
  contact(hand) {
    const h = hand.held;
    if (!h?.flame.lit) { this.armed = false; return false; }
    const r = hand.boxArea(), s = hand.screen(h.tip);
    const on = s.x > r.x0 - 4 && s.x < r.x1 + 4 && s.y > r.y0 - 14 && s.y < r.y1 + 6;
    if (s.x < r.x0 - 40 || s.x > r.x1 + 40 || s.y < r.y0 - 60 || s.y > r.y1 + 60) this.armed = true;
    return on && this.armed && hand.free;
  }

  light(hand) {
    const m = this.match;
    this.phase = 'burning'; m.lost = true; this.boomed = false; hand.returning.delete(m);
    if (hand.held !== m && !hand.drop) { m.group.visible = false; for (const q of m.rest) q.count = m.left; } // 다음에 뽑힐 성냥도 함께 탄다
    const x0 = -BOX.w / 2 - m.open;
    this.spots = Array.from({ length: 220 }, () => { const x = rand(x0, BOX.w / 2); return [x, x < -BOX.w / 2 ? 0.14 : rand(0.1, BOX.h), rand(-0.5, 0.5) * BOX.d]; });
    this.heads = [x0 + 0.11, 0.15, 0];
  }

  /** 새 성냥갑을 위에서 떨어뜨린다 */
  fall(k) {
    const m = this.match;
    m.box.position.y = FALL * (1 - k * k); m.box.updateMatrixWorld(true); m.setOpen(m.open); this.stage.dirty = true;
  }

  update(dt, t, hand, candles, wind, dark, fx) {
    const u = this.u, m = this.match, { sound } = fx;
    this.clock += dt; this.t += dt; u.uClock.value = this.clock;
    if (this.phase === 'whole') {
      if (this.contact(hand)) {
        m.box.worldToLocal(v.copy(hand.held.tip)); v.set(clamp(v.x, -m.open - BOX.w / 2, BOX.w / 2), clamp(v.y, 0.05, BOX.h), clamp(v.z, -BOX.d / 2, BOX.d / 2));
        if (v.distanceTo(u.uAt.value) > 0.3) { u.uAt.value.copy(v); this.heat = 0; }
        this.heat += dt / HOLD;
        if (Math.random() < dt * 16) fx.particles.smoke(m.box.localToWorld(w.copy(u.uAt.value)), 0.6, wind);
        if (this.heat >= 1) { this.light(hand); sound('catch'); }
      } else this.heat = Math.max(0, this.heat - dt);
      return;
    }
    const at = u.uAt.value, burning = [], gust = Math.hypot(wind.x, wind.y);
    if (this.phase === 'burning') {
      this.edge += dt * (this.edge < 0 ? 0.2 : this.boomed ? 0.46 : 0.2 + 0.28 * smooth(0, 0.5, this.edge)) * (1 + gust * 0.6);
      if (!this.boomed && spread(...this.heads, at) < this.edge) { // 성냥 머리에 불이 닿았다
        this.boomed = true; this.burst = 1; sound('whoosh'); navigator.vibrate?.([30, 40, 60]);
        fx.particles.sparks(m.box.localToWorld(w.set(...this.heads)), 90);
      }
      for (const s of this.spots) { const past = this.edge - spread(...s, at); if (past > -0.02 && past < FUEL) burning.push(s); }
      if (this.edge > 0.2 && !burning.length) { this.phase = 'ash'; this.t = 0; }
    }
    this.burst = Math.max(0, this.burst - dt / 2.6);
    u.uEdge.value = this.edge;
    const hot = this.phase === 'burning'; u.uGlow.value = damp(u.uGlow.value, hot ? 1 : 0, hot ? 6 : 0.6, dt);

    // 자리마다 높이가 제각각 오르내리는 불길
    const spots = burning.map((q) => {
      const past = this.edge - spread(...q, at), k = smooth(-0.02, 0.25, past) * (1 - 0.8 * smooth(FUEL * 0.45, FUEL, past)), a = q[0] * 5 + q[2] * 9;
      return { p: m.box.localToWorld(new THREE.Vector3(q[0], q[1] * (1 - 0.8 * smooth(0.6, 1.9, past)), q[2])), h: k * (this.boomed ? 0.62 : 0.4) * (1 + 1.1 * this.burst) * (1 + 0.3 * Math.sin(t * 3.3 + a) * Math.sin(t * 1.9 + a * 1.7)) };
    });
    this.flames.update(dt, t, spots, this.stage.camera, wind, dark);
    this.fire.power = Math.min(4.5, this.flames.power * 3.4);

    // 꺼진 초나 성냥을 이 불에 대면 붙는다
    const h = hand.held;
    if (hot && this.boomed && h && !h.flame.lit && hand.free) {
      const s = hand.screen(h.tip), r = hand.boxArea();
      if (s.x > r.x0 && s.x < r.x1 && s.y > r.y0 - 50 && s.y < r.y1 && h.warm(dt, fx)) sound('catch');
    }
    if (hot && burning.length) { const s = pick(burning); this.stage.soot.stamp(m.box.localToWorld(w.set(s[0], 0, s[2])).setY(0), 0.3, dt * 1.5); } // 밑의 식탁도 그을린다
    const cool = this.phase === 'ash' ? clamp(1 - this.t / 4) : 0;
    this.smoke += dt * (hot ? 30 + 60 * this.burst : 22 * cool);
    while (this.smoke > 1) { this.smoke--; const s = pick(burning.length ? burning : this.spots); fx.particles.smoke(m.box.localToWorld(w.set(s[0], hot ? rand(0.5, 1.1) : 0.06, s[2])), hot ? 0.9 : 0.5, wind); }
    if (hot && (this.crack -= dt) < 0) { this.crack = rand(0.05, 0.2); sound('crackle'); if (burning.length) fx.particles.sparks(m.box.localToWorld(w.set(...pick(burning))), this.boomed ? 4 : 2); }
    if (hot && Math.floor(this.clock * 8) !== Math.floor((this.clock - dt) * 8)) this.stage.dirty = true;

    // 불을 붙일 길이 없어지면 재가 흩어지고 새 성냥갑이 온다
    if (this.phase === 'ash') {
      if (this.t > 4.5 && this.stage.on && !h && !hand.drop && !candles.some((c) => c.flame.lit)) { this.phase = 'sweep'; this.t = 0; }
    } else if (this.phase === 'sweep') {
      u.uSweep.value = Math.min(1, this.t / SWEEP);
      if (this.t >= SWEEP) { this.phase = 'fall'; this.t = 0; this.edge = u.uEdge.value = START; at.set(9, 9, 9); u.uSweep.value = u.uGlow.value = this.heat = 0; m.restock(); this.fall(0); }
    } else if (this.phase === 'fall') {
      const k = Math.min(1, this.t / DROP); this.fall(k);
      if (k === 1) { this.phase = 'whole'; m.falling = false; sound('thud'); }
    }
  }
}
