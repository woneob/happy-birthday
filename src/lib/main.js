import * as THREE from 'three';
import { Stage } from './stage.js';
import { Candle, layout } from './candle.js';
import { Match } from './match.js';
import { halo } from './flame.js';
import { Particles } from './particles.js';
import { CAKE } from './cake.js';
import { setupUI } from './ui.js';
import { Card } from './card.js';
import { Blaze } from './blaze.js';
import { CakeSwap } from './swap.js';
import { Hand } from './hand.js';
import { CAKE_LIST } from './catalog.js';
import { clamp, pause } from './util.js';

const T0 = performance.now(), marks = [];
const mark = (n) => marks.push(`${n}=${Math.round(performance.now() - T0)}`);
const bar = document.querySelector('#loading progress'), images = { loaded: 0, total: 0 };
THREE.DefaultLoadingManager.onStart = THREE.DefaultLoadingManager.onProgress = (_, loaded, total) => Object.assign(images, { loaded, total });
const texturesReady = new Promise((r) => { THREE.DefaultLoadingManager.onLoad = r; });
const canvas = document.querySelector('#stage');
const stage = new Stage(canvas);
mark('stage');
const particles = new Particles(stage.scene);
const match = new Match(stage.scene);
// 소리가 아직 허용되지 않았을 때 예약해 두면 나중에 한꺼번에 터지므로 그냥 넘긴다
const play = (name) => { if (ui.sound.ctx?.state === 'running') ui.sound[name](); };
const fx = { particles, sound: play };
let recount = false;
const ui = setupUI({ onCake: (id) => { ui.sound.unlock(); hand.reset(); swap.to(id); }, onCount: () => { recount = true; }, onName: (to) => card.address(to), onSong: (id) => { if (id === 'none') hush(); }, onPreview: () => cutIn() });
stage.setCake(ui.cake);
const candles = [];
const newCandle = (c, n) => new Candle(stage.scene, c.long, c.x, c.z, CAKE.topY, c.long ? n : n + 3);
/** 고른 개수대로 초를 맞춘다. 있던 초는 불이 붙은 채로 자리만 옮긴다 */
function arrange(first) {
  const old = { true: candles.filter((c) => c.long), false: candles.filter((c) => !c.long) }, n = { true: 0, false: 0 }, moved = [];
  const next = layout(ui.count.long, ui.count.short).map((p) => {
    let c = old[p.long].shift();
    if (!c) { c = newCandle(p, n[p.long]); if (!first) { c.group.position.y += 1.6 + Math.random() * 0.5; moved.push(c); } }
    else if (Math.hypot(c.home.x - p.x, c.home.z - p.z) > 0.01) { c.home.x = p.x; c.home.z = p.z; moved.push(c); }
    n[p.long]++;
    return c;
  });
  candles.splice(0, candles.length, ...next);
  stage.setHoles(candles);
  halo.gain = Math.min(1, Math.pow(5 / candles.length, 0.9));
  if (!first) hand.settle(moved, [...old.true, ...old.false]);
}
arrange(true);
if (import.meta.env.DEV) window.__swap = () => swap;
const swap = new CakeSwap(stage, candles, () => { ui.sound.thud(); navigator.vibrate?.(30); });
const hand = new Hand(stage, match, candles, fx);
if (import.meta.env.DEV) Object.assign(window, { __hand: hand, __frame: (t) => frame(t) });
const blaze = new Blaze(stage, match);
if (import.meta.env.DEV) window.__blaze = blaze;
const card = new Card(stage, ui.to);
card.onOpen = () => { ui.closeSheets(); ui.sound.unlock(); play('slide'); };
card.onClose = () => play('slide');
if (import.meta.env.DEV) window.__card = card;
mark('cake');

