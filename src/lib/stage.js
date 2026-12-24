import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CAKE, CAKES } from './cake.js';
import { roomTexture, cityTexture, windowFrameTexture, pendantTexture, plantTexture, wood, radial, switchTexture } from './textures.js';
import { FOOD, Props } from './props.js';
import { Soot } from './soot.js';
import { Fireworks } from './fireworks.js';
import { lathe } from './shapes.js';
import { SHOW, gripLength } from './hand.js';
import { BOX, LEN, SPOT } from './match.js';
import { clamp, damp, lerp, smooth } from './util.js';

const at = new THREE.Vector3();
const SWITCH_W = 0.95; // 여백 포함. 판 자체는 약 0.68

const WINDOWS = [-5.35, 11.7], GLASS_Z = -12.95; // 두 창의 가운데 x 와 유리의 z
const PITCH = 0.34; // 처음 내려다보는 각도
const ZOOM = 1.2, FOLLOW = 0.35; // 들었을 때의 확대, 손가락이 움직인 거리 중 화면이 따라가는 몫
const EDGE = 70, PAN = 220; // 멈춰 있어도 화면이 움직이는 가장자리 폭(px), 그 빠르기(px/s)
const LOOK = 1.3; // 카메라가 바라보는 높이
// 처음 각도에서 본 성냥 긋는 자리: 화면 가운데에서 내려온 길이, 앞으로 나온 거리, 거기서 손가락까지의 길이
const STRIKE = ((s, c, y, z) => ({ down: z * s - y * c, near: z * c + y * s, grip: gripLength(LEN, s) }))(Math.sin(PITCH), Math.cos(PITCH), BOX.h / 2 - LOOK, SPOT.z + (BOX.d / 2) * Math.cos(SPOT.turn));
const HOLES = 18; // 초는 긴 것과 짧은 것이 9개씩까지

