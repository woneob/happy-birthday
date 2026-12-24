import * as THREE from 'three';
import { CAKE } from './cake.js';
import { BURY } from './candle.js';
import { view } from './flame.js';
import { BOX, DRAWER } from './match.js';
import { clamp, damp, ease, rand } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), away = new THREE.Vector3(), fwd = new THREE.Vector3(), quat = new THREE.Quaternion(), ray = new THREE.Vector3(), found = new THREE.Vector3();
const GAP = 0.07; // 물건과 띄우는 거리
export const SHOW = 78; // 손가락과 성냥 불 사이의 최소 거리(px)
const RISE = 0.4; // 든 성냥이 서 있는 정도 (0 눕힘 .. 1 곧게 섬)
const TILT = 0.14; // 든 성냥이 옆으로 기운 정도
const DRAWN = (14 * Math.PI) / 180; // 안내 그림의 성냥이 기운 각도. index.astro 의 #finger b 와 같아야 한다
const RETURN_SPEED = 3.6; // 초를 되돌릴 때의 최고 속도. 더 빠르면 바람에 꺼진다

/** 길이 len 인 성냥을 들었을 때 손가락에서 머리까지 화면에 보이는 높이. s 는 내려다보는 각도의 사인 */
export const gripLength = (len, s) => len * (RISE * Math.sqrt(1 - s * s) + Math.sqrt(1 - RISE * RISE) * s);

/** 화면의 점 p 에서 선분 u-v 까지의 거리(px) */
function toSegment(p, u, v) {
  const x = v.x - u.x, y = v.y - u.y, k = clamp(((p.x - u.x) * x + (p.y - u.y) * y) / (x * x + y * y || 1));
  return Math.hypot(p.x - u.x - x * k, p.y - u.y - y * k);
}

/**
 * 성냥과 초를 집어 움직이는 손. 불꽃이 손가락에 가리지 않도록 늘 불 붙는 끝(tip)을 손가락 위쪽에 두고,
 * 앞뒤 거리는 가장 가까운 심지에 맞춘다.
 */
export class Hand {
  constructor(stage, match, candles, fx) {
    Object.assign(this, { stage, match, candles, fx });
    this.held = null; this.p = { x: 0, y: 0 };
    this.tip = new THREE.Vector3(); this.q = new THREE.Quaternion();
    this.returning = new Map(); this.leaving = []; this.drop = 0; this.n = 0;
  }

  screen(v) { return this.stage.screen(v); }

  depth(v) { return b.copy(v).sub(this.stage.camera.position).dot(this.stage.camera.getWorldDirection(fwd)); }

  /** 화면 좌표를 카메라에서 d 만큼 떨어진 평면 위의 점으로 */
  at(x, y, d, out) {
    const c = this.stage.camera;
    out.set((x / this.stage.w) * 2 - 1, 1 - (y / this.stage.h) * 2, 0.5).unproject(c).sub(c.position);
    return out.multiplyScalar(d / out.dot(c.getWorldDirection(fwd))).add(c.position);
  }

  px(v) { return this.stage.focal() / this.depth(v); }

  /** 끝점 v 가 지금 보이는 자리에 머물도록 손가락과의 간격을 맞춘다 */
  anchor(v) { const s = this.screen(v); this.lift = this.p.y - s.y; this.side = s.x - this.p.x; }

  /** 손가락에서 성냥 머리까지의 높이(px). 초 앞에서 성냥이 누워도 머리가 내려오지 않도록 성냥갑 자리의 크기로 잰다 */
  grip() {
    return Math.max(SHOW, gripLength(this.match.reach * this.px(this.match.box.position), -this.stage.camera.getWorldDirection(fwd).y));
  }

