import { Sound } from './audio.js';
import { call } from './call.js';
import { cleanName, parseAge, readSettings, settingsUrl } from './settings.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 개인정보 보호 모드 */ } },
};

/** 하단 아이콘 바와 레이어. onCake 는 케이크를 고를 때 불린다. */
export function setupUI({ onCake, onCount, onName, onSong, onPreview }) {
  const sound = new Sound();
  // 주소에 담긴 설정으로 시작한다. 바꾸면 주소도 함께 바뀌어, 그대로 복사하거나 새로고침해도 이어진다
  const state = { sound, ...readSettings(location.search, store.get) };
  for (const key of ['cake', 'song']) $$(`input[name=${key}]`).find((i) => i.value === state[key]).checked = true;
  const address = () => settingsUrl(location.href, state);
  let later;
  const sync = () => { clearTimeout(later); try { history.replaceState(history.state, '', address()); } catch { /* 사파리는 짧은 시간에 너무 자주 바꾸면 막는다 */ } };
  /** 값을 바꾸고 기기와 주소에 남긴다. 글자를 치는 동안에는 잠깐 모았다가 한 번에 한다 */
  const change = (key, value) => { state[key] = value; store.set(key, value); clearTimeout(later); later = setTimeout(sync, 250); };

  $$('input[name=cake]').forEach((i) => i.addEventListener('change', () => { change('cake', i.value); onCake(i.value); }));
  // 탭으로 골랐을 때만 닫는다 (키보드 방향키로 훑는 중에는 열어 둔다)
  $('.cakes').addEventListener('click', (e) => { if (e.target.closest('label') && e.target.tagName !== 'INPUT' && e.detail) setTimeout(() => $('#cakes').hidePopover(), 160); });
  $$('input[name=song]').forEach((i) => i.addEventListener('change', () => { change('song', i.value); onSong(i.value); sound.ready(i.value).catch(() => {}); }));

  // 이름: 치는 대로 카드에 쓰일 인사말을 보여 준다
  const name = $('#name'), greet = $('#greet');
  const showName = () => { const { to, wish } = call(state.to); greet.textContent = `${to} ${wish}`.trim(); };
  name.value = state.to; showName();
  name.addEventListener('input', () => { const to = cleanName(name.value); if (to === state.to) return; change('to', to); showName(); onName(to); });
  name.addEventListener('change', () => { name.value = state.to; }); // 넘친 글자는 다 치고 나서 자른다. 한글 조합을 끊지 않기 위해서다

  // 나이: 긴 초는 10살, 짧은 초는 1살이라 나이 하나로 초가 정해진다
  const age = $('#age');
  const showAge = () => {
    const long = Math.floor(state.age / 10), short = state.age % 10;
    state.count = { long, short };
    $('#sticks').textContent = [long && `긴 초 ${long}개`, short && `짧은 초 ${short}개`].filter(Boolean).join(', ');
  };
  age.value = state.age; showAge();
  let typing;
  const setAge = () => { clearTimeout(typing); const n = parseAge(age.value); if (!n || n === state.age) return; change('age', n); showAge(); onCount(); };
  // 두 자리를 다 칠 때까지 잠깐 기다린다. 36을 칠 때 초가 3개로 바뀌었다 다시 꽂히지 않는다
  age.addEventListener('input', () => { const only = age.value.replace(/\D/g, '').slice(0, 2); if (only !== age.value) age.value = only; clearTimeout(typing); typing = setTimeout(setAge, only.length > 1 ? 150 : 700); });
  age.addEventListener('focus', () => age.select());
  age.addEventListener('blur', () => { setAge(); age.value = state.age; }); // 비우거나 0이면 원래 나이로

  // 화면 키보드가 올라오면 그만큼 창을 올린다
  const view = window.visualViewport, fields = [name, age], keys = (px) => document.documentElement.style.setProperty('--keys', `${px.toFixed(0)}px`);
  const lift = () => keys(fields.includes(document.activeElement) ? Math.max(0, document.documentElement.clientHeight - view.height - view.offsetTop) : 0);
  if (view) for (const e of ['resize', 'scroll']) view.addEventListener(e, lift);
  for (const f of fields) {
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) f.blur(); });
    f.addEventListener('blur', (e) => { if (fields.includes(e.relatedTarget)) return; keys(0); scrollTo(0, 0); });
  }

  // 미리듣기: 한 번에 한 곡, 레이어를 닫으면 멈춘다
  let current = null;
  const reset = () => { current?.setAttribute('aria-pressed', 'false'); current?.removeAttribute('aria-busy'); current = null; };
  const stop = () => { if (current) { reset(); sound.stop(0.3); } };
  $$('.play').forEach((b) => b.addEventListener('click', async () => {
    const again = current === b;
    stop();
    if (again) return;
    current = b; $('#song-error').hidden = true;
    b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-busy', 'true');
    try {
      sound.unlock(); onPreview();
      await sound.play(b.dataset.song, 0, () => { if (current === b) reset(); });
    } catch (e) {
      console.warn('미리듣기 실패:', e.message);
      if (current === b) { reset(); $('#song-error').textContent = '음악을 불러오지 못했어요. 잠시 뒤 다시 눌러주세요.'; $('#song-error').hidden = false; }
    }
    b.removeAttribute('aria-busy');
  }));
  state.stopPreview = stop;
  $('#songs').addEventListener('toggle', (e) => { if (e.newState === 'closed') stop(); });

  // 공유하기: 휴대폰이든 데스크톱이든 기본 공유 창을 띄우고, 없으면 링크를 복사한다
  const toast = $('#toast'); let hide;
  const say = (text) => { toast.textContent = text; toast.classList.add('on'); clearTimeout(hide); hide = setTimeout(() => toast.classList.remove('on'), 2600); };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* http 주소이거나 권한이 없다 */ }
    const t = Object.assign(document.createElement('textarea'), { value: text, readOnly: true }); t.className = 'copy';
    document.body.append(t); t.select(); t.setSelectionRange(0, text.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* 지원하지 않는다 */ }
    t.remove(); return ok;
  };
  $('.share').addEventListener('click', async () => {
    document.activeElement?.blur(); sync(); state.closeSheets(); // 치던 값까지 담는다
    const url = address(), data = { title: '생일 케이크', text: state.to ? `${state.to}, 생일 케이크가 도착했어요 🎂` : '생일 케이크가 도착했어요 🎂', url };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    if (await copy(url)) say('링크를 복사했어요.'); else prompt('이 링크를 복사해서 보내주세요.', url);
  });

  // 버튼이 열린 상태를 스스로 드러내도록
  $$('.sheet').forEach((s) => s.addEventListener('toggle', (e) => $(`[popovertarget=${s.id}]`).setAttribute('aria-expanded', e.newState === 'open')));

  const hint = $('#hint');
  state.hint = (text) => { if (hint.dataset.text === text) return; hint.dataset.text = text; if (text) hint.textContent = text; hint.classList.toggle('on', !!text); };

  const finger = $('#finger'), still = matchMedia('(prefers-reduced-motion: reduce)');
  // 성냥을 들어 긋는 '2' 모양 길. 천천히 돌아 내려와 잠깐 멈췄다가 빠르게 긋는다
  let shape = '', swing = null;
  const swoop = ({ turn: [cx, cy], dx, dy, grip }) => {
    const key = [cx, cy, dx, dy].map((n) => Math.round(n / 3)).join();
    if (key === shape) return;
    shape = key;
    finger.style.setProperty('--grip', `${grip.toFixed(0)}px`);
    const N = 14, top = -74, side = cx + 62, pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N, s = 1 - t; pts.push([3 * s * t * t * side + t * t * t * cx, 3 * s * s * t * top + 3 * s * t * t * top + t * t * t * cy]); }
    pts.push([dx, dy]);
    const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const start = swing?.currentTime ?? 0;
    swing?.cancel(); swing = null;
    if (still.matches) return;
    const hand = [{ offset: 0, opacity: 0, p: 0 }, { offset: 0.07, opacity: 1, p: 0 }];
    for (let i = 1; i <= N; i++) { const t = len[i] / len[N]; hand.push({ offset: 0.12 + 0.4 * (t - Math.sin(t * 6.283) / 6.283 * 0.5), opacity: 1, p: i }); }
    hand.push({ offset: 0.58, opacity: 1, p: N }, { offset: 0.64, opacity: 1, p: N + 1 }, { offset: 0.84, opacity: 1, p: N + 1 }, { offset: 0.92, opacity: 0, p: N + 1 }, { offset: 1, opacity: 0, p: N + 1 });
    swing = finger.querySelector('.move').animate(hand.map(({ offset, opacity, p }) => ({ offset, opacity, transform: `translate(${pts[p][0]}px,${pts[p][1]}px)` })), { duration: 2700, iterations: Infinity });
    swing.currentTime = start;
  };
  state.finger = (cue) => {
    const mode = cue ? cue.mode : '';
    if (finger.dataset.mode !== mode) { finger.dataset.mode = mode; if (mode !== 'light') { swing?.cancel(); swing = null; shape = ''; } }
    if (!cue) return;
    if (mode === 'light') swoop(cue);
    const css = `translate(${cue.x.toFixed(1)}px,${cue.y.toFixed(1)}px)`;
    if (finger.style.transform !== css) { finger.style.transform = css; finger.style.setProperty('--dx', `${cue.dx.toFixed(0)}px`); finger.style.setProperty('--dy', `${cue.dy.toFixed(0)}px`); }
  };

  const beyond = $('#beyond');
  state.beyond = (to) => {
    beyond.classList.toggle('on', !!to); beyond.inert = !to;
    if (to) beyond.style.transform = `translate(${to.x.toFixed(1)}px,${to.y.toFixed(1)}px) rotate(${to.turn.toFixed(3)}rad)`;
  };

  const breeze = $('#breeze'), blow = $('#blow');
  state.breeze = (at) => { breeze.classList.toggle('on', !!at); if (at) breeze.style.transform = `translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`; };
  state.blowButton = (on) => { if (blow.hidden === on) blow.hidden = !on; };

  /** 열린 레이어를 닫고, 닫은 것이 있으면 true */
  state.closeSheets = () => { const open = $$('.sheet:popover-open'); open.forEach((s) => s.hidePopover()); return open.length > 0; };
  return state;
}
