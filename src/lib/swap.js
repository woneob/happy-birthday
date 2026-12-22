import * as THREE from 'three';
import { CAKE } from './cake.js';

const UP = 7.2, OUT = 0.42, IN = 0.46, SETTLE = 0.6; // 화면 위로 완전히 벗어나는 높이, 구간별 시간(초)

const tilt = new THREE.Quaternion(), euler = new THREE.Euler();

/** 케이크 바꾸기: 지금 것을 들어 올려 치우고, 새 것을 위에서 접시로 퍽 떨어뜨린다. 초도 함께 움직인다. */
export class CakeSwap {
  constructor(stage, candles, onLand) {
    Object.assign(this, { stage, candles, onLand, phase: null, t: 0, n: 0 });
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
  }

  get busy() { return this.phase !== null; }

  to(id) {
    this.target = id;
    if (this.phase === 'poke') { this.phase = null; this.pose(0, 1); }
    if (this.calm.matches) { this.phase = null; this.replace(); this.pose(0, 1); return; }
    // 올라가는 중이면 내려올 케이크만 바뀌고, 이미 내려오는 중이면 놓인 다음 다시 바꾼다
    if (!this.busy && id !== this.stage.cakeId) { this.phase = 'out'; this.t = 0; }
  }

  /** 케이크를 톡 건드리면 젤리처럼 살짝 출렁인다 */
  poke() { if (!this.busy && !this.calm.matches) { this.phase = 'poke'; this.t = 0; } }

  replace() {
    this.stage.setCake(this.target); this.stage.soot.freshCake();
    this.stage.setHoles(this.candles);
  }

  pose(lift, squash, sway = 0) {
    const { cake, holes } = this.stage;
    const wide = 1 + (1 - squash) * 0.45, sink = (squash - 1) * CAKE.H;
    this.stage.soot.lift.value = lift; cake.position.y = CAKE.baseY + lift; cake.scale.set(wide, squash, wide);
    holes.position.y = lift + sink;
    this.candles.forEach((c, i) => {
      c.group.position.set(c.home.x, c.home.y + lift + sink, c.home.z);
      c.group.quaternion.copy(c.homeQuat);
      if (sway) c.group.quaternion.premultiply(tilt.setFromEuler(euler.set(sway * Math.cos(i * 2.4), 0, sway * Math.sin(i * 2.4))));
    });
  }

  update(dt) {
    if (!this.busy) return;
    this.t += dt;
    if (this.phase === 'poke') {
      const k = Math.min(1, this.t / 0.5), t = this.t;
      this.pose(0, 1 - 0.028 * Math.exp(-6 * t) * Math.sin(24 * t) * (1 - k * k), 0.01 * Math.exp(-6 * t) * Math.sin(30 * t) * (1 - k * k));
      if (k === 1) { this.phase = null; this.pose(0, 1); this.stage.dirty = true; }
    } else if (this.phase === 'out') {
      const k = Math.min(1, this.t / OUT);
      this.pose(UP * Math.pow(k, 2.1), 1);
      if (k === 1) { this.replace(); this.pose(UP, 1); this.phase = 'in'; this.t = 0; }
    } else if (this.phase === 'in') {
      const k = Math.min(1, this.t / IN);
      this.pose(UP * (1 - k * k), 1); // 자유 낙하: 닿는 순간이 가장 빠르다
      if (k === 1) { this.phase = 'settle'; this.t = 0; this.onLand(); }
    } else {
      // 부딪힌 순간 눌렸다가 돌아온다
      const k = Math.min(1, this.t / SETTLE);
      const t = this.t, end = 1 - k * k;
      this.pose(0, 1 - 0.13 * Math.exp(-11 * t) * Math.sin(20 * t) * end, 0.05 * Math.exp(-8 * t) * Math.sin(30 * t) * end);
      this.stage.jolt = t < 0.18 ? -0.003 * Math.sin((t / 0.18) * Math.PI) : 0; // 화면은 아래로 살짝 한 번만
      if (k === 1) { this.phase = null; this.pose(0, 1); this.stage.jolt = 0; this.stage.dirty = true; if (this.target !== this.stage.cakeId) this.to(this.target); }
    }
    if (this.n++ % 3 === 0) this.stage.dirty = true; // 그림자가 따라오도록
  }
}