  /** 손가락 아래에 집을 것이 있는지. 'box' 는 성냥갑(서랍을 밀거나 성냥을 뽑는다) */
  find(x, y) {
    const p = { x, y };
    if (!this.drop && !this.match.lost && !this.match.falling) {
      const r = this.boxArea([-BOX.d / 2, BOX.d / 2]); // 윗면까지. 안내 손 그림을 잡아도 되도록 왼쪽과 아래는 넉넉하게
      if (x > r.x0 - 20 && x < r.x1 + 8 && y > r.y0 - 12 && y < r.y1 + 26) return 'box';
    }
    let best = null, near = 24;
    for (const c of this.candles) {
      if (this.returning.has(c)) continue;
      const d = toSegment(p, this.screen(c.base), this.screen(a.copy(c.tip).setY(c.tip.y + (c.flame.lit ? 0.3 : 0))));
      if (d < near) { near = d; best = c; }
    }
    return best;
  }

  grab(x, y) {
    const o = this.find(x, y);
    if (!o) return false;
    this.coast = null;
    if (o === 'box') {
      const m = this.match, u = this.screen(m.box.localToWorld(a.set(-BOX.w / 2, BOX.h / 2, 0))), v = this.screen(m.box.localToWorld(a.set(-BOX.w / 2 - 1, BOX.h / 2, 0)));
      const axis = { x: v.x - u.x, y: v.y - u.y }; // 서랍이 1 만큼 열릴 때 화면에서 움직이는 방향과 거리
      const onTray = m.open >= DRAWER.take && m.resting && x < u.x + 6;
      this.box = { x, y, axis, from: m.open, want: m.open, mode: onTray ? null : 'slide', heard: m.open };
      return true;
    }
    this.take(o, x, y);
    return true;
  }

  /** 지금 무언가를 만지고 있는지 */
  get busy() { return !!(this.held || this.box); }

  /** 화면을 확대해 따라갈 자리. 아직 안 켠 성냥을 들었으면 긋는 면의 오른쪽 끝(keep)까지 보이게 한다 */
  get focus() {
    const { held: o, match: m, p } = this;
    if (!o || !this.free) return null;
    const fresh = o === m && !m.used && !m.lost;
    return { x: p.x, y: p.y, top: p.y - this.lift, still: fresh && this.touching, keep: fresh ? this.striker().x1 : 0 };
  }

  take(o, x, y) {
    if (o === this.match) o.resting = false;
    this.held = o; this.p = { x, y }; this.start = { x, y }; this.v = [0, 0]; this.drift = [0, 0]; this.rub = 0; this.last = { x, y };
    const s = this.screen(o.tip);
    this.lift = clamp(y - s.y, 0, 90); this.side = clamp(s.x - x, -90, 90); // 집은 자리에서 자연스러운 자리로 옮겨 간다
    this.free = false; this.pull = 0; this.d = this.depth(o.tip);
    this.tip.copy(o.tip); this.q.copy(o.group.quaternion);
  }

  move(x, y) {
    const s = this.box;
    if (!s) { this.p = { x, y }; return; }
    const dx = x - s.x, dy = y - s.y, { axis } = s, len = Math.hypot(axis.x, axis.y);
    // 열린 서랍에서는 끄는 방향으로 가린다: 성냥갑 쪽이면 닫기, 그 밖에는 성냥 뽑기
    if (!s.mode) {
      const d = Math.hypot(dx, dy);
      if (d < 7) return;
      if (-(dx * axis.x + dy * axis.y) / (len * d) > 0.82) s.mode = 'slide';
      else { this.box = null; this.take(this.match, s.x, s.y); this.p = { x, y }; return; }
    }
    s.want = s.from + (dx * axis.x + dy * axis.y) / (len * len);
  }

  slide(dt) {
    const m = this.match;
    if (m.lost || m.falling) this.coast = null;
    const s = this.box || this.coast; // coast 는 놓은 뒤 마저 움직이는 서랍
    if (s?.mode !== 'slide') return;
    const v = damp(m.open, clamp(s.want, DRAWER.min, DRAWER.max), 26, dt);
    if (Math.abs(v - m.open) < 1e-4) { this.coast = null; return; }
    m.setOpen(v); this.active = true;
    if (Math.abs(v - s.heard) > 0.09) { s.heard = v; this.fx.sound('slide'); }
  }

