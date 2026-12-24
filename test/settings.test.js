import assert from 'node:assert/strict';
import { CAKE_LIST } from '../src/lib/catalog.js';
import { cleanName, DEFAULTS, readSettings, settingsUrl } from '../src/lib/settings.js';

const base = 'https://example.com/', round = (s) => readSettings(new URL(settingsUrl(base, s)).search);
// 어떤 이름이든 주소에 담았다 꺼내면 그대로다
for (const to of ['수아', '김 대리님', '할머니', "A&B=C#1", '100%', '1+1', "(엄마)'~*!", '가/나?다', '🎂생일🎉', '뷁쀍', 'José', '"<b>"']) {
  const s = { to, age: 7, cake: 'chocolate', song: 'leberch' }, url = settingsUrl(base, s);
  assert.deepEqual(round(s), s, to);
  assert.match(url, /^[\w:/.?=&%-]+$/, `주소에 안전한 글자만: ${url}`);
}
assert.equal(settingsUrl(base, { ...DEFAULTS, to: '수아' }), 'https://example.com/?to=%EC%88%98%EC%95%84&age=32&cake=strawberry&song=saavane');
assert.ok(!settingsUrl(base, DEFAULTS).includes('to='), '이름이 없으면 뺀다');
assert.equal(settingsUrl('https://example.com/?to=x&utm=1&age=3#top', { ...DEFAULTS, to: '나' }), 'https://example.com/?to=%EB%82%98&age=32&cake=strawberry&song=saavane&utm=1');
// 맥에서 자모가 풀려 온 이름, 인코딩하지 않은 주소, 깨진 주소
assert.equal(readSettings('?to=' + encodeURIComponent('수아'.normalize('NFD'))).to, '수아');
assert.equal(readSettings('?to=수아').to, '수아');
assert.equal(readSettings('?to=%EC%88').to, '');
assert.equal(readSettings('?to=%').to, '%');
for (const { id: cake } of CAKE_LIST) assert.equal(round({ ...DEFAULTS, cake }).cake, cake);
// 잘못된 값은 기본값
for (const age of ['0', '100', '-1', '3.5', 'abc', '', '1e1']) assert.equal(readSettings(`?age=${age}`).age, DEFAULTS.age, age);
assert.deepEqual(readSettings('?cake=pizza&song=zzz'), DEFAULTS);
assert.equal(readSettings('?song=none').song, 'none');
assert.equal(readSettings('?age=99').age, 99);
// 주소가 있으면 저장된 값은 쓰지 않는다
const saved = (k) => ({ to: '저장', age: '45', cake: 'chocolate', song: 'andriig' })[k];
assert.deepEqual(readSettings('', saved), { to: '저장', age: 45, cake: 'chocolate', song: 'andriig' });
assert.deepEqual(readSettings('?age=20', saved), { ...DEFAULTS, age: 20 });
assert.equal(cleanName('  가나다라마바사아자차카타  '), '가나다라마바사아자차');
assert.equal([...cleanName('🎂'.repeat(20))].length, 10);
console.log('설정 주소 통과');
