import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { CAKE } from './cake.js';

const W = 18, D = 14; // 지도가 덮는 식탁의 폭과 깊이
const WAIT = 0.35, RATE = 0.5; // 스쳐 지나갈 때는 남지 않는 시간(초), 1초에 그을리는 정도
const REACH = 3.5; // 불과 물건이 이보다 멀면 그을리지 않는다. 손잡이가 앞 접시에 걸려 불이 떠 있는 만큼은 봐준다

/** 재질 셰이더에서 그을음을 읽는 식. s: 0 멀쩡함 .. 1 까맣게 탐 */
export const READ = /* glsl */`
  uniform sampler2D tSoot; varying vec3 vSoot; ${NOISE}
  float soot() {
    vec4 m = texture2D(tSoot, vSoot.xz / vec2(${W}., ${D}.) + .5);
    if (m.r < .004) return 0.;
    float s = min(1.25, m.r) * (1. - smoothstep(.05, .36, abs(vSoot.y - m.g / m.r)));
    vec2 q = vSoot.xz * 9. + vSoot.y * vec2(7., 5.);
    return s * (.62 + .5 * n2(q) + .26 * n2(q * 3.1));
  }`;

/** 불을 대고 있던 자리에 남는 그을음. 식탁을 위에서 내려다본 지도에 세기(r)와 높이(g)를 쌓는다 */
export class Soot {
  constructor(renderer) {
    this.renderer = renderer;
    this.map = new THREE.WebGLRenderTarget(1152, 896, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
    this.lift = { value: 0 }; // 케이크를 들어 올리면 자국도 함께 올라간다
    this.u = { tSoot: { value: this.map.texture }, uLift: { value: 0 } };
    this.dab = { uAt: { value: new THREE.Vector4() }, uAmount: { value: 0 } };
    const quad = (fragmentShader, blend) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: this.dab, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, ...blend, fragmentShader: `uniform vec4 uAt; uniform float uAmount; varying vec2 vXZ; ${fragmentShader}`,
        vertexShader: `uniform vec4 uAt; varying vec2 vXZ; void main(){ vXZ = uAt.xz + position.xy * uAt.w; gl_Position = vec4(vXZ / vec2(${W}., ${D}.) * 2., 0., 1.); }`,
      }));
      m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); return s;
    };
    this.add = quad('void main(){ float d = distance(vXZ, uAt.xz) / uAt.w, s = uAmount * pow(max(0., 1. - d * d), 1.5); gl_FragColor = vec4(s, s * uAt.y, 0., 1.); }', { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.wipe = quad('void main(){ gl_FragColor = vec4(0., 0., 0., step(distance(vXZ, uAt.xz), uAt.w)); }', { blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.camera = new THREE.Camera(); this.spot = new THREE.Vector3(); this.mark = new THREE.Vector3(); this.held = 0;
    this.solids = []; this.ray = new THREE.Raycaster();
    this.clear();
  }

  clear() {
    const { renderer } = this, back = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.map); renderer.setClearColor(0, 0); renderer.clear(); renderer.setRenderTarget(null); renderer.setClearColor(back, alpha);
  }

  draw(scene, x, y, z, r, amount = 0) {
    this.dab.uAt.value.set(x, y, z, r); this.dab.uAmount.value = amount;
    const g = this.renderer, auto = g.autoClear; g.autoClear = false;
    g.setRenderTarget(this.map); g.render(scene, this.camera); g.setRenderTarget(null); g.autoClear = auto;
  }
  stamp(p, r, amount) { this.draw(this.add, p.x, p.y, p.z, r, amount); }
  /** 새 케이크로 바뀌면 케이크 자리의 자국을 지운다 */
  freshCake() { this.draw(this.wipe, 0, 0, 0, CAKE.R + 0.19); }

  /** 물건의 모든 재질이 그을음을 받게 한다. cake: 들어 올려지는 케이크의 것 */
  coat(object, cake = false) {
    this.solids.push(object);
    object.traverse((o) => { for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial && !m.userData.soot) this.paint(m, cake); });
    return object;
  }

  paint(m, cake) {
    m.userData.soot = true;
    const before = Object.hasOwn(m, 'onBeforeCompile') ? m.onBeforeCompile : null, own = { tSoot: this.u.tSoot, uLift: cake ? this.lift : this.u.uLift };
    m.customProgramCacheKey = () => `soot ${before ?? ''}`;
    m.onBeforeCompile = (s, r) => {
      before?.call(m, s, r);
      Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSoot; uniform float uLift;').replace('#include <project_vertex>', `#include <project_vertex>
        vec4 inWorld = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          inWorld = instanceMatrix * inWorld;
        #endif
        vSoot = (modelMatrix * inWorld).xyz; vSoot.y -= uLift;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${READ}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float sooty = soot(), charred = smoothstep(.34, .95, sooty) * .95; // 먼저 노릇해지고, 오래 대면 까매진다
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.), vec3(.74, .45, .22), smoothstep(.04, .42, sooty)), vec3(.02, .016, .013), charred);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .95, charred);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - charred;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat *= 1. - charred;
          #endif`);
    };
  }

  /** 불 뒤로 실제 모형에 닿는 점. 무거운 계산이라 자리를 옮겼을 때만 한다 */
  touch(tip, camera) {
    const { ray } = this; ray.set(camera.position, this.mark.copy(tip).sub(camera.position).normalize());
    const hit = ray.intersectObjects(this.solids.filter((o) => o.parent), true)[0];
    return hit ? this.mark.copy(hit.point) : null;
  }

  /** 손에 든 불이 한자리에 머물면 그 자리를 그을린다 */
  update(dt, hand, candles, camera, fx, wind) {
    const h = hand.held, hit = hand.hit;
    if (!h?.flame.lit || !hand.free || !hit || hit.distanceTo(h.tip) > REACH) { this.held = 0; return; }
    // 심지에 불을 붙이는 동안에는 뒤에 있는 것을 그을리지 않는다
    const s = hand.screen(h.tip);
    if (candles.some((c) => { if (c === h) return false; const q = hand.screen(c.tip); return Math.hypot(q.x - s.x, q.y - s.y) < 45; })) { this.held = 0; return; }
    const gap = this.spot.distanceTo(hit);
    if (gap > 0.3) this.held = 0; // 빠르게 지나가는 중
    if (gap > 0.1) { this.spot.copy(hit); this.aimed = false; }
    if ((this.held += dt) < WAIT) return;
    if (!this.aimed) { this.aimed = true; this.on = !!this.touch(h.tip, camera); }
    if (!this.on) return;
    this.stamp(this.mark, 0.24 + 0.2 * Math.min(1, this.held / 3), dt * RATE); // 오래 댈수록 넓게 번진다
    if (Math.random() < dt * 9) fx.particles.smoke(this.mark, 0.45, wind);
  }
}
