import * as THREE from 'three';
import { PREMULTIPLIED } from './glsl.js';
import { radial } from './textures.js';
import { clamp, damp, rand } from './util.js';

const geo = new THREE.PlaneGeometry(1, 1, 1, 14).translate(0, 0.5, 0);
let haloTex;

const vertexShader = /* glsl */`
  uniform vec2 uBend; uniform vec2 uSize;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 base = modelMatrix[3].xyz;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    float y = position.y - 0.08;
    float b = length(uBend);
    vec3 p = base + right * position.x * uSize.x;
    p.y += y * uSize.y * (1.0 - 0.55 * b * b);
    float k = max(y, 0.0);
    p.xz += uBend * uSize.y * (0.35 * k + 0.75 * k * k);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;

const fragmentShader = /* glsl */`
  uniform float uTime, uSeed, uPower, uFlare;
  varying vec2 vUv;
  float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float n1(float x) { float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(h(i), h(i+1.0), f); }
  void main() {
    float y = vUv.y;
    float x = (vUv.x - 0.5) * 2.0;
    float sway = (n1(y * 2.2 - uTime * 2.6 + uSeed * 31.0) - 0.5);
    x += sway * 0.34 * y * y * (1.0 + uFlare);
    float tip = 0.94 + 0.06 * n1(uTime * 5.0 + uSeed * 9.0);
    float yy = clamp(y / tip, 0.0, 1.0);
    float w = 0.86 * pow(yy + 0.015, 0.5) * pow(1.0 - yy, 0.78);
    float d = abs(x) / max(w, 0.001);
    float body = 1.0 - smoothstep(0.52, 1.0, d);
    if (body <= 0.001) discard;
    float core = 1.0 - smoothstep(0.0, 0.85, d);
    // 바깥은 주황, 안쪽은 흰빛에 가까운 노랑
    vec3 col = mix(vec3(1.0, 0.42, 0.07), vec3(1.0, 0.80, 0.36), smoothstep(0.0, 0.55, core));
    col = mix(col, vec3(1.0, 0.965, 0.80), smoothstep(0.35, 1.0, core) * smoothstep(0.1, 0.36, yy));
    col = mix(col, vec3(1.0, 0.56, 0.14), smoothstep(0.62, 1.0, yy) * 0.6);
    float a = body;
    // 심지 둘레의 어두운 부분과 푸른 밑동
    float low = 1.0 - smoothstep(0.05, 0.30, yy);
    a *= mix(1.0, 0.42 + 0.3 * smoothstep(0.3, 0.9, d), low);
    col = mix(col, vec3(0.16, 0.34, 1.0), (1.0 - smoothstep(0.03, 0.20, yy)) * (0.5 + 0.5 * smoothstep(0.2, 0.8, d)));
    col = mix(col, vec3(1.0, 0.97, 0.9), uFlare * 0.6 * core);
    a *= smoothstep(0.0, 0.25, uPower);
    gl_FragColor = vec4(col * a, a * 0.8);
  }`;

/** 카메라가 보는 방향. 손에 든 불의 앞뒤 거리는 자동으로 맞춰지므로 그 움직임은 흔든 것으로 치지 않는다 */
export const view = new THREE.Vector3(0, 0, -1);

/** 초가 많을수록 빛 번짐이 겹쳐 하얗게 뭉개지므로 하나하나의 번짐을 줄인다 */
export const halo = { gain: 1 };

export class Flame {
  constructor(scene, size = 1) {
    this.size = size;
    this.energy = 0;      // 0 꺼짐 .. 1 온전한 불꽃
    this.lit = false;
    this.flare = 0;
    this.air = 0;
    this.bend = new THREE.Vector2();
    this.vel = new THREE.Vector2();
    this.pos = new THREE.Vector3();
    this.prev = null;
    this.speed = 0;
    this.calm = false; // 손에 들려 있지 않다. 케이크와 함께 옮겨지거나 제자리로 돌아가는 움직임으로는 꺼지지 않는다
    this.shake = 0; // 손에 들려 왔다 갔다 흔들리는 빠르기
    this.seed = Math.random();
    this.resist = rand(0.36, 0.64); // 초마다 바람을 견디는 정도가 다르다
    this.u = {
      uBend: { value: this.bend }, uSize: { value: new THREE.Vector2() }, uTime: { value: 0 },
      uSeed: { value: this.seed }, uPower: { value: 0 }, uFlare: { value: 0 },
    };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, ...PREMULTIPLIED,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    haloTex ||= radial([[0, 'rgba(255,190,100,.55)'], [0.12, 'rgba(255,160,70,.26)'], [0.4, 'rgba(255,130,45,.07)'], [1, 'rgba(255,110,30,0)']]);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    this.halo.renderOrder = 6;
    scene.add(this.mesh, this.halo);
    this.mesh.visible = this.halo.visible = false;
  }

  ignite(energy = 0.12) { if (!this.lit) { this.lit = true; this.energy = energy; } }
  kill() { this.lit = false; this.energy = 0; }

  /** 반환값이 true 면 이번 프레임에 꺼졌다. wind: 월드 xz 바람 벡터 */
  update(dt, t, base, wind, dark) {
    this.prev ||= base.clone();
    const mx = (base.x - this.prev.x) / dt, my = (base.y - this.prev.y) / dt, mz = (base.z - this.prev.z) / dt;
    this.prev.copy(base);
    const deep = mx * view.x + my * view.y + mz * view.z;
    this.speed = damp(this.speed, Math.sqrt(Math.max(0, mx * mx + my * my + mz * mz - deep * deep)), 18, dt);
    const w = Math.hypot(wind.x, wind.y);
    // 흔들면 꺼진다. 막 붙어 확 타오르는 동안은 버틴다
    this.air = Math.max(w * (1 - Math.min(1, this.flare)), (this.calm ? 0 : Math.max(clamp((this.speed - 4) / 8), clamp((this.shake - 1.2) / 3))) * (1 - Math.min(1, this.flare * 2)));

    // 스프링으로 휘는 불꽃
    let tx = -mx * 0.11 + Math.sin(t * 1.3 + this.seed * 40) * 0.025;
    let ty = -mz * 0.11 + Math.cos(t * 1.1 + this.seed * 50) * 0.025;
    const shake = w * 0.5;
    if (w > 0.005) {
      // 같은 바람을 맞는 불꽃은 함께 쏠린다. 바람이 닿는 순서대로 조금씩 늦고, 제각각인 떨림은 아주 작게만 (꺼지는 정도와는 무관)
      const a = Math.min(1, Math.sqrt(w)), k = this.seed * 60, dx = wind.x / w, dz = wind.y / w;
      const at = t - (base.x * dx + base.z * dz) * 0.05 - this.seed * 0.02;
      const lean = a * (0.62 + 0.2 * Math.sin(at * 7.3) * Math.sin(at * 3.1) + 0.05 * Math.sin(t * 23 + k));
      const side = a * (0.36 * Math.sin(at * 10.5 + 1.6 * Math.sin(at * 4.1)) + 0.06 * Math.sin(t * 21 + k));
      tx += dx * lean - dz * side; ty += dz * lean + dx * side;
    }
    const m = Math.hypot(tx, ty); if (m > 1.1) { tx *= 1.1 / m; ty *= 1.1 / m; }
    const stiff = 150 + 80 * Math.min(1, w * 3); // 바람 속에서는 더 빠르게 출렁인다
    this.vel.x += ((tx - this.bend.x) * stiff - this.vel.x * 15) * dt;
    this.vel.y += ((ty - this.bend.y) * stiff - this.vel.y * 15) * dt;
    this.bend.addScaledVector(this.vel, dt);

    let died = false;
    if (this.lit) {
      const over = this.air - this.resist;
      if (over > 0) this.energy -= over * (w > this.resist ? 7.5 : 5.5) * dt;
      // 바람이 남아 있는 동안은 천천히 되살아나, 숨이 잠깐 약해져도 이어 불면 꺼진다
      else this.energy = Math.min(1, this.energy + (this.energy < 0.5 ? 0.9 : 1.5) * (w > 0.12 ? 0.35 : 1) * dt);
      if (this.energy <= 0) { this.kill(); died = true; }
    }
    this.flare = Math.max(0, this.flare - dt * 1.8);

    const flick = 1 + 0.05 * Math.sin(t * 9 + this.seed * 60) * Math.sin(t * 3.7 + this.seed * 20) + shake * 0.25 * Math.sin(t * 43 + this.seed * 10);
    this.power = this.lit ? clamp(this.energy, 0, 1) * (1 - 0.45 * Math.min(1, this.air)) * flick * (1 + this.flare * 1.5) : 0;
    const s = this.size * (0.32 + 0.68 * Math.sqrt(this.energy)) * (1 + this.flare * 0.9);
    this.u.uSize.value.set(0.26 * s, 0.43 * s * flick);
    this.u.uTime.value = t; this.u.uPower.value = this.power; this.u.uFlare.value = this.flare;
    this.mesh.position.copy(base);
    this.pos.set(base.x + this.bend.x * 0.08 * s, base.y + 0.16 * s, base.z + this.bend.y * 0.08 * s);
    this.halo.position.copy(this.pos);
    this.halo.scale.setScalar((1.1 + dark * 0.9) * s * (0.8 + 0.2 * flick));
    this.halo.material.opacity = (0.22 + 0.6 * dark) * clamp(this.power * 1.2) * halo.gain;
    this.mesh.visible = this.halo.visible = this.lit;
    return died;
  }

  dispose() {
    this.mesh.removeFromParent(); this.halo.removeFromParent();
    this.mesh.material.dispose(); this.halo.material.dispose();
  }
}