  release() {
    // 서랍은 손보다 늦게 따라오므로 놓은 뒤에도 끌던 자리까지 마저 간다. 열던 중이면 성냥을 꺼낼 만큼은 열린다
    if (this.box?.mode === 'slide') { const s = (this.coast = this.box); if (s.want - s.from > 0.06) s.want = Math.max(s.want, DRAWER.take + 0.12); }
    this.box = null;
    const o = this.held;
    if (!o) return;
    this.held = null; o.flame.shake = 0;
    if (o !== this.match) { this.returning.set(o, this.free ? {} : { up: true, in: true }); return; }
    if (!o.used) { this.returning.set(o, {}); return; }
    // 다 쓴 성냥은 흔들어 끄고 치운다
    if (o.flame.lit) { o.flame.kill(); this.fx.sound('puff'); }
    this.drop = 0.001;
  }

  /** 새로 꽂히거나 자리가 바뀐 초를 제자리로 보내고, 빠진 초는 위로 치운다 */
  settle(moved, gone) {
    this.release();
    for (const c of moved) this.returning.set(c, {});
    for (const c of gone) { this.returning.delete(c); this.leaving.push(c); }
  }

  /** 모든 것을 즉시 제자리로 */
  reset() {
    for (const c of this.leaving.splice(0)) c.dispose();
    if (this.held === this.match || this.drop || this.returning.has(this.match)) { this.match.renew(); this.drop = 0; }
    if (this.held) this.held.flame.shake = 0;
    this.held = this.box = this.coast = null; this.returning.clear();
    for (const c of this.candles) { c.group.position.copy(c.home); c.group.quaternion.copy(c.homeQuat); c.flame.prev = null; c.refresh(); }
  }

  /** 성냥갑 일부(x0..x1, y0..y1)의 화면 영역. 깊이 zs 를 주지 않으면 앞면만 */
  area(x0, x1, y0, y1, zs = [BOX.d / 2]) {
    const xs = [], ys = [];
    for (const z of zs) for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { const s = this.screen(this.match.box.localToWorld(a.set(x, y, z))); xs.push(s.x); ys.push(s.y); }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }

  /** 열린 서랍까지 합친 성냥갑의 화면 영역. 깊이 zs 를 주지 않으면 앞면만 */
  boxArea(zs) { return this.area(-this.match.open - BOX.w / 2, BOX.w / 2, 0, BOX.h, zs); }

  /** 다음에 할 성냥 동작을 보여 줄 손가락: 짚을 곳과 끌고 갈 거리(px). 할 것이 없으면 null */
  cue() {
    const m = this.match, at = (x, y, z) => this.screen(m.box.localToWorld(a.set(x, y, z)));
    if (this.box || this.drop) return null;
    const off = this.candles.filter((c) => !c.flame.lit && c !== this.held && !this.returning.has(c)), on = this.candles.filter((c) => c.flame.lit && !this.returning.has(c));
    if (this.held) {
      if (!this.held.flame.lit) return null;
      // 불을 들고 있으면 가장 가까운 꺼진 심지를 가리킨다
      const s = this.screen(this.held.tip), t = off.map((c) => this.screen(c.tip)).sort((p, q) => Math.hypot(p.x - s.x, p.y - s.y) - Math.hypot(q.x - s.x, q.y - s.y))[0];
      return t ? { mode: 'wick', x: t.x, y: t.y, dx: 0, dy: 0 } : null;
    }
    if (on.length) {
      // 불붙은 초를 뽑아 꺼진 초로 옮기는 시늉
      if (!off.length || this.returning.size) return null;
      let best = null;
      for (const c of on) for (const t of off) { const p = this.screen(c.tip), q = this.screen(t.tip), d = Math.hypot(p.x - q.x, p.y - q.y); if (!best || d < best.d) best = { d, p, q }; }
      return { mode: 'pass', x: best.p.x, y: best.p.y + 34, dx: best.q.x - best.p.x, dy: best.q.y - best.p.y };
    }
    if (m.lost || m.falling || !m.resting) return null;
    if (m.open < DRAWER.take) {
      const u = at(-m.open - BOX.w / 2 + 0.06, 0.2, 0), v = at(-DRAWER.max - BOX.w / 2, 0.2, 0);
      return { mode: 'open', x: u.x, y: u.y, dx: v.x - u.x, dy: v.y - u.y };
    }
    // 뽑아 들고 그대로 옆면을 긋는 것까지 한 번에: 숫자 2 처럼 위로 돌아 왼쪽 끝에 내려온 뒤(turn) 오른쪽으로 긋는다
    const grip = this.grip(), hold = (p) => ({ x: p.x + Math.sin(DRAWN) * grip, y: p.y + Math.cos(DRAWN) * grip });
    const u = at(-m.open - BOX.w / 2 + 0.2, 0.2, 0), c = hold(at(-BOX.w / 2 + 0.06, 0.13, BOX.d / 2)), e = hold(at(BOX.w / 2 - 0.25, 0.13, BOX.d / 2));
    return { mode: 'light', x: u.x, y: u.y, turn: [c.x - u.x, c.y - u.y], grip, dx: e.x - u.x, dy: e.y - u.y };
  }