const resize = () => stage.resize(innerWidth, innerHeight, 90);
addEventListener('resize', resize); resize();
const light = document.querySelector('#light');
let songOver = false, had = false, turns = 0, darkAt = 0, over = () => {};
// 음악 없음: 노래 대신 20초 동안 불꽃놀이만 하고, 그 뒤는 노래가 끝났을 때와 같다
const QUIET = 20000;
const silent = () => setTimeout(over, QUIET);
/** 노래가 나오는 중에 음악 없음을 고르면 노래만 잦아든다 */
const hush = () => { ui.stopPreview(); if (stage.on || songOver) return; ui.sound.stop(1.2); silent(); };
/** 노래가 나오는 중에 미리듣기를 하면 노래는 거기서 끝난다. 뒤는 음악 없음일 때처럼 이어 간다 */
const cutIn = () => { if (!stage.on && !songOver) silent(); };
light.addEventListener('click', () => {
  ui.stopPreview(); ui.closeSheets();
  stage.on = !stage.on; light.setAttribute('aria-pressed', stage.on);
  ui.sound.unlock(); ui.sound.click();
  songOver = false; darkAt = performance.now();
  if (stage.on) { ui.sound.stop(1.2); stage.fireworks.stop(); return; }
  // 불이 꺼지면 노래와 함께 창밖에서 불꽃놀이가 시작되고, 노래가 끝나면 잦아든다
  stage.fireworks.start();
  const turn = ++turns; over = () => { if (turn === turns && !stage.on) { songOver = true; stage.fireworks.stop(); } };
  if (ui.song === 'none') silent();
  else ui.sound.play(ui.song, 0.6, over).catch((e) => { console.warn('노래 재생 실패:', e.message); over(); });
  listen(); // 시작할 때 켜지 못했거나 도중에 끊겼으면 다시 켠다
});
/** 마이크를 켠다. 노래 도중에 켜면 아이폰에서 소리가 끊기므로 시작할 때 켜서 그대로 둔다. 거절했으면 다시 묻지 않는다 */
function listen() {
  if (ui.sound.mic === 'denied') return;
  ui.sound.openMic().then((mic) => { if (import.meta.env.DEV) window.__send(`mic ${mic} secure=${isSecureContext} ctx=${ui.sound.ctx.state} rate=${ui.sound.ctx.sampleRate}`); });
}
// 브라우저는 화면을 한 번 눌러야 소리를 허락한다. 첫 성냥 소리부터 나도록 여기서 켠다
const start = document.querySelector('#start');
start.querySelector('button').addEventListener('click', () => { start.close(); ui.sound.unlock(); listen(); ui.sound.ready(ui.song).catch(() => {}); });

const ANSWER = 4000; // 마이크 권한 창에 답이 없으면 이만큼(ms) 기다렸다가 버튼을 보인다
// 마이크를 못 쓰면 버튼을 꾹 누르는 동안 점점 세게 분다
const puffer = document.querySelector('#blow');
let pressing = false, press = 0;
puffer.addEventListener('pointerdown', (e) => { pressing = true; puffer.setPointerCapture(e.pointerId); });
for (const n of ['pointerup', 'pointercancel', 'blur']) puffer.addEventListener(n, () => { pressing = false; });
puffer.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pressing = true; } });
puffer.addEventListener('keyup', () => { pressing = false; });

