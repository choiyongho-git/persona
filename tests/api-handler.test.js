'use strict';
/* /api/convert 핸들러 단위 테스트 (Mock req/res · Mock fetch · 외부 네트워크 없음)
   실행: node --test tests/api-handler.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/convert');
const local = require('../src/converter');

const ENV_KEYS = ['AI_PROVIDER', 'AI_MODEL', 'AI_BASE_URL', 'AI_API_KEY', 'AI_TIMEOUT_MS',
  'OPENAI_API_KEY', 'OPENAI_MODEL', 'GEMINI_API_KEY', 'GEMINI_MODEL',
  'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL', 'CUSTOM_MODEL'];

function clearEnv() { for (const k of ENV_KEYS) delete process.env[k]; }

async function call(method, body) {
  const headers = {};
  const res = {
    statusCode: 0,
    setHeader(k, v) { headers[k] = v; },
    end(s) { this.raw = s; }
  };
  const req = { method, body, url: '/api/convert' };
  await handler(req, res);
  return { status: res.statusCode, json: JSON.parse(res.raw || 'null'), headers };
}

test.beforeEach(() => { clearEnv(); delete global.fetch; });
test.after(() => { clearEnv(); });

test('GET /api/convert — 키가 없으면 local 상태만 반환 (키 없음)', async () => {
  const r = await call('GET');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.configured, false);
  assert.equal(r.json.provider, 'local');
  assert.equal(r.json.model, null);
  assert.equal(r.json.fallback, true);
});

test('GET /api/convert — 키가 있어도 키 값은 응답에 없다', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-secret-key';
  const r = await call('GET');
  assert.equal(r.json.configured, true);
  assert.equal(r.json.provider, 'openai');
  assert.equal(r.json.model, 'gpt-4o-mini');
  assert.equal(r.json.fallback, false);
  assert.equal(JSON.stringify(r.json).includes('sk-test-secret-key'), false);
});

test('OPTIONS — 204 + CORS 헤더', async () => {
  const r = await call('OPTIONS');
  assert.equal(r.status, 204);
  assert.equal(r.headers['Access-Control-Allow-Origin'], '*');
});

test('POST /api/convert — 키가 없으면 즉시 내장 엔진 결과로 폴백, fetch 미호출', async () => {
  let called = 0;
  global.fetch = async () => { called++; return { ok: true, json: async () => ({}) }; };
  const r = await call('POST', { target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯' });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.engine, 'local');
  assert.equal(r.json.provider, 'local');
  assert.equal(r.json.model, null);
  assert.equal(r.json.fallback, true);
  assert.equal(r.json.politeness, 5);              /* 교수님 자동 추천 */
  assert.match(r.json.result, /^안녕하십니까, 교수님\./);
  assert.match(r.json.result, /\[수업명\]/);
  assert.match(r.json.result, /다름이 아니라/);
  assert.match(r.json.result, /수업에 참석하기 어려울 것 같습니다/);
  assert.equal(called, 0);
  assert.equal(JSON.stringify(r.json).toLowerCase().includes('api_key'), false);
});

test('POST /api/convert — politeness 1~5 를 그대로 반영 (교수님 1반말 / 친구 5극존칭)', async () => {
  const r1 = await call('POST', { target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯', politeness: 1 });
  assert.equal(r1.json.politeness, 1);
  assert.match(r1.json.result, /^교수님, .*못 갈 것 같아\. 미안\.$/);
  const r5 = await call('POST', { target: '친구', message: '아 오늘 몸 안 좋아서 수업 못 갈 듯', politeness: 5 });
  assert.equal(r5.json.politeness, 5);
  assert.match(r5.json.result, /^안녕하십니까\./);
  assert.match(r5.json.result, /송구합니다/);
  const rBad = await call('POST', { target: '팀장님', message: '그 일 좀 힘들 것 같아요', politeness: 'abc' });
  assert.equal(rBad.json.politeness, 4, '잘못된 값은 상대 기본값');
});

test('POST /api/convert — tone polite 는 예의 한 단계 올림', async () => {
  const r = await call('POST', { target: '팀장님', message: '그 일 좀 힘들 것 같아요', tone: 'polite' });
  assert.equal(r.json.politeness, 5);
  assert.match(r.json.result, /부탁드리겠습니다|말씀하신/);
  const r2 = await call('POST', { target: '팀장님', message: '그 일 좀 힘들 것 같아요', tone: 'short' });
  assert.equal(r2.json.politeness, 4);
  assert.match(r2.json.result, /^팀장님, /);
});

test('POST /api/convert — message 누락 시 400 missing_message', async () => {
  const r = await call('POST', {});
  assert.equal(r.status, 400);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.reason, 'missing_message');
  const r2 = await call('POST', { target: '교수님', message: '   ' });
  assert.equal(r2.status, 400);
});

test('GET 가 아닌 메서드 — 405', async () => {
  const r = await call('PUT', {});
  assert.equal(r.status, 405);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.reason, 'method_not_allowed');
});

