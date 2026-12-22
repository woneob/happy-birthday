import assert from 'node:assert';
import { call } from '../src/lib/call.js';

const same = {
  '생일 축하드려요': ['할아버지', '외할머니', '아버지', '큰이모부', '대리님', '김대리', '박과장', '팀장님', '선생님', '형님', '선배님', '김 샘', '할아버지!'],
  '생일 축하해요': ['엄마', '아빠', '이모', '외삼촌', '경민씨', '경민 씨', '선배', '여보'],
  '생일 축하해': ['수진 언니', '오빠', '지민이형', '준호 형', '형', '김 군', 'Tom', '경민!', '상무야!'],
};
const added = { 경민: '경민아', 수아: '수아야', 지민: '지민아', 서연이: '서연이야', 재형: '재형아', 김은형: '김은형아', 한샘: '한샘아', 지양: '지양아', 하군: '하군아', 자기: '자기야', '우리 딸': '우리 딸아', 친구: '친구야' };
for (const [wish, list] of Object.entries(same)) for (const s of list) assert.deepEqual(call(s), { to: s, wish });
for (const [a, to] of Object.entries(added)) assert.deepEqual(call(a), { to, wish: '생일 축하해' });
assert.equal(call('경민'.normalize('NFD')).to, '경민아'); // 맥·아이폰에서 자모가 풀려 들어오는 경우
console.log('부르는 말 통과');
