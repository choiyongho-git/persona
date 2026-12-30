# AGENTS.md — persona (페르소나)

최용호의 **한국어 말투 변환기** `페르소나` (`https://persona.choiyongho.kr` 목표, 가칭 도메인).
작업 전 이 문서와 `README.md`를 읽으세요. 다른 AI가 이어받아 작업할 때의 공용 인수인계 문서입니다.

## 절대 규칙 (공개 페이지)

- **개인정보 금지**: 전화번호, 생년월일, 군 복무·부대·지역, 개인 이메일, 성적, 주소 같은 사적 정보를 넣지 않는다. 이름 `최용호`와 공개 서비스 이름만 노출한다.
- **예외 1개**: 하단 `관리자 문의`의 이메일(`cyh050404@naver.com`)만 허용되지만, **정적 HTML에 평문으로 쓰지 않는다**. JS에서 `['cyh050404', 'naver.com'].join('@')` 로 클릭 시에만 조합한다(기존 `choiyongho.kr` 규칙 그대로). `grep -c "cyh050404@naver.com" index.html` → **0** 이어야 한다.
- 공개 저장소(`choiyongho-git/persona`)이자 공개 페이지다. 커밋 메시지·README·OG 이미지에도 사적 정보를 남기지 않는다.
- 방문자는 **읽기만** 한다. 입력값은 서버에 저장하지 않는다(변환 요청은 그대로 처리 후 버림). 수정·배포는 최용호 계정으로만.

## 디자인 & UX 원칙 (용호님이 정한 그대로)

- 브랜드: **`페르소나`** — 부제 한 줄 `상대에 맞게, 말투 전환.` 만 작게. 설명 벽·드롭다운 10개·과한 AI 설명 금지.
- 색: **순수 검·흰 모노크롬**(컬러 금지).
  - 라이트: 배경 `#F7F7F7`, 카드 `#FFFFFF`, 글자 `#000000`
  - 다크: 배경 `#000000`, 카드 `#111111`, 글자 `#FFFFFF`
  - 모든 색·라운드·간격은 `index.html` `<style>` 맨 위 CSS 변수(`:root`, `html[data-theme="dark"]`)에만 정의.
  - 우측 상단 다크/라이트 토글 (`localStorage['persona-theme']`, 첫 페인트 전 적용 스크립트).
- **첫 화면 핵심**: 입력칸 2개 + 예의 슬라이더 1개 + `[전환]` 버튼.
  ```
  상대:        [교수님, 팀장님, 집주인, 친구…]
  예의:        ●──────────  (1~5, 현재 단계 라벨 우측에 작게: 3 보통 정중)
  하고싶은 말:  [예: 아 오늘 못 갈 것 같아요]
  [ 전환 ]     (검은/흰색 풀와이드)
  ```
- **예의 5단계**: `1 반말` / `2 편한 존댓말` / `3 보통 정중` / `4 격식` / `5 극존칭`.
  - `상대:` 입력에 따라 **자동 추천**(사용자가 슬라이더를 직접 움직이기 전까지만): 교수님·강사·조교 → 5, 상사·팀장·사장·거래처·고객 → 4, 집주인·임대인·부동산·알바·점주·일반 → 3, 선배·모르는 사람·중고거래 → 3(2~3), 부모님 → 2, 친구·동기·룸메·연인 → 1.
  - 사용자가 슬라이더를 직접 옮기면 그 단계로 **강제 변환**(교수님 + 1 → 반말, 친구 + 5 → 극존칭).
- **전환 결과 카드**: 바로 편집 가능한 `textarea` 결과(`.result-edit`, 자동 높이 조절, 모바일 16px) → 사용자가 `[수업명]`·`[이름]` 같은 빈칸이나 표현을 그 자리에서 수정 가능 → `[복사]`(**현재 편집창의 텍스트** 복사, 클립보드 + iOS textarea 폴백 + 토스트 `복사했어요`) · `[다시 쓰기]` → 아래 1줄 톤 칩 `더 정중하게` / `더 짧게` / `더 단호하게`(누르면 새 변환 결과를 편집창에 다시 넣고, 활성 칩 다시 누르면 기본으로).
  - 결과 카드 상단 미니멀 한 줄: `기본 · 5 극존칭 · 교수님 톤` 형식(톤 · 예의 · 상대).
  - `원문에서 고친 점` 같은 과한 AI 설명 금지.
