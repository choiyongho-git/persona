/* ============================================================
   범용 LLM 프로바이더 어댑터 — Vercel Serverless Function 전용
   (페르소나 api/convert.js — CAU Major Pro api/ai.js 의 검증된 어댑터 구조를 그대로 가져옴)

   목적: 서버 환경변수만 바꿔 OpenAI · Gemini · Anthropic(Claude) ·
         OpenAI 호환 커스텀 엔드포인트로 AI 답변 모델을 갈아끼울 수 있다.
         키가 없거나 실패·타임아웃이면 항상 호출부의 로컬 엔진으로 폴백한다.

   환경변수 (모두 선택):
     AI_PROVIDER      auto | openai | gemini | anthropic | custom | local  (미설정=auto)
     AI_MODEL         모델명 오버라이드 (미설정 시 프로바이더 기본값)
     AI_BASE_URL      custom(OpenAI 호환) 엔드포인트 기준 URL
     AI_API_KEY       custom용 키 (없으면 OPENAI_API_KEY 로 대체)
     OPENAI_API_KEY   OpenAI 키
     GEMINI_API_KEY   Google Gemini 키
     ANTHROPIC_API_KEY Anthropic(Claude) 키
     AI_TIMEOUT_MS    LLM 호출 전체 타임아웃 예산 ms (기본 8000, 100~9000 범위로 보정)
                      Gemini 는 이 예산을 최대 2회 시도로 나눠 시도당 4000ms(기본)로 호출하고,
                      타임아웃·일시적 5xx(408/429/5xx)면 즉시 1회 재시도한다.
                      400/401/403 등 재시도해도 안 되는 클라이언트 오류는 재시도하지 않는다.

   ※ 실제 키 값은 절대 반환·기록·노출하지 않는다.
     publicConfig() 는 { provider, model, configured } 만 돌려준다.
   ============================================================ */
'use strict';

var PROVIDERS = ['openai', 'gemini', 'anthropic', 'custom'];
/* auto 선택 순서: 기존 동작(Gemini 우선 → OpenAI)을 유지하고 Anthropic · custom 을 뒤에 둔다 */
var AUTO_ORDER = ['gemini', 'openai', 'anthropic', 'custom'];

var DEFAULT_MODELS = {
  openai: 'gpt-4o-mini',
  gemini: 'gemini-3.1-flash-lite',
  anthropic: 'claude-3-5-haiku-latest',
  custom: 'gpt-4o-mini'
};

function envStr(name) {
  return String((process.env && process.env[name]) || '').trim();
}

function clampTimeout(raw) {
  var n = parseInt(String(raw == null ? '' : raw), 10);
  if (!isFinite(n) || n <= 0) n = 8000;
  return Math.max(100, Math.min(9000, n));
}

