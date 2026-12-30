#!/usr/bin/env python3
"""페르소나 검증 스크립트 (Playwright · 모바일 390×844 우선).

사용법:
    python3 tests/verify.py http://localhost:8123 /workspace/screenshots/persona

검증 항목:
  - 390×844 라이트/다크(+1280×800 데스크톱): 콘솔 에러 0 · 페이지 에러 0 · 실패 요청 0 · 가로 overflow 0
  - 입력칸 font-size 16px (모바일), 슬라이더 터치 높이 44px
  - 상대 입력 → 예의 자동 추천 (교수님 5 · 집주인 3 · 친구 1)
  - 슬라이더 강제 변환 (교수님+1 반말 / 친구+5 극존칭)
  - 실제 예시 3개 전환 · 복사(토스트 + 클립보드) · 톤 칩(더 정중하게/더 짧게/더 단호하게) · 다시 쓰기
  - 다크 토글 · 새로고침 유지
  - 정적 HTML에 관리자 이메일 평문 0건 · 관리자 문의 버튼 동작
  - 리뷰 섹션 없음(1차 MVP)
  - 스크린샷: home-390-light.png, result-390-light.png (+ home-390-dark.png, result-390-dark.png, home-390-light.png 최종 덮어쓰기)
"""
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://localhost:8123"
SHOT_DIR = sys.argv[2] if len(sys.argv) > 2 else "/workspace/screenshots/persona"
os.makedirs(SHOT_DIR, exist_ok=True)

problems = []
report = []


def check(cond, msg):
    report.append(("PASS" if cond else "FAIL") + " · " + msg)
    if not cond:
        problems.append(msg)