- **모바일**(`@media (max-width: 768px)`): 입력칸 `font-size: 16px !important`(iOS 자동 줌 방지), `html/body { overflow-x: clip; overscroll-behavior-x: none; }`, 터치 영역 44px 이상, 슬라이더 썸 24px·트랙 4px.
- **리뷰 섹션 없음**(1차 MVP는 초깔끔하게). 하단은 `관리자 문의` + `[이메일 복사]` · `[메일 보내기]` 만.
- `robots.txt`: `User-agent: * / Allow: /` + `User-agent: Google-Extended / Allow: /`.

## 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 페이지 전체(HTML + CSS 인라인 + 앱 스크립트). 외부 폰트·CDN·라이브러리 요청 0건 |
| `src/converter.js` | **브라우저·Node 공용 내장 변환 엔진**(UMD, 의존성 0). 관계 감지·의도 감지·구어체 정제·예의 1~5·톤 |
| `api/convert.js` | Vercel Serverless: `GET` 설정 상태만 / `POST { target, message, politeness, tone }` → `{ ok, engine, provider, model, result, fallback, meta, intent, politeness }` |
| `api/lib/llm.js` | 교체형 멀티 프로바이더 어댑터 (CAU Major Pro `api/ai.js` 검증 구조 그대로) |
| `tests/converter.test.js` | 엔진 단위 테스트 32개 (관계×의도×예의 1~5×톤, 완성형 구조·생일/인사 키워드, 교차 케이스 포함) |
| `tests/api-handler.test.js` | `/api/convert` 핸들러 단위 테스트 19개 (Mock req/res·fetch, 프롬프트 규칙 포함) |
| `tests/llm.test.js` | LLM 어댑터 테스트 19개 (Gemini 4초×2회 재시도 포함) |
| `icon.svg` / `favicon.svg` / `favicon-32.png` / `apple-touch-icon.png` / `og.png` | 아이콘·공유 이미지 |
| `vercel.json` / `.env.example` / `robots.txt` / `sitemap.xml` | 배포 설정 |

## 변환 엔진 (`src/converter.js`)

- 공개 API: `PersonaConverter.convert({ target, message, politeness, tone })`, `suggestPoliteness(target)`, `detectRelation(target)`, `detectIntent(message)`, `cleanMessage(message)`, `LEVELS`, `TONES`.
- 반환: `{ ok, result, meta, relation, relationLabel, intent, politeness, politenessLabel, tone, autoPoliteness }`.
- **관계 감지**(`target`): `professor`(교수·강사·조교) / `boss`(팀장·상사·사장·부장·대표) / `client`(거래처·고객·업체) / `landlord`(집주인·임대인·부동산·관리실) / `parttime`(알바·매니저·점주·점장) / `senior`(선배) / `friend`(친구·동기·룸메) / `lover`(연인·썸·소개팅) / `family`(부모·엄마·아빠·할머니…) / `stranger`(모르는 사람·중고거래·일반).
- **의도 감지**: `thanks` / `birthday`(생일·생신) / `season`(새해·설·추석·연말·명절) / `congrats`(합격·승진·결혼·출산·취업 등) / `comfort`(쾌유·안부·위로·건강) / `absence`(결석·병결) / `submission`(과제·제출 연기·연장) / `lateness`(지각) / `postpone`(연기·미루·일정 변경) / `complaint`(고장·수리·환불·항의) / `recommendation`(추천서) / `feedback`(피드백·첨삭·검토) / `meeting`(면담·상담) / `grade`(성적·출석) / `reminder`(확인·독촉) / `refusal`(거절) / `inquiry`(문의·질문) / `apology` / `general`.
- **완성형 구조(예의 4~5)**: 격식 관계(교수·팀장·거래처·집주인·알바·선배·일반)는 `안녕하십니까, …님.` → 자기소개 빈칸(`[수업명]`, `[부서]`, `[소속]`, `[호수]`, `[근무지]`, `[이름]`) → `다름이 아니라 …` → 구체적 요청 → 정중한 마무리. 예의 1~3은 빈칸 없이 담백한 카톡/문자 흐름. 축하·안부·인사는 `다름이 아니라` 없이 자연스럽게(`생신` vs `생일` 구분). `키워드만 입력`(“생일축하메세지”, “새해인사”, “감사인사”, “발표 피드백”)도 그 상황에 맞는 완성 문장으로 새로 쓴다.
- **정제**: 초성(ㅋㅋ·ㅠㅠ·ㅇㅇ·ㄹㅇ), 추임새(아·음·좀·그냥·약간), `~듯`, `안 됨`, `귀찮아`, `죄송요` 등을 정리. 단 `오늘`의 `오`처럼 단어 안 글자는 건드리지 않는다(추임새는 뒤에 공백·쉼표·점이 있을 때만 제거).
- **예의 1~5**가 말투의 축이고 `tone`은 그 위의 조정: `default` / `polite`(예의 +1, 최대 5) / `short`(인사·맺음말 빼고 압축) / `firm`(양보 표현 덜고 단호하게).
- `politeness` 생략·0 → 상대 기본값 자동. 1~5 밖의 숫자는 1~5로 보정.
- **앵커 예시(테스트가 지킨다)**:
  - `교수님` + `발표 피드백 해줘` → `안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 다름이 아니라 이번 발표와 관련해 부족한 부분이나 보완할 점이 있을지 여쭙고 싶어 연락드렸습니다. 바쁘신 와중에도 편하실 때 피드백 부탁드립니다. 감사합니다.`
  - `교수님` + `아 오늘 몸 안 좋아서 수업 못 갈듯` → `안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 다름이 아니라 오늘 몸이 좋지 않아서 수업에 참석하기 어려울 것 같습니다. 불편을 드려 송구합니다. 너그럽게 양해해 주시면 감사하겠습니다.`
  - `팀장님` + `내일 회의 미뤄도 될까` → `안녕하십니까, 팀장님. 저는 [부서]에서 근무 중인 [이름]입니다. 다름이 아니라 내일 회의 일정을 다른 날로 조정하고 싶습니다. 가능한 날짜를 알려 주시면 맞춰 진행하겠습니다. 감사합니다.`
  - `생일축하메세지` + `교수님`(5) → `안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 교수님 생신을 진심으로 축하드립니다. 늘 건강하시고 좋은 일만 가득하시길 바랍니다.` / `친구`(1) → `생일 축하해! 좋은 하루 보내.`
  - `집주인` + `보일러 또 고장났는데 언제 고쳐줘요` → `안녕하세요. 보일러가 또 고장이 났는데, 수리가 언제 가능하신지 확인 부탁드려요.`
  - `팀장님` + `그 일 좀 힘들 것 같아요` → `안녕하십니까, 팀장님. 저는 [부서]에서 근무 중인 [이름]입니다. 다름이 아니라 말씀하신 그 일은 제가 맡아서 진행하기 어려울 것 같습니다. 양해 부탁드립니다. 죄송합니다.`