const wind = new THREE.Vector2(), gust = new THREE.Vector2(), ahead = new THREE.Vector3();
/** 보는 사람 쪽에서 케이크로 부는 바람. 세기 0..1 */
function blow(dt) {
  const heard = ui.sound.wind(dt); // 방이 밝을 때도 주변 소음을 익혀 둔다
  press = pressing ? Math.min(1, press + dt / 1.1) : Math.max(0, press - dt * 5);
  const v = Math.max(stage.on ? 0 : heard, press);
  stage.camera.getWorldDirection(ahead).setY(0).normalize();
  wind.set(ahead.x, ahead.z).multiplyScalar(v);
}
/** 초마다 닿는 바람이 다르다: 뒤쪽은 약하고, 숨결은 고르지 않게 흔들린다 */
function reach(c, i, t) {
  const back = c.home.x * ahead.x + c.home.z * ahead.z;
  return gust.copy(wind).multiplyScalar(1.4 - 0.2 * (back + 0.9) + 0.18 * Math.sin(t * 6.3 + i * 2.1) * Math.sin(t * 2.7 + i));
}
// iOS 는 길게 누르면 텍스트 선택·돋보기를 띄우므로 캔버스의 기본 터치 동작을 막는다
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
addEventListener('contextmenu', (e) => { if (!e.target.closest?.('input')) e.preventDefault(); });
let drag = null, pointer = null;
const ray = new THREE.Raycaster(), calm = matchMedia('(prefers-reduced-motion: reduce)');
/** 손끝에 가장 먼저 닿는 음식이나 케이크를 살짝 튀긴다 */
function poke(x, y) {
  if (calm.matches) return;
  const { props, cake, camera } = stage, all = [...props.dishes, cake];
  ray.setFromCamera(new THREE.Vector2((x / stage.w) * 2 - 1, 1 - (y / stage.h) * 2), camera);
  let o = ray.intersectObjects(all, true)[0]?.object;
  while (o && !all.includes(o)) o = o.parent;
  if (!o || props.hops.has(o)) return;
  if (o === cake) { if (hand.returning.size) return; swap.poke(); } else props.poke(o);
  play('boing'); navigator.vibrate?.(12);
}
// 화살표를 누르면 스위치가 보이는 처음 자리로 돌아온다
document.querySelector('#beyond').addEventListener('click', () => { ui.closeSheets(); stage.home(); });
canvas.addEventListener('pointerdown', (e) => { 
  if (ui.closeSheets() || pointer !== null) return;
  pointer = e.pointerId; canvas.setPointerCapture(pointer);
  if (swap.busy || !hand.grab(e.clientX, e.clientY)) drag = [e.clientX, e.clientY, stage.yawT, stage.pitchT];
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointer) { if (e.pointerType === 'mouse') canvas.style.cursor = !swap.busy && hand.find(e.clientX, e.clientY) ? 'grab' : card.hit(e.clientX, e.clientY) ? 'pointer' : ''; return; }
  if (hand.busy) { canvas.style.cursor = 'grabbing'; hand.move(e.clientX, e.clientY); return; }
  if (!drag) return;
  stage.yawT = clamp(drag[2] - (e.clientX - drag[0]) * 0.006, -0.7, 0.7);
  stage.pitchT = clamp(drag[3] + (e.clientY - drag[1]) * 0.004, 0.14, 0.8);
});
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => { if (e.pointerId !== pointer) return;
  const tap = n === 'pointerup' && drag && !swap.busy && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 8;
  pointer = drag = null; canvas.style.cursor = ''; hand.release(); ui.sound.unlock();
  if (tap) { if (card.hit(e.clientX, e.clientY)) card.open(); else poke(e.clientX, e.clientY); }
});

// 불을 옮기는 안내는 이만큼(초) 진전이 없을 때만 보여 준다
const PATIENCE = 4;
let stuck = 0, before = '';
const known = { light: false, off: false, blow: false }; // 한 번 해 본 단계는 다시 안내하지 않는다 (새로고침하면 처음부터)

