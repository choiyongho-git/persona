# 페르소나 (persona) — 상대에 맞게, 말투 전환

상대(교수님·팀장님·집주인·친구…)와 **예의 정도(1~5)** 를 정하고 하고 싶은 말을 적으면, 상대에 맞는 자연스러운 한국어 문장으로 바꿔 주는 웹 앱입니다.
외부 AI 키가 없어도 **브라우저 내장 한국어 변환 엔진**이 0.1초 만에 변환하고, Vercel에 무료 AI 키 하나를 넣으면 `/api/convert` 가 LLM 변환으로 업그레이드됩니다.

- **라이브**: https://persona-blond-eta.vercel.app (Vercel 프로젝트 `persona` · `main` push 시 자동 배포)
- **목표 도메인**: https://persona.choiyongho.kr — Vercel 프로젝트에 도메인만 추가해 둔 상태(`Invalid Configuration`). 가비아 DNS `CNAME persona → 85dbf5a0a6aa3f61.vercel-dns-017.com.` (TTL 600) 는 용호님 확인 후 추가
- **저장소**: https://github.com/choiyongho-git/persona (공개)
- **디자인**: 순수 검·흰 모노크롬 (라이트 `#F7F7F7` / `#FFFFFF` / `#000000`, 다크 `#000000` / `#111111` / `#FFFFFF`), 우측 상단 다크/라이트 토글, 빌드 없음, 외부 폰트·CDN 0

## 화면

```
페르소나
상대에 맞게, 말투 전환.

상대        [교수님, 팀장님, 집주인, 친구…]
예의        ●──────────        3 보통 정중
하고싶은 말  [예: 아 오늘 못 갈 것 같아요]
[ 전환 ]

┌ 변환 결과 ───────────────────────────┐
│ 기본 · 5 극존칭 · 교수님 톤           │
│ ┌────────────────────────────────┐ │
│ │ 안녕하십니까, 교수님. 저는      │ │
│ │ [수업명]을 수강 중인 [이름]입니다…│ │  ← 바로 수정 가능한 편집창
│ └────────────────────────────────┘ │
│ [복사]              [다시 쓰기]      │
│ (더 정중하게) (더 짧게) (더 단호하게) │
└──────────────────────────────────────┘
```

- **결과 편집**: 결과는 원본이 아니라 바로 고칠 수 있는 `textarea`(자동 높이 조절, 모바일 16px)로 보여지며, `[수업명]`·`[이름]` 같은 빈칸을 그 자리에서 채울 수 있습니다. `[복사]` 는 **현재 편집창에 있는 텍스트**를 복사합니다. 톤 칩을 누르면 새 변환 결과로 교체됩니다.

- **예의 5단계**: `1 반말` · `2 편한 존댓말` · `3 보통 정중` · `4 격식` · `5 극존칭`
  - `상대`를 입력하면 그에 맞는 단계를 자동 추천하고(교수님 5 · 팀장님/거래처 4 · 집주인/알바/일반 3 · 부모님 2 · 친구/연인 1), 슬라이더를 직접 옮기면 그 단계로 강제 변환합니다(교수님 + 1 → 반말, 친구 + 5 → 극존칭).
- **톤 미세조정 칩**: `더 정중하게`(예의 한 단계 위) · `더 짧게` · `더 단호하게` — 누르면 즉시 재변환, 활성 칩을 다시 누르면 기본으로.
- `[복사]` 는 클립보드 API + iOS 폴백(textarea/execCommand) + `복사했어요` 토스트.
- 하단 `관리자 문의`: 정적 HTML에 이메일 평문 0건 — 클릭 시 `['cyh050404', 'naver.com'].join('@')` 로 조합해 복사/mailto.
- 리뷰 섹션은 1차 MVP에서 넣지 않았습니다(초깔끔).

## 실제 예시 (내장 엔진 출력)