## API (`api/convert.js`)

- `GET /api/convert` → `{ ok, configured, provider, model, fallback }` (키 절대 노출 금지).
- `POST /api/convert` body `{ target, message, politeness(1~5, 선택), tone(default|polite|short|firm) }`
  - 키 미설정 → `engine:'local'`, `fallback:true`, `result` = 내장 엔진 결과(즉시, fetch 안 함).
  - 키 설정 → `llm.generate` 호출(프롬프트에 관계·예의 단계·톤·원문 포함), 성공 시 `engine:'llm'`, `fallback:false`. 실패·타임아웃·빈 응답 → 내장 엔진 결과로 `fallback:true`(에러 원문·키 노출 없음).
  - `message` 없음 → `400 { ok:false, reason:'missing_message' }`.
- 환경변수(모두 선택): `AI_PROVIDER`(auto 기본) · `AI_MODEL` · `AI_BASE_URL`+`AI_API_KEY`(custom) · `OPENAI_API_KEY` · `GEMINI_API_KEY` · `ANTHROPIC_API_KEY` · `AI_TIMEOUT_MS`. auto 순서: Gemini → OpenAI → Anthropic → custom.
- **Gemini 재시도**: 시도당 4초(기본)·최대 2회 시도(총 예산 ~8초, 클라이언트 12초·Vercel maxDuration 10초 안). 타임아웃·네트워크·일시적 5xx(408/429/5xx)면 즉시 1회 재시도하고, 400/401/403 등 클라이언트 오류는 재시도하지 않는다. `AI_TIMEOUT_MS` 는 전체 예산으로 반영해 2회에 나눈다(8000 → 시도당 4000). 다른 프로바이더는 1회 호출 그대로. 응답에 `attempts`(시도 횟수) 포함.
- **프런트 동작**: 로드 시 `GET /api/convert`로 설정 여부만 확인(2.5초 타임아웃, 실패하면 조용히 내장 엔진). 미설정·정적 호스팅(GitHub Pages 등)이면 페이지 로드 후 외부 요청 없이 `PersonaConverter.convert` 로 0.1초 내 변환. 외부 AI 설정 시에만 `POST /api/convert`(12초 타임아웃), 실패하면 내장 엔진 폴백.

