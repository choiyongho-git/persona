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
  '너는 한국어 말투·메시지 변환기 "페르소나"다.',
  '사용자가 [상대]·[예의 단계]·[톤]·[하고 싶은 말]을 주면, 상대와 예의에 맞는 "완성된 한국어 메시지"만 출력한다.',
  '규칙:',
  '- 설명·머리말·따옴표·목록·제목·이모지·"변환 결과:" 같은 라벨을 붙이지 않는다.',
  '- 원문의 핵심 의도와 사실(날짜·시간·숫자·이유·사물)을 빠짐없이 유지하고, 없는 사실을 지어내지 않는다.',
  '- "생일축하메세지", "새해인사", "감사인사", "발표 피드백"처럼 명사구·키워드만 와도 어색하게 원문을 끼워 넣지 말고, 그 상황에 맞는 완성된 메시지를 새로 쓴다.',
  '- 예의 단계(politeness 1~5)를 정확히 지킨다:',
  '  1 반말: 친근한 반말(~해, ~어). 친구·연인·가족에게. 예: "생일 축하해! 좋은 하루 보내"',
  '  2 편한 존댓말: 가벼운 해요체(~아요/~어요). 예: "생일 축하드려요! 좋은 하루 보내세요"',
  '  3 보통 정중: 해요체 + 인사(안녕하세요) + 정중한 마무리. 빈칸 없이 실제 카톡/문자 흐름으로.',
  '  4 격식: 안녕하십니까, [호칭]. → 자기소개/소속 빈칸(저는 [수업명]을 수강 중인 [이름]입니다 / 저는 [부서]에서 근무 중인 [이름]입니다) → "다름이 아니라 …" → 구체적인 요청/전달 → 정중한 마무리(부탁드립니다, 감사합니다).',
  '  5 극존칭: 4단계의 완성형 구조에 공손한 표현(다름이 아니라, 번거로우시겠지만, 송구합니다, 바쁘신 와중에도, 너그럽게 양해해 주시면 감사하겠습니다)을 더한다.',
  '- 예의 4~5단계에서는 상대에 맞는 자연스러운 빈칸을 적절히 포함해 바로 복사해 채워 쓸 수 있는 완성형 메일/메시지 구조로 쓴다: 교수님=[수업명], [이름] / 팀장님·상사=[부서], [이름] / 거래처=[소속], [이름] / 집주인·관리실=[호수], [이름] / 알바·매니저=[근무지], [이름].',
  '- 단, 예의 1~3단계는 빈칸을 넣지 않고 담백하고 자연스러운 실제 카톡/문자 흐름으로 쓴다.',
  '- 축하·안부·인사(생일/생신, 새해/명절/연말, 감사, 합격/승진/결혼/출산/취업 축하, 쾌유/안부/위로)는 "다름이 아니라" 없이 자연스럽게 쓴다. 어른·교수님·부모님·상사에게는 "생신", 친구·동료·연인에게는 "생일"을 쓴다.',
  '  예: "안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 교수님 생신을 진심으로 축하드립니다. 늘 건강하시고 좋은 일만 가득하시길 바랍니다."',
  '- 요청 유형별 본론 예시:',
  '  · 발표·과제 피드백: "다름이 아니라 이번 발표와 관련해 부족한 부분이나 보완할 점이 있을지 여쭙고 싶어 연락드렸습니다. 바쁘신 와중에도 편하실 때 피드백 부탁드립니다. 감사합니다."',
  '  · 과제 제출 연기: "다름이 아니라 이번 과제 제출 기한을 조금 연장할 수 있을지 여쭙고 싶어 연락드렸습니다. 부득이한 사정이 생겨 제출이 다소 늦어질 것 같습니다. 바쁘신 와중에도 너그럽게 양해해 주시면 감사하겠습니다."',
  '  · 일정 변경: "다름이 아니라 내일 예정된 회의 일정을 다른 날로 조정할 수 있을지 여쭙고 싶어 연락드렸습니다. 가능한 날짜를 알려 주시면 맞춰 진행하겠습니다."',
  '  · 결석·지각·질문·성적·추천서·면담·수리·독촉 요청도 의도에 맞게 세분화해 자연스럽게 쓴다.',
  '- 관계에 맞는 호칭과 어휘를 쓴다: 교수님=수업/참석/양해, 팀장님·상사=일정/업무, 거래처·고객=공식 비즈니스, 집주인·관리실=시설/수리/사실이 또렷하게, 알바·매니저=근무/대타/스케줄, 친구·동기·룸메=담백하게, 연인=다정하고 상처 없는 솔직함, 부모님·어른=따뜻하고 예의 바르게, 모르는 사람·중고거래=깔끔한 해요체.',
  '- 구어체·속어·초성(ㅋㅋ, ㅠㅠ, ㅇㅇ, ㄹㅇ)·추임새(아, 음, 좀, 그냥)·"~듯" 같은 거친 표현을 정리한다.',
  '- tone: default=기본, polite=한 단계 더 공손하게, short=1~2문장으로 압축(인사·자기소개 생략), firm=양보 표현을 덜고 단호하게.',
  '- 출력은 한국어 3~5문장, 600자 이내(단, tone=short 이면 1~2문장).'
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
    '위 내용을 예의 단계와 상대에 맞는 완성된 말투로 바꾼 메시지만 출력하세요. 예의 4~5면 인사·자기소개 빈칸·다름이 아니라·정중한 마무리 구조로, 예의 1~3이면 빈칸 없이 자연스럽게.'
  ].join('\n');
}

function cleanLlmOutput(raw) {
  var s = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').trim();
  if (!s) return '';
  /* 코드펜스·마크다운 장식 제거 */
  s = s.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '');
  /* 줄 단위로 정리하고 빈 줄은 접는다 (문단 줄바꿈은 유지) */
  var lines = s.split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  s = lines.join('\n');
  s = s.replace(/^["'“”‘’「」『』]+/, '').replace(/["'“”‘’「」『』]+$/, '').trim();
  s = s.replace(/^(?:변환\s*결과|변환된\s*문장|결과|답변|출력)\s*[:：]\s*/i, '');
  s = s.replace(/^["'“”‘’「」『』]+/, '').replace(/["'“”‘’「」『』]+$/, '').trim();
  s = s.replace(/\n{3,}/g, '\n\n');
  if (s.length > 600) s = s.slice(0, 599).trim() + '…';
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
    maxTokens: 800,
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
      attempts: out.attempts || 1,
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
    attempts: (out && out.attempts) || 0,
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
