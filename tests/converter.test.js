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
  assert.equal(/듯(\.|$)/.test(s), false, 'casual "듯" ending left: ' + s);
}
function noBlank(s) {
  assert.equal(/\[.*?\]/.test(s), false, 'placeholder should not appear below 4: ' + s);
}

/* ── 브리프의 실제 예시 3개 ─────────────────────────────── */
test('예시 1 — 교수님 + "아 오늘 몸 안 좋아서 수업 못 갈듯"', () => {
  const r = conv({ target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈 듯' });
  assert.equal(r.relation, 'professor');
  assert.equal(r.intent, 'absence');
  assert.equal(r.politeness, 5);            /* 교수님 자동 추천 = 5 극존칭 */
  assert.match(r.result, /^안녕하십니까, 교수님\./);
  assert.match(r.result, /저는 \[수업명\]을 수강 중인 \[이름\]입니다\./);
  assert.match(r.result, /다름이 아니라/);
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
  assert.match(r.result, /^안녕하십니까, 팀장님\./);
  assert.match(r.result, /저는 \[부서\]에서 근무 중인 \[이름\]입니다\./);
  assert.match(r.result, /다름이 아니라/);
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
  assert.match(out[3].result, /^안녕하십니까, 교수님\./);
  assert.match(out[3].result, /\[수업명\]/);
  assert.match(out[4].result, /\[수업명\]/);
  assert.match(out[4].result, /\[이름\]/);
  noBlank(out[0].result); noBlank(out[1].result); noBlank(out[2].result);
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
  assert.match(out[4].result, /^안녕하십니까\./);
  assert.match(out[4].result, /어려울 것 같습니다/);
  assert.match(out[4].result, /부탁드리겠습니다|송구|양해/);
  assert.equal(/\[.*?\]/.test(out[4].result), false, '친구 5단계는 자기소개 빈칸 없이');
  out.forEach(r => { noSlang(r.result); });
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
  assert.match(r.result, /^안녕하십니까\./);
  assert.match(r.result, /다름이 아니라/);
  assert.match(r.result, /참석하기 어려울 것 같습니다/);
  assert.match(r.result, /송구합니다/);
  assert.equal(/\[.*?\]/.test(r.result), false, '친구 5단계는 빈칸 없이');
});

test('교차 — 거래처인데 1 반말, 엄마인데 5 극존칭', () => {
  const r1 = conv({ target: '거래처', message: '그 일정 좀 미뤄야 할 것 같아요', politeness: 1 });
  assert.match(r1.result, /일정 다른 날로 미뤄도 될까\? 가능한 날 알려 줘\.$/);
  const r2 = conv({ target: '엄마', message: '이번 주말에 집에 못 갈 것 같아요', politeness: 5 });
  assert.match(r2.result, /^안녕하십니까, 엄마\./);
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
  assert.match(a.result, /^안녕하십니까, 교수님\. 저는 \[수업명\]을 수강 중인 \[이름\]입니다\./);
  assert.match(a.result, /다름이 아니라 과제 제출 기한이 언제인지 문의드립니다\./);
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

test('모든 관계 × 예의 1~5 조합이 비어 있지 않고 속어·불필요한 빈칸이 없다 (50콤보)', () => {
  const targets = ['교수님', '팀장님', '거래처', '집주인', '알바 매니저', '친구', '엄마', '여자친구', '모르는 사람', '선배'];
  const msgs = ['아 오늘 몸 안 좋아서 수업 못 갈듯'];
  for (const t of targets) {
    for (let p = 1; p <= 5; p++) {
      const r = conv({ target: t, message: msgs[0], politeness: p });
      noSlang(r.result);
      assert.ok(r.result.length >= 8);
      if (p <= 3) noBlank(r.result);
    }
  }
});

/* ── 완성형 메시지 구조 (예의 4~5) · 실제 케이스 ─────────────── */
test('완성형 — 교수님 + "발표 피드백 해줘" (예의 5) 완성형 메시지', () => {
  const r = conv({ target: '교수님', message: '발표 피드백 해줘' });
  assert.equal(r.intent, 'feedback');
  assert.equal(r.politeness, 5);
  assert.equal(r.result,
    '안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. ' +
    '다름이 아니라 이번 발표와 관련해 부족한 부분이나 보완할 점이 있을지 여쭙고 싶어 연락드렸습니다. ' +
    '바쁘신 와중에도 편하실 때 피드백 부탁드립니다. 감사합니다.');
  assert.match(r.result, /^안녕하십니까, 교수님\./);
  assert.match(r.result, /\[수업명\]/);
  assert.match(r.result, /\[이름\]/);
  assert.match(r.result, /다름이 아니라/);
  const short = conv({ target: '교수님', message: '발표 피드백 해줘', tone: 'short' });
  assert.ok(short.result.length < r.result.length);
  assert.equal(/\[.*?\]/.test(short.result), false, 'short 는 빈칸 없이 1~2문장');
  assert.equal(/안녕하십니까/.test(short.result), false);
  assert.match(short.result, /이번 발표/);
  assert.match(short.result, /피드백|검토/);
  const firm = conv({ target: '교수님', message: '발표 피드백 해줘', tone: 'firm' });
  assert.match(firm.result, /^안녕하십니까, 교수님\./);
  assert.match(firm.result, /확인해 주시면 감사하겠습니다/);
});

test('완성형 — 교수님 + "과제 좀 늦게 내도 돼?" (예의 5) 제출 연기', () => {
  const r = conv({ target: '교수님', message: '과제 좀 늦게 내도 돼?' });
  assert.equal(r.intent, 'submission');
  assert.equal(r.politeness, 5);
  assert.match(r.result, /^안녕하십니까, 교수님\. 저는 \[수업명\]을 수강 중인 \[이름\]입니다\./);
  assert.match(r.result, /다름이 아니라 이번 과제 제출 기한을 .*연장할 수 있을지 여쭙고 싶어 연락드렸습니다\./);
  assert.match(r.result, /제출이 다소 늦어질 것 같습니다/);
  assert.match(r.result, /양해해 주시면 감사하겠습니다/);
  assert.equal(r.result.includes('준비해야 할 일이 생겨서'), false, '과제라는 단어 때문에 이유가 지어내지지 않는다');
  /* 예의 1~3은 빈칸 없이 자연스러운 톤 */
  const p3 = conv({ target: '교수님', message: '과제 좀 늦게 내도 돼?', politeness: 3 });
  noBlank(p3.result);
  assert.match(p3.result, /과제 제출 기한을 조금 연장할 수 있을까요\?/);
  const p1 = conv({ target: '친구', message: '과제 좀 늦게 내도 돼?', politeness: 1 });
  assert.match(p1.result, /과제 좀 늦게 내도 돼\?/);
});

test('완성형 — 팀장님 + "내일 회의 미뤄도 될까" (예의 4) 일정 변경', () => {
  const r = conv({ target: '팀장님', message: '내일 회의 미뤄도 될까' });
  assert.equal(r.intent, 'postpone');
  assert.equal(r.politeness, 4);
  assert.match(r.result, /^안녕하십니까, 팀장님\. 저는 \[부서\]에서 근무 중인 \[이름\]입니다\./);
  assert.match(r.result, /다름이 아니라 내일 회의 일정을 다른 날로 조정하고 싶습니다\./);
  assert.match(r.result, /가능한 날짜를 알려 주시면/);
  assert.match(r.result, /감사합니다\.$/);
  const p5 = conv({ target: '팀장님', message: '내일 회의 미뤄도 될까', politeness: 5 });
  assert.match(p5.result, /^안녕하십니까, 팀장님\./);
  assert.match(p5.result, /조정할 수 있을지 여쭙고 싶어 연락드렸습니다/);
  assert.match(p5.result, /바쁘신 와중에도/);
});

test('친구 + "오늘 밥 먹을래" (예의 1) — 빈칸·존댓말 없이 담백하게', () => {
  const r = conv({ target: '친구', message: '오늘 밥 먹을래' });
  assert.equal(r.politeness, 1);
  assert.equal(r.intent, 'general');
  assert.match(r.result, /^오늘 밥 먹을래/);
  assert.equal(/[요습]|\[.*?\]/.test(r.result), false);
});

/* ── 축하·안부·인사 키워드만 입력해도 완성형 ─────────────────── */
test('생일축하메세지 — 교수님(5)·상사(4)·어른(5)은 생신, 친구(1)는 생일', () => {
  const prof = conv({ target: '교수님', message: '생일축하메세지' });
  assert.equal(prof.intent, 'birthday');
  assert.equal(prof.politeness, 5);
  assert.match(prof.result, /^안녕하십니까, 교수님\. 저는 \[수업명\]을 수강 중인 \[이름\]입니다\./);
  assert.match(prof.result, /교수님 생신을 진심으로 축하드립니다\./);
  assert.match(prof.result, /늘 건강하시고 좋은 일만 가득하시길 바랍니다\./);
  assert.equal(prof.result.includes('생일축하메세지'), false);

  const boss = conv({ target: '상사', message: '생일축하메세지' });
  assert.equal(boss.politeness, 4);
  assert.match(boss.result, /^안녕하십니까, 팀장님\. 저는 \[부서\]에서 근무 중인 \[이름\]입니다\./);
  assert.match(boss.result, /생신을 축하드립니다/);

  const elder = conv({ target: '어른', message: '생일축하메세지', politeness: 5 });
  assert.match(elder.result, /생신을 진심으로 축하드립니다/);

  const friend = conv({ target: '친구', message: '생일축하메세지' });
  assert.equal(friend.politeness, 1);
  assert.equal(friend.result, '생일 축하해! 좋은 하루 보내.');
  noBlank(friend.result);
  assert.equal(friend.result.includes('생신'), false);
});

test('키워드만 입력 — 새해인사·감사인사·발표 피드백을 원문 그대로 끼워 넣지 않는다', () => {
  const ny = conv({ target: '교수님', message: '새해인사' });
  assert.equal(ny.intent, 'season');
  assert.match(ny.result, /새해를 맞아 인사드립니다/);
  assert.match(ny.result, /새해 복 많이 받으시고/);
  assert.equal(ny.result.includes('새해인사'), false);

  const nyFriend = conv({ target: '친구', message: '새해인사', politeness: 1 });
  assert.match(nyFriend.result, /새해 복 많이 받아!/);
  assert.equal(/[요습]|\[/.test(nyFriend.result), false);

  const thx = conv({ target: '교수님', message: '감사인사' });
  assert.equal(thx.intent, 'thanks');
  assert.match(thx.result, /진심으로 감사드립니다/);
  assert.equal(thx.result.includes('감사인사'), false);

  const thxF = conv({ target: '친구', message: '감사인사', politeness: 1 });
  assert.equal(thxF.result, '고마워!');

  const fb = conv({ target: '교수님', message: '발표 피드백' });
  assert.equal(fb.intent, 'feedback');
  assert.match(fb.result, /이번 발표와 관련해/);
});

test('축하·명절·쾌유·안부·추천서·면담·성적 의도 감지와 문장', () => {
  const table = [
    ['축하해', 'congrats'], ['합격 축하해', 'congrats'], ['승진 축하드려요', 'congrats'],
    ['결혼 축하해', 'congrats'], ['설날 인사', 'season'], ['추석 인사', 'season'], ['연말 인사', 'season'],
    ['아픈데 빨리 나으세요', 'comfort'], ['오랜만이야', 'comfort'], ['위로해줘', 'comfort'],
    ['추천서 부탁드려요', 'recommendation'], ['면담 잡고 싶어요', 'meeting'], ['성적 확인하고 싶어요', 'grade'],
    ['질문 있어요', 'inquiry']
  ];
  for (const [msg, intent] of table) {
    assert.equal(C.detectIntent(msg), intent, msg + ' → ' + intent);
  }
  const cong = conv({ target: '친구', message: '합격 축하해', politeness: 1 });
  assert.equal(cong.result, '합격을 축하해! 진짜 고생 많았어.');
  const profCong = conv({ target: '교수님', message: '승진 축하드려요' });
  assert.match(profCong.result, /^안녕하십니까, 교수님\. 저는 \[수업명\]을 수강 중인 \[이름\]입니다\./);
  assert.match(profCong.result, /승진을 진심으로 축하드립니다/);
  const sick = conv({ target: '교수님', message: '아픈데 빨리 나으세요' });
  assert.match(sick.result, /빠른 쾌유를 빌며/);
  const rec = conv({ target: '교수님', message: '추천서 부탁드려요' });
  assert.match(rec.result, /다름이 아니라 \[지원처\] 지원을 위해 교수님 추천서를 부탁드리고 싶어 연락드렸습니다\./);
  const meet = conv({ target: '교수님', message: '면담 잡고 싶어요' });
  assert.match(meet.result, /다름이 아니라 면담 일정을 잡을 수 있을지/);
  const grade = conv({ target: '교수님', message: '성적 확인하고 싶어요' });
  assert.match(grade.result, /\[과목명\] 성적과 관련해 확인드릴 부분이 있어 연락드렸습니다\./);
});

test('격식 관계(교수·팀장·거래처·집주인·알바·선배) 예의 4~5는 모두 완성형 구조(인사+빈칸+다름이 아니라)', () => {
  const targets = ['교수님', '팀장님', '거래처', '집주인', '알바 매니저', '선배'];
  for (const t of targets) {
    const r = conv({ target: t, message: '발표 피드백 해줘', politeness: 5 });
    assert.match(r.result, /^안녕하십니까/, t + ' 인사');
    assert.match(r.result, /\[.*?\]/, t + ' 빈칸');
    assert.match(r.result, /다름이 아니라/, t + ' 다름이 아니라');
    assert.match(r.result, /감사합니다\.$/, t + ' 마무리');
  }
});