## 바꾸는 곳 (한 곳 원칙)

| 바꿀 것 | 위치 |
|---|---|
| 상대 자동 추천·관계 규칙 | `src/converter.js` `RELATION_RULES` / `RELATIONS` |
| 의도 규칙·문장 틀 | `src/converter.js` `INTENT_RULES` / `compose*` 함수들 |
| 예의 5단계 라벨 | `src/converter.js` `LEVELS` (UI 라벨은 엔진의 `LEVELS`에서 읽어 온다) |
| 색·다크 테마 | `index.html` `<style>` 맨 위 CSS 변수 (무채색만 유지) |
| 관리자 이메일 | `index.html` 스크립트 `adminEmail()` = `['cyh050404', 'naver.com'].join('@')` (HTML 평문 금지) |
| 메타·OG·canonical | `index.html` `<head>` (현재 `https://persona.choiyongho.kr/` 기준) |
| 외부 AI 프롬프트 | `api/convert.js` `SYSTEM_PROMPT` / `buildUserText` |

## 실행·테스트·배포

- 테스트(외부 네트워크 없음): `/workspace/.local/node/bin/node --test tests/*.test.js` (또는 `npm test`) — 70개.
- 배포: Vercel 프로젝트 `persona` (저장소 `choiyongho-git/persona` 연결). **아직 Vercel 프로젝트/DNS가 연결되지 않았다면** 아래 "남은 연결" 참고.
- 도메인: `persona.choiyongho.kr` — **가비아 DNS 레코드는 용호님 확인 전까지 추가하지 않는다**(2026-12-28 기준 미추가).
- 로컬 미리보기: `python3 -m http.server` 등으로 루트를 열면 `/` 와 `/src/converter.js` 로 동작(`/api/convert` 는 404 → 자동으로 내장 엔진).
- Playwright 검증 스크립트: `tests/verify.py` (390×844 라이트/다크, 콘솔 에러 0, 가로 넘침 0, 입력칸·결과 편집창 16px, 예의 슬라이더, 완성형 예시·결과 편집→복사→톤 칩→다시 쓰기, 관리자 문의). 이 환경에서는 `LD_LIBRARY_PATH=/workspace/.local/sysroot/usr/lib/x86_64-linux-gnu:/workspace/_scratch/shlibs python3 tests/verify.py <url> <shot_dir>` 로 실행한다. 스크린샷은 `/workspace/screenshots/persona-local/` (라이브는 `/workspace/screenshots/persona-live/`).

## 배포 상태 · 남은 연결 (2026-12-28 기준)

- **Vercel 프로젝트 `persona` 생성 완료** (GitHub `choiyongho-git/persona` `main` 연결 → push 시 자동 배포). Hobby 플랜.
- **2026-12-30: Vercel 환경변수 `GEMINI_API_KEY` 등록(Production·Preview, Secret) → LLM 변환 활성.** `GET /api/convert` 가 `{configured:true, provider:"gemini", model:"gemini-3.1-flash-lite"}` 로 응답하고, `POST` 는 `engine:"llm"`, `provider:"gemini"` 로 답한다. 키 값은 Vercel 환경변수와 vault(이름 `GEMINI_API_KEY`, `vercel.com` 한정)에만 있다.
- Gemini 기본 모델은 `gemini-3.1-flash-lite` (구 기본값 `gemini-2.5-flash` 는 신규 키에 404 "no longer available to new users" 로 막힘, `gemini-3.5-flash-lite` 는 간헐적으로 8초 초과).
- **실제 라이브 URL**: https://persona-blond-eta.vercel.app (Production, HTTP 200, `/api/convert` GET/POST 동작).
- Vercel Domains에 `persona.choiyongho.kr` 를 **추가만 해 둔 상태** (`Invalid Configuration` · DNS 미설정).
- **가비아 DNS 레코드는 용호님 확인 전까지 추가하지 않는다.** 확인되면 아래 1줄을 추가하고 Vercel Domains에서 `Refresh status`:
  - `CNAME` · 호스트 `persona` · 값 `85dbf5a0a6aa3f61.vercel-dns-017.com.` · TTL `600` (기존 `place`/`cau`/`www`/`rjfm3` 와 같은 방식)
- (선택) Vercel 환경변수에 무료 `GEMINI_API_KEY` 하나를 넣으면 `/api/convert` 가 LLM 변환으로 업그레이드된다(없어도 내장 엔진으로 100% 동작).
