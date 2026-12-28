/* ============================================================
   /api/convert — 페르소나 말투 변환 (Vercel Serverless Function)

   GET  /api/convert
        → { ok:true, configured, provider, model, fallback }
          (설정 여부만 — API 키는 절대 노출하지 않음)

   POST /api/convert
        body: { target, message, politeness(1~5, 선택), tone(default|polite|short|firm) }
        → { ok:true, engine, provider, model, result, fallback, meta, intent, politeness }

   · 외부 LLM(GEMINI → OPENAI → ANTHROPIC → AI_BASE_URL+AI_API_KEY)이
     설정돼 있으면 자연어 변환을 시도하고, 없거나 실패·타임아웃이면
     브라우저와 같은 내장 한국어 변환 엔진(src/converter.js)으로 폴백한다.
   · 환경변수(모두 선택): AI_PROVIDER, AI_MODEL, AI_BASE_URL, AI_API_KEY,
     AI_TIMEOUT_MS, OPENAI_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY
   ============================================================ */
'use strict';

var llm = require('./lib/llm');
var local = require('../src/converter');

var CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Max-Age': '86400'
};

var MAX_TARGET = 30;
var MAX_MESSAGE = 800;

function send(res, status, body) {
  res.statusCode = status;
  Object.keys(CORS).forEach(function (k) { res.setHeader(k, CORS[k]); });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise(function (resolve) {
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'object') { resolve(req.body); return; }
      try { resolve(JSON.parse(String(req.body))); return; } catch (e) { resolve(null); return; }
    }
    var chunks = [];
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      var raw = '';
      try { raw = Buffer.concat(chunks).toString('utf8'); } catch (e) { raw = ''; }
      try { resolve(JSON.parse(raw || '{}')); } catch (e) { resolve(null); }
    }
    try {
      req.on('data', function (c) { chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); });
      req.on('end', finish);
      req.on('error', function () { if (!done) { done = true; resolve(null); } });
    } catch (e) { done = true; resolve(null); }
  });
}

var SYSTEM_PROMPT = [
  '너는 한국어 말투 변환기 "페르소나"다.',
  '사용자가 [상대]와 [하고 싶은 말]을 주면, 상대에 맞는 자연스러운 한국어 문장으로 바꿔 "변환된 문장만" 출력한다.',
  '규칙:',
  '- 설명·머리말·따옴표·목록·제목·이모지·"변환 결과:" 같은 라벨을 붙이지 않는다.',
  '- 원문의 핵심 의도와 사실(날짜·시간·숫자·이유·사물)을 빠짐없이 유지하고, 없는 사실을 지어내지 않는다.',
  '- 학번·이름 같은 [placeholder]를 넣지 않는다.',
  '- 예의 단계(politeness 1~5)를 정확히 지킨다:',
  '  1 반말: 친근한 반말(~해, ~어). 친구·연인·가족에게.',
  '  2 편한 존댓말: 가벼운 해요체(~아요/~어요). 호칭과 본론만 짧게.',
  '  3 보통 정중: 해요체 + 인사(안녕하세요) + 정중한 마무리(부탁드려요/죄송해요).',
  '  4 격식: 합니다체 + 인사 + 격식 어휘(부탁드립니다/죄송합니다).',
  '  5 극존칭: 합니다체 + 공손한 표현(다름이 아니라, 번거로우시겠지만, 송구합니다, 감사하겠습니다, 너그럽게 양해해 주시면 감사하겠습니다).',
  '- 관계에 맞는 호칭과 어휘를 쓴다: 교수님=수업/참석/양해, 팀장님·상사=일정/업무, 거래처·고객=공식 비즈니스, 집주인·관리실=시설/수리/사실이 또렷하게, 알바·매니저=근무/대타/스케줄, 친구·동기·룸메=담백하게, 연인=다정하고 상처 없는 솔직함, 부모님·어른=따뜻하고 예의 바르게, 모르는 사람·중고거래=깔끔한 해요체.',
  '- 구어체·속어·초성(ㅋㅋ, ㅠㅠ, ㅇㅇ, ㄹㅇ)·추임새(아, 음, 좀, 그냥)·"~듯" 같은 거친 표현을 정리한다.',
  '- tone: default=기본, polite=한 단계 더 공손하게, short=한두 문장으로 압축, firm=양보 표현을 덜고 단호하게.',
  '- 출력은 한국어 1~3문장, 400자 이내.'
].join('\n');

function toneLabelOf(tone) {
  if (tone === 'polite') return 'polite (한 단계 더 공손하게)';
  if (tone === 'short') return 'short (더 짧게)';
  if (tone === 'firm') return 'firm (더 단호하게)';
  return 'default (기본)';
}