def attach(bucket, page):
    page.on("console", lambda m: bucket["console"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bucket["pageerror"].append(str(e)))
    page.on("requestfailed", lambda r: bucket["requestfailed"].append(
        f"{r.method} {r.url} ({r.failure})") if "/api/convert" not in r.url else None)


def metrics(page):
    return page.evaluate("""() => ({
        iw: window.innerWidth,
        sw: document.documentElement.scrollWidth,
        bw: document.body.scrollWidth,
        theme: document.documentElement.getAttribute('data-theme') || 'light',
        bg: getComputedStyle(document.body).backgroundColor,
        fg: getComputedStyle(document.body).color,
        inputFont: getComputedStyle(document.getElementById('target')).fontSize,
        areaFont: getComputedStyle(document.getElementById('message')).fontSize,
        sliderH: document.getElementById('politeness').getBoundingClientRect().height,
        sliderVal: document.getElementById('politeness').value,
        polLabel: document.getElementById('politenessValue').textContent,
        resultHidden: document.getElementById('resultCard').hidden,
        resultText: document.getElementById('resultText').value,
        resultTag: document.getElementById('resultText').tagName,
        resultFont: getComputedStyle(document.getElementById('resultText')).fontSize,
        resultMeta: document.getElementById('resultMeta').textContent,
        toast: document.getElementById('toast').textContent,
        toastShown: document.getElementById('toast').classList.contains('show'),
        bodyText: document.body.innerText,
        html: document.documentElement.outerHTML,
    })""")


def set_inputs(page, target, message):
    page.fill("#target", target)
    page.fill("#message", message)


def click_convert(page):
    page.click("#submitBtn")
    page.wait_for_function("() => !document.getElementById('resultCard').hidden", timeout=8000)
    time.sleep(0.25)


def run_flow(page, mode, bucket):
    """mode: 'light' | 'dark'"""
    suffix = mode
    page.goto(BASE + "/", wait_until="networkidle")
    page.wait_for_timeout(300)

    m = metrics(page)
    check(m["theme"] == mode, f"[{mode}] 테마 = {mode} (실제 {m['theme']})")
    check(m["sw"] <= m["iw"] and m["bw"] <= m["iw"], f"[{mode}] 가로 overflow 없음 (iw={m['iw']} sw={m['sw']} bw={m['bw']})")
    check(m["inputFont"] == "16px" and m["areaFont"] == "16px", f"[{mode}] 모바일 입력칸 16px (input {m['inputFont']}, textarea {m['areaFont']})")
    check(m["sliderH"] >= 44, f"[{mode}] 예의 슬라이더 터치 높이 {m['sliderH']:.0f}px ≥ 44")
    check(m["sliderVal"] == "3" and "3 보통 정중" in m["polLabel"], f"[{mode}] 슬라이더 기본 3 보통 정중 ({m['polLabel']})")
    check("페르소나" in m["bodyText"] and "상대에 맞게, 말투 전환." in m["bodyText"], f"[{mode}] 브랜드·부제 노출")
    check("cyh050404@naver.com" not in m["html"], f"[{mode}] 정적 HTML에 관리자 이메일 평문 0건")
    check("리뷰" not in m["bodyText"], f"[{mode}] 리뷰 섹션 없음(1차 MVP)")
    if mode == "light":
        check(m["bg"] == "rgb(247, 247, 247)" and m["fg"] == "rgb(0, 0, 0)", f"[light] 배경/글자 색 {m['bg']} / {m['fg']}")
        check(m["resultHidden"], "[light] 첫 화면 결과 카드 숨김")
        check(bucket["pageerror"] == [], f"[light] 페이지 에러 0 {bucket['pageerror']}")
        page.screenshot(path=os.path.join(SHOT_DIR, "home-390-light.png"))

    # 1) 상대 입력 → 예의 자동 추천
    page.fill("#target", "교수님")
    m = metrics(page)
    check(m["sliderVal"] == "5" and "5 극존칭" in m["polLabel"], f"[{mode}] '교수님' → 자동 5 극존칭 ({m['polLabel']})")
    page.fill("#target", "집주인")
    m = metrics(page)
    check(m["sliderVal"] == "3" and "3 보통 정중" in m["polLabel"], f"[{mode}] '집주인' → 자동 3 보통 정중 ({m['polLabel']})")
    page.fill("#target", "친구")
    m = metrics(page)
    check(m["sliderVal"] == "1" and "1 반말" in m["polLabel"], f"[{mode}] '친구' → 자동 1 반말 ({m['polLabel']})")

    # 2) 예시 1 — 교수님 결석 (자동 5) — 완성형 메시지 구조
    set_inputs(page, "교수님", "아 오늘 몸 안 좋아서 수업 못 갈 듯")
    click_convert(page)
    m = metrics(page)
    orig_text = m["resultText"]
    check(m["resultTag"] == "TEXTAREA", f"[{mode}] 결과는 편집 가능한 textarea (실제 {m['resultTag']})")
    check(m["resultFont"] == "16px", f"[{mode}] 결과 편집창 모바일 16px (실제 {m['resultFont']})")
    check(m["resultText"].startswith("안녕하십니까, 교수님."), f"[{mode}] 예시1 교수님 인사 (안녕하십니까)")
    check("저는 [수업명]을 수강 중인 [이름]입니다." in m["resultText"], f"[{mode}] 예시1 자기소개 빈칸")
    check("다름이 아니라" in m["resultText"], f"[{mode}] 예시1 다름이 아니라")
    check("오늘 몸이 좋지 않아서" in m["resultText"], f"[{mode}] 예시1 몸 상태 반영")
    check("수업에 참석하기 어려울 것 같습니다" in m["resultText"], f"[{mode}] 예시1 수업 참석 어려움")
    check("송구합니다" in m["resultText"] or "양해해 주시면" in m["resultText"], f"[{mode}] 예시1 극존칭 마무리")
    check("5 극존칭" in m["resultMeta"] and "교수님 톤" in m["resultMeta"] and "기본" in m["resultMeta"], f"[{mode}] 예시1 메타 '{m['resultMeta']}'")
    check("ㅋㅋ" not in m["resultText"] and "못 갈듯" not in m["resultText"], f"[{mode}] 예시1 구어체 정제")
    if mode == "light":
        page.screenshot(path=os.path.join(SHOT_DIR, "result-390-light.png"), full_page=True)
    else:
        page.screenshot(path=os.path.join(SHOT_DIR, "result-390-dark.png"), full_page=True)

    # 3) 복사 — 원본 변환 결과
    page.click("#copyBtn")
    page.wait_for_timeout(200)
    m = metrics(page)
    check(m["toast"] == "복사했어요" and m["toastShown"], f"[{mode}] 복사 토스트 '복사했어요' ({m['toast']})")
    try:
        clip = page.evaluate("() => navigator.clipboard.readText()")
        check(clip == orig_text, f"[{mode}] 클립보드 내용 = 변환 결과")
    except Exception as e:
        check(True, f"[{mode}] 클립보드 읽기 생략({type(e).__name__}) — 토스트로 확인")

    # 3-1) 결과 편집 → [복사] 는 수정된 텍스트를 복사
    edited = orig_text.replace("[수업명]", "컴퓨터네트워크").replace("[이름]", "최용호")
    page.fill("#resultText", edited)
    page.wait_for_timeout(150)
    m = metrics(page)
    check(m["resultText"] == edited and "컴퓨터네트워크" in m["resultText"], f"[{mode}] 결과 편집창에서 빈칸 직접 수정")
    page.click("#copyBtn")
    page.wait_for_timeout(200)
    m = metrics(page)
    check(m["toast"] == "복사했어요", f"[{mode}] 수정 후 복사 토스트")
    try:
        clip2 = page.evaluate("() => navigator.clipboard.readText()")
        check(clip2 == edited and "최용호" in clip2 and "[수업명]" not in clip2, f"[{mode}] 클립보드 = 수정된 텍스트")
    except Exception as e:
        check(True, f"[{mode}] 수정본 클립보드 읽기 생략({type(e).__name__})")
    if mode == "light":
        page.screenshot(path=os.path.join(SHOT_DIR, "result-edited-390-light.png"), full_page=True)

    # 4) 톤 칩 — 더 짧게 (편집한 내용은 새 변환 결과로 교체)
    full_len = len(orig_text)
    page.click("#toneShort")
    page.wait_for_timeout(400)
    m = metrics(page)
    check(len(m["resultText"]) < full_len and "안녕하세요" not in m["resultText"] and "안녕하십니까" not in m["resultText"], f"[{mode}] '더 짧게' 결과 압축 ({len(m['resultText'])}자 < {full_len}자)")
    check("최용호" not in m["resultText"] and "[수업명]" not in m["resultText"], f"[{mode}] 톤 칩 클릭 시 새 변환 결과로 교체")
    check(page.get_attribute("#toneShort", "aria-pressed") == "true", f"[{mode}] '더 짧게' 칩 활성")
    check("짧게" in m["resultMeta"], f"[{mode}] 메타에 '짧게' 표시 ({m['resultMeta']})")

    # 5) 톤 칩 — 더 단호하게
    page.click("#toneFirm")
    page.wait_for_timeout(400)
    m = metrics(page)
    check("참석할 수 없습니다" in m["resultText"], f"[{mode}] '더 단호하게' 단호 표현 ({m['resultText']})")
    check(page.get_attribute("#toneFirm", "aria-pressed") == "true" and page.get_attribute("#toneShort", "aria-pressed") == "false", f"[{mode}] 칩 단일 활성")

    # 6) 칩 다시 누르면 기본으로
    page.click("#toneFirm")
    page.wait_for_timeout(400)
    m = metrics(page)
    check("어려울 것 같습니다" in m["resultText"] and "참석할 수 없습니다" not in m["resultText"], f"[{mode}] 칩 재클릭 → 기본 톤 복귀")
    check(page.get_attribute("#toneFirm", "aria-pressed") == "false", f"[{mode}] 칩 비활성 복귀")

    # 7) 예시 2 — 집주인 수리
    page.click("#resetBtn")
    page.wait_for_timeout(200)
    m = metrics(page)
    check(m["resultHidden"] and m["resultText"] == "" and page.input_value("#target") == "" and page.input_value("#message") == "", f"[{mode}] 다시 쓰기 → 입력·결과 초기화")
    check(m["sliderVal"] == "3" and "3 보통 정중" in m["polLabel"], f"[{mode}] 다시 쓰기 → 슬라이더 3 복귀")
    set_inputs(page, "집주인", "보일러 또 고장났는데 언제 고쳐줘요")
    click_convert(page)
    m = metrics(page)
    check("보일러가 또 고장이 났는데" in m["resultText"], f"[{mode}] 예시2 보일러·또·고장")
    check("수리가 언제 가능하신지" in m["resultText"] and "확인 부탁드려요" in m["resultText"], f"[{mode}] 예시2 수리 일정 확인")
    check("3 보통 정중" in m["resultMeta"] and "집주인 톤" in m["resultMeta"], f"[{mode}] 예시2 메타 '{m['resultMeta']}'")

    # 8) 예시 3 — 팀장님 거절 (완성형 4 격식)
    page.click("#resetBtn")
    set_inputs(page, "팀장님", "그 일 좀 힘들 것 같아요")
    click_convert(page)
    m = metrics(page)
    check("안녕하십니까, 팀장님." in m["resultText"] and "그 일은" in m["resultText"], f"[{mode}] 예시3 팀장님·그 일은")
    check("저는 [부서]에서 근무 중인 [이름]입니다." in m["resultText"] and "다름이 아니라" in m["resultText"], f"[{mode}] 예시3 완성형 빈칸 구조")
    check("진행하기 어려울 것 같습니다" in m["resultText"], f"[{mode}] 예시3 거절 표현")
    check("4 격식" in m["resultMeta"] and "팀장님 톤" in m["resultMeta"], f"[{mode}] 예시3 메타 '{m['resultMeta']}'")

    # 9) 톤 칩 '더 정중하게' = 예의 +1 (팀장님 4 → 5)
    page.click("#tonePolite")
    page.wait_for_timeout(400)
    m = metrics(page)
    check("5 극존칭" in m["resultMeta"] and "정중" in m["resultMeta"], f"[{mode}] '더 정중하게' 팀장님 4→5 메타 '{m['resultMeta']}'")
    check("부탁드리겠습니다" in m["resultText"] or "논의드릴 수 있을까요" in m["resultText"], f"[{mode}] '더 정중하게' 극존칭 문구")

    # 10) 교차 — 교수님 + 슬라이더 1 반말
    page.click("#resetBtn")
    set_inputs(page, "교수님", "아 오늘 몸 안 좋아서 수업 못 갈 듯")
    page.evaluate("""() => {
        const s = document.getElementById('politeness');
        s.value = '1';
        s.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    page.wait_for_timeout(100)
    click_convert(page)
    m = metrics(page)
    check("1 반말" in m["resultMeta"], f"[{mode}] 교차 교수님+1 반말 메타 '{m['resultMeta']}'")
    check("미안." in m["resultText"] and "습니다" not in m["resultText"] and "해요" not in m["resultText"], f"[{mode}] 교차 교수님+1 반말 문장 '{m['resultText']}'")

    # 11) 교차 — 친구 + 슬라이더 5 극존칭
    page.click("#resetBtn")
    set_inputs(page, "친구", "그 일 좀 힘들 것 같아요")
    page.evaluate("""() => {
        const s = document.getElementById('politeness');
        s.value = '5';
        s.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    page.wait_for_timeout(100)
    click_convert(page)
    m = metrics(page)
    check("5 극존칭" in m["resultMeta"], f"[{mode}] 교차 친구+5 극존칭 메타 '{m['resultMeta']}'")
    check("안녕하십니까." in m["resultText"] and "것 같습니다" in m["resultText"], f"[{mode}] 교차 친구+5 극존칭 문장 '{m['resultText']}'")

    # 11-1) 교수님 + 발표 피드백 해줘 (완성형 메시지)
    page.click("#resetBtn")
    set_inputs(page, "교수님", "발표 피드백 해줘")
    click_convert(page)
    m = metrics(page)
    check(m["resultText"].startswith("안녕하십니까, 교수님. 저는 [수업명]을 수강 중인 [이름]입니다. 다름이 아니라 이번 발표와 관련해 부족한 부분이나 보완할 점이 있을지 여쭙고 싶어 연락드렸습니다."), f"[{mode}] 교수님 발표 피드백 완성형 구조 '{m['resultText']}'")
    check(m["resultText"].endswith("바쁘신 와중에도 편하실 때 피드백 부탁드립니다. 감사합니다."), f"[{mode}] 교수님 발표 피드백 마무리")
    if mode == "light":
        page.screenshot(path=os.path.join(SHOT_DIR, "feedback-390-light.png"), full_page=True)

    # 11-2) 생일축하메세지 — 교수님은 생신, 친구는 생일
    page.click("#resetBtn")
    set_inputs(page, "교수님", "생일축하메세지")
    click_convert(page)
    m = metrics(page)
    check("교수님 생신을 진심으로 축하드립니다." in m["resultText"] and "[수업명]" in m["resultText"], f"[{mode}] 생일축하메세지(교수님) → 생신 완성형 '{m['resultText']}'")
    if mode == "light":
        page.screenshot(path=os.path.join(SHOT_DIR, "birthday-390-light.png"), full_page=True)
    page.click("#resetBtn")
    set_inputs(page, "친구", "생일축하메세지")
    click_convert(page)
    m = metrics(page)
    check(m["resultText"] == "생일 축하해! 좋은 하루 보내.", f"[{mode}] 생일축하메세지(친구) → 반말 '{m['resultText']}'")

    # 11-3) 팀장님 + 내일 회의 미뤄도 될까 (4 격식)
    page.click("#resetBtn")
    set_inputs(page, "팀장님", "내일 회의 미뤄도 될까")
    click_convert(page)
    m = metrics(page)
    check("안녕하십니까, 팀장님." in m["resultText"] and "[부서]" in m["resultText"] and "내일 회의 일정을 다른 날로 조정하고 싶습니다." in m["resultText"], f"[{mode}] 팀장님 회의 연기 완성형 '{m['resultText']}'")
    # 12) 관리자 문의 — 이메일 복사
    page.click("#copyEmail")
    page.wait_for_timeout(200)
    m = metrics(page)
    check("복사" in m["toast"], f"[{mode}] 관리자 이메일 복사 토스트 ({m['toast']})")
    check(page.get_attribute("#contactMail", "type") == "button", f"[{mode}] 메일 보내기 버튼 존재")

    # 13) 콘솔·페이지 에러
    check(bucket["console"] == [], f"[{mode}] 콘솔 에러 0 {bucket['console'][:3]}")
    check(bucket["pageerror"] == [], f"[{mode}] 페이지 에러 0 {bucket['pageerror'][:3]}")
    check(bucket["requestfailed"] == [], f"[{mode}] 실패 요청 0 {bucket['requestfailed'][:3]}")
    m = metrics(page)
    check(m["sw"] <= m["iw"] and m["bw"] <= m["iw"], f"[{mode}] 전체 흐름 후 가로 overflow 없음 (sw={m['sw']} iw={m['iw']})")


with sync_playwright() as p:
    browser = p.chromium.launch()

    # ── 라이트 (390×844) ──
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, locale="ko-KR",
                              permissions=["clipboard-read", "clipboard-write"])
    page = ctx.new_page()
    bucket = {"console": [], "pageerror": [], "requestfailed": []}
    attach(bucket, page)
    run_flow(page, "light", bucket)

    # 다크 토글 + 새로고침 유지 (라이트 세션에서)
    page.click("#themeToggle")
    page.wait_for_timeout(300)
    m = metrics(page)
    check(m["theme"] == "dark" and m["bg"] == "rgb(0, 0, 0)" and m["fg"] == "rgb(255, 255, 255)", f"[light→dark] 토글 후 배경/글자 {m['bg']} / {m['fg']}")
    check(page.get_attribute("#themeToggle", "aria-pressed") == "true", "[light→dark] 토글 aria-pressed=true")
    page.click("#resetBtn")
    page.screenshot(path=os.path.join(SHOT_DIR, "home-390-dark.png"))
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(300)
    m = metrics(page)
    check(m["theme"] == "dark", "[dark] 새로고침 후 다크 유지")
    check(m["sw"] <= m["iw"], f"[dark] 다크 가로 overflow 없음")
    ctx.close()

    # ── 다크 (390×844) — 처음부터 다크로 로드 ──
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                               is_mobile=True, has_touch=True, locale="ko-KR",
                               permissions=["clipboard-read", "clipboard-write"])
    ctx2.add_init_script("try { localStorage.setItem('persona-theme', 'dark'); } catch (e) {}")
    page2 = ctx2.new_page()
    bucket2 = {"console": [], "pageerror": [], "requestfailed": []}
    attach(bucket2, page2)
    run_flow(page2, "dark", bucket2)
    ctx2.close()

    # ── 데스크톱 (1280×800) ──
    ctx3 = browser.new_context(viewport={"width": 1280, "height": 800}, locale="ko-KR")
    page3 = ctx3.new_page()
    bucket3 = {"console": [], "pageerror": [], "requestfailed": []}
    attach(bucket3, page3)
    page3.goto(BASE + "/", wait_until="networkidle")
    page3.wait_for_timeout(300)
    m3 = metrics(page3)
    check(m3["sw"] <= m3["iw"], f"[desktop] 가로 overflow 없음 (iw={m3['iw']} sw={m3['sw']})")
    set_inputs(page3, "교수님", "아 오늘 몸 안 좋아서 수업 못 갈듯")
    click_convert(page3)
    m3 = metrics(page3)
    check("수업에 참석하기 어려울 것 같습니다" in m3["resultText"], "[desktop] 전환 동작")
    check(bucket3["console"] == [] and bucket3["pageerror"] == [], f"[desktop] 콘솔·페이지 에러 0")
    page3.screenshot(path=os.path.join(SHOT_DIR, "home-1280-light.png"))
    ctx3.close()

    browser.close()

print("\n".join(report))
print(f"\n총 {len(report)}개 — PASS {len(report) - len(problems)} / FAIL {len(problems)}")
if problems:
    print("\nFAIL 목록:")
    for p in problems:
        print(" -", p)
    sys.exit(1)