function customChatUrl(base) {
  var u = String(base || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (/\/chat\/completions$/i.test(u)) return u;
  if (/\/v\d+[a-z0-9]*$/i.test(u)) return u + '/chat/completions';
  return u + '/v1/chat/completions';
}

/* 현재 환경변수 기준으로 사용할 프로바이더 결정 (API 키 포함 내부 객체) */
function resolveConfig() {
  var requested = (envStr('AI_PROVIDER') || 'auto').toLowerCase();
  if (requested === 'none' || requested === 'off') requested = 'local';
  var timeoutMs = clampTimeout(envStr('AI_TIMEOUT_MS'));
  var modelOverride = envStr('AI_MODEL');

  var order = [];
  if (requested === 'auto') order = AUTO_ORDER.slice();
  else if (PROVIDERS.indexOf(requested) >= 0) order = [requested];
  else order = []; /* local 또는 알 수 없는 값 → 로컬 폴백 */

  for (var i = 0; i < order.length; i++) {
    var p = order[i];
    if (p === 'gemini') {
      var gk = envStr('GEMINI_API_KEY');
      if (gk) return { provider: 'gemini', configured: true, requested: requested,
        apiKey: gk, model: modelOverride || envStr('GEMINI_MODEL') || DEFAULT_MODELS.gemini,
        baseUrl: '', timeoutMs: timeoutMs };
    } else if (p === 'openai') {
      var ok = envStr('OPENAI_API_KEY');
      if (ok) return { provider: 'openai', configured: true, requested: requested,
        apiKey: ok, model: modelOverride || envStr('OPENAI_MODEL') || DEFAULT_MODELS.openai,
        baseUrl: '', timeoutMs: timeoutMs };
    } else if (p === 'anthropic') {
      var ak = envStr('ANTHROPIC_API_KEY');
      if (ak) return { provider: 'anthropic', configured: true, requested: requested,
        apiKey: ak, model: modelOverride || envStr('ANTHROPIC_MODEL') || DEFAULT_MODELS.anthropic,
        baseUrl: '', timeoutMs: timeoutMs };
    } else if (p === 'custom') {
      var base = envStr('AI_BASE_URL');
      var ck = envStr('AI_API_KEY') || envStr('OPENAI_API_KEY');
      if (base && ck) return { provider: 'custom', configured: true, requested: requested,
        apiKey: ck, model: modelOverride || envStr('CUSTOM_MODEL') || DEFAULT_MODELS.custom,
        baseUrl: base, timeoutMs: timeoutMs };
    }
  }
  return { provider: 'local', configured: false, requested: requested,
    apiKey: '', model: null, baseUrl: '', timeoutMs: timeoutMs };
}

/* 바깥(핸들러 응답 등)에 내보내도 안전한 설정 요약 — 키·URL 없음 */
function publicConfig() {
  var cfg = resolveConfig();
  return { provider: cfg.provider, model: cfg.configured ? cfg.model : null, configured: !!cfg.configured, requested: cfg.requested };
}

function isConfigured() {
  return !!resolveConfig().configured;
}

function truncate(s, max) {
  var t = String(s == null ? '' : s);
  if (t.length <= max) return t;
  return t.slice(0, Math.max(0, max - 1)) + '…';
}

/* 대화 메시지 정리: 역할 정규화 · 길이 제한 · 연속 동일 역할 병합 · 첫 메시지는 user */
function cleanMessages(messages, maxTotalChars) {
  var out = [];
  if (!Array.isArray(messages)) return out;
  messages.slice(-10).forEach(function (m) {
    if (!m) return;
    var role = (m.role === 'assistant' || m.role === 'model') ? 'assistant' : 'user';
    var content = truncate(m.content == null ? '' : m.content, 4000).trim();
    if (!content) return;
    if (out.length && out[out.length - 1].role === role) {
      out[out.length - 1].content = truncate(out[out.length - 1].content + '\n' + content, 6000);
    } else {
      out.push({ role: role, content: content });
    }
  });
  while (out.length && out[0].role !== 'user') out.shift();
  /* 전체 프롬프트 폭탄 방지: 뒤(최신) 메시지부터 예산 안에서 유지 */
  var budget = maxTotalChars || 12000;
  var kept = [];
  for (var i = out.length - 1; i >= 0; i--) {
    if (out[i].content.length > budget) {
      if (i === out.length - 1) {
        kept.unshift({ role: out[i].role, content: out[i].content.slice(0, budget) });
      }
      break;
    }
    budget -= out[i].content.length;
    kept.unshift(out[i]);
  }
  return kept;
}

function buildRequest(cfg, opts, system, messages) {
  var maxTokens = parseInt(opts.maxTokens, 10);
  if (!isFinite(maxTokens) || maxTokens <= 0) maxTokens = 900;
  maxTokens = Math.max(64, Math.min(2000, maxTokens));
  var temperature = (typeof opts.temperature === 'number' && isFinite(opts.temperature)) ? opts.temperature : 0.7;
  temperature = Math.max(0, Math.min(1.5, temperature));

  if (cfg.provider === 'gemini') {
    var contents = messages.map(function (m) {
      return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] };
    });
    var gUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(cfg.model) + ':generateContent?key=' + encodeURIComponent(cfg.apiKey);
    return {
      url: gUrl,
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: contents,
        generationConfig: { temperature: temperature, maxOutputTokens: maxTokens }
      })
    };
  }

  if (cfg.provider === 'anthropic') {
    var aMsgs = messages.map(function (m) {
      return { role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content };
    });
    /* Anthropic 은 마지막 메시지가 assistant 면 거부하므로 안전하게 유지 */
    return {
      url: 'https://api.anthropic.com/v1/messages',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        temperature: Math.min(1, temperature),
        system: system,
        messages: aMsgs
      })
    };
  }

  /* openai / custom (OpenAI 호환 chat/completions) */
  var url = cfg.provider === 'custom'
    ? customChatUrl(cfg.baseUrl)
    : 'https://api.openai.com/v1/chat/completions';
  var oMsgs = [{ role: 'system', content: system }].concat(messages);
  return {
    url: url,
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': 'Bearer ' + cfg.apiKey
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: oMsgs,
      temperature: temperature,
      max_tokens: maxTokens
    })
  };
}

function extractText(provider, json) {
  if (!json || typeof json !== 'object') return '';
  try {
    if (provider === 'gemini') {
      var cand = json.candidates && json.candidates[0];
      var parts = cand && cand.content && cand.content.parts;
      return Array.isArray(parts)
        ? parts.map(function (p) { return p && typeof p.text === 'string' ? p.text : ''; }).join('').trim()
        : '';
    }
    if (provider === 'anthropic') {
      var arr = Array.isArray(json.content) ? json.content : [];
      return arr.filter(function (x) { return x && x.type === 'text' && typeof x.text === 'string'; })
        .map(function (x) { return x.text; }).join('').trim();
    }
    var ch = json.choices && json.choices[0];
    var msg = ch && (ch.message || ch.delta);
    var ct = msg && msg.content;
    if (typeof ct === 'string') return ct.trim();
    if (Array.isArray(ct)) {
      return ct.map(function (p) { return p && typeof p.text === 'string' ? p.text : ''; }).join('').trim();
    }
  } catch (e) { /* fall through */ }
  return '';
}