// 다음에 할 일을 움직이는 그림으로 알려 준다. 문구는 촛불을 불어 끄는 단계에만 쓴다
function guide(t) {
  const lit = candles.filter((c) => c.flame.lit).length, all = lit === candles.length, sw = stage.switchRect();
  const sx = sw.x + sw.w / 2, sy = sw.y + sw.h / 2, seen = sx > 10 && sx < innerWidth - 10 && sy > 10;
  const tap = seen ? { mode: 'switch', x: sx, y: sy, dx: 0, dy: 0 } : null;
  const quiet = swap.busy || drag;
  let hint = '', cue = null, beyond = null, breeze = false, button = false;
  if (stage.on && (all ? known.off : known.light)) { /* 이미 해 봤다 */ }
  else if (stage.on) {
    cue = all && !hand.busy ? tap : hand.cue();
    // 스위치가 화면 밖이면 그쪽 가장자리에서 바깥을 가리킨다
    if (all && !hand.busy && !seen) { const x = clamp(sx, 34, innerWidth - 34), y = clamp(sy, 34, innerHeight * 0.7); beyond = { x, y, turn: Math.atan2(sy - y, sx - x) }; }
    // 초가 하나 켜지거나 손에 든 것이 바뀌면 다시 지켜본다
    const now = `${lit}/${candles.length} ${hand.held ? (hand.held === match ? 'm' : candles.indexOf(hand.held)) : ''} ${!!hand.held?.flame.lit}`;
    if (now !== before) { before = now; stuck = t; }
    if ((cue?.mode === 'wick' || cue?.mode === 'pass') && t - stuck < PATIENCE) cue = null;
  } else if (lit) {
    const mic = ui.sound.mic;
    button = mic !== 'on' && (mic !== 'pending' || performance.now() - darkAt > ANSWER);
    if (songOver && !known.blow) { breeze = !hand.busy; hint = button ? '' : '입으로 바람을 불어 촛불을 끄세요.'; }
  } else if (had) known.blow = true;
  had = !stage.on && lit > 0; // 어두운 방에 촛불이 켜져 있었다
  if (all) known.light = true;
  if (!stage.on && lit) known.off = true;
  if (!button) pressing = false; // 누르고 있던 버튼이 사라지면 뗀 것으로 친다
  const hide = start.open || swap.busy || (!hand.held && stage.zoom !== 1); // 첫 안내창이 떠 있거나, 케이크를 바꾸거나, 화면이 되돌아오는 중
  ui.hint(hint); ui.finger(hide || (drag && cue?.mode !== 'switch') ? null : cue); ui.beyond(hide ? null : beyond); ui.blowButton(button);
  ui.breeze(breeze && !quiet && wind.length() < 0.1 ? stage.screen(ahead.set(0, CAKE.topY + 0.1, 0)) : null);
}

/** 성냥, 타는 카드, 타는 성냥갑의 불빛을 하나로 합친다 */
const sum = { power: 0, pos: new THREE.Vector3() };
function glow() {
  sum.power = 0; sum.pos.set(0, 0, 0);
  for (const f of [match.flame, card.burn.fire, blaze.fire]) if (f.power) { sum.power += f.power; sum.pos.addScaledVector(f.pos, f.power); }
  if (sum.power) sum.pos.divideScalar(sum.power);
  return sum;
}