test('POST /api/convert — OpenAI 설정 시 LLM 변환 결과 반환 (키 비노출, 프롬프트에 예의 단계 포함)', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-secret-key';
  let seen = null;
  global.fetch = async (url, init) => {
    seen = { url, init };
    return {
      ok: true, status: 200,
      async json() { return { choices: [{ message: { content: '“안녕하세요, 교수님. 오늘 몸이 좋지 않아 수업에 참석하기 어렵습니다. 양해 부탁드립니다.”' } }] }; }
    };
  };
  const r = await call('POST', { target: '교수님', message: '아 오늘 몸 안 좋아서 수업 못 갈듯', politeness: 5 });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.engine, 'llm');
  assert.equal(r.json.provider, 'openai');
  assert.equal(r.json.model, 'gpt-4o-mini');
  assert.equal(r.json.fallback, false);
  assert.equal(r.json.result, '안녕하세요, 교수님. 오늘 몸이 좋지 않아 수업에 참석하기 어렵습니다. 양해 부탁드립니다.');
  assert.equal(JSON.stringify(r.json).includes('sk-test-secret-key'), false);
  assert.equal(seen.url, 'https://api.openai.com/v1/chat/completions');
  const body = JSON.parse(seen.init.body);
  assert.match(body.messages[0].content, /페르소나/);
  assert.match(body.messages[0].content, /예의 단계\(politeness 1~5\)/);
  assert.match(body.messages[1].content, /예의 단계: 5 \(극존칭\)/);
  assert.match(body.messages[1].content, /상대: 교수님/);
  assert.match(body.messages[1].content, /오늘 몸 안 좋아서 수업 못 갈듯/);
});

test('POST /api/convert — Gemini 키 우선순위와 호출 형식', async () => {
  process.env.GEMINI_API_KEY = 'g-secret-key';
  let seen = null;
  global.fetch = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200, async json() { return { candidates: [{ content: { parts: [{ text: '안녕하세요, 집주인님. 보일러가 또 고장이 났습니다. 수리 일정을 확인 부탁드립니다.' }] } }] }; } };
  };
  const r = await call('POST', { target: '집주인', message: '보일러 또 고장났는데 언제 고쳐줘요', tone: 'firm' });
  assert.equal(r.json.provider, 'gemini');
  assert.equal(r.json.model, 'gemini-3.1-flash-lite');
  assert.equal(r.json.fallback, false);
  assert.equal(r.json.politeness, 3);
  assert.match(seen.url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.1-flash-lite:generateContent/);
  assert.equal(seen.url.includes('g-secret-key'), true); /* 키는 URL 로만 전달(서버→구글), 응답엔 없음 */
  assert.equal(JSON.stringify(r.json).includes('g-secret-key'), false);
});

test('POST /api/convert — LLM 실패(500) 시 내장 엔진 폴백, 에러 원문·키 없음', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-secret-key';
  global.fetch = async () => ({ ok: false, status: 500, async json() { return { error: 'internal secret stack' }; } });
  const r = await call('POST', { target: '팀장님', message: '그 일 좀 힘들 것 같아요' });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.engine, 'local');
  assert.equal(r.json.provider, 'local');
  assert.equal(r.json.fallback, true);
  assert.equal(r.json.reason, 'http_error');
  assert.match(r.json.result, /^안녕하십니까, 팀장님\./);
  const dump = JSON.stringify(r.json);
  assert.equal(dump.includes('sk-test-secret-key'), false);
  assert.equal(dump.includes('internal secret stack'), false);
});

test('POST /api/convert — LLM 빈 응답이면 폴백', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-key';
  global.fetch = async () => ({ ok: true, status: 200, async json() { return { choices: [{ message: { content: '   ' } }] }; } });
  const r = await call('POST', { target: '교수님', message: '과제 제출 기한이 언제인지 궁금합니다' });
  assert.equal(r.json.fallback, true);
  assert.equal(r.json.engine, 'local');
  assert.equal(r.json.reason, 'empty_answer');
  assert.equal(r.json.result, local.convert({ target: '교수님', message: '과제 제출 기한이 언제인지 궁금합니다' }).result);
});

test('LLM 응답 정리 — 따옴표·라벨·코드펜스 제거, 600자 제한', () => {
  const c = handler._internal.cleanLlmOutput;
  assert.equal(c('“변환 결과: 안녕하세요.”'), '안녕하세요.');
  assert.equal(c('```\n안녕하세요, 교수님.\n```'), '안녕하세요, 교수님.');
  assert.equal(c('결과: "보일러가 또 고장이 났습니다."'), '보일러가 또 고장이 났습니다.');
  assert.equal(c('안녕하십니까, 교수님.\n\n저는 [수업명]을 수강 중인 [이름]입니다.'), '안녕하십니까, 교수님.\n저는 [수업명]을 수강 중인 [이름]입니다.');
  assert.equal(c('가'.repeat(700)).length, 600);
  assert.equal(c(''), '');
});

