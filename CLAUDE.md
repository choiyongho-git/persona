# CLAUDE.md

이 저장소의 작업 규칙은 `AGENTS.md` 를 따른다. (`@AGENTS.md`)

요약:
- 공개 페이지다. 전화번호·생년월일·군 복무/지역·이메일·성적 등 사적 정보를 절대 넣지 않는다. (관리자 문의 이메일조차 HTML 평문 금지 — 클릭 시 JS 조합)
- 빌드 없음, 외부 요청 없음(폰트·CDN 0). **순수 검·흰 모노크롬**(컬러 금지) 라이트 기본 + 우측 상단 다크 토글.
- 첫 화면은 `상대` 입력 + `예의` 슬라이더(1~5) + `하고싶은 말` + `[전환]` 뿐. 설명 벽·드롭다운 10개·과한 AI 설명 금지.
- 변환 엔진은 `src/converter.js` 한 곳(브라우저·Node 공용). 예의 1~5가 축이고 `tone`(default/polite/short/firm)이 조정.
- `/api/convert` 는 외부 LLM이 설정된 경우에만 LLM을 쓰고, 없으면 `src/converter.js` 로 폴백한다.
- 수정 후 `node --test tests/*.test.js` (50개) 와 `tests/verify.py` 로 검증한다.
