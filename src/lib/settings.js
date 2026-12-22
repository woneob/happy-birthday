import { AGE, CAKE_LIST, SONGS } from './catalog.js';

const NAME_MAX = 10;
export const DEFAULTS = { to: '', age: AGE, cake: CAKE_LIST[0].id, song: SONGS[0].id };

/** 이름 다듬기: 자모가 풀린 한글을 합치고, 보이지 않는 글자를 빼고, 글자 수를 제한한다 */
export const cleanName = (s) => [...String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cs}\uFFFD\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, '').trim()].slice(0, NAME_MAX).join('').trim();

/** 1~99살이면 숫자, 아니면 undefined */
export const parseAge = (v) => (/^\d{1,2}$/.test(v) && Number(v) > 0 ? Number(v) : undefined);

/** 값마다 올바른지 보고, 아니면 undefined */
const parse = {
  to: (v) => cleanName(v),
  age: parseAge,
  cake: (v) => CAKE_LIST.find((c) => c.id === v)?.id,
  song: (v) => SONGS.find((c) => c.id === v)?.id,
};
const KEYS = Object.keys(parse);

/** 주소에 설정이 하나라도 있으면 주소만 따르고, 없으면 이 기기에 저장된 값을 쓴다. saved: 키로 저장된 값을 읽는 함수 */
export function readSettings(search, saved = () => null) {
  const q = new URLSearchParams(search), linked = KEYS.some((k) => q.has(k)), out = {};
  for (const k of KEYS) { const v = linked ? q.get(k) : saved(k); out[k] = (v == null ? undefined : parse[k](v)) ?? DEFAULTS[k]; }
  return out;
}

/** 설정을 담은 주소. 메신저가 링크를 중간에 끊거나 바꾸지 않도록 특수문자까지 모두 인코딩한다 */
export function settingsUrl(base, s) {
  const url = new URL(base), encode = (v) => encodeURIComponent(v).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  for (const k of KEYS) url.searchParams.delete(k);
  const rest = url.searchParams.toString();
  url.search = [...KEYS.filter((k) => k !== 'to' || s.to).map((k) => `${k}=${encode(s[k])}`), ...(rest ? [rest] : [])].join('&');
  url.hash = '';
  return url.href;
}