test('SYSTEM_PROMPT — 완성형 구조·빈칸·생일/키워드 규칙 포함, 금지 규칙 제거', () => {
  const p = handler._internal.SYSTEM_PROMPT;
  assert.equal(p.includes('placeholder]를 넣지 않는다'), false, '빈칸 금지 규칙이 제거되어야 한다');
  assert.match(p, /\[수업명\]/);
  assert.match(p, /\[이름\]/);
  assert.match(p, /다름이 아니라/);
  assert.match(p, /생일/);
  assert.match(p, /생신/);
  assert.match(p, /600자/);
  assert.match(p, /short/);
});

test('POST /api/convert — 키 없이도 교수님 발표 피드백·생일축하메세지 완성형 결과', async () => {
  const fb = await call('POST', { target: '교수님', message: '발표 피드백 해줘' });
  assert.equal(fb.json.engine, 'local');
  assert.equal(fb.json.intent, 'feedback');
  assert.match(fb.json.result, /^안녕하십니까, 교수님\. 저는 \[수업명\]을 수강 중인 \[이름\]입니다\./);
  assert.match(fb.json.result, /다름이 아니라 이번 발표와 관련해 부족한 부분이나 보완할 점이 있을지/);
  assert.match(fb.json.result, /바쁘신 와중에도 편하실 때 피드백 부탁드립니다\. 감사합니다\.$/);
  const bday = await call('POST', { target: '상사', message: '생일축하메세지' });
  assert.equal(bday.json.intent, 'birthday');
  assert.equal(bday.json.politeness, 4);
  assert.match(bday.json.result, /^안녕하십니까, 팀장님\./);
  assert.match(bday.json.result, /생신을 축하드립니다/);
});

test('POST /api/convert — Gemini 1차 타임아웃 후 2차 성공이면 engine:"llm" 반환', async () => {
  process.env.GEMINI_API_KEY = 'g-secret-key';
  process.env.AI_TIMEOUT_MS = '200'; /* 시도당 100ms */
  let called = 0;
  global.fetch = () => {
    called++;
    if (called === 1) return new Promise(() => { /* never resolves → 타임아웃 */ });
    return Promise.resolve({ ok: true, status: 200, async json() { return { candidates: [{ content: { parts: [{ text: '안녕하십니까, 교수님. 두 번째 시도에서 변환했습니다.' }] } }] }; } });
  };
  const r = await call('POST', { target: '교수님', message: '오늘 수업 못 갈 것 같아요', politeness: 5 });
  assert.equal(r.status, 200);
  assert.equal(called, 2);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.engine, 'llm');
  assert.equal(r.json.provider, 'gemini');
  assert.equal(r.json.fallback, false);
  assert.equal(r.json.attempts, 2);
  assert.equal(r.json.result, '안녕하십니까, 교수님. 두 번째 시도에서 변환했습니다.');
  assert.equal(JSON.stringify(r.json).includes('g-secret-key'), false);
});

test('POST /api/convert — Gemini 2회 연속 타임아웃이면 내장 엔진 폴백 (reason:"timeout", 호출 2회)', async () => {
  process.env.GEMINI_API_KEY = 'g-secret-key';
  process.env.AI_TIMEOUT_MS = '200';
  let called = 0;
  global.fetch = () => { called++; return new Promise(() => { /* never resolves */ }); };
  const started = Date.now();
  const r = await call('POST', { target: '교수님', message: '오늘 수업 못 갈 것 같아요' });
  assert.ok(Date.now() - started < 2000);
  assert.equal(r.status, 200);
  assert.equal(called, 2);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.engine, 'local');
  assert.equal(r.json.provider, 'local');
  assert.equal(r.json.model, null);
  assert.equal(r.json.fallback, true);
  assert.equal(r.json.reason, 'timeout');
  assert.equal(r.json.attempts, 2);
  assert.match(r.json.result, /^안녕하십니까, 교수님\./);
  assert.equal(JSON.stringify(r.json).includes('g-secret-key'), false);
});

test('POST /api/convert — Gemini 401 은 1회만 호출하고 재시도 없이 폴백', async () => {
  process.env.GEMINI_API_KEY = 'g-secret-key';
  let called = 0;
  global.fetch = async () => { called++; return { ok: false, status: 401, async json() { return { error: 'API key not valid' }; } }; };
  const r = await call('POST', { target: '팀장님', message: '그 일 좀 힘들 것 같아요' });
  assert.equal(called, 1);
  assert.equal(r.status, 200);
  assert.equal(r.json.engine, 'local');
  assert.equal(r.json.fallback, true);
  assert.equal(r.json.reason, 'http_error');
  assert.equal(r.json.attempts, 1);
  const dump = JSON.stringify(r.json);
  assert.equal(dump.includes('g-secret-key'), false);
  assert.equal(dump.includes('API key not valid'), false);
});

test('내장 엔진 폴백 결과 = 브라우저 엔진 결과와 100% 동일', async () => {
  const input = { target: '집주인', message: '보일러 또 고장났는데 언제 고쳐줘요' };
  const r = await call('POST', input);
  assert.equal(r.json.result, local.convert(input).result);
});