let lightCss = '', last = performance.now(), dark = 0, frames = 0, slow = 0, tuneAt = 0, counted = 0, settled = false;
// 다른 탭에 다녀온 시간은 느린 것으로 치지 않는다
document.addEventListener('visibilitychange', () => { counted = 0; });
function frame(now) {
  frames++; if (now - last > 40) slow++;
  if (!settled || now - last > 500) counted = 0;
  if (counted++ === 0) tuneAt = now;
  else if (counted > 90) { stage.tune(90000 / (now - tuneAt)); counted = 0; }
  const dt = clamp((now - last) / 1000, 0.001, 0.05), t = now / 1000; last = now;
  if (recount && !swap.busy) { recount = false; arrange(); }
  swap.update(dt);
  if (stage.props.bounce(dt) && frames % 2 === 0) stage.dirty = true;
  stage.look(dt, hand.focus);
  hand.update(dt);
  ui.sound.keep(now);
  blow(dt);
  match.update(dt, t, wind, dark, fx);
  candles.forEach((c, i) => c.update(dt, t, reach(c, i, t), dark, fx));
  hand.touch(dt);
  stage.soot.update(dt, hand, candles, stage.camera, fx, wind);
  blaze.update(dt, t, hand, candles, wind, dark, fx);
  card.scorch(dt, t, hand.held?.flame, hand.held?.tip, wind, dark, fx);
  guide(t);
  particles.u.uScale.value = stage.focal(stage.renderer.domElement.height);
  particles.update(dt, t, wind);
  dark = stage.update(dt, t, candles, glow());
  if (stage.zoom === 1) { // 확대된 동안에는 겹쳐 둔 버튼을 누를 일이 없다
    card.update();
    const r = stage.switchRect();
    const css = `width:${r.w}px;height:${r.h}px;transform:translate(${r.x}px,${r.y}px)`;
    if (css !== lightCss) light.style.cssText = lightCss = css;
  }
}
// 셰이더 컴파일과 이미지 로딩을 기다린 뒤 보여 준다
stage.placeCamera(0.016);
const compiled = stage.renderer.compileAsync(stage.scene, stage.camera), programs = [...stage.renderer.info.programs];
// 다 받은 이미지와 컴파일이 끝난 셰이더의 개수만큼 막대를 채운다
const fill = () => { bar.max = images.total + programs.length; bar.value = images.loaded + programs.filter((p) => p.isReady()).length; };
const filling = setInterval(fill, 50);
await Promise.all([compiled, texturesReady]);
clearInterval(filling); fill();
mark('compiled');
await pause(30); // 첫 장면을 그리느라 멈추기 전에 다 찬 막대를 보여 준다
frame(performance.now()); mark('first');
document.documentElement.classList.add('ready');
start.showModal();
stage.renderer.setAnimationLoop(frame);
ui.sound.prefetch(ui.song).catch(() => {});
if (import.meta.env.DEV) { window.__stage = stage; window.__raycaster = () => new THREE.Raycaster(); }
const rest = stage.props.more();
(async () => {
  while (!rest.next().done) { stage.dirty = true; await pause(120); }
  for (const _ of card.dressing) await pause(30);
  for (const { id } of CAKE_LIST) { await pause(200); const took = await stage.prepare(id); if (import.meta.env.DEV && took) window.__send(`prepared ${id} ${took}`); }
})().catch((e) => console.warn('준비 실패:', e.message)).finally(() => { settled = true; }); // 미리 만드는 동안에는 속도를 재지 않는다

// 개발 중 휴대폰 상태 확인
if (import.meta.env.DEV) {
  if (!isSecureContext) { const a = document.querySelector('#secure'); a.href = `https://${location.hostname}:4323/`; a.hidden = false; }
  let peak = 0, loud = -200;
  setInterval(() => { peak = Math.max(peak, wind.length()); if (ui.sound.mic === 'on') loud = Math.max(loud, ui.sound.detector.level ?? -200); }, 50);
  setInterval(() => { if (ui.sound.mic === 'on') { const d = ui.sound.detector; window.__send(`blow wind=${peak.toFixed(2)} level=${loud.toFixed(0)} flat=${d.flat.toFixed(2)} floor=${d.floor.toFixed(0)} ctx=${ui.sound.ctx.state} lit=${candles.filter((c) => c.flame.lit).length}`); } peak = 0; loud = -200; }, 2000);
  canvas.addEventListener('webglcontextlost', () => window.__send('context lost'));
  let n = 0, lastFrames = 0, lastProbe = performance.now();
  const probe = () => {
    const gl = stage.renderer.getContext(), px = new Uint8Array(4), out = [];
    stage.renderer.render(stage.scene, stage.camera);
    for (const [x, y] of [[0.5, 0.5], [0.8, 0.9], [0.5, 0.25]]) { gl.readPixels(canvas.width * x, canvas.height * y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push([...px].join(',')); }
    window.__send(`probe ${++n} fps=${((frames - lastFrames) / ((performance.now() - lastProbe) / 1000)).toFixed(0)} [${marks.join(' ')}] q=${stage.quality ?? 1} before=${stage.before?.toFixed(0)} frames=${frames} slow=${slow} tris=${stage.renderer.info.render.triangles} canvas=${canvas.width}x${canvas.height} px=${out.join(' | ')} glerr=${gl.getError()} lost=${gl.isContextLost()} calls=${stage.renderer.info.render.calls} tex=${gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)} cam=${stage.camera.position.toArray().map((v) => v.toFixed(2))} room=${stage.room.toFixed(2)}`);
    lastFrames = frames; lastProbe = performance.now();
  };
  for (const s of [1.5, 5, 9]) setTimeout(probe, s * 1000);
}
