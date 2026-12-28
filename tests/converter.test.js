'use strict';
/* 페르소나 내장 변환 엔진 단위 테스트 — 관계 × 의도 × 예의(1~5) × 톤
   실행: node --test tests/*.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/converter');

function conv(input) {
  const out = C.convert(input);
  assert.equal(out.ok, true, 'conversion should succeed for ' + JSON.stringify(input));
  assert.ok(out.result && out.result.length > 0);
  return out;
}
function noSlang(s) {
  assert.equal(/(ㅋㅋ|ㅎㅎ|ㅠㅠ|ㅜㅜ|ㅇㅇ|ㄹㅇ|ㄱㄱ|ㅇㅋ)/.test(s), false, 'slang left: ' + s);
  assert.equal(/(^|\s)(아|음|좀|그냥)\s/.test(s), false, 'filler left: ' + s);
  assert.equal(/\[.*?\]/.test(s), false, 'placeholder left: ' + s);
  assert.equal(/듯(\.|$)/.test(s), false, 'casual "듯" ending left: ' + s);
}

/* ── 브리프의 실제 예시 3개 ─────────────────────────────── */
test('예시 1 — 교수님 + "아 오늘 몸 안 좋아서 수업 못 갈듯"', () => {
  const r = conv({ target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈 듯' });
  assert.equal(r.relation, 'professor');
  assert.equal(r.intent, 'absence');
  assert.equal(r.politeness, 5);            /* 교수님 자동 추천 = 5 극존칭 */
  assert.match(r.result, /^안녕하세요, 교수님\./);
  assert.match(r.result, /오늘 몸이 좋지 않아서/);
  assert.match(r.result, /수업에 참석하기 어려울 것 같습니다/);
  assert.match(r.result, /송구합니다|양해해 주시면 감사하겠습니다/);
  assert.match(r.meta, /기본 · 5 극존칭 · 교수님 톤/);
  noSlang(r.result);
});

test('예시 2 — 집주인 + "보일러 또 고장났는데 언제 고쳐줘요"', () => {
  const r = conv({ target: '집주인', message: '보일러 또 고장났는데 언제 고쳐줘요' });
  assert.equal(r.relation, 'landlord');
  assert.equal(r.intent, 'complaint');
  assert.equal(r.politeness, 3);            /* 집주인 자동 추천 = 3 보통 정중 */
  assert.match(r.result, /^안녕하세요\./);
  assert.match(r.result, /보일러가 또 고장이 났는데/);
  assert.match(r.result, /수리가 언제 가능하신지/);
  assert.match(r.result, /확인 부탁드려요/);
  assert.equal(r.result.includes('고쳐줘요'), false);
  noSlang(r.result);
});

test('예시 3 — 팀장님 + "그 일 좀 힘들 것 같아요"', () => {
  const r = conv({ target: '팀장님', message: '그 일 좀 힘들 것 같아요' });
  assert.equal(r.relation, 'boss');
  assert.equal(r.intent, 'refusal');
  assert.equal(r.politeness, 4);            /* 팀장님 자동 추천 = 4 격식 */
  assert.match(r.result, /^안녕하세요, 팀장님\./);
  assert.match(r.result, /그 일은/);
  assert.match(r.result, /제가 맡아서 진행하기 어려울 것 같습니다/);
  assert.match(r.result, /양해 부탁드립니다/);
  noSlang(r.result);
});

/* ── 예의 1~5 전 단계 (같은 입력이 단계마다 확실히 달라진다) ── */
test('예의 1~5 전 단계 — 교수님 결석', () => {
  const base = { target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯' };
  const out = [1, 2, 3, 4, 5].map(p => conv({ ...base, politeness: p }));
  out.forEach((r, i) => {
    assert.equal(r.politeness, i + 1);
    assert.equal(r.politenessLabel, C.LEVELS[i + 1].label);
    noSlang(r.result);
  });
  assert.equal(new Set(out.map(r => r.result)).size, 5, '5단계 모두 서로 다른 문장이어야 한다');
  assert.match(out[0].result, /못 갈 것 같아\. 미안\.$/);       /* 1 반말 */
  assert.match(out[1].result, /못 갈 것 같아요\. 미안해요\.$/);   /* 2 편한 존댓말 */
  assert.match(out[2].result, /참석하기 어려울 것 같아요\. 죄송해요/); /* 3 보통 정중 */
  assert.match(out[3].result, /참석하기 어려울 것 같습니다\. 죄송합니다/); /* 4 격식 */
  assert.match(out[4].result, /다름이 아니라/);                  /* 5 극존칭 */
  assert.match(out[4].result, /송구합니다/);
  assert.equal(out[0].result.includes('안녕하세요'), false);
  assert.equal(out[1].result.includes('안녕하세요'), false);
  assert.match(out[2].result, /^안녕하세요/);
  assert.match(out[3].result, /습니다/);
});

test('예의 1~5 전 단계 — 친구 거절', () => {
  const base = { target: '친구', message: '그 일 좀 힘들 것 같아요' };
  const out = [1, 2, 3, 4, 5].map(p => conv({ ...base, politeness: p }));
  assert.equal(new Set(out.map(r => r.result)).size, 5);
  assert.match(out[0].result, /어려울 것 같아\. 미안\.$/);
  assert.equal(/[요습]/.test(out[0].result), false, '1단계는 해요체가 아니어야 한다');
  assert.match(out[4].result, /안녕하세요/);
  assert.match(out[4].result, /어려울 것 같습니다/);
  assert.match(out[4].result, /부탁드리겠습니다|송구|양해/);
  out.forEach(r => noSlang(r.result));
});

test('예의 1~5 전 단계 — 집주인 수리 요청', () => {
  const base = { target: '집주인', message: '보일러 또 고장났는데 언제 고쳐줘요' };
  const out = [1, 2, 3, 4, 5].map(p => conv({ ...base, politeness: p }));
  assert.equal(new Set(out.map(r => r.result)).size, 5);
  assert.match(out[0].result, /고쳐 줄 수 있어\?$/);
  assert.match(out[1].result, /고쳐 주실 수 있어요\?$/);
  assert.match(out[3].result, /확인 부탁드립니다/);
  assert.match(out[4].result, /확인 부탁드리겠습니다/);
  out.forEach(r => noSlang(r.result));
});

test('예의 1~5 전 단계 — 팀장님 거절', () => {
  const base = { target: '팀장님', message: '그 일 좀 힘들 것 같아요' };
  const out = [1, 2, 3, 4, 5].map(p => conv({ ...base, politeness: p }));
  assert.equal(new Set(out.map(r => r.result)).size, 5);
  assert.match(out[0].result, /어려울 것 같아\. 미안\.$/);
  assert.equal(out[0].result.includes('말씀하신'), false);
  assert.match(out[4].result, /말씀하신/);
  out.forEach(r => noSlang(r.result));
});

/* ── 교차 케이스: 상대와 반대 단계로 밀어도 정확히 변환 ───── */
test('교차 — 교수님인데 1 반말로 밀면 반말', () => {
  const r = conv({ target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯', politeness: 1 });
  assert.equal(r.politeness, 1);
  assert.match(r.result, /^교수님, 오늘 몸이 안 좋아서 수업에 못 갈 것 같아\. 미안\.$/);
  assert.equal(/습니다|해요/.test(r.result), false);
});

test('교차 — 친구인데 5 극존칭으로 밀면 극존칭', () => {
  const r = conv({ target: '친구', message: '아 오늘 몸 안 좋아서 수업 못 갈듯', politeness: 5 });
  assert.equal(r.politeness, 5);
  assert.match(r.result, /^안녕하세요\./);
  assert.match(r.result, /다름이 아니라/);
  assert.match(r.result, /참석하기 어려울 것 같습니다/);
  assert.match(r.result, /송구합니다/);
});

test('교차 — 거래처인데 1 반말, 엄마인데 5 극존칭', () => {
  const r1 = conv({ target: '거래처', message: '그 일정 좀 미뤄야 할 것 같아요', politeness: 1 });
  assert.match(r1.result, /일정 다른 날로 미뤄도 될까\? 가능한 날 알려 줘\.$/);
  const r2 = conv({ target: '엄마', message: '이번 주말에 집에 못 갈 것 같아요', politeness: 5 });
  assert.match(r2.result, /^안녕하세요, 엄마\./);
  assert.match(r2.result, /참석하기 어려울 것 같습니다/);
});

/* ── 자동 예의 추천 ──────────────────────────────────────── */
test('상대 입력 → 관계 감지 + 예의 기본값 자동 추천', () => {
  const table = [
    ['교수님', 'professor', 5], ['지도교수님', 'professor', 5], ['강사님', 'professor', 5], ['조교님', 'professor', 5],
    ['팀장님', 'boss', 4], ['사장님', 'boss', 4], ['부장님', 'boss', 4], ['대표님', 'boss', 4],
    ['거래처 담당자', 'client', 4], ['고객님', 'client', 4], ['클라이언트', 'client', 4],
    ['집주인', 'landlord', 3], ['부동산', 'landlord', 3], ['관리실', 'landlord', 3], ['임대인', 'landlord', 3],
    ['알바 매니저', 'parttime', 3], ['점주님', 'parttime', 3], ['편의점 사장님', 'parttime', 3],
    ['선배님', 'senior', 3], ['모르는 사람', 'stranger', 3], ['중고거래', 'stranger', 3], ['일반', 'stranger', 3],
    ['친구', 'friend', 1], ['동기', 'friend', 1], ['룸메이트', 'friend', 1],
    ['여자친구', 'lover', 1], ['썸', 'lover', 1], ['소개팅', 'lover', 1],
    ['엄마', 'family', 2], ['부모님', 'family', 2], ['할머니', 'family', 2]
  ];
  for (const [target, rel, pol] of table) {
    const d = C.detectRelation(target);
    assert.equal(d.key, rel, target + ' → ' + rel);
    assert.equal(C.suggestPoliteness(target), pol, target + ' 기본 예의');
  }
  assert.equal(C.suggestPoliteness(''), 3, '빈 상대는 일반(3)');
});

/* ── 의도 감지 ───────────────────────────────────────────── */
test('의도 감지 — 10가지 의도', () => {
  const table = [
    ['아 오늘 몸 안 좋아서 수업 못 갈듯', 'absence'],
    ['내일 지각할 것 같아요 ㅠㅠ 차가 막혀서', 'lateness'],
    ['어제 연락 늦어서 정말 미안해요', 'apology'],
    ['다음 주로 약속 미뤄도 돼요?', 'postpone'],
    ['그 일 좀 힘들 것 같아요', 'refusal'],
    ['그 보고서 언제 돼요?', 'reminder'],
    ['보일러 또 고장났는데 언제 고쳐줘요', 'complaint'],
    ['환불 언제 돼요?', 'complaint'],
    ['과제 제출 기한이 언제인지 궁금합니다', 'inquiry'],
    ['피드백 해줘서 정말 감사합니다', 'thanks'],
    ['오늘 회의 자료 확인했어요', 'general']
  ];
  for (const [msg, intent] of table) {
    assert.equal(C.detectIntent(msg), intent, msg);
  }
});

/* ── 관계별 말투 (의도 = 거절 / 문의 / 감사) ─────────────── */
test('관계별 — 같은 거절도 상대마다 다른 문구', () => {
  const targets = ['교수님', '팀장님', '거래처', '집주인', '알바 매니저', '친구', '엄마', '여자친구', '모르는 사람'];
  const results = targets.map(t => conv({ target: t, message: '그 일 좀 힘들 것 같아요' }));
  assert.equal(new Set(results.map(r => r.result)).size >= 5, true);
  results.forEach(r => noSlang(r.result));
  assert.match(results[2].result, /요청하신/);
  assert.match(results[6].result, /^엄마, /);
  assert.match(results[5].result, /어려울 것 같아\. 미안\.$/);
});

test('관계별 — 문의: 교수님/집주인/친구 모두 자연스럽게', () => {
  const a = conv({ target: '교수님', message: '과제 제출 기한이 언제인지 궁금합니다' });
  assert.match(a.result, /^안녕하세요, 교수님\. 과제 제출 기한이 언제인지 문의드립니다\./);
  assert.match(a.result, /확인 부탁드리겠습니다/);
  const b = conv({ target: '집주인', message: '주차 자리 있는지 궁금해요' });
  assert.match(b.result, /^안녕하세요\. 주차 자리 있는지 문의드려요\. 확인 부탁드려요\.$/);
  const c = conv({ target: '친구', message: '내일 시간 돼?' });
  assert.equal(c.result, '내일 시간 돼?');
  const d = conv({ target: '알바 매니저', message: '이번 주 토요일 근무 가능한가요?' });
  assert.match(d.result, /토요일 근무 가능할까요\?$/);
});

test('관계별 — 감사: 구어체 "해줘서 고마워" 정리', () => {
  const a = conv({ target: '교수님', message: '피드백 해줘서 정말 감사합니다' });
  assert.match(a.result, /피드백 해주셔서 진심으로 감사드립니다/);
  const b = conv({ target: '선배', message: '조언 좀 해줘서 고마워요' });
  assert.match(b.result, /^안녕하세요, 선배님\./);
  assert.match(b.result, /조언 해주셔서 감사해요/);
  const c = conv({ target: '친구', message: '진짜 고마워 ㅋㅋ' });
  assert.match(c.result, /고마워/);
  assert.equal(c.result.includes('ㅋㅋ'), false);
});

test('관계별 — 연인/가족은 따뜻한 해요체 또는 반말', () => {
  const a = conv({ target: '여자친구', message: '오늘 늦을 것 같아 미안' });
  assert.equal(a.intent, 'lateness');
  assert.match(a.result, /오늘 약속에.*늦을 것 같아\. 미안\./);
  const b = conv({ target: '엄마', message: '이번 주말에 집에 못 갈 것 같아요' });
  assert.match(b.result, /^엄마, 이번 주말.*못 갈 것 같아요\. 미안해요\.$/);
});

/* ── 톤 미세조정 ─────────────────────────────────────────── */
test('톤 — 더 짧게 / 더 단호하게 / 한 단계 정중하게', () => {
  const base = { target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯' };
  const d = conv({ ...base, tone: 'default' });
  const s = conv({ ...base, tone: 'short' });
  const f = conv({ ...base, tone: 'firm' });
  assert.ok(s.result.length < d.result.length, 'short 는 더 짧아야 한다');
  assert.equal(s.result.includes('안녕하세요'), false);
  assert.match(s.result, /^교수님, /);
  assert.match(s.result, /참석이 어렵습니다/);
  assert.match(f.result, /참석할 수 없습니다/);
  assert.equal(d.result.includes('참석할 수 없습니다'), false);

  /* polite = 예의 한 단계 위 (팀장님 4 → 5) */
  const p = conv({ target: '팀장님', message: '그 일 좀 힘들 것 같아요', tone: 'polite' });
  assert.equal(p.tone, 'polite');
  assert.equal(p.politeness, 5);
  assert.match(p.result, /부탁드리겠습니다/);
  /* 이미 5단계면 그대로 5 */
  const p2 = conv({ ...base, tone: 'polite' });
  assert.equal(p2.politeness, 5);
});

test('톤 — 집주인 단호하게: "회신 부탁드립니다"', () => {
  const r = conv({ target: '집주인', message: '보일러 또 고장났는데 언제 고쳐줘요', tone: 'firm' });
  assert.match(r.result, /고장이 났습니다/);
  assert.match(r.result, /수리가 언제 가능한지 알려 주세요/);
  const r2 = conv({ target: '집주인', message: '보일러 또 고장났는데 언제 고쳐줘요', tone: 'firm', politeness: 4 });
  assert.match(r2.result, /회신 부탁드립니다/);
});

/* ── 찌질/구어체/속어 정제 ───────────────────────────────── */
test('구어체·속어 정제 — 초성·추임새·"~듯"·"안 됨"·"귀찮아"', () => {
  const cases = [
    ['ㅋㅋㅋ 아 그냥 좀 오늘 못 갈 듯 ㅠㅠ', 'absence'],
    ['음.. 진짜 죄송요 늦을 것 같아요', 'lateness'],
    ['야 이거 안 됨 ㅇㅇ 다시 해줘', 'inquiry'],
    ['아 귀찮아 그 일 하기 싫어', 'refusal'],
    ['미안한데 그거 다음에 하자', 'postpone']
  ];
  for (const [msg, intent] of cases) {
    assert.equal(C.cleanMessage(msg).includes('ㅋㅋ'), false, msg);
    assert.equal(C.cleanMessage(msg).includes('ㅠㅠ'), false, msg);
    const r = conv({ target: '팀장님', message: msg });
    assert.equal(r.intent, intent, msg + ' → ' + r.intent);
    noSlang(r.result);
  }
  assert.equal(C.cleanMessage('아 오늘 몸 안 좋아서 수업 못 갈 듯'), '오늘 몸 안 좋아서 수업 못 갈 듯');
  assert.equal(C.cleanMessage('오늘 회의 자료').startsWith('오늘'), true, '"오늘"의 "오"를 추임새로 지우지 않는다');
});

test('사실 보존 — 날짜·숫자·이유·사물', () => {
  const r = conv({ target: '팀장님', message: '10분 정도 늦을 것 같아요 차가 막혀서 ㅠㅠ' });
  assert.match(r.result, /10분/);
  assert.match(r.result, /교통 상황이 좋지 않아서/);
  const r2 = conv({ target: '집주인', message: '화장실 수도꼭지에서 물이 새고 있어요' });
  assert.match(r2.result, /수도꼭지/);
  assert.match(r2.result, /물이 새고/);
  const r3 = conv({ target: '거래처', message: '다음 주로 일정 미뤄야 할 것 같아요' });
  assert.match(r3.result, /다음 주로/);
});

test('빈 입력·공백만 있는 입력은 ok:false', () => {
  assert.equal(C.convert({ target: '교수님', message: '' }).ok, false);
  assert.equal(C.convert({ target: '교수님', message: '   ' }).ok, false);
  assert.equal(C.convert({ target: '교수님', message: 'ㅋㅋㅋ ㅠㅠ' }).ok, false);
});

test('잘못된 예의·톤 값은 안전하게 보정', () => {
  const r = conv({ target: '팀장님', message: '그 일 좀 힘들 것 같아요', politeness: 99, tone: '???' });
  assert.equal(r.politeness, 5, '99 는 5 로 보정');
  assert.equal(r.tone, 'default');
  const r2 = conv({ target: '팀장님', message: '그 일 좀 힘들 것 같아요', politeness: 0 });
  assert.equal(r2.politeness, 4, '0/없음은 상대 기본값');
  assert.equal(r2.autoPoliteness, true);
  const r3 = conv({ target: '팀장님', message: '그 일 좀 힘들 것 같아요', politeness: -3 });
  assert.equal(r3.politeness, 1, '-3 은 1 로 보정');
});

test('결정적(같은 입력 → 같은 출력) · meta 형식', () => {
  const a = conv({ target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯' });
  const b = conv({ target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯' });
  assert.equal(a.result, b.result);
  assert.equal(a.meta, '기본 · 5 극존칭 · 교수님 톤');
  const c = conv({ target: '팀장님', message: '그 일 좀 힘들 것 같아요', politeness: 4, tone: 'short' });
  assert.equal(c.meta, '짧게 · 4 격식 · 팀장님 톤');
});

test('모든 관계 × 예의 1~5 조합이 비어 있지 않고 속어·플레이스홀더가 없다 (50콤보)', () => {
  const targets = ['교수님', '팀장님', '거래처', '집주인', '알바 매니저', '친구', '엄마', '여자친구', '모르는 사람', '선배'];
  const msgs = ['아 오늘 몸 안 좋아서 수업 못 갈듯'];
  for (const t of targets) {
    for (let p = 1; p <= 5; p++) {
      const r = conv({ target: t, message: msgs[0], politeness: p });
      noSlang(r.result);
      assert.ok(r.result.length >= 8);
    }
  }
});
