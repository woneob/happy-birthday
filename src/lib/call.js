// 이름 뒤에 부르는 말을 붙이고, 부르는 사람에 맞춰 말투를 고른다
// 경민 → 경민아 / 생일 축하해,  엄마 → 엄마 / 생일 축하해요,  대리님 → 대리님 / 생일 축하드려요

const PLAIN = '생일 축하해', POLITE = '생일 축하해요', HONOR = '생일 축하드려요';

/** 끝이 이 말이면 호칭으로 본다 (김대리, 외할머니, 수진 언니) */
const TITLES = [
  [HONOR, [
    '님', '어르신', '어른', '쌤',
    '할아버지', '할머니', '아버지', '어머니', '이모부', '고모부', '숙부', '숙모', '형부', '매형', '매부', '처형',
    '대리', '주임', '사원', '과장', '차장', '부장', '팀장', '파트장', '실장', '소장', '센터장', '사장', '대표', '이사', '상무', '전무', '회장', '원장', '점장',
    '선생', '교수', '박사', '코치', '감독', '작가', '기자', '변호사', '의사', '간호사', '목사', '신부',
  ]],
  [POLITE, ['씨', '엄마', '아빠', '할배', '할매', '이모', '고모', '삼촌', '선배', '여보', '매제', '처제', '처남', '올케', '아가씨', '며느리', '사위']],
  [PLAIN, ['오빠', '언니', '누나']],
];
/** 이름 끝 글자로도 흔해서(재형, 한샘, 지양) 따로 떨어져 있을 때만 호칭으로 본다 */
const ALONE = { 형: PLAIN, 큰형: PLAIN, 작은형: PLAIN, 군: PLAIN, 양: PLAIN, 당신: POLITE, 샘: HONOR, 형수: HONOR };

/** 호칭이면 그에 맞는 말투를, 이름이면 undefined 를 준다 */
function title(s) {
  const last = s.split(' ').at(-1);
  if (Object.hasOwn(ALONE, last)) return ALONE[last];
  if (/..이형$/.test(s)) return PLAIN;
  return TITLES.find(([, list]) => list.some((t) => s.endsWith(t)))?.[0];
}

/** 부르는 말(to)과 인사말(wish). 이름이 없으면 인사말만 준다 */
export function call(name) {
  const s = name.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!s) return { to: '', wish: '생일 축하합니다' };
  const wish = title(s.replace(/[\s!~.,?♡♥]+$/, ''));
  const code = s.charCodeAt(s.length - 1) - 0xac00;
  // 호칭이거나, 영어 이름·"경민!" 처럼 한글로 끝나지 않으면 적은 그대로 부른다
  const to = wish || !(code >= 0 && code < 11172) ? s : s + (code % 28 ? '아' : '야');
  return { to, wish: wish ?? PLAIN };
}