  /** 긋는 면. 성냥 머리가 조금 벗어나도 받아 주고, 긋는 중에는 더 너그럽다 */
  striker() {
    const r = this.area(-BOX.w / 2, BOX.w / 2, 0, BOX.h);
    const slack = this.touching ? 24 : 6;
    return { x0: r.x0 - 16, x1: r.x1 + 16, y0: r.y0 - slack, y1: r.y1 + slack };
  }

  update(dt) {
    // 앞뒤로 다가가고 물러나는 움직임은 눈과 불을 잇는 선을 따라 일어난다
    if (this.held) view.copy(this.held.tip).sub(this.stage.camera.position).normalize();
    if (this.held === this.match && this.match.used && !this.match.flame.lit) { // 다 탔거나 흔들려 꺼진 성냥은 잠깐 뒤 놓는다
      if ((this.spent = (this.spent || 0) + dt) > 0.7) this.release();
    } else this.spent = 0;
    this.active = !!this.held || this.returning.size > 0 || this.leaving.length > 0 || this.drop > 0;
    this.slide(dt);
    if (this.held) this.carry(dt);
    for (const [o, r] of this.returning) this.putBack(o, r, dt);
    for (const c of this.candles) c.flame.calm = c !== this.held;
    for (const c of [...this.leaving]) {
      c.rise = (c.rise || 0) + dt * 14; c.group.position.y += c.rise * dt;
      if (c.group.position.y > 8) { this.leaving.splice(this.leaving.indexOf(c), 1); c.dispose(); }
    }
    if (this.drop) {
      this.drop += dt;
      const g = this.match.group;
      const e = this.stage.camera.matrixWorld.elements, v = dt * this.drop * 11;
      g.position.x += -e[4] * v + e[8] * v * 2.6; g.position.y += -e[5] * v + e[9] * v * 2.6; g.position.z += -e[6] * v + e[10] * v * 2.6; g.rotateZ(-dt * 3);
      if (this.drop > 1.1) { this.match.renew(); this.match.flame.prev = null; this.drop = 0; this.stage.dirty = true; }
    }
    if (this.active && this.n++ % 3 === 0) this.stage.dirty = true;
  }

  /** 화면의 점 (x, y) 에서 처음 만나는 물건이나 식탁의 자리. 없으면 null */
  surface(x, y, out) {
    const eye = this.stage.camera.position, land = this.stage.props.terrain;
    this.at(x, y, 1, ray).sub(eye).normalize();
    if (ray.y > -0.02) return null;
    for (let k = Math.max(0, (eye.y - 3) / -ray.y); k < 40; k += 0.04) {
      out.copy(eye).addScaledVector(ray, k);
      if (out.z < -5.9) return null;
      const r = Math.hypot(out.x, out.z), top = Math.max(land.at(out.x, out.z), r < CAKE.R ? CAKE.topY : r < 2.06 ? CAKE.baseY : 0);
      if (out.y <= top) return out;
    }
    return null;
  }