export class Stage {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.debug.checkShaderErrors = import.meta.env.DEV; // 셰이더가 다 준비될 때까지 기다리게 하는 검사라 배포본에서는 뺀다
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); // 막지 않으면 복구되지 않는다
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#000');
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 130);
    this.cakes = {};
    this.zoom = 1; this.pan = { x: 0, y: 0 }; this.vx = this.vy = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.yaw = this.yawT = 0; this.pitch = this.pitchT = PITCH;
    this.room = 1; this.on = true; this.exposure = 1;
    this.dirty = true; // 물체가 움직이거나 케이크가 바뀌면 true 로 두어 그림자를 갱신한다

    this.reflect();
    this.soot = new Soot(r);
    // GPU 에만 있던 그림은 복구되지 않아 다시 그린다. three 가 먼저 제 것을 되살린 뒤에 불린다
    canvas.addEventListener('webglcontextrestored', () => { this.reflect(); this.soot.clear(); this.dirty = true; });
    this.buildRoom();
    this.buildLights();
    this.props = new Props(this.scene, this.soot);
    this.fireworks = new Fireworks(this.scene, WINDOWS.map((x) => [x - 6.2, x + 6.2, -1.5, 11.3]), GLASS_Z);
  }

  /** 금속과 도자기에 비치는 방 */
  reflect() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.env?.dispose(); this.env = pm.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.env.texture; pm.dispose();
  }

  buildRoom() {
    const s = this.scene;
    const w = wood(); w.wrapS = w.wrapT = THREE.MirroredRepeatWrapping; w.repeat.set(3, 3);
    const mat = new THREE.MeshStandardMaterial({ map: w, bumpMap: w, bumpScale: 0.6, roughness: 0.5, transparent: true });
    // 테이블 뒤쪽 모서리. 배경의 아웃포커스에 맞춰 아주 살짝만 부드럽게 끝난다
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBack;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBack = -(modelMatrix * vec4(position, 1.)).z;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBack;')
        .replace('#include <alphamap_fragment>', `
          float bevel = smoothstep(5.55, 5.72, vBack) * (1. - smoothstep(5.86, 6., vBack)); // 둥근 모서리에 걸린 빛
          diffuseColor.rgb *= 1. + bevel * 1.1 - smoothstep(5.9, 6.05, vBack) * .6;
          diffuseColor.a *= 1. - smoothstep(6., 6.14, vBack);`);
    };
    const table = new THREE.Mesh(new THREE.PlaneGeometry(48, 48), mat);
    table.rotation.x = -Math.PI / 2; table.receiveShadow = true;
    s.add(this.soot.coat(table));

    this.holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.056, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -4 }), HOLES);
    this.holes.frustumCulled = false; s.add(this.holes);

    // 도자기 케이크 접시
    const pr = [[0, 0.1], [1.0, 0.1], [1.0, 0.0], [1.12, 0], [1.2, 0.06], [2.02, 0.17], [2.08, 0.205], [2.06, 0.225], [1.98, 0.21], [1.82, 0.2], [0, 0.2]];
    const plate = new THREE.Mesh(lathe(pr, 128), new THREE.MeshPhysicalMaterial({ color: '#f3efe8', roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.1 }));
    plate.castShadow = plate.receiveShadow = true;
    s.add(this.soot.coat(plate));

    // 배경은 카메라를 따라 돌지 않는 먼 벽
    const basic = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
    const room = roomTexture(); room.wrapS = THREE.RepeatWrapping; room.repeat.x = 2; room.offset.x = 0.5; // 아주 넓은 화면에서도 벽이 끊기지 않게 이어 붙인다
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(88, 22), basic({ map: room, transparent: false }));
    this.wall.position.set(0, 2.5, -13); this.wall.renderOrder = -3;
    // 야경은 유리면이 아니라 '바라보는 방향'으로 찍는다. 무한히 먼 풍경처럼 시선을 돌린 만큼 정확히 움직여
    // 창틀과는 따로 놀면서도(시차) 방과 함께 회전하므로, 방이 기울어 보이지 않는다.
    this.city = { tCity: { value: cityTexture() }, uLevel: { value: 1 } };
    const pane = new THREE.ShaderMaterial({
      uniforms: this.city, depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform sampler2D tCity; uniform float uLevel; varying vec3 vDir;
        void main(){ vec2 a = vec2(atan(vDir.x, -vDir.z), atan(vDir.y, length(vDir.xz)));
          gl_FragColor = vec4(texture2D(tCity, vec2(.72, .98) + a * 1.53).rgb * uLevel, 1.);
          #include <colorspace_fragment>
        }`,
    });
    this.frameMat = basic({ map: windowFrameTexture() });
    for (const x of WINDOWS) {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 13), pane), frame = new THREE.Mesh(glass.geometry, this.frameMat);
      glass.position.set(x, 4.9, GLASS_Z); frame.position.set(x, 4.9, GLASS_Z + 0.05);
      glass.renderOrder = -2.5; frame.renderOrder = -2;
      s.add(glass, frame);
    }
    this.plantMat = basic({ map: plantTexture() });
    for (const [x, w] of [[1.15, 3.1], [-12.4, 3.6]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 1.667), this.plantMat);
      p.position.set(x, -2.6 + w * 0.8335, -11.8); p.renderOrder = -1.5; s.add(p);
    }
    // 방 불과 함께 켜지고 꺼지는 펜던트 조명
    this.pendantMat = basic({ map: pendantTexture() });
    this.pendantGlow = basic({ map: radial([[0, 'rgba(255,214,150,.6)'], [0.25, 'rgba(255,190,110,.2)'], [1, 'rgba(255,170,90,0)']]), blending: THREE.AdditiveBlending });
    for (const [x, y] of [[-2.5, 3.75], [-0.2, 4.25], [-6.6, 4.0], [7.4, 3.9]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 5.07), this.pendantMat), a = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), this.pendantGlow);
      p.position.set(x, y + 2, -11); a.position.set(x, y, -10.95);
      p.renderOrder = a.renderOrder = -0.8;
      s.add(p, a);
    }
    this.wallGlow = new THREE.Mesh(new THREE.PlaneGeometry(26, 18), basic({ map: radial([[0, 'rgba(255,140,60,.5)'], [0.5, 'rgba(255,110,40,.16)'], [1, 'rgba(255,90,30,0)']]), blending: THREE.AdditiveBlending }));
    this.wallGlow.position.set(0, 1.5, -12.8); this.wallGlow.renderOrder = -1;
    this.switchMaps = [switchTexture(false), switchTexture(true)];
    this.wallSwitch = new THREE.Mesh(new THREE.PlaneGeometry(SWITCH_W, SWITCH_W * 1.5), basic({ map: this.switchMaps[1] }));
    this.wallSwitch.renderOrder = -1;
    // 어둠 속에서 위치를 알려 주는 표시등
    this.led = new THREE.Mesh(new THREE.PlaneGeometry(SWITCH_W * 0.36, SWITCH_W * 0.36), basic({ map: radial([[0, 'rgba(255,190,110,1)'], [0.16, 'rgba(255,130,50,.95)'], [0.3, 'rgba(255,100,30,.28)'], [1, 'rgba(255,90,20,0)']], 64), blending: THREE.AdditiveBlending }));
    this.led.renderOrder = 0;
    s.add(this.wall, this.wallGlow, this.wallSwitch, this.led);
  }

  buildLights() {
    const s = this.scene;
    this.key = new THREE.SpotLight('#ffe2bd', 260, 30, 0.6, 0.8, 2);
    this.key.position.set(4.2, 8.5, 4.5); this.key.target.position.set(0, 0.5, 0);
    this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.02; this.key.shadow.radius = 4;
    this.key.shadow.camera.near = 3; this.key.shadow.camera.far = 18;
    this.moon = new THREE.DirectionalLight('#7f9fe0', 0.1); this.moon.position.set(-6, 6, -4);
    // 크림과 테이블에 되튄 촛불 빛
    this.bounce = new THREE.HemisphereLight('#ffb070', '#c8652c', 0);
    s.add(this.key, this.key.target, this.moon, this.bounce);
    // 촛불 빛: 그림자용 1개 + 사분면별 4개 + 손에 든 불 1개. 개수를 고정해 셰이더 재컴파일을 막는다.
    const pt = () => { const l = new THREE.PointLight('#ff9a45', 0, 0, 2); s.add(l); return l; };
    this.main = pt(); this.main.castShadow = true;
    this.main.shadow.mapSize.set(512, 512); this.main.shadow.bias = -0.004; this.main.shadow.normalBias = 0.03; this.main.shadow.radius = 5; this.main.shadow.camera.near = 0.05; this.main.shadow.camera.far = 12;
    this.quads = [pt(), pt(), pt(), pt()];
    this.hand = pt();
  }

  /** 케이크를 조금씩 만든다. 끝까지 돌리면 this.cakes 에 들어간다 */
  *bake(id) { const c = yield* CAKES[id](); this.soot.coat(c.group, true); this.cakes[id] = c; }

  setCake(id) {
    this.cake?.removeFromParent();
    if (!this.cakes[id]) for (const _ of this.bake(id));
    const c = this.cakes[id];
    this.cakeId = id;
    this.cake = c.group; this.cake.position.y = CAKE.baseY;
    this.dirty = true;
    this.scene.add(this.cake);
    this.holes.material.color.set(c.hole);
  }

  /** 고르는 순간 멈칫하지 않도록 케이크를 미리 만들고 셰이더까지 준비한다 */
  async prepare(id) {
    if (this.cakes[id]) return;
    let from = performance.now(), work = 0;
    for (const _ of this.bake(id)) {
      const took = performance.now() - from;
      if (took < 6) continue; // 한 번에 이만큼(ms)씩만 하고 화면에 양보한다
      work += took; await new Promise((r) => setTimeout(r, 16));
      if (this.cakes[id]) return; // 그사이 이 케이크를 골라 이미 만들었다
      from = performance.now();
    }
    await this.renderer.compileAsync(this.cakes[id].group, this.camera, this.scene);
    return `build=${Math.round(work)}`;
  }

  /** 초가 꽂힌 자리의 구멍 */
  setHoles(list) {
    const m = this.holes; m.count = list.length; m.instanceMatrix.needsUpdate = true;
    list.forEach((c, i) => m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(c.home.x, this.topAt(c.home.x, c.home.z) + 0.004, c.home.z)));
  }

  topAt(x, z) { return CAKE.baseY + this.cakes[this.cakeId].top(x, z); }

  resize(w, h, bottom = 0) {
    const small = Math.min(w, h) < 600;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 2 : 1.75) * (this.quality ?? 1));
    this.renderer.setSize(w, h, false);
    this.w = w; this.h = h; this.bottom = bottom;
    this.placeSwitch();
  }

  /** 90프레임마다 평균 fps 를 받아 해상도를 조절한다. 잠깐 멈칫한 것에 속지 않게 두 번 이어서 느릴 때만 낮춘다 */
  tune(fps) {
    if (this.tuned) return;
    if (this.quality) { // 낮춰 본 결과
      if (fps < this.before * 1.2) this.quality = 1;
      this.tuned = true;
    } else if (fps >= 45) { this.before = 0; return; }
    else if (!this.before) { this.before = fps; return; }
    else { this.before = fps; this.quality = 0.75; }
    this.resize(this.w, this.h, this.bottom);
  }

  /** 첫 장면에서는 화면 비율과 상관없이 오른쪽 위에 보이도록 기본 시점에서 역산한다 */
  placeSwitch() {
    this.aim(0, PITCH, this.clearance);
    const p = new THREE.Vector3(Math.min(0.56, 0.56 * (this.h / this.w)), 0.87, 0.5).unproject(this.camera).sub(this.camera.position);
    p.multiplyScalar((-12.85 - this.camera.position.z) / p.z).add(this.camera.position);
    this.wallSwitch.position.copy(p);
    this.led.position.set(p.x, p.y - SWITCH_W * 0.53, p.z + 0.01);
    this.placeCamera(0);
  }

  /** 처음 시점으로 돌아간다 */
  home() { this.yawT = 0; this.pitchT = PITCH; }

  /** 월드 좌표의 화면 위치(px) */
  screen(v) { const s = at.copy(v).project(this.camera); return { x: ((s.x + 1) / 2) * this.w, y: ((1 - s.y) / 2) * this.h }; }

  /** 카메라에서 1 만큼 떨어진 길이 1 의 화면 크기. 화면 높이 h 의 단위를 따른다 */
  focal(h = this.h) { return (this.zoom * h) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)); }

  /** 스위치의 화면 위치(px). 투명한 버튼을 겹쳐 두는 데 쓴다. */
  switchRect() {
    const [a, b] = [[-0.36, 0.6], [0.36, -0.6]].map(([x, y]) => this.screen(this.wallSwitch.localToWorld(new THREE.Vector3(x, y, 0).multiplyScalar(SWITCH_W))));
    const w = Math.max(48, b.x - a.x), h = Math.max(48, b.y - a.y); // 작게 보여도 손가락으로 누를 크기는 지킨다
    return { x: (a.x + b.x - w) / 2, y: (a.y + b.y - h) / 2, w, h };
  }

  /** 손에 든 것이 있으면(at) 손가락을 중심으로 조금 확대하고, 움직이는 쪽의 가려진 부분을 보여 준다. 천천히 움직일 때는 세밀하게 맞추는 중이므로 덜 따라간다 */
  look(dt, at) {
    this.moving = false;
    if (at?.still) return;
    const from = at && this.held ? this.eye : at;
    this.held = !!at;
    if (at) this.eye = at; else this.vx = this.vy = 0;
    const { w, h, pan, eye } = this, to = at && !this.calm.matches ? ZOOM : 1, old = this.zoom;
    if (old === 1 && to === 1) return;
    const { x, y } = pan;
    const z = (this.zoom = Math.abs(to - old) < 0.002 ? to : damp(old, to, 5, dt));
    pan.x += eye.x * (1 / old - 1 / z); pan.y += eye.y * (1 / old - 1 / z);
    if (at) {
      this.vx = damp(this.vx, (at.x - from.x) / dt, 12, dt); this.vy = damp(this.vy, (at.y - from.y) / dt, 12, dt);
      const follow = at.keep ? 0 : FOLLOW * smooth(40, 260, Math.hypot(this.vx, this.vy)) * dt;
      pan.x += this.vx * follow; pan.y += this.vy * follow;
      const push = (n) => clamp(n / EDGE), go = (PAN * dt) / z;
      pan.x += (push(eye.x - w + EDGE) - push(EDGE - eye.x)) * go;
      pan.y += (push(eye.y - h + EDGE) - push(EDGE - eye.top)) * go;
      if (at.keep) pan.x = damp(pan.x, Math.max(pan.x, at.keep / old + x - w / z), 8, dt);
    }
    pan.x = clamp(pan.x, 0, w - w / z); pan.y = clamp(pan.y, 0, h - h / z);
    this.moving = Math.abs(z - old) > 0.001 || Math.hypot(pan.x - x, pan.y - y) > 0.3;
  }

  /** 아래쪽 버튼에 가리지 않는 화면 높이의 비율 */
  get clearance() { return Math.max(0.35, 1 - this.bottom / this.h); }

  placeCamera(dt) {
    this.usable = damp(this.usable ?? this.clearance, this.clearance, 5, dt);
    this.yaw = damp(this.yaw, this.yawT, 9, dt); this.pitch = damp(this.pitch, this.pitchT, 9, dt);
    this.aim(this.yaw, this.pitch, this.usable, this.zoom, this.pan);
  }

  /** 시점 상태는 그대로 두고 카메라만 놓는다 */
  aim(yaw, pitch, usable, zoom = 1, pan = { x: 0, y: 0 }) {
    const c = this.camera, asp = this.w / this.h, tan = Math.tan((c.fov * Math.PI) / 360), cp = Math.cos(pitch);
    // 가장 가까이 갈 수 있는 거리: 접시 폭(약 4.5)과, 초 끝부터 성냥을 긋는 손가락까지의 높이가 모두 들어온다
    const close = Math.max(5.05 / (2 * tan * asp), 5.8 / (2 * tan * usable)) + 0.9;
    // 가로 화면에서는 음식이 잘리지 않고 양 끝에 빈 테이블만 남는 거리까지 물러난다
    const all = FOOD.near + FOOD.half / (tan * asp), dist = lerp(close, Math.max(close, all), smooth(1, 1.4, asp));
    // 가로 화면에서도 성냥갑 아래에 손가락이 내려갈 자리를 남긴다: 가운데에서 손가락까지의 길이에 여백 0.08 을 더해 아래 절반을 넘는 만큼 내린다
    const k = 1 / (2 * tan * (dist - STRIKE.near)), drop = STRIKE.down * k + Math.max(SHOW / this.h, STRIKE.grip * k) + 0.08 - 0.5;
    c.position.set(Math.sin(yaw) * cp * dist, LOOK + Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist);
    c.aspect = asp;
    c.lookAt(0, LOOK, 0);
    c.setViewOffset(this.w, this.h, pan.x, pan.y + this.h * (Math.max((1 - usable) / 2 - 0.055, drop) + (this.jolt || 0)), this.w / zoom, this.h / zoom);
    c.updateMatrixWorld();
  }

  update(dt, t, candles, handFlame) {
    this.placeCamera(dt);
    this.room = damp(this.room, this.on ? 1 : 0, this.on ? 9 : 12, dt);
    const room = this.room, dark = 1 - room;

    const q = this.quads.map(() => ({ p: 0, x: 0, y: 0, z: 0 }));
    let P = 0, x = 0, y = 0, z = 0;
    for (const c of candles) {
      const f = c.flame, p = f.power || 0;
      if (!p) continue;
      const k = q[(f.pos.x > 0 ? 1 : 0) + (f.pos.z > 0 ? 2 : 0)];
      k.p += p; k.x += f.pos.x * p; k.y += f.pos.y * p; k.z += f.pos.z * p;
      P += p; x += f.pos.x * p; y += f.pos.y * p; z += f.pos.z * p;
    }
    const total = P < 5 ? Math.pow(P, 0.72) : 3.19 * Math.pow(P / 5, 0.4), gain = lerp(1.0, 2.3, dark);
    q.forEach((k, i) => {
      const l = this.quads[i];
      l.intensity = P ? (total * (k.p / P) * gain) * 0.62 : 0;
      if (k.p) l.position.set(k.x / k.p, k.y / k.p + 0.1, k.z / k.p);
    });
    this.main.intensity = total * gain * 0.55;
    if (P) this.main.position.set(x / P + Math.sin(t * 7.3) * 0.012 + 0.05, y / P + 0.22 + Math.sin(t * 9.1) * 0.012, z / P + Math.cos(t * 6.1) * 0.012 + 0.05);
    const hp = handFlame.power;
    this.hand.intensity = hp * gain * 1.1;
    if (hp) this.hand.position.copy(handFlame.pos);

    this.bounce.intensity = total * (0.03 + 0.11 * dark);
    this.key.intensity = 250 * room;
    // 방 조명 그림자는 장면이 바뀌었을 때만, 촛불 그림자는 세 프레임에 한 번 그린다
    this.frame = (this.frame || 0) + 1;
    // 화면이 움직이는 동안에는 끊겨 보이지 않게 그림자를 드문드문 그린다
    const keyNow = room > 0.01 && (this.moving ? this.dirty && this.frame % 12 === 0 : this.dirty || this.frame % 120 === 0);
    this.key.shadow.autoUpdate = this.main.shadow.autoUpdate = false;
    this.key.shadow.needsUpdate = keyNow;
    this.main.shadow.needsUpdate = !keyNow && P > 0 && (this.moving ? this.frame % 12 === 6 : this.frame % 3 === 0);
    this.props.cast(keyNow);
    if (keyNow) this.dirty = false;
    this.scene.environmentIntensity = 0.42 * room + 0.012 + Math.min(0.05, total * 0.008);
    // 불꽃이 터지면 창으로 들어온 빛이 방을 잠깐 물들인다
    this.fireworks.update(dt, this.camera, this.renderer.domElement.height * this.zoom);
    const f = this.fireworks.flash, glow = Math.max(f.r, f.g, f.b) * dark;
    this.moon.intensity = 0.05 + dark * 0.13 + glow * 0.75;
    this.tint ||= new THREE.Color();
    this.moon.color.set('#7f9fe0');
    if (glow > 0.01) this.moon.color.lerp(this.tint.copy(f).multiplyScalar(1 / Math.max(f.r, f.g, f.b)), Math.min(0.85, glow * 1.5));
    // 눈이 어둠에 적응하는 느낌
    this.exposure = damp(this.exposure, this.on ? 0.95 : 1.3, this.on ? 6 : 0.9, dt);
    this.renderer.toneMappingExposure = this.exposure;
    this.wall.material.color.setScalar(0.8 * room + 0.03);
    this.wallSwitch.material.map = this.switchMaps[this.on ? 1 : 0];
    this.wallSwitch.material.color.setScalar(0.9 * room + 0.075 + Math.min(0.12, (total + hp) * 0.02) * dark);
    this.led.material.opacity = dark;
    this.props.update(room, total + hp, this.main.position, this.camera);
    this.city.uLevel.value = 0.72 + 0.28 * dark + glow * 0.22;
    this.frameMat.color.setScalar(0.85 * room + 0.05 + Math.min(0.1, (total + hp) * 0.018) * dark);
    this.pendantMat.color.setScalar(room + 0.05);
    this.plantMat.color.setScalar(0.85 * room + 0.05 + Math.min(0.12, (total + hp) * 0.02) * dark);
    this.pendantGlow.opacity = room;
    this.wallGlow.material.opacity = Math.min(0.5, (total + hp) * 0.075) * (0.15 + 0.85 * dark);
    this.renderer.render(this.scene, this.camera);
    return dark;
  }
}