function fallback(code) {
  return { text: '', provider: 'local', model: null, fallback: true, ok: false, code: code || 'fallback' };
}

/* Gemini 재시도 정책: 시도당 4초 × 최대 2회(총 예산 ~8초 = 클라이언트 12초·Vercel maxDuration 10초 안).
   AI_TIMEOUT_MS 는 전체 예산으로 보고 2회에 나눠 쓴다(기본 8000 → 시도당 4000).
   다른 프로바이더는 기존대로 1회 호출에 AI_TIMEOUT_MS 전체를 쓴다. */
var RETRY_MAX_ATTEMPTS = 2;
var MIN_ATTEMPT_TIMEOUT_MS = 50;

function timeoutPlan(cfg) {
  if (cfg.provider === 'gemini') {
    var per = Math.floor(cfg.timeoutMs / RETRY_MAX_ATTEMPTS);
    if (per < MIN_ATTEMPT_TIMEOUT_MS) per = MIN_ATTEMPT_TIMEOUT_MS;
    return { perAttemptMs: per, maxAttempts: RETRY_MAX_ATTEMPTS };
  }
  return { perAttemptMs: cfg.timeoutMs, maxAttempts: 1 };
}

/* 재시도해도 되는 실패: 타임아웃·네트워크·일시적 5xx(및 408/429). 400/401/403 등 클라이언트 오류는 즉시 반환 */
function isRetryableStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

/* 1회 시도: 항상 예외를 삼키고 결과 객체를 돌려준다 (절대 던지지 않음) */
async function attemptOnce(cfg, req, fetchImpl, timeoutMs) {
  var controller = null;
  try { controller = new AbortController(); } catch (e) { controller = null; }
  var timer = null;
  var timedOut = false;

  try {
    var timeoutPromise = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        timedOut = true;
        try { if (controller) controller.abort(); } catch (e) {}
        var err = new Error('timeout');
        err.code = 'TIMEOUT';
        reject(err);
      }, timeoutMs);
    });

    var fetchPromise = Promise.resolve().then(function () {
      return fetchImpl(req.url, {
        method: 'POST',
        headers: req.headers,
        body: req.body,
        signal: controller ? controller.signal : undefined
      });
    });
    fetchPromise.catch(function () {});

    var res = await Promise.race([fetchPromise, timeoutPromise]);
    if (!res || !res.ok) {
      var status = res && typeof res.status === 'number' ? res.status : 0;
      return { ok: false, code: 'http_error', status: status, retryable: isRetryableStatus(status) };
    }

    var json = null;
    try {
      json = await Promise.race([
        Promise.resolve().then(function () { return res.json(); }).catch(function () { return null; }),
        timeoutPromise
      ]);
    } catch (e) {
      json = null;
    }
    if (timedOut) return { ok: false, code: 'timeout', retryable: true };
    if (!json) return { ok: false, code: 'bad_json', retryable: false };

    var text = extractText(cfg.provider, json);
    if (!text) return { ok: false, code: 'empty_answer', retryable: false };
    text = truncate(text, 6000);

    return { ok: true, text: text };
  } catch (e) {
    var code = (timedOut || (e && (e.code === 'TIMEOUT' || e.name === 'AbortError'))) ? 'timeout' : 'network';
    return { ok: false, code: code, retryable: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* 핵심 호출: 항상 예외를 삼키고 결과 객체를 돌려준다 (절대 던지지 않음)
   opts = { system, messages:[{role,content}], maxTokens, temperature, fetchImpl } */
async function generate(opts) {
  opts = opts || {};
  var cfg = resolveConfig();
  if (!cfg.configured) return fallback('no_provider');

  var fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return fallback('no_fetch');

  var system = truncate(opts.system || '', 8000);
  var messages = cleanMessages(opts.messages);
  if (!messages.length) return fallback('no_messages');

  var req = buildRequest(cfg, opts, system, messages);
  if (!req.url) return fallback('bad_config');

  var plan = timeoutPlan(cfg);
  var last = null;
  var attempts = 0;

  for (var i = 1; i <= plan.maxAttempts; i++) {
    attempts = i;
    var r = await attemptOnce(cfg, req, fetchImpl, plan.perAttemptMs);
    if (r.ok) {
      return { text: r.text, provider: cfg.provider, model: cfg.model, fallback: false, ok: true, attempts: i };
    }
    last = r;
    if (!r.retryable) break; /* 400/401/403 등은 재시도하지 않고 즉시 반환 */
  }

  var out = fallback(last && last.code ? last.code : 'fallback');
  out.attempts = attempts;
  return out;
}

module.exports = {
  generate: generate,
  resolveConfig: resolveConfig,
  publicConfig: publicConfig,
  isConfigured: isConfigured,
  PROVIDERS: PROVIDERS.slice(),
  _internal: {
    cleanMessages: cleanMessages,
    buildRequest: buildRequest,
    extractText: extractText,
    customChatUrl: customChatUrl,
    clampTimeout: clampTimeout,
    timeoutPlan: timeoutPlan,
    isRetryableStatus: isRetryableStatus
  }
};