  carry(dt) {
    const o = this.held, m = this.match, isMatch = o === m, len = o.reach, cam = this.stage.camera;
    const dx = this.p.x - this.last.x, dy = this.p.y - this.last.y;
    this.last = { ...this.p };
    // 한 방향으로 옮기는 것은 흐름(drift)으로 빼고, 방향이 바뀌는 흔들림만 남긴다
    const unit = this.px(o.tip) * dt;
    [dx, dy].forEach((n, i) => { this.v[i] = damp(this.v[i], n / unit, 22, dt); this.drift[i] = damp(this.drift[i], this.v[i], 7, dt); });
    o.flame.shake = Math.hypot(this.v[0] - this.drift[0], this.v[1] - this.drift[1]);

    // 서랍에서 뽑기: 어느 쪽으로 끌든 먼저 길이 방향으로 미끄러져 나온다
    if (!this.free && isMatch) {
      const need = 0.5 + DRAWER.max - m.open; // 덜 열렸으면 더 길게 뽑아야 빠진다
      const pull = (Math.hypot(this.p.x - this.start.x, this.p.y - this.start.y) / this.px(o.tip)) * 1.5;
      a.copy(o.home).addScaledVector(m.slide, Math.min(pull, need + 0.1)); a.y += Math.min(pull, 0.6) * 0.2;
      o.group.position.lerp(a, ease(30, dt));
      o.refresh(); this.tip.copy(o.tip); this.d = this.depth(o.tip); this.touching = false;
      if (o.group.position.distanceTo(o.home) < need) return;
      this.free = true; this.rub = 0;
      this.anchor(o.tip);
    }
    // 구멍에서 뽑기: 어느 쪽으로 끌든 먼저 위로 뽑혀 나온다
    if (!this.free) {
      const mx = this.p.x - this.start.x, my = this.start.y - this.p.y;
      const pull = Math.max(my, Math.hypot(mx, my) * 0.55 - 5, 0) / this.px(o.tip), y = damp(o.group.position.y, o.home.y + pull, 26, dt);
      o.group.position.set(o.home.x, y, o.home.z);
      o.refresh(); this.tip.copy(o.tip); this.q.copy(o.group.quaternion); this.d = this.depth(o.tip);
      if (y - o.home.y < BURY) return;
      this.free = true;
      this.anchor(o.tip);
    }

    away.copy(cam.getWorldDirection(fwd)).setY(0).normalize();
    // 성냥갑에 긋기
    if (isMatch && !m.used && !m.lost) {
      const r = this.striker(), x = this.p.x + this.side, y = this.p.y - this.lift;
      if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) {
        const k = (x - r.x0 - 16) / (r.x1 - r.x0 - 32); // 0 왼쪽 끝 .. 1 오른쪽 끝
        m.box.localToWorld(a.set(clamp(k - 0.5, -0.48, 0.48) * BOX.w, 0.2, BOX.d / 2 + 0.03));
        this.tip.lerp(a, ease(40, dt));
        dir.set(0, 0.13, 0).addScaledVector(away, 0.95).normalize();
        this.q.slerp(quat.setFromUnitVectors(UP, dir), ease(14, dt));
        const speed = Math.abs(dx) / dt;
        // 대고만 있거나 천천히 문지르면 켜지지 않는다. 빠르게 긁고 지나간 거리만 쌓인다
        const first = !this.touching; this.touching = true;
        if (first) this.rub = 0;
        else if (speed > 240 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          this.rub += Math.abs(dx);
          if (Math.random() < 0.5) this.fx.particles.sparks(this.tip, 1);
        } else this.rub = Math.max(0, this.rub - dt * 500);
        this.place(o, len);
        // 확대 전 크기로 면의 삼분의 일쯤을 단숨에 긁어야 켜진다
        if (this.rub > ((r.x1 - r.x0) * 0.32) / this.stage.zoom) { m.refresh(); m.ignite(this.fx); this.fx.sound('strike'); navigator.vibrate?.(20); this.anchor(this.tip); }
        return;
      }
      this.rub = 0; this.touching = false;
    }