| 상대 | 하고 싶은 말 | 예의 | 결과 |
|---|---|---|---|
| 교수님 | 발표 피드백 해줘 | 5 극존칭 | 안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 다름이 아니라 이번 발표와 관련해 부족한 부분이나 보완할 점이 있을지 여쭙고 싶어 연락드렸습니다. 바쁘신 와중에도 편하실 때 피드백 부탁드립니다. 감사합니다. |
| 교수님 | 아 오늘 몸 안 좋아서 수업 못 갈듯 | 5 극존칭 | 안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 다름이 아니라 오늘 몸이 좋지 않아서 수업에 참석하기 어려울 것 같습니다. 불편을 드려 송구합니다. 너그럽게 양해해 주시면 감사하겠습니다. |
| 팀장님 | 내일 회의 미뤄도 될까 | 4 격식 | 안녕하십니까, 팀장님. 저는 [부서]에서 근무 중인 [이름]입니다. 다름이 아니라 내일 회의 일정을 다른 날로 조정하고 싶습니다. 가능한 날짜를 알려 주시면 맞춰 진행하겠습니다. 감사합니다. |
| 교수님 | 생일축하메세지 | 5 극존칭 | 안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 교수님 생신을 진심으로 축하드립니다. 늘 건강하시고 좋은 일만 가득하시길 바랍니다. |
| 친구 | 생일축하메세지 | 1 반말 | 생일 축하해! 좋은 하루 보내. |
| 집주인 | 보일러 또 고장났는데 언제 고쳐줘요 | 3 보통 정중 | 안녕하세요. 보일러가 또 고장이 났는데, 수리가 언제 가능하신지 확인 부탁드려요. |
| 팀장님 | 그 일 좀 힘들 것 같아요 | 4 격식 | 안녕하십니까, 팀장님. 저는 [부서]에서 근무 중인 [이름]입니다. 다름이 아니라 말씀하신 그 일은 제가 맡아서 진행하기 어려울 것 같습니다. 양해 부탁드립니다. 죄송합니다. |
| 친구 | 오늘 밥 먹을래 | 1 반말 | 오늘 밥 먹을래 |

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 페이지 전체 (HTML + CSS 인라인 + 앱 스크립트) |
| `src/converter.js` | 브라우저·Node 공용 내장 변환 엔진 (UMD, 의존성 0) |
| `api/convert.js` | Vercel Serverless — `GET` 설정 상태 / `POST` 변환 (외부 LLM 없으면 내장 엔진 폴백) |
| `api/lib/llm.js` | 교체형 멀티 프로바이더 LLM 어댑터 (Gemini → OpenAI → Anthropic → custom) |
| `tests/converter.test.js` | 엔진 단위 테스트 (관계 × 의도 × 예의 1~5 × 톤, 교차 케이스) |
| `tests/api-handler.test.js` | `/api/convert` 핸들러 테스트 (Mock req/res·fetch) |
| `tests/llm.test.js` | LLM 어댑터 테스트 |
| `tests/verify.py` | Playwright 모바일(390×844) 라이트/다크 검증 |
| `icon.svg` · `favicon-32.png` · `apple-touch-icon.png` · `og.png` | 아이콘·공유 미리보기 |
| `robots.txt` · `sitemap.xml` · `vercel.json` · `.env.example` | 검색·배포 설정 |

## 테스트

```bash
node --test tests/*.test.js   # 70개 (엔진 32 · 핸들러 19 · 어댑터 19)
```

## API

```
GET  /api/convert
  → { ok, configured, provider, model, fallback }        (키는 절대 노출 안 함)

POST /api/convert
  body: { target, message, politeness: 1~5 (선택), tone: "default"|"polite"|"short"|"firm" }
  → { ok, engine, provider, model, result, fallback, meta, intent, politeness, politenessLabel }
```

- 환경변수(모두 선택): `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `AI_BASE_URL` + `AI_API_KEY` / `AI_MODEL` / `AI_PROVIDER` / `AI_TIMEOUT_MS`.
- Gemini 호출은 시도당 4초(기본)·최대 2회 시도(총 ~8초 예산, `AI_TIMEOUT_MS` 로 조절)로, 타임아웃·일시적 5xx(408/429/5xx)면 즉시 1회 재시도합니다. 400/401/403 등 클라이언트 오류는 재시도하지 않습니다. 다른 프로바이더는 1회 호출 그대로입니다.
- 키가 없으면 `POST` 는 곧바로 `engine:"local"`, `fallback:true` 로 내장 엔진 결과를 돌려줍니다(fetch 안 함). 키가 있어도 실패·타임아웃이면 같은 폴백.
- 프런트는 로드 시 `GET /api/convert` 로 설정 여부만 확인해, 미설정·정적 호스팅이면 페이지에서 바로 `src/converter.js` 로 변환합니다.

## 배포 메모

- Vercel 프로젝트 `persona` 가 저장소 `choiyongho-git/persona` 의 `main` 에 연결되어 있어 push 시 자동 배포됩니다(`vercel.json` 설정대로 `api/convert.js` maxDuration 10s + 정적 파일).
- Vercel 환경변수 `GEMINI_API_KEY`(Production·Preview) 가 등록돼 있어 `/api/convert` 가 Gemini(`gemini-3.1-flash-lite`)로 변환합니다(2026-12-30).
- **가비아 DNS `persona.choiyongho.kr` 레코드(`CNAME persona → 85dbf5a0a6aa3f61.vercel-dns-017.com.`, TTL 600)는 아직 추가하지 않았습니다 — 용호님 확인 후 추가.**
- 인수인계 상세는 `AGENTS.md`, 짧은 규칙은 `CLAUDE.md` 를 참고하세요.