function buildUserText(target, message, politeness, levelLabel, relationLabel, intent, tone) {
  return [
    '상대: ' + (target || '일반'),
    '관계 분류: ' + relationLabel,
    '예의 단계: ' + politeness + ' (' + levelLabel + ')',
    '톤: ' + toneLabelOf(tone),
    '의도(참고): ' + intent,
    '',
    '하고 싶은 말: ' + message,
    '',
    '위 내용을 예의 단계와 상대에 맞는 말투로 바꾼 문장만 출력하세요.'
  ].join('\n');
}

function cleanLlmOutput(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  /* 코드펜스·마크다운 장식 제거 */
  s = s.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '');
  /* 여러 줄이면 한 줄로 합친다 */
  var lines = s.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  s = lines.join(' ');
  s = s.replace(/^["'“”‘’「」『』]+/, '').replace(/["'“”‘’「」『』]+$/, '').trim();
  s = s.replace(/^(?:변환\s*결과|변환된\s*문장|결과|답변|출력)\s*[:：]\s*/i, '');
  s = s.replace(/^["'“”‘’「」『』]+/, '').replace(/["'“”‘’「」『』]+$/, '').trim();
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > 400) s = s.slice(0, 399).trim() + '…';
  return s;
}

function resolvePoliteness(raw, target) {
  var n = parseInt(raw, 10);
  if (isFinite(n) && n >= 1 && n <= 5) return n;
  return local.suggestPoliteness(target);
}

module.exports = async function handler(req, res) {
  if (req && req.method === 'OPTIONS') {
    res.statusCode = 204;
    Object.keys(CORS).forEach(function (k) { res.setHeader(k, CORS[k]); });
    res.end('');
    return;
  }

  var pub = llm.publicConfig();

  if (req && req.method === 'GET') {
    send(res, 200, {
      ok: true,
      configured: !!pub.configured,
      provider: pub.provider,
      model: pub.configured ? pub.model : null,
      fallback: !pub.configured
    });
    return;
  }

  if (!req || req.method !== 'POST') {
    send(res, 405, { ok: false, reason: 'method_not_allowed' });
    return;
  }

  var body = await readBody(req);
  if (!body || typeof body !== 'object') body = {};

  var target = String(body.target == null ? '' : body.target).trim().slice(0, MAX_TARGET);
  var message = String(body.message == null ? '' : body.message).trim();
  if (message.length > MAX_MESSAGE) message = message.slice(0, MAX_MESSAGE);
  var tone = String(body.tone || 'default').toLowerCase();
  if (tone !== 'polite' && tone !== 'short' && tone !== 'firm') tone = 'default';

  if (!message) {
    send(res, 400, { ok: false, reason: 'missing_message' });
    return;
  }

  var politeness = resolvePoliteness(body.politeness, target);
  var localOut = local.convert({ target: target, message: message, tone: tone, politeness: politeness });

  /* 키가 없으면 즉시 내장 엔진 결과로 응답 (fetch 미호출) */
  if (!pub.configured) {
    send(res, 200, {
      ok: true,
      engine: 'local',
      provider: 'local',
      model: null,
      result: localOut.result,
      fallback: true,
      meta: localOut.meta,
      intent: localOut.intent,
      politeness: localOut.politeness,
      politenessLabel: localOut.politenessLabel
    });
    return;
  }

  var out = await llm.generate({
    system: SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: buildUserText(
        target, message, politeness, localOut.politenessLabel,
        localOut.relationLabel, localOut.intent, tone
      )
    }],
    maxTokens: 500,
    temperature: 0.5
  });

  var text = out && out.ok ? cleanLlmOutput(out.text) : '';
  if (text) {
    send(res, 200, {
      ok: true,
      engine: 'llm',
      provider: out.provider,
      model: out.model,
      result: text,
      fallback: false,
      meta: localOut.meta,
      intent: localOut.intent,
      politeness: localOut.politeness,
      politenessLabel: localOut.politenessLabel
    });
    return;
  }

  /* LLM 실패·빈 응답 → 내장 엔진 폴백 (에러 원문·키 비노출) */
  send(res, 200, {
    ok: true,
    engine: 'local',
    provider: 'local',
    model: null,
    result: localOut.result,
    fallback: true,
    reason: (out && out.code) || 'empty_answer',
    meta: localOut.meta,
    intent: localOut.intent,
    politeness: localOut.politeness,
    politenessLabel: localOut.politenessLabel
  });
};

module.exports._internal = {
  cleanLlmOutput: cleanLlmOutput,
  buildUserText: buildUserText,
  resolvePoliteness: resolvePoliteness,
  SYSTEM_PROMPT: SYSTEM_PROMPT
};