    const goal = isMatch ? this.grip() : (o.long ? 74 : 54) * this.stage.zoom;
    this.lift = damp(this.lift, goal, 9, dt); this.side = damp(this.side, isMatch ? -TILT * len * this.px(this.tip) : -16 * this.stage.zoom, 9, dt);
    const x = this.p.x + this.side, y = this.p.y - this.lift;

    // 가장 가까운 심지의 거리에 맞춘다
    let near = Infinity, d = this.d;
    for (const c of this.candles) {
      if (c === o) continue;
      const s = this.screen(c.tip), k = Math.hypot(s.x - x, s.y - y);
      if (k < near) { near = k; d = this.depth(c.tip); }
    }
    // 심지에서 떨어져 있으면 든 불을 그 아래 물건 가까이 가져간다
    this.hit = o.flame.lit ? this.surface(x, y, found) : null;
    const reach = this.hit && near > 55 * this.stage.zoom;
    if (reach) d = this.depth(this.hit);
    this.d = damp(this.d, d, reach ? 6 : 14, dt);
    // 무엇이든 뚫고 들어가지 않는 자리까지 보는 사람 쪽으로 당긴다. 화면에서의 위치는 그대로다
    const side = clamp(-dx / dt / 2600, -0.25, 0.25);
    let e = this.d;
    for (let i = 0; i < 160; i++, e -= 0.05) { this.at(x, y, e, a); if (this.clear(a, this.lean(a, len, isMatch, side, dir), len)) break; }
    // 다른 초도 비켜 간다. 불이 옮겨붙는 거리 안에서만 당긴다
    for (let k = 0; k <= 0.6; k += 0.05) { this.at(x, y, e - k, a); if (this.apart(a, this.lean(a, len, isMatch, side, dir), len, o)) { e -= k; break; } }
    const want = this.d - e;
    this.pull = damp(this.pull, want, want > this.pull ? 34 : 7, dt); // 비킬 때는 얼른, 돌아갈 때는 천천히
    this.at(x, y, this.d - this.pull, a);
    this.tip.lerp(a, ease(24, dt));
    this.lean(this.tip, len, isMatch, side, dir);
    this.q.slerp(quat.setFromUnitVectors(UP, dir), ease(13, dt));
    // 빠르게 움직이면 위의 부드러운 이동이 한 박자 늦는다. 그래도 닿아 있으면 이번 프레임에 바로 밀어낸다
    dir.copy(UP).applyQuaternion(this.q);
    for (let i = 0; i < 60 && !this.clear(this.tip, dir, len); i++) this.tip.addScaledVector(a.copy(cam.position).sub(this.tip).normalize(), 0.04);
    this.place(o, len);
  }

  /** 손에 든 것이 끝점 tip 에 있을 때의 방향. 손잡이 쪽이 보는 사람을 향하게 기울이고, 케이크나 테이블에 닿으면 더 눕힌다 */
  lean(tip, len, isMatch, side, out) {
    let cos = isMatch ? RISE : 0.58;
    const low = () => { // 케이크 윗면과 가장자리 딸기, 식탁에 닿는지
      const back = Math.sqrt(1 - cos * cos) * len;
      for (let k = 0.25; k <= 1; k += 0.25) {
        const y = tip.y - cos * len * k, r = Math.hypot(tip.x - away.x * back * k, tip.z - away.z * back * k);
        if (y < 0.08 || (r < CAKE.R + 0.12 && y < CAKE.topY + (r > 1.1 ? 0.36 + GAP : 0.08))) return true;
      }
      return false;
    };
    while (cos > -0.1 && low()) cos -= 0.06;
    out.copy(UP).multiplyScalar(cos).addScaledVector(away, Math.sqrt(1 - cos * cos));
    return out.addScaledVector(b.crossVectors(away, UP), side + (isMatch ? -TILT : -0.3)).normalize();
  }

  /** 그 자리에서 음식, 케이크 장식, 성냥갑을 뚫지 않는지 */
  clear(tip, to, len) {
    if (tip.y < 0.18 || (Math.hypot(tip.x, tip.z) < CAKE.R + 0.2 && tip.y < CAKE.topY + 0.12)) return false;
    const land = this.stage.props.terrain, open = this.match.open;
    for (let k = 0; k <= 1; k += 0.125) {
      const x = tip.x - to.x * len * k, y = tip.y - to.y * len * k - GAP, z = tip.z - to.z * len * k, r = Math.hypot(x, z);
      if (y < land.at(x, z) || (r > 1.15 && r < CAKE.R + GAP && y < CAKE.topY + 0.36)) return false;
      if (y < BOX.h) { this.match.box.worldToLocal(b.set(x, y, z)); if (b.x > -open - BOX.w / 2 - GAP && b.x < BOX.w / 2 + GAP && Math.abs(b.z) < BOX.d / 2 + GAP) return false; }
    }
    return true;
  }

  /** 다른 초의 몸통에 닿지 않는지. 불을 옮기려면 심지끼리는 닿아야 하므로 끝부분은 봐준다 */
  apart(tip, to, len, held) {
    for (const c of this.candles) {
      if (c === held || this.returning.has(c)) continue;
      for (let k = 0; k <= 1; k += 0.1) {
        const y = tip.y - to.y * len * k;
        if (y > c.base.y - 0.1 && y < c.tip.y - 0.06 && Math.hypot(tip.x - to.x * len * k - c.tip.x, tip.z - to.z * len * k - c.tip.z) < 0.13) return false;
      }
    }
    return true;
  }

  place(o, len) {
    o.group.quaternion.copy(this.q);
    o.group.position.copy(this.tip).addScaledVector(dir.copy(UP).applyQuaternion(this.q), -len);
  }

  putBack(o, r, dt) {
    const g = o.group, isMatch = o === this.match;
    g.quaternion.slerp(o.homeQuat, ease(11, dt));
    // 꽂혀 있거나 낮게 들려 있으면 케이크를 뚫지 않도록 먼저 위로 뺀다
    if (!isMatch && !r.up) {
      const y = o.home.y + BURY + 0.1;
      if (g.position.y < y) { g.position.y += Math.min(y - g.position.y, RETURN_SPEED * 0.8 * dt); return; }
      r.up = true;
    }
    a.copy(o.home); if (!r.in && !isMatch) a.y += BURY + 0.12;
    if (isMatch) a.y += Math.min(1.5, Math.hypot(a.x - g.position.x, a.z - g.position.z) * 0.9);
    const left = b.copy(a).sub(g.position), dist = left.length();
    const step = Math.min(dist, Math.min(RETURN_SPEED, dist * 11 + 0.6) * dt);
    if (dist > 1e-4) g.position.addScaledVector(left, step / dist);
    if (dist - step > 0.03) return;
    if (!r.in && !isMatch) { if (g.quaternion.angleTo(o.homeQuat) < 0.08) r.in = true; return; }
    g.position.copy(o.home); g.quaternion.copy(o.homeQuat);
    if (isMatch) o.resting = true;
    this.returning.delete(o); this.stage.dirty = true;
  }

  /** 불꽃과 심지가 닿으면 옮겨 붙인다. 한쪽은 손에 들려 있어야 한다. */
  touch(dt) {
    const h = this.held;
    if (!h || (h !== this.match && !this.free)) return;
    const all = [...this.candles, this.match];
    for (const s of all) {
      if (!s.flame.lit) continue;
      const u = this.screen(s.tip), v = this.screen(a.copy(s.tip).setY(s.tip.y + 0.36 * s.flame.size)), reach = 0.2 * this.px(s.tip);
      for (const t of all) {
        if (t === s || t.flame.lit || (s !== h && t !== h) || (t === this.match && t !== h)) continue;
        if (Math.abs(this.depth(t.tip) - this.depth(s.tip)) > 0.8 || toSegment(this.screen(t.tip), u, v) > reach) continue;
        if (t.warm(dt, this.fx)) { this.fx.sound('catch'); this.fx.particles.sparks(t.tip, 2 + Math.floor(rand(0, 3))); }
      }
    }
  }
}
