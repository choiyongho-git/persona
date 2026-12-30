/* ============================================================
   페르소나 — 브라우저·Node 공용 한국어 말투 변환 엔진 (의존성 0)

   convert({ target, message, politeness, tone }) →
     { ok, result, meta, relation, relationLabel, intent, politeness, tone }

   · target      : 상대 (예: "교수님", "집주인", "친구") — 관계·기본 예의를 추천
   · message     : 하고 싶은 말 (구어체·속어 정제 후 의도 감지)
   · politeness  : 1~5 (1 반말 · 2 편한 존댓말 · 3 보통 정중 · 4 격식 · 5 극존칭)
                   생략하면 상대에 맞는 기본값을 자동 선택
   · tone        : default | polite(한 단계 정중하게) | short(더 짧게) | firm(더 단호하게)
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PersonaConverter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.2.0';

  /* ── 예의 5단계 ─────────────────────────────────────────── */
  var LEVELS = {
    1: { key: 'casual',   label: '반말' },
    2: { key: 'friendly', label: '편한 존댓말' },
    3: { key: 'polite',   label: '보통 정중' },
    4: { key: 'formal',   label: '격식' },
    5: { key: 'highest',  label: '극존칭' }
  };

  var TONES = {
    default: { label: '기본' },
    polite:  { label: '정중' },
    short:   { label: '짧게' },
    firm:    { label: '단호' }
  };

  /* ── 관계 규칙 (먼저 맞는 규칙이 이김) ───────────────────── */
  var RELATION_RULES = [
    { key: 'professor', words: ['교수', '강사', '조교', '선생님', '쌤', '학과장', '지도교수', '석사', '박사과정'] },
    { key: 'landlord',  words: ['집주인', '임대인', '건물주', '부동산', '관리실', '관리사무소', '관리소', '임대', '월세집', '자취방 주인'] },
    { key: 'client',    words: ['거래처', '고객', '클라이언트', '업체', '고객사', '외주', '파트너', '바이어', '납품', '협력사'] },
    { key: 'parttime',  words: ['알바', '아르바이트', '매니저', '점주', '점장', '스토어', '편의점', '근무지', '파트타이머'] },
    { key: 'lover',     words: ['연인', '여자친구', '남자친구', '여친', '남친', '썸', '소개팅', '애인', '와이프', '남편', '아내', '여보', '자기야'] },
    { key: 'family',    words: ['부모', '엄마', '아빠', '어머니', '아버지', '할머니', '할아버지', '외할머니', '외할아버지', '삼촌', '이모', '고모', '숙모', '큰아빠', '장인', '장모', '시어머니', '시아버지', '어른', '형', '누나', '오빠', '언니', '동생'] },
    { key: 'friend',    words: ['친구', '동기', '룸메', '룸메이트', '베프', '절친', '친한', '학교 친구', '동네 친구'] },
    { key: 'senior',    words: ['선배', '선임', '수석', '멘토'] },
    { key: 'boss',      words: ['팀장', '상사', '부장', '과장', '차장', '대리', '실장', '본부장', '사장', '대표', '이사', '임원', '파트장', '그룹장', '회사', '직속'] },
    { key: 'stranger',  words: ['모르는 사람', '낯선', '중고거래', '당근', '이웃', '주민', '처음 보는', '행인', '택배', '기사', '일반'] }
  ];

  /* 관계별 기본값: 예의 단계 · 기본 사건 명사 · 격식 어휘 */
  var RELATIONS = {
    professor: { key: 'professor', label: '교수님', defaultPoliteness: 5, event: '수업',  honorific: true },
    boss:      { key: 'boss',      label: '팀장님', defaultPoliteness: 4, event: '일정',  honorific: true },
    client:    { key: 'client',    label: '담당자님', defaultPoliteness: 4, event: '일정', honorific: true },
    landlord:  { key: 'landlord',  label: '집주인', defaultPoliteness: 3, event: '일정',  honorific: false },
    parttime:  { key: 'parttime',  label: '매니저님', defaultPoliteness: 3, event: '근무', honorific: true },
    senior:    { key: 'senior',    label: '선배님', defaultPoliteness: 3, event: '일정',  honorific: true },
    stranger:  { key: 'stranger',  label: '일반',   defaultPoliteness: 3, event: '일정',  honorific: false },
    family:    { key: 'family',    label: '부모님', defaultPoliteness: 2, event: '약속',  honorific: false },
    lover:     { key: 'lover',     label: '연인',   defaultPoliteness: 1, event: '약속',  honorific: false },
    friend:    { key: 'friend',    label: '친구',   defaultPoliteness: 1, event: '약속',  honorific: false }
  };

  var HONORIFIC_TITLES = ['교수', '강사', '팀장', '부장', '과장', '차장', '실장', '본부장', '사장', '대표', '점주', '점장', '매니저', '선배', '선생', '이사', '원장', '조교', '파트장', '그룹장', '선임', '수석'];
  var FAMILY_LIKE = ['엄마', '아빠', '어머니', '아버지', '부모님', '할머니', '할아버지', '외할머니', '외할아버지', '삼촌', '이모', '고모', '숙모', '큰아빠', '형', '누나', '오빠', '언니', '동생', '여보'];
  var ROLE_WORDS = ['친구', '동기', '룸메', '룸메이트', '베프', '절친', '연인', '여자친구', '남자친구', '여친', '남친', '썸', '소개팅', '애인', '와이프', '남편', '아내', '상사', '선배', '교수', '강사', '조교', '집주인', '임대인', '건물주', '관리실', '부동산', '거래처', '고객', '업체', '알바', '매니저', '점주', '점장', '모르는 사람', '중고거래', '일반', '어른'];

  /* ── 의도 규칙 (앞의 규칙이 우선) ────────────────────────── */
  var INTENT_RULES = [
    { key: 'thanks',   re: /(감사|고마|고맙|덕분|수고했|수고하셨|수고 많|잘 먹었|잘 받았)/ },
    { key: 'birthday', re: /(생일|생신|환갑|칠순|팔순|돌잔치|탄신|생일축하|생신축하)/ },
    { key: 'season',   re: /(새해|신년|명절|연말|연시|설날|설\s?연휴|설\s?명절|추석|한가위|크리스마스|성탄|어버이날|스승의\s?날|어린이날|발렌타인|화이트데이)/ },
    { key: 'congrats', re: /(축하|합격|승진|진급|결혼|출산|취업|취뽀|개업|수상|입학|졸업|득남|득녀|장가|시집|건승|고생했|고생 많|붙었)/ },
    { key: 'comfort',  re: /(쾌유|쾌차|몸조리|아프|아픈|편찮|병원|입원|수술|위로|힘내|안부|잘\s?지내|잘\s?지냈|오랜만|근황|건강|환절기|감기\s?조심|몸\s?조심)/ },
    { key: 'absence',  re: /(결석|병결|결근|빠질게|빠질|참석.{0,5}못|(수업|강의|회의|미팅|약속|모임|근무|출근|시험|발표|교육|상담|면담|데이트|일정).{0,6}못\s?(가|감|갈|오|올|나|나올|출근|들어가|참석|보)|못\s?(가|감|갈|오|올|나|나올|출근|참석)(\s?(것|듯|거|게))?.{0,4}$|안\s?(갈|감|가|올|오|나갈)|참석이 어렵|참석 못|못하겠|못 할 것 같|못할 것 같)/ },
    { key: 'submission', re: /(과제|레포트|리포트|보고서|숙제|발표|제출물|제출).{0,14}(늦|연장|미루|미뤄|못\s?내|내도|어려|힘들)|(기한|마감|제출).{0,5}(연장|늘려|미뤄|미뤄도|미루|바꾸|바꿔|늦)|(늦게\s?내|기한\s?연장|제출\s?연장|마감\s?연장|제출\s?늦)/ },
    { key: 'lateness', re: /(지각|늦을|늦게|늦겠|늦을 거|늦어질|분 늦|좀 늦|조금 늦)/ },
    { key: 'postpone', re: /(연기|미루|미뤄|다음에|다음\s?날|다른\s?날|다음\s?주|날짜.{0,3}(바꾸|변경|조정)|일정.{0,3}(바꾸|변경|조정)|재조정|뒤로\s?미|순연)/ },
    { key: 'complaint',re: /(고장|수리|고쳐|고쳐줘|환불|항의|보상|누수|물이\s?새|물\s?새|작동|안\s?돼요|안돼요|불편|냉방|난방|보일러|에어컨|인터넷|와이파이|전기|수도|하자|파손|불량|컴플레인|문제가\s?있|이상해|이상함|고쳐\s?주|수리해|교체해|점검)/ },
    { key: 'recommendation', re: /(추천서|추천사|추천\s?편지|추천\s?부탁|추천해\s?주|추천\s?좀)/ },
    { key: 'feedback', re: /(피드백|첨삭|검토|봐\s?줘|봐\s?주|봐줄|살펴봐|살펴\s?줘|조언|의견\s?(좀|주|줘|주세요|구해|듣|여쭤|물어)|확인해\s?줘|확인해\s?주|확인\s?부탁|확인\s?좀|물어보고|여쭤|여쭐)/ },
    { key: 'meeting',  re: /(면담|상담|미팅\s?잡|약속\s?잡|시간\s?잡|방문\s?하고|찾아뵈|찾아\s?가도|만날\s?수\s?있|얼굴\s?뵈)/ },
    { key: 'grade',    re: /(성적|점수|학점|출석|시험\s?결과|재수강|학점\s?정정|채점|성적표)/ },
    { key: 'reminder', re: /(언제쯤|언제\s?(되|돼|가|오|와|끝|할|해|주|줄|나와|나|까지)|어디까지|어떻게\s?(됐|돼|되|진행)|진행\s?(상황|어때|됐)|아직인가|아직\s?(안|못|이)|빨리|확인\s?(좀|부탁|해|하고)|독촉|처리\s?(됐|돼|상황|해)|결과\s?(나왔|알려|어때)|소식|연락\s?(?:없|없어|안|줬))/ },
    { key: 'refusal',  re: /(힘들\s?것\s?같|힘들\s?듯|힘들어|힘들다|힘들|어려울\s?것\s?같|어려울\s?듯|어려워|어렵다|어렵|안\s?될\s?것\s?같|안될\s?것\s?같|안\s?될\s?듯|안될\s?듯|못\s?할\s?것\s?같|못할\s?것\s?같|못\s?할\s?듯|부담|빼(?:고|줘|주세요|도)|사양|거절|(?:^|\s)안\s?(?:할래|할게|해|돼|될)|싫어|별로|곤란)/ },
    { key: 'inquiry',  re: /(문의|질문|여쭤|여쭐|물어|알려|가능한지|가능할까|가능해|가능한가|가능한가요|부탁|해줘|해줄|도와|도움|필요|어떻게\s?해|어떻게\s?하|궁금|알고\s?싶|신청|예약|변경하고\s?싶|하고\s?싶|\?$|\? )/ },
    { key: 'apology',  re: /(미안|죄송|사과|송구)/ },
    { key: 'general',  re: /./ }
  ];

  var REASON_RULES = [
    [/몸\s*(?:이|가)?\s*(?:안\s*좋|안좋|아[파픈]|좋지\s*않|컨디션)/, '몸이 좋지 않아서'],
    [/(컨디션|컨디션이)/, '컨디션이 좋지 않아서'],
    [/(감기|열이|두통|복통|생리통|생리|어지러|토할|속이 안)/, '몸살 기운이 있어서'],
    [/(병원|진료|치과|검진)/, '병원에 가야 해서'],
    [/(집안|가족|부모님 일)/, '집안 일이 생겨서'],
    [/(급한 일|갑자기 일|일이 생겨|사정이 생겨|개인 사정|개인사정|사정상|사정이)/, '갑작스러운 사정이 생겨서'],
    [/(업무|일이 많|야근|바빠|일정이 겹|일정 겹|일정이 많)/, '일정이 겹쳐서'],
    [/(시험|과제|공부|논문|발표 준비)/, '준비해야 할 일이 생겨서'],
    [/(차가 막|막혀|교통|지하철|버스|택시|운전)/, '교통 상황이 좋지 않아서'],
    [/(늦잠|알람|잠을 못|잠이 안|잠깐 잠)/, '잠을 제대로 자지 못해서'],
    [/(날씨|비가|눈이|태풍|장마)/, '날씨가 좋지 않아서']
  ];

  var DEVICE_WORDS = ['보일러', '에어컨', '난방', '냉방', '수도꼭지', '수도', '전기', '인터넷', '와이파이', '변기', '하수구', '싱크대', '세탁기', '냉장고', '가스레인지', '가스', '인터폰', '현관', '창문', '천장', '온수', '문'];
  var EVENT_WORDS = ['수업', '강의', '회의', '미팅', '모임', '약속', '일정', '출근', '시험', '발표', '교육', '스터디', '상담', '면담', '데이트', '근무'];

  /* ── 작은 도우미들 ───────────────────────────────────────── */
  function hasBatchim(word) {
    var s = String(word || '').replace(/[^가-힣]/g, '');
    if (!s) return false;
    var code = s.charCodeAt(s.length - 1) - 0xAC00;
    if (code < 0 || code > 11171) return false;
    return (code % 28) !== 0;
  }
  function topic(word) {
    var w = String(word || '').trim();
    if (!w) return '';
    if (w === '그거') return '그건';
    if (w === '이거') return '이건';
    if (w === '저거') return '저건';
    if (/(은|는)$/.test(w)) return w;
    return w + (hasBatchim(w) ? '은' : '는');
  }
  function hogyeok(name) {
    var n = String(name || '').trim();
    if (!n) return '';
    return n + (hasBatchim(n) ? '아' : '야');
  }
  function withSuffix(word, cons, vowel) {
    var w = String(word || '').trim();
    if (!w) return '';
    if (/(이|가|은|는|을|를)$/.test(w)) return w;
    return w + (hasBatchim(w) ? cons : vowel);
  }
  function addNim(title) {
    var t = String(title || '').trim();
    if (!t || /님$/.test(t)) return t;
    for (var i = 0; i < HONORIFIC_TITLES.length; i++) {
      if (t.indexOf(HONORIFIC_TITLES[i]) >= 0) return t + '님';
    }
    return t;
  }

  function withRo(word) {
    var w = String(word || '').trim();
    if (!w) return '';
    var bare = w.charCodeAt(w.length - 1) - 0xAC00;
    var noBatchim = (bare >= 0 && bare <= 11171) && ((bare % 28) === 0 || (bare % 28) === 8);
    return w + (noBatchim ? '로' : '으로');
  }
  function endDot(s) {
    var t = String(s || '').trim();
    if (!t) return t;
    if (/[.!?？]$/.test(t)) return t;
    return t + '.';
  }
  function eventSchedule(ev) {
    if (!ev) return '일정을';
    if (/일정$/.test(ev)) return ev + '을';
    if (ev === '수업' || ev === '강의' || ev === '시험' || ev === '발표') return ev + ' 일정을';
    return ev + ' 일정을';
  }

  /* ── 정제: 구어체·속어·자모 제거 ─────────────────────────── */
  function cleanMessage(raw) {
    var s = String(raw == null ? '' : raw).normalize('NFC');
    s = s.replace(/[\u200B-\u200D\uFEFF]/g, ' ');
    s = s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, ' ');
    /* 자모 웃음·울음·줄임말 */
    s = s.replace(/(?:ㅋ{2,}|ㅎ{2,}|ㅠ{2,}|ㅜ{2,}|ㅇㅇ+|ㅇㅋ+|ㄹㅇ|ㄱㄱ+|ㅅㄱ|ㅂㅂ|ㅊㅋ|ㅁㅊ|ㅈㅅ)/g, ' ');
    s = s.replace(/(^|\s)[ㅋㅎㅠㅜ]+(?=\s|$)/g, ' ');
    /* 물결·여분 느낌표(문장 끝 ? 는 유지) */
    s = s.replace(/[~]+/g, ' ');
    s = s.replace(/!+/g, ' ');
    /* 문장 맨 앞 추임새 (뒤에 공백·쉼표·점이 있을 때만 — "오늘"의 "오"를 건드리지 않는다) */
    s = s.replace(/^(?:아+|아이고|음+|어+|오+|저기|일단|암튼|아무튼|그니깐|그니까|근데|그냥|일단은)(?:\s+|\s*[,.]\s*)/, '');
    s = s.replace(/^[.,\s·]+/, '');
    /* 군더더기 부사 */
    s = s.replace(/(^|\s)(?:좀|그냥|약간|막|되게|진짜|완전|솔직히|사실)\s+/g, '$1');
    s = s.replace(/\s*,\s*/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    /* 끝의 마침표 중복 정리 */
    s = s.replace(/[.。]+$/g, '').trim();
    return s;
  }

  /* ── 관계 감지 ───────────────────────────────────────────── */
  function detectRelation(target) {
    var t = String(target == null ? '' : target).trim().slice(0, 30);
    var key = 'stranger';
    if (t) {
      for (var i = 0; i < RELATION_RULES.length; i++) {
        var rule = RELATION_RULES[i];
        for (var j = 0; j < rule.words.length; j++) {
          if (t.indexOf(rule.words[j]) >= 0) { key = rule.key; break; }
        }
        if (key !== 'stranger') break;
      }
      /* "사장님" 한 단어가 알바 점주를 뜻할 수도 있지만 기본은 상사(4) */
      if (key === 'stranger' && /사장|대표|원장|실장|팀장|부장/.test(t)) key = 'boss';
      if (key === 'stranger' && /매니저|점주|점장/.test(t)) key = 'parttime';
      if (key === 'stranger' && /친구|동기|룸메/.test(t)) key = 'friend';
      if (key === 'stranger' && /엄마|아빠|부모|어머니|아버지|할머|할아버지/.test(t)) key = 'family';
      if (key === 'stranger' && /교수|강사|조교|쌤/.test(t)) key = 'professor';
      if (key === 'stranger' && /집주인|임대인|건물주|관리실|부동산/.test(t)) key = 'landlord';
      if (key === 'stranger' && /거래처|고객|업체|클라이언트/.test(t)) key = 'client';
    } else {
      key = 'stranger';
    }
    var base = RELATIONS[key];
    return {
      key: base.key,
      label: t || base.label,
      defaultPoliteness: base.defaultPoliteness,
      event: base.event,
      isBusiness: key === 'boss' || key === 'client' || key === 'professor' || key === 'parttime' || key === 'landlord'
    };
  }

  /* ── 호칭 ────────────────────────────────────────────────── */
  function vocative(rel, target, pol) {
    var t = String(target || '').trim().replace(/^(?:알바|아르바이트|거래처|고객|업체)\s+/, '');
    if (!t) {
      /* 이름을 안 적었으면 기본 호칭 (교수님/팀장님 등) */
      if (rel.key === 'professor') return '교수님';
      if (rel.key === 'boss') return '팀장님';
      if (rel.key === 'parttime') return '매니저님';
      if (rel.key === 'senior') return '선배님';
      return '';
    }
    if (rel.key === 'family') {
      if (pol === 1) return t;                 /* 엄마, */
      return /님$/.test(t) ? t : (/부모$/.test(t) ? '부모님' : t);
    }
    if (rel.key === 'friend') {
      var isRole = ROLE_WORDS.indexOf(t) >= 0;
      if (maxIndex(ROLE_WORDS, t) >= 0) isRole = true;
      if (isRole) return pol >= 4 ? '' : '';
      return pol <= 2 ? hogyeok(t) : t + '님';
    }
    if (rel.key === 'lover') return '';
    /* 격식 관계(교수·상사·거래처·알바·집주인·일반 등) */
    var hasTitle = false;
    for (var i = 0; i < HONORIFIC_TITLES.length; i++) {
      if (t.indexOf(HONORIFIC_TITLES[i]) >= 0) { hasTitle = true; break; }
    }
    if (hasTitle) {
      if (pol >= 3) return addNim(t);
      return t;
    }
    if (/님$/.test(t)) return t;
    if (regIsNameLike(t) && rel.key !== 'landlord' && rel.key !== 'stranger' && rel.key !== 'client') {
      return pol >= 4 ? t + '님' : t;
    }
    /* 집주인·부동산·고객·일반 같은 역할명은 호칭으로 부르지 않는다 */
    if (rel.key === 'client' && /담당|기사|주무관|영업/.test(t)) return pol >= 4 ? addNim(t) : t;
    if (rel.key === 'boss' && /(상사|직속|회사)/.test(t)) return pol >= 3 ? '팀장님' : t;
    if (rel.key === 'client' && /(거래처|고객|업체|고객사|클라이언트)/.test(t)) return pol >= 3 ? '담당자님' : t;
    return '';
  }
  function maxIndex(arr, s) {
    for (var i = 0; i < arr.length; i++) if (s.indexOf(arr[i]) >= 0) return i;
    return -1;
  }
  function regIsNameLike(t) {
    if (maxIndex(ROLE_WORDS, t) >= 0) return false;
    if (RELATION_RULES.some(function (r) { return r.words.some(function (w) { return t.indexOf(w) >= 0; }); })) return false;
    return t.length <= 4;
  }

  function greetPrefix(rel, target, pol) {
    var voc = vocative(rel, target, pol);
    if (pol === 1) return voc ? voc + ', ' : '';
    if (pol === 2) return voc ? voc + ', ' : '';
    return voc ? '안녕하세요, ' + voc + '.' : '안녕하세요.';
  }
  function shortPrefix(rel, target, pol) {
    if (pol >= 3) {
      var voc = vocative(rel, target, pol);
      return voc ? voc + ', ' : '';
    }
    return greetPrefix(rel, target, pol);
  }

  /* ── 완성형 격식 메시지 구조 (예의 4~5) ─────────────────────
     인사 → 자기소개·소속 빈칸 → 다름이 아니라 → 본론 → 정중한 마무리 */
  function introFor(rel, pol) {
    if (pol < 4) return '';
    switch (rel.key) {
      case 'professor': return '저는 [수업명]을 수강 중인 [이름]입니다.';
      case 'boss':      return '저는 [부서]에서 근무 중인 [이름]입니다.';
      case 'client':    return '저는 [소속] 담당 [이름]입니다.';
      case 'landlord':  return '저는 [호수]에 거주 중인 [이름]입니다.';
      case 'parttime':  return '저는 [근무지]에서 근무 중인 [이름]입니다.';
      case 'senior':    return '저는 [소속] [이름]입니다.';
      case 'stranger':  return '저는 [이름]이라고 합니다.';
      default: return '';
    }
  }
  function greetingFormal(rel, target, pol) {
    var voc = vocative(rel, target, pol);
    return voc ? '안녕하십니까, ' + voc + '.' : '안녕하십니까.';
  }
  function formalOpen(rel, target, pol) {
    var g = greetingFormal(rel, target, pol);
    var intro = introFor(rel, pol);
    return g + (intro ? ' ' + intro : '');
  }
  function formalLead(rel, target, pol) {
    return formalOpen(rel, target, pol) + ' 다름이 아니라 ';
  }
  function openWithBlank(rel, target, pol) {
    var voc = vocative(rel, target, pol);
    var intro = introFor(rel, pol);
    var o = greetingFormal(rel, target, pol);
    if (intro) o += ' ' + intro;
    if (!voc && !intro) o = '안녕하십니까, [이름]님.';
    return o;
  }
  function docOf(raw, fallback) {
    var m = String(raw || '').match(/(발표|과제|레포트|리포트|보고서|ppt|피피티|논문|초안|계획서|자기소개서|지원서|원고|기획안|프로젝트|숙제|자료)/i);
    return m ? m[1] : (fallback || '');
  }
  function waGwa(w) {
    var s = String(w || '');
    return s + (hasBatchim(s) ? '과' : '와');
  }

  /* ── 의도 감지 ───────────────────────────────────────────── */
  function detectIntent(cleaned) {
    for (var i = 0; i < INTENT_RULES.length; i++) {
      if (INTENT_RULES[i].re.test(cleaned)) return INTENT_RULES[i].key;
    }
    return 'general';
  }

  /* ── 사실 추출 ───────────────────────────────────────────── */
  function extractFacts(msg, cleaned, rel, intent) {
    var f = {};
    f.raw = cleaned;
    f.when = (cleaned.match(/(오늘|내일|모레|이번\s?주말|이번\s?주|다음\s?주말|다음\s?주|주말|오늘\s?저녁|저녁|아침|점심|오후|오전)/) || [''])[0] || '';
    f.minutes = (cleaned.match(/(\d+)\s*분/) || ['', ''])[1] || '';
    f.repeat = /(또|다시|계속|자꾸|여전히|계속해서)/.test(cleaned);
    f.event = (cleaned.match(new RegExp('(' + EVENT_WORDS.join('|') + ')')) || ['', ''])[1] || '';
    f.device = '';
    for (var i = 0; i < DEVICE_WORDS.length; i++) {
      if (cleaned.indexOf(DEVICE_WORDS[i]) >= 0) { f.device = DEVICE_WORDS[i]; break; }
    }
    f.isLeak = /(누수|물이\s?새|물\s?새|새고\s?있)/.test(cleaned);
    f.isRefund = /(환불|환급|돈\s?돌려|보상\s?요청)/.test(cleaned);
    f.reason = '';
    for (var r = 0; r < REASON_RULES.length; r++) {
      if (REASON_RULES[r][0].test(cleaned)) { f.reason = REASON_RULES[r][1]; break; }
    }
    f.subject = extractSubject(cleaned, intent);
    f.question = /[?？]\s*$/.test(cleaned);
    return f;
  }

  var PREDICATE_START = /(힘들|어려울|어려워|어렵|안\s?될|안될|못\s?할|못할|부담|별로|싫어|싫다|곤란|안\s?돼|안돼|안\s?할래|안\s?할게|빼고|빼줘|사양|거절|문의|질문|여쭤|여쭐|물어|알려|부탁|해줘|해줄|해줄래|해주|도와|도움|필요|궁금|알고\s?싶|신청|예약|확인|진행|처리|결과|소식|어떻게|언제|가능|하고\s?싶|할\s?수\s?있|참석|지각|늦|고장|고쳐|수리|환불|미안|죄송|감사|고마|고맙|돼\??$|되\??$|줘\??$|줄래|할래|할게|할까|해야|있어|없어|있나|없나|있을까|될까|어때)/;

  function extractSubject(cleaned, intent) {
    var s = cleaned;
    /* 말머리 호칭 제거 ("교수님 저 오늘…" → "오늘…") */
    s = s.replace(/^(?:[가-힣]{1,4}\s?(?:교수님|팀장님|부장님|사장님|대표님|매니저님|점장님|선배님|집주인님|과장님|차장님)|교수님|팀장님|사장님|매니저님|점장님|선배님)[,\s]+/, '');
    var m = s.match(PREDICATE_START);
    var subj = m ? s.slice(0, m.index) : s;
    subj = subj.replace(/(?:좀|그냥|약간|혹시)\s+/g, ' ').replace(/[\s,]+$/g, '').trim();
    subj = subj.replace(/\s?(?:이거|그거|저거)\s*$/g, function (x) { return x.trim(); });
    /* 지시대명사 정규화 */
    subj = subj.replace(/(^|\s)그거$/, '$1그 일').replace(/(^|\s)이거$/, '$1이 일').replace(/(^|\s)저거$/, '$1그 일');
    subj = subj.replace(/(^|\s)그것$/, '$1그 일');
    /* 끝의 군더더기 조사 정리 */
    subj = subj.replace(/(을|를|이|가|은|는)$/g, function (p) { return p; }).trim();
    if (subj.length > 24) subj = subj.slice(0, 24).trim();
    return subj;
  }

  /* ── 종결 변환 도우미 (일반·문의용) ───────────────────────── */
  var FORMAL_LEXICON = [
    ['안 돼요', '안 됩니다'], ['안돼요', '안 됩니다'],
    ['있어요', '있습니다'], ['없어요', '없습니다'], ['좋아요', '좋습니다'], ['싫어요', '싫습니다'],
    ['맞아요', '맞습니다'], ['알아요', '압니다'], ['몰라요', '모릅니다'], ['재밌어요', '재미있습니다'],
    ['추워요', '춥습니다'], ['더워요', '덥습니다'], ['어려워요', '어렵습니다'], ['쉬워요', '쉽습니다'],
    ['가까워요', '가깝습니다'], ['귀여워요', '귀엽습니다'], ['무서워요', '무섭습니다'],
    ['기다려요', '기다립니다'], ['가져요', '가집니다'], ['보여요', '보입니다'], ['도와요', '도와드립니다'],
    ['물어봐요', '여쭤봅니다'], ['연락해요', '연락드립니다'], ['전해요', '전하겠습니다'],
    ['있나요', '있습니까'], ['없나요', '없습니까'], ['되나요', '됩니까'], ['돼나요', '됩니까'],
    ['할게요', '하겠습니다'], ['할래요', '하겠습니다'], ['갈게요', '가겠습니다'], ['올게요', '오겠습니다'],
    ['볼게요', '보겠습니다'], ['줄게요', '주겠습니다'], ['할 수 있어요', '할 수 있습니다'],
    ['있어', '있습니다'], ['없어', '없습니다'], ['좋아', '좋습니다'], ['맞아', '맞습니다'],
    ['미안해요', '죄송합니다'], ['미안해', '죄송합니다'], ['미안', '죄송합니다'], ['죄송해요', '죄송합니다'],
    ['고마워요', '감사합니다'], ['고마워', '감사합니다'], ['고마워요', '감사합니다'],
    ['해요', '합니다'], ['돼요', '됩니다'], ['가요', '갑니다'], ['와요', '옵니다'], ['봐요', '봅니다'], ['줘요', '줍니다']
  ];
  var POLITE_LEXICON = [
    ['있습니다', '있어요'], ['없습니다', '없어요'], ['좋습니다', '좋아요'], ['맞습니다', '맞아요'],
    ['어렵습니다', '어려워요'], ['죄송합니다', '죄송해요'], ['감사합니다', '감사해요'],
    ['부탁드립니다', '부탁드려요'], ['합니다', '해요'], ['됩니다', '돼요'], ['갑니다', '가요'], ['옵니다', '와요']
  ];
  var CASUAL_LEXICON = [
    ['안 됩니다', '안 돼'], ['있습니다', '있어'], ['없습니다', '없어'], ['좋습니다', '좋아'],
    ['싫습니다', '싫어'], ['맞습니다', '맞아'], ['압니다', '알아'], ['모릅니다', '몰라'],
    ['어렵습니다', '어려워'], ['쉽습니다', '쉬워'], ['재미있습니다', '재밌어'], ['있습니까', '있어'],
    ['없습니까', '없어'], ['됩니다', '돼'], ['갑니다', '가'], ['옵니다', '와'], ['봅니다', '봐'],
    ['줍니다', '줘'], ['합니다', '해'], ['하십시오', '해'], ['주십시오', '줘'],
    ['죄송합니다', '미안'], ['죄송해요', '미안'], ['감사합니다', '고마워'], ['감사해요', '고마워'],
    ['고마워요', '고마워'], ['미안해요', '미안'], ['부탁드립니다', '부탁해'], ['부탁드려요', '부탁해'],
    ['하겠습니다', '할게'], ['가겠습니다', '갈게'], ['오겠습니다', '올게'], ['보겠습니다', '볼게'], ['주겠습니다', '줄게'],
    ['있어요', '있어'], ['없어요', '없어'], ['좋아요', '좋아'], ['맞아요', '맞아'], ['어려워요', '어려워'],
    ['가요', '가'], ['와요', '와'], ['봐요', '봐'], ['줘요', '줘'], ['해요', '해'], ['예요', '야'], ['이에요', '이야'],
    ['갈래요', '갈래'], ['할래요', '할래'], ['볼래요', '볼래'], ['먹을래요', '먹을래'], ['올게요', '올게'],
    ['할게요', '할게'], ['갈게요', '갈게'], ['볼게요', '볼게'], ['줄게요', '줄게'], ['할 거예요', '할 거야'],
    ['이에요', '이야'], ['건가요', '거야'], ['나요', '어'], ['있어요?', '있어?'], ['없어요?', '없어?']
  ];

  function applyLexicon(s, list) {
    var sorted = list.slice().sort(function (a, b) { return b[0].length - a[0].length; });
    for (var i = 0; i < sorted.length; i++) {
      var from = sorted[i][0], to = sorted[i][1];
      if (s.length >= from.length && s.slice(s.length - from.length) === from) {
        return s.slice(0, s.length - from.length) + to;
      }
    }
    return null;
  }

  function toFormal(s) {
    var t = String(s || '').trim().replace(/\s+/g, ' ');
    if (/(습니다|입니다|하십시오|주십시오)$/.test(t)) return t;
    var lex = applyLexicon(t, FORMAL_LEXICON);
    if (lex) return lex;
    if (/[?？]$/.test(t)) {
      var q = t.replace(/[?？]$/, '');
      var lq = applyLexicon(q, FORMAL_LEXICON);
      if (lq) return lq + '?';
    }
    /* 일반 어요/아요 → 습니다 */
    if (/어요$/.test(t)) return t.replace(/어요$/, '습니다');
    if (/아요$/.test(t)) return t.replace(/아요$/, '습니다');
    if (/게요$/.test(t)) return t.replace(/게요$/, '겠습니다');
    if (/네요$/.test(t)) return t.replace(/네요$/, '습니다');
    if (/예요$/.test(t)) return t.replace(/예요$/, '입니다');
    if (/이에요$/.test(t)) return t.replace(/이에요$/, '입니다');
    if (/해$/.test(t)) return t.replace(/해$/, '합니다');
    if (/돼$/.test(t)) return t.replace(/돼$/, '됩니다');
    if (/야$/.test(t) && t.length > 1) return t.slice(0, -1) + '입니다';
    return t;
  }
  function toPolite(s) {
    var t = String(s || '').trim();
    if (/(어요|아요|해요|예요|이에요|세요|니다)$/.test(t)) {
      var lex = applyLexicon(t, POLITE_LEXICON);
      return lex || t;
    }
    var lex2 = applyLexicon(t, POLITE_LEXICON);
    if (lex2) return lex2;
    if (/습니다$/.test(t)) return t.replace(/습니다$/, '어요').replace(/했어요$/, '했어요');
    if (/입니다$/.test(t)) return t.replace(/입니다$/, '이에요');
    if (/합니다$/.test(t)) return t.replace(/합니다$/, '해요');
    if (/겠습니다$/.test(t)) return t.replace(/겠습니다$/, '게요');
    if (/어$/.test(t)) return t + '요';
    if (/아$/.test(t)) return t + '요';
    if (/해$/.test(t)) return t + '요';
    if (/야$/.test(t) && t.length > 1) return t.slice(0, -1) + '이에요';
    return t;
  }
  function toCasual(s) {
    var t = String(s || '').trim();
    var lex = applyLexicon(t, CASUAL_LEXICON);
    if (lex) return lex;
    if (/습니다$/.test(t)) return t.replace(/습니다$/, '어');
    if (/입니다$/.test(t)) return t.replace(/입니다$/, '이야');
    if (/습니다\?$/.test(t)) return t.replace(/습니다\?$/, '어?');
    if (/해요$/.test(t)) return t.replace(/해요$/, '해');
    if (/어요$/.test(t)) return t.replace(/어요$/, '어');
    if (/아요$/.test(t)) return t.replace(/아요$/, '아');
    if (/예요$/.test(t)) return t.replace(/예요$/, '야');
    if (/이에요$/.test(t)) return t.replace(/이에요$/, '이야');
    if (/게요$/.test(t)) return t.replace(/게요$/, '게');
    if (/되나요\?$/.test(t)) return t.replace(/되나요\?$/, '돼?');
    if (/있나요\?$/.test(t)) return t.replace(/있나요\?$/, '있어?');
    if (/없나요\?$/.test(t)) return t.replace(/없나요\?$/, '없어?');
    return t;
  }
  function toLevel(s, pol) {
    if (pol <= 1) return toCasual(s);
    if (pol <= 3) return toPolite(s);
    return toFormal(s);
  }

  /* ── 의도별 작성 ─────────────────────────────────────────── */

  function reasonForLevel(reason, pol) {
    if (!reason) return '';
    if (pol <= 2) {
      return reason.replace('좋지 않아서', '안 좋아서').replace('좋지 않아', '안 좋아')
        .replace('갑작스러운 사정이 생겨서', '갑자기 사정이 생겨서');
    }
    return reason;
  }

  function apologeticEnding(pol) {
    if (pol === 1) return '미안.';
    if (pol === 2) return '미안해요.';
    if (pol === 3) return '죄송해요.';
    if (pol === 4) return '죄송합니다.';
    return '불편을 드려 송구합니다.';
  }

  function composeAbsence(rel, target, f, pol, tone) {
    var ev = f.event || rel.event;
    var when = f.when ? f.when + ' ' : '';
    var reason = reasonForLevel(f.reason, pol) || (pol <= 2 ? '사정이 생겨서' : '갑작스러운 사정이 생겨서');
    var lead = when + reason;
    var voc = vocative(rel, target, pol);

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + lead + ' ' + ev + ' 못 가. 미안.';
      if (pol === 2) return sp + lead + ' ' + ev + '에 못 갈 것 같아요. 미안해요.';
      if (pol === 3) return sp + lead + ' ' + ev + ' 참석이 어려울 것 같아요. 죄송해요.';
      if (pol === 4) return sp + lead + ' ' + ev + ' 참석이 어렵습니다. 죄송합니다.';
      return sp + lead + ' ' + ev + ' 참석이 어렵습니다. 송구합니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + lead + ' ' + ev + ' 못 갈 것 같아. 양해해 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + lead + ' ' + ev + '에 못 갈 것 같아요. 양해 부탁해요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + lead + ' ' + ev + '에 참석하기 어렵습니다. 양해 부탁드려요.';
      if (pol === 4) return formalLead(rel, target, pol) + lead + ' ' + ev + '에 참석할 수 없습니다. 양해 부탁드립니다. 감사합니다.';
      return formalLead(rel, target, pol) + lead + ' ' + ev + '에 참석할 수 없습니다. 양해 부탁드리겠습니다. 송구합니다.';
    }

    if (pol === 1) return greetPrefix(rel, target, pol) + lead + ' ' + ev + '에 못 갈 것 같아. 미안.';
    if (pol === 2) return greetPrefix(rel, target, pol) + lead + ' ' + ev + '에 못 갈 것 같아요. 미안해요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + lead + ' ' + ev + '에 참석하기 어려울 것 같아요. 죄송해요. 양해 부탁드려요.';
    if (pol === 4) return formalLead(rel, target, pol) + lead + ' ' + ev + '에 참석하기 어려울 것 같습니다. 죄송합니다. 양해 부탁드립니다.';
    return formalLead(rel, target, pol) + lead + ' ' + ev + '에 참석하기 어려울 것 같습니다. 불편을 드려 송구합니다. 너그럽게 양해해 주시면 감사하겠습니다.';
  }

  function composeLateness(rel, target, f, pol, tone) {
    var ev = f.event || rel.event;
    var when = f.when ? f.when + ' ' : '';
    var reason = reasonForLevel(f.reason, pol);
    var mins = f.minutes ? '약 ' + f.minutes + '분 정도 ' : '';
    var lead = (when + (reason ? reason + ' ' : '')).trim();
    lead = lead ? lead + ' ' : '';
    var voc = vocative(rel, target, pol);

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + (reason ? reason + ' ' : '') + ev + ' ' + (f.minutes ? '약 ' + f.minutes + '분 ' : '조금 ') + '늦을 것 같아. 미안.';
      if (pol === 2) return sp + (reason ? reason + ' ' : '') + ev + '에 ' + mins + '늦을 것 같아요. 미안해요.';
      if (pol === 3) return sp + (reason ? reason + ' ' : '') + ev + '에 ' + mins + '지각할 것 같아요. 죄송해요.';
      return sp + (reason ? reason + ' ' : '') + ev + '에 ' + mins + '지각하겠습니다. 죄송합니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + lead + ev + '에 ' + mins + '늦을 것 같아. 양해해 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + lead + ev + '에 ' + mins + '늦을 것 같아요. 양해 부탁해요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + lead + ev + '에 ' + mins + '지각하게 될 것 같습니다. 양해 부탁드려요.';
      if (pol === 4) return formalLead(rel, target, pol) + lead + ev + '에 ' + mins + '지각하게 될 것 같습니다. 양해 부탁드립니다.';
      return formalLead(rel, target, pol) + lead + ev + '에 ' + mins + '지각하게 될 것 같습니다. 양해 부탁드리겠습니다. 송구합니다.';
    }

    if (pol === 1) return greetPrefix(rel, target, pol) + lead + ev + '에 ' + (mins || '조금 ') + '늦을 것 같아. 미안.';
    if (pol === 2) return greetPrefix(rel, target, pol) + lead + ev + '에 ' + mins + '다소 늦을 것 같아요. 미안해요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + lead + ev + '에 ' + mins + '다소 늦을 것 같아요. 죄송해요. 서둘러 가겠습니다.';
    if (pol === 4) return formalLead(rel, target, pol) + lead + ev + '에 ' + mins + '다소 늦을 것 같습니다. 죄송합니다. 서둘러 가겠습니다.';
    return formalLead(rel, target, pol) + lead + ev + '에 ' + mins + '다소 늦을 것 같습니다. 서둘러 가겠습니다. 불편을 드려 송구합니다.';
  }

  function apologyReason(cleaned) {
    var r = cleaned.replace(/(정말|진짜|너무|많이)?\s*(미안해요|미안해|미안합니다|미안|죄송해요|죄송합니다|죄송|사과드립니다|사과해요|사과합니다|송구합니다|송구해요)[\s.!?]*$/g, '').trim();
    r = r.replace(/(아|어|여)?서$/, '서');
    return r;
  }

  function composeApology(rel, target, f, pol, tone) {
    var r = apologyReason(f.raw);
    var reason = r ? r.replace(/줘서$/, '주셔서').replace(/줬어서$/, '주셨어서') : '';
    if (pol <= 2 && reason) reason = reason.replace(/주셔서$/, '줘서').replace(/주셨어서$/, '줬어서');

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + (reason ? reason + ' ' : '') + '미안.';
      if (pol === 2) return sp + (reason ? reason + ' ' : '') + '미안해요.';
      if (pol === 3) return sp + (reason ? reason + ' ' : '') + '죄송해요.';
      if (pol === 4) return sp + (reason ? reason + ' ' : '') + '죄송합니다.';
      return sp + (reason ? reason + ' ' : '') + '송구합니다.';
    }
    if (tone === 'firm') {
      if (pol <= 1) return greetPrefix(rel, target, pol) + (reason ? reason + ' ' : '') + '미안. 앞으로 조심할게.';
      if (pol === 2) return greetPrefix(rel, target, pol) + (reason ? reason + ' ' : '') + '미안해요. 앞으로는 조심할게요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + (reason ? reason + ' ' : '') + '정말 죄송합니다. 같은 일이 반복되지 않도록 하겠습니다.';
      if (pol === 4) return formalOpen(rel, target, pol) + ' ' + (reason ? reason + ' ' : '') + '이번 일은 제 잘못입니다. 죄송합니다. 같은 일이 반복되지 않도록 하겠습니다.';
      return formalOpen(rel, target, pol) + ' ' + (reason ? reason + ' ' : '') + '이번 일은 제 잘못입니다. 송구합니다. 같은 일이 반복되지 않도록 하겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + (reason ? reason + ' ' : '') + '미안. 앞으로 조심할게.';
    if (pol === 2) return greetPrefix(rel, target, pol) + (reason ? reason + ' ' : '') + '미안해요. 앞으로 조심할게요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + (reason ? reason + ' ' : '') + '죄송해요. 앞으로 조심하겠습니다.';
    if (pol === 4) return formalOpen(rel, target, pol) + ' ' + (reason ? reason + ' ' : '') + '죄송합니다. 앞으로 조심하겠습니다.';
    return formalOpen(rel, target, pol) + ' ' + (reason ? reason + ' ' : '') + '불편을 드려 송구합니다. 같은 일이 없도록 조심하겠습니다. 너그럽게 봐 주시면 감사하겠습니다.';
  }

  function composePostpone(rel, target, f, pol, tone) {
    var ev = f.event || rel.event;
    var evSched = eventSchedule(ev);          /* "수업 일정을" / "일정을" */
    var evPlain = evSched.replace(/을$/, ''); /* "수업 일정" / "일정" */
    var targetDay = /다음\s?주/.test(f.raw) ? '다음 주' : (/주말/.test(f.raw) ? '주말' : '다른 날');
    var toDay = withRo(targetDay);
    /* "내일 회의 미뤄"처럼 원래 일정이 언급됐고 대상 날짜와 다른 경우 앞에 붙인다 */
    var whenPrefix = '';
    if (f.when && f.when !== targetDay && f.when.indexOf(targetDay) < 0 && targetDay.indexOf(f.when) < 0) {
      whenPrefix = f.when + ' ';
    }
    var dSched = whenPrefix + evSched;
    var dPlain = whenPrefix + evPlain;
    var voc = vocative(rel, target, pol);

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + dPlain + ' ' + toDay + ' 미뤄도 돼?';
      if (pol === 2) return sp + dPlain + ' ' + toDay + ' 미뤄도 될까요?';
      if (pol === 3) return sp + dSched + ' ' + toDay + ' 조정할 수 있을까요?';
      if (pol === 4) return sp + dSched + ' ' + toDay + ' 조정할 수 있을지 문의드립니다.';
      return sp + dSched + ' ' + toDay + ' 조정할 수 있을지 여쭙습니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + dPlain + ' ' + toDay + ' 미뤄야 할 것 같아. 가능한 날 알려 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + dPlain + ' ' + toDay + ' 미뤄야 할 것 같아요. 가능한 날 알려 주세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + dSched + ' ' + toDay + ' 조정해야 할 것 같습니다. 가능한 날짜를 알려 주세요.';
      if (pol === 4) return formalLead(rel, target, pol) + dSched + ' ' + toDay + ' 조정해야 할 것 같습니다. 가능한 날짜를 알려 주시면 맞춰 진행하겠습니다. 양해 부탁드립니다.';
      return formalLead(rel, target, pol) + dSched + ' ' + toDay + ' 조정해야 할 것 같습니다. 번거로우시겠지만 가능한 날짜를 회신해 주시면 감사하겠습니다. 양해 부탁드리겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + dPlain + ' ' + toDay + ' 미뤄도 될까? 가능한 날 알려 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + dPlain + ' ' + toDay + ' 미뤄도 될까요? 가능한 날 알려 주세요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + dSched + ' ' + toDay + ' 조정하고 싶어요. 가능한 날짜가 있으실까요?';
    if (pol === 4) return formalLead(rel, target, pol) + dSched + ' ' + toDay + ' 조정하고 싶습니다. 가능한 날짜를 알려 주시면 맞춰 진행하겠습니다. 감사합니다.';
    return formalLead(rel, target, pol) + dSched + ' ' + toDay + ' 조정할 수 있을지 여쭙고 싶어 연락드렸습니다. 가능한 날짜를 알려 주시면 맞춰 진행하겠습니다. 바쁘신 와중에도 확인 부탁드립니다. 감사합니다.';
  }

  function composeComplaint(rel, target, f, pol, tone) {
    var dev = f.device || '';
    var voc = vocative(rel, target, pol);
    var isBusiness = rel.isBusiness;

    if (f.isRefund) {
      var subj = f.subject ? topic(f.subject) : '이번 건';
      if (tone === 'short') {
        var spR = shortPrefix(rel, target, pol);
        if (pol === 1) return spR + '환불 받고 싶어. 절차 알려 줘.';
        if (pol === 2) return spR + '환불 받고 싶어요. 절차 알려 주세요.';
        if (pol === 3) return spR + '환불 절차를 안내해 주세요.';
        if (pol === 4) return spR + '환불 절차를 안내해 주십시오.';
        return spR + '환불 절차를 안내해 주시면 감사하겠습니다.';
      }
      if (tone === 'firm') {
        if (pol === 1) return greetPrefix(rel, target, pol) + subj + ' 환불 처리해 줘. 절차 알려 줘.';
        if (pol === 2) return greetPrefix(rel, target, pol) + subj + ' 환불 처리 부탁해요. 절차 알려 주세요.';
        if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + subj + ' 환불을 요청드립니다. 처리 절차를 알려 주세요.';
        if (pol === 4) return formalLead(rel, target, pol) + subj + ' 환불을 요청드립니다. 처리 절차를 회신 부탁드립니다.';
        return formalLead(rel, target, pol) + subj + ' 환불을 요청드립니다. 처리 절차를 회신 부탁드리겠습니다. 감사합니다.';
      }
      if (pol === 1) return greetPrefix(rel, target, pol) + subj + ' 환불 받고 싶어. 절차 알려 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + subj + ' 환불 받고 싶어요. 절차 알려 주세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + subj + ' 관련해 불편을 겪어 연락드려요. 환불 절차를 안내해 주시면 감사하겠습니다.';
      if (pol === 4) return formalLead(rel, target, pol) + subj + ' 관련해 불편을 겪어 연락드립니다. 환불 절차를 안내해 주시면 감사하겠습니다. 감사합니다.';
      return formalLead(rel, target, pol) + subj + ' 관련해 불편을 겪어 연락드립니다. 번거로우시겠지만 환불 절차를 안내해 주시면 감사하겠습니다. 감사합니다.';
    }

    /* 수리·고장 계열 */
    if (dev) {
      var devS = withSuffix(dev, '이', '가');
      var devT = topic(dev);
      var rep = f.repeat ? '또 ' : '';
      if (f.isLeak) {
        if (pol === 1) return greetPrefix(rel, target, pol) + dev + '에서 물이 새고 있는데 수리 언제 해 줄 수 있어?';
        if (pol === 2) return greetPrefix(rel, target, pol) + dev + '에서 물이 새고 있는데 수리 언제 가능한지 알려 주실 수 있어요?';
        if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + dev + '에서 물이 새고 있어요. 수리 일정을 확인 부탁드려요.';
        if (pol === 4) return formalLead(rel, target, pol) + dev + '에서 물이 새고 있습니다. 수리 일정을 확인 부탁드립니다. 감사합니다.';
        return formalLead(rel, target, pol) + dev + '에서 물이 새고 있습니다. 수리 일정을 확인해 주시면 감사하겠습니다. 감사합니다.';
      }
      if (tone === 'short') {
        var spC = shortPrefix(rel, target, pol);
        if (pol === 1) return spC + devS + ' ' + rep + '고장 났어. 수리 언제 돼?';
        if (pol === 2) return spC + devS + ' ' + rep + '고장 났어요. 수리 언제 가능해요?';
        if (pol === 3) return spC + devS + ' ' + rep + '고장이 났어요. 수리 일정을 알려 주세요.';
        if (pol === 4) return spC + devS + ' ' + rep + '고장이 났습니다. 수리 일정을 알려 주십시오.';
        return spC + devS + ' ' + rep + '고장이 났습니다. 수리 일정을 알려 주시면 감사하겠습니다.';
      }
      if (tone === 'firm') {
        if (pol === 1) return greetPrefix(rel, target, pol) + devS + ' ' + rep + '고장 났어. 수리 언제 해 줄지 알려 줘.';
        if (pol === 2) return greetPrefix(rel, target, pol) + devS + ' ' + rep + '고장 났어요. 수리가 언제 가능한지 알려 주세요.';
        if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + devS + ' ' + rep + '고장이 났습니다. 수리가 언제 가능한지 알려 주세요.';
        if (pol === 4) return formalLead(rel, target, pol) + devS + ' ' + rep + '고장이 났습니다. 수리가 언제 가능한지 회신 부탁드립니다.';
        return formalLead(rel, target, pol) + devS + ' ' + rep + '고장이 났습니다. 수리가 언제 가능한지 회신 부탁드리겠습니다. 계속 같은 문제가 반복되고 있어 빠른 확인이 필요합니다.';
      }
      if (pol === 1) return greetPrefix(rel, target, pol) + devS + ' ' + rep + '고장 났는데 언제 고쳐 줄 수 있어?';
      if (pol === 2) return greetPrefix(rel, target, pol) + devS + ' ' + rep + '고장 났는데 언제 고쳐 주실 수 있어요?';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + devS + ' ' + rep + '고장이 났는데, 수리가 언제 가능하신지 확인 부탁드려요.';
      if (pol === 4) return formalLead(rel, target, pol) + devS + ' ' + rep + '고장이 났는데, 수리가 언제 가능하신지 확인 부탁드립니다. 감사합니다.';
      return formalLead(rel, target, pol) + devS + ' ' + rep + '고장이 났는데, 수리가 언제 가능하신지 확인 부탁드리겠습니다. 번거로우시겠지만 빠른 확인 부탁드립니다. 감사합니다.';
    }

    /* 일반 불편·항의 */
    var subjC = f.subject ? topic(f.subject) : '이용';
    if (pol === 1) return greetPrefix(rel, target, pol) + subjC + ' 문제가 있어. 확인해 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + subjC + ' 문제가 있어요. 확인해 주세요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + subjC + ' 불편 사항이 있어 연락드려요. 확인 부탁드려요.';
    if (pol === 4) return formalLead(rel, target, pol) + subjC + ' 불편 사항이 있어 연락드립니다. 확인 부탁드립니다. 감사합니다.';
    return formalLead(rel, target, pol) + subjC + ' 불편 사항이 있어 연락드립니다. 확인해 주시면 감사하겠습니다. 감사합니다.';
  }

  function composeReminder(rel, target, f, pol, tone) {
    var subjRaw = f.subject;
    if (!subjRaw) subjRaw = (rel.key === 'landlord' ? '수리' : rel.event);
    var subjT = topic(subjRaw);
    var voc = vocative(rel, target, pol);

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + subjT + ' 언제 돼? 알려 줘.';
      if (pol === 2) return sp + subjT + ' 언제쯤 돼요? 알려 주세요.';
      if (pol === 3) return sp + subjT + ' 언제쯤 가능한지 알려 주세요.';
      if (pol === 4) return sp + subjT + ' 언제쯤 가능한지 알려 주십시오.';
      return sp + subjT + ' 언제쯤 가능한지 알려 주시면 감사하겠습니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + subjT + ' 아직 안 됐어. 언제까지 될지 알려 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + subjT + ' 아직 안 됐어요. 언제까지 가능한지 알려 주세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + subjT + ' 아직 확인되지 않고 있습니다. 언제까지 가능한지 알려 주세요.';
      if (pol === 4) return formalLead(rel, target, pol) + subjT + ' 아직 확인되지 않고 있습니다. 언제까지 가능한지 회신 부탁드립니다.';
      return formalLead(rel, target, pol) + subjT + ' 아직 확인되지 않고 있습니다. 언제까지 가능한지 회신 부탁드리겠습니다. 감사합니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + subjT + ' 언제쯤 돼? 확인해서 알려 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + subjT + ' 언제쯤 돼요? 확인해서 알려 주세요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + subjT + ' 진행 상황이 궁금해서요. 언제쯤 가능한지 알려 주세요.';
    if (pol === 4) return formalLead(rel, target, pol) + subjT + ' 진행 상황을 확인하고 싶습니다. 언제쯤 가능하신지 알려 주시면 감사하겠습니다.';
    return formalLead(rel, target, pol) + subjT + ' 진행 상황을 확인하고 싶습니다. 바쁘시겠지만 언제쯤 가능하신지 알려 주시면 감사하겠습니다. 감사합니다.';
  }

  function composeRefusal(rel, target, f, pol, tone) {
    var subj = f.subject || (rel.isBusiness ? '이번 건' : '그 일');
    var subjT = topic(subj);
    var voc = vocative(rel, target, pol);
    var lead = (pol >= 3 && rel.isBusiness) ? (rel.key === 'client' ? '요청하신 ' : '말씀하신 ') : '';

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + subjT + ' 어려울 것 같아. 미안.';
      if (pol === 2) return sp + subjT + ' 좀 어려울 것 같아요. 미안해요.';
      if (pol === 3) return sp + subjT + ' 진행하기 어려울 것 같아요. 죄송해요.';
      if (pol === 4) return sp + subjT + ' 진행하기 어렵습니다. 죄송합니다.';
      return sp + subjT + ' 진행하기 어렵습니다. 송구합니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + lead + subjT + ' 어려워. 양해해 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + lead + subjT + ' 어려울 것 같아요. 양해 부탁해요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + lead + subjT + ' 진행이 어렵습니다. 양해 부탁드려요.';
      if (pol === 4) return formalLead(rel, target, pol) + lead + subjT + ' 제가 진행할 수 없습니다. 다른 담당자 배정을 부탁드립니다.';
      return formalLead(rel, target, pol) + lead + subjT + ' 제가 진행할 수 없습니다. 다른 담당자 배정을 부탁드리겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + lead + subjT + ' 어려울 것 같아. 미안.';
    if (pol === 2) return greetPrefix(rel, target, pol) + lead + subjT + ' 어려울 것 같아요. 미안해요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + lead + subjT + ' 제가 진행하기 어려울 것 같아요. 양해 부탁드려요. 죄송해요.';
    if (pol === 4) return formalLead(rel, target, pol) + lead + subjT + ' 제가 맡아서 진행하기 어려울 것 같습니다. 양해 부탁드립니다. 죄송합니다.';
    return formalLead(rel, target, pol) + lead + subjT + ' 제가 맡아서 진행하기 어려울 것 같습니다. 번거로우시겠지만 다른 방안을 함께 논의드릴 수 있을까요? 양해 부탁드리겠습니다. 송구합니다.';
  }

  function rewriteQuestion(cleaned, pol) {
    var s = cleaned.trim();
    var qmark = /[?？]\s*$/.test(s);
    s = s.replace(/[?？]\s*$/, '').trim();
    s = s.replace(/^(?:혹시|저기|그럼)\s+/, '');

    if (pol >= 4) {
      var rulesF = [
        [/(궁금합니다|궁금해요|궁금해|궁금함|궁금)$/, '문의드립니다'],
        [/(가능한가요|가능한지|가능할까요|가능한가|가능한지요|가능해요|가능해|가능합니까|가능하실까요)$/, '가능한지 문의드립니다'],
        [/(할\s?수\s?있어요|할\s?수\s?있나요|할\s?수\s?있나|할\s?수\s?있을까요|할\s?수\s?있습니까|할\s?수\s?있어|할래|할까|해도\s?돼)$/, '가능한지 문의드립니다'],
        [/(갈래|갈까|갈\s?수\s?있어|갈\s?수\s?있어요|가도\s?돼|가도\s?될까요)$/, '가도 되는지 문의드립니다'],
        [/(올래|올까|올\s?수\s?있어|와도\s?돼)$/, '와도 되는지 문의드립니다'],
        [/(볼래|볼까|볼\s?수\s?있어)$/, '볼 수 있는지 문의드립니다'],
        [/(먹을래|먹을까)$/, '먹어도 되는지 문의드립니다'],
        [/(해줘요|해주세요|해줘|해주실\s?수\s?있어요|해줄래요|해줄래|해줄\s?수\s?있어)$/, '해 주시면 감사하겠습니다'],
        [/(알려줘요|알려주세요|알려줘|알려줄래요|알려줄래|알려줄\s?수\s?있어|알려주실\s?수\s?있어요)$/, '알려 주시면 감사하겠습니다'],
        [/(부탁해요|부탁해|부탁합니다|부탁드려요|부탁드립니다|부탁드릴게요)$/, '부탁드립니다'],
        [/(될까요|되나요|되나|돼요|돼|될까|되실까요|되어요|돼\?)$/, '가능한지 문의드립니다'],
        [/(있나요|있어요|있나|있을까요|있습니까|있어|있을까)$/, '있는지 문의드립니다'],
        [/(없나요|없어요|없나|없을까요|없습니까|없어|없을까)$/, '없는지 문의드립니다'],
        [/(해야\s?할까요|해야\s?하나요|해야\s?돼요|해야\s?돼|해야\s?할지)$/, '어떻게 해야 하는지 문의드립니다'],
        [/(어떻게\s?해요|어떻게\s?해|어떻게\s?하나요|어떻게\s?하죠|어떻게\s?하지요)$/, '어떻게 진행해야 하는지 문의드립니다'],
        [/(맞나요|맞아요|맞나|맞을까요|맞습니까|맞아)$/, '맞는지 확인드립니다'],
        [/(괜찮아|괜찮아요|괜찮을까|괜찮을까요|좋아|좋아요)$/, '괜찮은지 문의드립니다'],
        [/(시켜줘요|시켜줘|시켜주세요)$/, '진행해 주시면 감사하겠습니다']
      ];
      for (var i = 0; i < rulesF.length; i++) {
        if (rulesF[i][0].test(s)) { s = s.replace(rulesF[i][0], rulesF[i][1]); break; }
      }
      if (!/(습니다|입니다|드립니다|합니다)$/.test(s)) {
        s = toFormal(s);
        if (!/(습니다|입니다|드립니다|합니다)$/.test(s)) s = s + ' 문의드립니다';
      }
      return s;
    }

    if (pol === 2 || pol === 3) {
      var rulesP = [
        [/(궁금합니다|궁금해요|궁금해|궁금함|궁금)$/, '문의드려요'],
        [/(해줘요|해주세요|해줘|해줄래요|해줄래)$/, '해 줄 수 있어요?'],
        [/(알려줘요|알려주세요|알려줘|알려줄래요|알려줄래)$/, '알려 줄 수 있어요?'],
        [/(부탁해요|부탁해|부탁합니다|부탁드려요|부탁드립니다)$/, '부탁드려요'],
        [/(가능한가요|가능한가|가능합니까|가능한지)$/, '가능할까요?'],
        [/(가능해요|가능해)$/, '가능해요?'],
        [/(될까요|되나요|되나)$/, '될까요?'],
        [/(돼요|돼)$/, '돼요?'],
        [/(있나요|있나)$/, '있을까요?'],
        [/(있어요|있어)$/, '있어요?'],
        [/(없나요|없나)$/, '없을까요?'],
        [/(없어요|없어)$/, '없어요?'],
        [/(맞나요|맞나)$/, '맞을까요?'],
        [/(맞아요)$/, '맞아요?'],
        [/(갈래|갈까|갈\s?수\s?있어)$/, '갈 수 있을까요?'],
        [/(올래|올까)$/, '올 수 있을까요?'],
        [/(할래|할까|할\s?수\s?있어)$/, '할 수 있을까요?'],
        [/(볼래|볼까|볼\s?수\s?있어)$/, '볼 수 있을까요?'],
        [/(먹을래|먹을까)$/, '먹을 수 있을까요?'],
        [/(괜찮아|괜찮을까)$/, '괜찮을까요?'],
        [/(좋아)$/, '좋아요?'],
        [/(어떻게 해|어떻게 하나요|어떻게 하죠)$/, '어떻게 해야 할까요?']
      ];
      for (var j = 0; j < rulesP.length; j++) {
        if (rulesP[j][0].test(s)) { s = s.replace(rulesP[j][0], rulesP[j][1]); break; }
      }
      if (/(습니다|입니다)$/.test(s)) s = toPolite(s);
      if (qmark && !/[?？]$/.test(s)) s += '?';
      return s;
    }

    /* pol === 1 반말 */
    var rulesC = [
      [/(궁금합니다|궁금해요|궁금해|궁금함|궁금)$/, '궁금해'],
      [/(해줘요|해주세요|해줄래요|해줄래)$/, '해 줄 수 있어?'],
      [/(알려줘요|알려주세요|알려줄래요|알려줄래)$/, '알려 줄 수 있어?'],
      [/(부탁해요|부탁합니다|부탁드려요|부탁드립니다)$/, '부탁해'],
      [/(가능한가요|가능한가|가능한지|가능해요|가능해|가능합니까)$/, '가능해?'],
      [/(될까요|되나요|되나|돼요|돼)$/, '돼?'],
      [/(있나요|있어요|있나)$/, '있어?'],
      [/(없나요|없어요|없나)$/, '없어?'],
      [/(맞나요|맞아요|맞나)$/, '맞아?'],
      [/(어떻게 해요|어떻게 하나요|어떻게 하죠)$/, '어떻게 해?']
    ];
    for (var k = 0; k < rulesC.length; k++) {
      if (rulesC[k][0].test(s)) { s = s.replace(rulesC[k][0], rulesC[k][1]); break; }
    }
    if (/(습니다|입니다)$/.test(s)) s = toCasual(s);
    if (/(해요|예요|이에요)$/.test(s)) s = toCasual(s);
    if ((qmark || /(요)$/.test(s)) && !/[?？]$/.test(s)) s += '?';
    return s;
  }

  function composeInquiry(rel, target, f, pol, tone) {
    var q = rewriteQuestion(f.raw, pol);
    var voc = vocative(rel, target, pol);
    var needsDot = pol >= 4;
    var askOnly = /^(질문|여쭤볼\s?게|물어볼\s?게|궁금한\s?게|드릴\s?말씀이)/.test(f.raw);

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      var shortQ = needsDot ? endDot(q) : q;
      return sp + shortQ;
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + q;
      if (pol === 2) return greetPrefix(rel, target, pol) + q + ' 빠른 답변 부탁해요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + q + ' 빠른 확인 부탁드려요.';
      if (pol === 4) return formalLead(rel, target, pol) + (askOnly ? '질문이 있어 연락드렸습니다. 답변 부탁드립니다.' : endDot(q) + ' 빠른 확인 부탁드립니다.');
      return formalLead(rel, target, pol) + (askOnly ? '질문이 있어 연락드렸습니다. 답변 부탁드리겠습니다.' : endDot(q) + ' 빠른 확인 부탁드리겠습니다.');
    }

    if (askOnly && pol >= 3) {
      if (pol === 3) return greetPrefix(rel, target, pol) + ' 질문이 있어서 연락드려요. 편하실 때 답변해 주시면 감사하겠습니다.';
      if (pol === 4) return formalLead(rel, target, pol) + '질문이 있어 연락드렸습니다. 편하실 때 답변해 주시면 감사하겠습니다. 감사합니다.';
      return formalLead(rel, target, pol) + '질문이 있어 연락드렸습니다. 바쁘신 와중에 편하실 때 답변해 주시면 감사하겠습니다.';
    }

    var needConfirm = /(문의드립니다|문의드려요|확인드립니다|확인드려요)$/.test(q);
    var endsThanks = /(감사하겠습니다|부탁드립니다|부탁드려요)$/.test(q);
    if (pol === 1) return greetPrefix(rel, target, pol) + q;
    if (pol === 2) return greetPrefix(rel, target, pol) + q + (needConfirm ? ' 감사합니다.' : '');
    if (pol === 3) {
      var q3 = endDot(q);
      var out3 = greetPrefix(rel, target, pol) + ' ' + q3;
      if (needConfirm) out3 += ' 확인 부탁드려요.';
      else if (!endsThanks && !/[?？]$/.test(q3)) out3 += ' 확인 부탁드려요.';
      return out3;
    }
    if (pol === 4) {
      var q4 = endDot(q);
      if (endsThanks) return formalLead(rel, target, pol) + q4 + ' 감사합니다.';
      return formalLead(rel, target, pol) + q4 + ' 확인 부탁드립니다. 감사합니다.';
    }
    /* pol === 5 */
    var q5 = endDot(q);
    if (endsThanks) return formalLead(rel, target, pol) + q5 + ' 감사합니다.';
    return formalLead(rel, target, pol) + q5 + ' 번거로우시겠지만 확인 부탁드리겠습니다. 감사합니다.';
  }

  function composeThanks(rel, target, f, pol, tone) {
    var r = f.raw.replace(/(감사\s?(?:인사|메시지|문구|문자|편지|글|말)|고마운\s?마음|고마움\s?(?:인사|전하기|표시))/g, ' ').trim();
    r = r.replace(/(정말|진짜|너무|많이)?\s*(감사합니다|감사해요|감사해|감사|고마워요|고마워|고맙습니다|고맙다|고마워용|덕분이에요|덕분입니다|덕분이야)[\s.!?]*$/g, '').trim();
    r = r.replace(/(줘서|줬어서|줬서)$/, '주셔서').replace(/(챙겨줘서|도와줘서|알려줘서|해줘서)$/, function (m) { return m.replace('줘서', '주셔서'); });
    if (pol <= 2) r = r.replace('주셔서', '줘서');

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + '고마워.';
      if (pol === 2) return sp + '고마워요.';
      if (pol === 3) return sp + '감사해요.';
      if (pol === 4) return sp + '감사합니다.';
      return sp + '진심으로 감사드립니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + (r ? r + ' ' : '') + '정말 고마워.';
      if (pol === 2) return greetPrefix(rel, target, pol) + (r ? r + ' ' : '') + '정말 고마워요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + (r ? r + ' ' : '') + '정말 감사해요.';
      if (pol === 4) return formalOpen(rel, target, pol) + ' ' + (r ? r + ' ' : '') + '정말 감사드립니다. 많은 도움이 되었습니다.';
      return formalOpen(rel, target, pol) + ' ' + (r ? r + ' ' : '') + '정말 감사드립니다. 큰 도움이 되었습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + (r ? r + ' ' : '') + '고마워!';
    if (pol === 2) return greetPrefix(rel, target, pol) + (r ? r + ' ' : '') + '고마워요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + (r ? r + ' ' : '도움 주셔서 ') + '감사해요. 많은 도움이 되었어요.';
    if (pol === 4) return formalOpen(rel, target, pol) + ' ' + (r ? r + ' ' : '도움 주셔서 ') + '감사합니다. 많은 도움이 되었습니다.';
    return formalOpen(rel, target, pol) + ' ' + (r ? r + ' ' : '도움 주셔서 ') + '진심으로 감사드립니다. 많은 도움이 되었습니다.';
  }

  /* ── 생일·명절·축하·안부·피드백·제출연장·추천서·면담·성적 ───────── */
  function isElderRelation(rel, target) {
    var t = String(target || '');
    if (rel.key === 'professor' || rel.key === 'boss' || rel.key === 'client' || rel.key === 'senior') return true;
    if (rel.key === 'family') return !/(형|누나|오빠|언니|동생)/.test(t);
    if (rel.key === 'stranger') return /(어른|선생|교수|사장|부장|원장|주무관)/.test(t);
    return false;
  }

  function composeBirthday(rel, target, f, pol, tone) {
    var elder = /(생신|환갑|칠순|팔순|탄신)/.test(f.raw) || isElderRelation(rel, target);
    var noun = elder ? '생신' : '생일';
    var voc = vocative(rel, target, pol);
    var intro = introFor(rel, pol);
    var subject = (noun === '생신' && voc) ? voc + ' 생신' : noun;
    var subjectEul = withSuffix(subject, '을', '를');

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + noun + ' 축하해! 좋은 하루 보내.';
      if (pol === 2) return sp + noun + ' 축하드려요! 좋은 하루 보내세요.';
      if (pol === 3) return sp + noun + ' 축하드려요! 늘 건강하시고 좋은 일만 가득하시길 바라요.';
      if (pol === 4) return sp + subjectEul + ' 축하드립니다. 늘 건강하시고 좋은 일만 가득하시길 바랍니다.';
      return sp + subjectEul + ' 진심으로 축하드립니다. 늘 건강하시고 좋은 일만 가득하시길 바랍니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + noun + ' 축하해! 좋은 하루 보내.';
    if (pol === 2) return greetPrefix(rel, target, pol) + noun + ' 축하드려요! 늘 건강하시고 좋은 일만 가득하시길 바라요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + noun + ' 축하드려요! 늘 건강하시고 좋은 일만 가득하시길 바라요.';

    var open = openWithBlank(rel, target, pol);
    if (pol === 4) return open + ' ' + subjectEul + ' 축하드립니다. 늘 건강하시고 좋은 일만 가득하시길 바랍니다.';
    return open + ' ' + subjectEul + ' 진심으로 축하드립니다. 늘 건강하시고 좋은 일만 가득하시길 바랍니다.';
  }

  function composeSeason(rel, target, f, pol, tone) {
    var r = f.raw;
    var wishes, wish3, wish1;
    if (/추석|한가위/.test(r)) {
      wishes = '추석 명절을 맞아 인사드립니다. 가족과 함께 풍성하고 행복한 한가위 보내시길 바랍니다.';
      wish3 = '추석 명절 잘 보내세요! 가족과 함께 행복한 한가위 보내시길 바라요.';
      wish1 = '추석 잘 보내! 가족이랑 행복하게 보내.';
    } else if (/설날|설\s?연휴|설\s?명절/.test(r)) {
      wishes = '설 명절을 맞아 인사드립니다. 가족과 함께 따뜻하고 즐거운 명절 보내시길 바랍니다.';
      wish3 = '설 명절 잘 보내세요! 가족과 함께 즐거운 명절 보내시길 바라요.';
      wish1 = '설 잘 보내! 가족이랑 즐겁게 보내.';
    } else if (/크리스마스|성탄/.test(r)) {
      wishes = '크리스마스를 맞아 인사드립니다. 따뜻하고 행복한 성탄절 보내시길 바랍니다.';
      wish3 = '메리 크리스마스! 따뜻하고 행복한 연말 보내세요.';
      wish1 = '메리 크리스마스! 행복한 하루 보내.';
    } else if (/연말|연시/.test(r)) {
      wishes = '한 해를 마무리하며 인사드립니다. 남은 연말 따뜻하고 행복하게 보내시길 바랍니다.';
      wish3 = '한 해 마무리 잘하시고 따뜻한 연말 보내세요!';
      wish1 = '연말 잘 보내! 따뜻하게 마무리해.';
    } else if (/명절/.test(r)) {
      wishes = '명절을 맞아 인사드립니다. 가족과 함께 즐겁고 행복한 명절 보내시길 바랍니다.';
      wish3 = '명절 잘 보내세요! 가족과 함께 행복하게 보내시길 바라요.';
      wish1 = '명절 잘 보내! 가족이랑 행복하게 보내.';
    } else {
      wishes = '새해를 맞아 인사드립니다. 새해 복 많이 받으시고, 올 한 해 늘 건강하시고 하시는 일 모두 잘되시길 바랍니다.';
      wish3 = '새해 복 많이 받으세요! 올 한 해 늘 건강하시고 하시는 일 모두 잘되시길 바라요.';
      wish1 = '새해 복 많이 받아! 올 한 해 좋은 일만 가득하길 바라.';
    }
    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      return sp + (pol >= 4 ? wishes : wish3);
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + wish1;
    if (pol === 2) return greetPrefix(rel, target, pol) + wish3;
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + wish3;
    return openWithBlank(rel, target, pol) + ' ' + wishes + ' 감사합니다.';
  }

  function composeComfort(rel, target, f, pol, tone) {
    var r = f.raw;
    var sick = /(아프|아픈|병원|입원|수술|쾌유|쾌차|몸조리|감기|독감|컨디션|편찮)/.test(r);
    var hello = /(안부|잘\s?지내|잘\s?지냈|오랜만|근황)/.test(r);
    if (sick) {
      if (tone === 'short') {
        var spS = shortPrefix(rel, target, pol);
        if (pol === 1) return spS + '많이 아프대? 빨리 나아.';
        if (pol === 2) return spS + '몸이 안 좋으시다면서요? 빨리 나으세요.';
        if (pol === 3) return spS + '몸이 편찮으시다는 소식에 안부 여쭐게요. 빨리 나으세요.';
        if (pol === 4) return spS + '몸이 편찮으시다는 소식에 안부 여쭙습니다. 부디 빠른 쾌유를 빌겠습니다.';
        return spS + '몸이 편찮으시다는 소식에 안부를 여쭙습니다. 부디 빠른 쾌유를 빌겠습니다.';
      }
      if (pol === 1) return greetPrefix(rel, target, pol) + '많이 아프대? 빨리 나아. 몸조리 잘해.';
      if (pol === 2) return greetPrefix(rel, target, pol) + '몸이 안 좋으시다면서요? 빨리 나으세요. 몸조리 잘하세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' 몸이 편찮으시다는 소식 듣고 안부 여쭈러 연락드려요. 부디 빨리 나으시길 바라요. 몸조리 잘하세요.';
      if (pol === 4) return openWithBlank(rel, target, pol) + ' 몸이 편찮으시다는 소식에 안부를 여쭙고자 연락드렸습니다. 부디 빠른 쾌유를 빌며, 하루빨리 건강을 회복하시길 바랍니다.';
      return openWithBlank(rel, target, pol) + ' 몸이 편찮으시다는 소식에 안부를 여쭙고자 연락드렸습니다. 부디 빠른 쾌유를 빌며, 하루빨리 건강을 회복하시길 바랍니다. 바쁘신 와중에 폐를 끼쳐 송구합니다.';
    }
    if (hello) {
      if (tone === 'short') {
        var spH = shortPrefix(rel, target, pol);
        if (pol <= 2) return spH + '오랜만이야, 잘 지내?';
        return spH + '오랜만에 안부 여쭙습니다. 그동안 잘 지내셨는지 궁금합니다.';
      }
      if (pol === 1) return greetPrefix(rel, target, pol) + '오랜만이야, 잘 지내? 요즘 어떻게 지내?';
      if (pol === 2) return greetPrefix(rel, target, pol) + '오랜만이에요. 그동안 잘 지내셨어요?';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' 오랜만에 안부 전해 드려요. 그동안 잘 지내셨어요? 날씨가 추운데 건강 잘 챙기세요.';
      if (pol === 4) return openWithBlank(rel, target, pol) + ' 그동안 별일 없이 잘 지내셨는지 안부를 여쭙고자 연락드렸습니다. 편하실 때 답장 주시면 감사하겠습니다.';
      return openWithBlank(rel, target, pol) + ' 오랜만에 안부를 여쭙고자 연락드렸습니다. 그동안 어떻게 지내셨는지 궁금합니다. 날씨가 쌀쌀한데 건강 유의하시길 바랍니다. 답장 주시면 감사하겠습니다.';
    }
    /* 위로·응원 */
    if (/(위로|힘내|기운\s?내|토닥)/.test(r)) {
      if (tone === 'short') {
        var spC = shortPrefix(rel, target, pol);
        return spC + '힘든 시기를 보내고 계신다니 마음이 무겁습니다. 힘내시길 바랍니다.';
      }
      if (pol === 1) return greetPrefix(rel, target, pol) + '힘내! 힘든 시기 잘 이겨낼 수 있어. 기운 내.';
      if (pol === 2) return greetPrefix(rel, target, pol) + '힘들었겠어요. 힘내세요, 제가 응원할게요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' 힘든 시기를 보내고 계신다니 마음이 무거워요. 부디 힘내시길 바라요.';
      if (pol === 4) return openWithBlank(rel, target, pol) + ' 힘든 시기를 보내고 계신다니 마음이 무겁습니다. 부디 힘내시길 바라며, 늘 응원하겠습니다.';
      return openWithBlank(rel, target, pol) + ' 힘든 시기를 보내고 계신다니 마음이 무겁습니다. 부디 힘내시길 바라며, 늘 곁에서 응원하겠습니다. 좋은 일이 생기시길 진심으로 바랍니다.';
    }
    /* 건강·환절기 안내 */
    if (tone === 'short') {
      var spG = shortPrefix(rel, target, pol);
      if (pol === 1) return spG + '요즘 날씨 많이 변하니까 감기 조심해.';
      if (pol === 2) return spG + '환절기라 날씨가 많이 변해요. 감기 조심하세요.';
      if (pol === 3) return spG + '환절기라 날씨가 많이 변해요. 감기 조심하세요.';
      return spG + '환절기라 날씨가 많이 변합니다. 건강 유의하시길 바랍니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + '요즘 날씨 많이 변하니까 감기 조심하고 건강 챙겨.';
    if (pol === 2) return greetPrefix(rel, target, pol) + '환절기라 날씨가 많이 변해요. 감기 조심하시고 건강 챙기세요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' 환절기라 날씨가 많이 변해요. 감기 조심하시고 건강 챙기세요.';
    return openWithBlank(rel, target, pol) + ' 환절기라 날씨가 많이 변합니다. 늘 건강 유의하시길 바랍니다. 감사합니다.';
  }

  function congratsInfo(raw) {
    var map = [
      [/합격/, '합격'], [/승진|진급/, '승진'], [/결혼|장가|시집/, '결혼'], [/출산|득남|득녀/, '출산'],
      [/취업|취뽀|붙었/, '취업'], [/개업/, '개업'], [/수상/, '수상'], [/입학/, '입학'],
      [/졸업/, '졸업'], [/건승/, '건승']
    ];
    for (var i = 0; i < map.length; i++) if (map[i][0].test(raw)) return map[i][1];
    return '축하';
  }

  function composeCongrats(rel, target, f, pol, tone) {
    var subj = congratsInfo(f.raw);
    var subjEul = withSuffix(subj, '을', '를');
    var special1 = subj === '결혼' ? '결혼을 축하해! 행복하게 잘 살아.'
      : subj === '출산' ? '출산을 축하해! 건강하게 잘 자라길 바라.'
      : subj === '취업' ? '취업을 축하해! 진짜 고생 많았어.' : '';
    var special3 = subj === '결혼' ? '결혼을 정말 축하드려요! 두 분 오래오래 행복하세요.'
      : subj === '출산' ? '출산을 정말 축하드려요! 건강하게 잘 자라길 바라요.'
      : subj === '취업' ? '취업을 정말 축하드려요! 그동안 고생 많으셨어요.' : '';
    var special4 = subj === '결혼' ? '결혼을 진심으로 축하드립니다. 두 분 오래오래 행복하시길 바랍니다.'
      : subj === '출산' ? '출산을 진심으로 축하드립니다. 아기가 건강하게 자라길 바랍니다.' : '';
    var body4 = subj === '축하'
      ? '좋은 일이 있으셨다니 진심으로 축하드립니다. 앞으로도 좋은 일만 가득하시길 바랍니다.'
      : (special4 || (subjEul + ' 진심으로 축하드립니다. 그동안의 노력이 좋은 결실을 맺은 것 같아 저도 기쁩니다. 앞으로도 좋은 일만 가득하시길 바랍니다.'));
    var body3 = subj === '축하'
      ? '좋은 일이 있으셨다니 정말 축하드려요! 앞으로도 좋은 일만 가득하시길 바라요.'
      : (special3 || (subjEul + ' 정말 축하드려요! 그동안 고생 많으셨어요.'));
    var body2 = subj === '축하' ? '정말 축하드려요! 좋은 일만 가득하시길 바라요.' : subjEul + ' 축하드려요! 정말 잘됐어요.';
    var body1 = subj === '축하' ? '축하해! 좋은 일만 가득하길 바라.' : (special1 || (subjEul + ' 축하해! 진짜 고생 많았어.'));

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + body1;
      if (pol === 2) return sp + body2;
      if (pol === 3) return sp + body3;
      return sp + body4;
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + body1;
    if (pol === 2) return greetPrefix(rel, target, pol) + body2;
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + body3;
    return openWithBlank(rel, target, pol) + ' ' + body4;
  }

  function composeFeedback(rel, target, f, pol, tone) {
    var doc = docOf(f.raw, '발표');
    var docWa = waGwa(doc);
    var isProf = rel.key === 'professor';
    var ask4 = isProf
      ? '이번 ' + docWa + ' 관련해 부족한 부분이나 보완할 점이 있는지 여쭙고 싶어 연락드렸습니다.'
      : '이번 ' + docWa + ' 관련해 검토하실 부분이나 보완할 점이 있는지 여쭙고 싶어 연락드렸습니다.';
    var ask5 = isProf
      ? '이번 ' + docWa + ' 관련해 부족한 부분이나 보완할 점이 있을지 여쭙고 싶어 연락드렸습니다.'
      : '이번 ' + docWa + ' 관련해 검토하실 부분이나 보완할 점이 있을지 여쭙고 싶어 연락드렸습니다.';

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + '이번 ' + doc + ' 피드백 좀 해 줘. 부족한 부분 알려 줘.';
      if (pol === 2) return sp + '이번 ' + doc + ' 피드백 받을 수 있을까요? 부족한 부분 알려 주시면 감사하겠습니다.';
      if (pol === 3) return sp + '이번 ' + doc + ' 피드백을 받을 수 있을까요? 부족한 부분 알려 주세요.';
      if (pol === 4) return sp + '이번 ' + docWa + ' 관련해 부족한 부분이나 보완할 점이 있는지 여쭙고 싶습니다. 검토 부탁드립니다.';
      return sp + '이번 ' + docWa + ' 관련해 부족한 부분이나 보완할 점이 있을지 여쭙고 싶습니다. 검토 부탁드리겠습니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 피드백 좀 해 줘. 부족한 부분이 있으면 알려 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 피드백 부탁해요. 부족한 부분이 있으면 알려 주세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' 이번 ' + doc + ' 피드백 부탁드려요. 부족한 부분이 있으면 알려 주세요.';
      if (pol === 4) return formalLead(rel, target, pol) + ask4 + ' 편하실 때 확인해 주시면 감사하겠습니다.';
      return formalLead(rel, target, pol) + ask5 + ' 편하실 때 확인해 주시면 감사하겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 피드백 좀 해 줘. 부족한 부분 알려 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 피드백 받을 수 있을까요? 부족한 부분 알려 주시면 감사하겠습니다.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' 이번 ' + docWa + ' 관련해 부족한 부분이나 보완할 점이 있는지 여쭤보고 싶어요. 편하실 때 피드백 부탁드려요.';
    if (pol === 4) return formalLead(rel, target, pol) + ask4 + ' 검토 후 의견 부탁드립니다. 감사합니다.';
    return formalLead(rel, target, pol) + ask5 + ' 바쁘신 와중에도 편하실 때 피드백 부탁드립니다. 감사합니다.';
  }

  function composeSubmission(rel, target, f, pol, tone) {
    var doc = docOf(f.raw, '과제');
    var explicitReason = /(몸|아프|아픈|병원|진료|집안|가족|급한|사정|일이\s?생|업무|야근|바빠|일정이|교통|막혀|지하철|버스|택시|늦잠|알람|날씨)/.test(f.raw);
    var reason = reasonForLevel(explicitReason ? f.reason : '', pol) || (pol <= 2 ? '사정이 생겨서' : '부득이한 사정이 생겨');

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + '이번 ' + doc + ' 좀 늦게 내도 돼? 양해해 줘.';
      if (pol === 2) return sp + '이번 ' + doc + ' 조금 늦게 내도 될까요? 양해 부탁해요.';
      if (pol === 3) return sp + '이번 ' + doc + ' 제출 기한을 조금 연장할 수 있을까요?';
      if (pol === 4) return sp + '이번 ' + doc + ' 제출 기한을 조금 연장할 수 있을지 문의드립니다.';
      return sp + '이번 ' + doc + ' 제출 기한을 조금 연장할 수 있을지 여쭙습니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 좀 늦게 내야 할 것 같아. 양해해 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 조금 늦게 내야 할 것 같아요. 양해 부탁해요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' 이번 ' + doc + ' 제출 기한을 조금 연장해 주실 수 있을지 확인 부탁드려요.';
      if (pol === 4) return formalLead(rel, target, pol) + '이번 ' + doc + ' 제출 기한을 조금 연장해 주실 수 있는지 확인 부탁드립니다.';
      return formalLead(rel, target, pol) + '이번 ' + doc + ' 제출 기한을 조금 연장해 주실 수 있는지 확인 부탁드리겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 좀 늦게 내도 돼? ' + reason + ' 좀 늦어질 것 같아. 양해해 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + '이번 ' + doc + ' 조금 늦게 내도 될까요? ' + reason + ' 제출이 조금 늦어질 것 같아요. 양해 부탁해요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' 이번 ' + doc + ' 제출 기한을 조금 연장할 수 있을까요? ' + reason + ' 제출이 조금 늦어질 것 같아요. 양해 부탁드려요.';
    if (pol === 4) return formalLead(rel, target, pol) + '이번 ' + doc + ' 제출 기한을 조금 연장할 수 있을지 문의드립니다. ' + reason + ' 제출이 다소 늦어질 것 같습니다. 양해 부탁드립니다. 감사합니다.';
    return formalLead(rel, target, pol) + '이번 ' + doc + ' 제출 기한을 조금 연장할 수 있을지 여쭙고 싶어 연락드렸습니다. ' + reason + ' 제출이 다소 늦어질 것 같습니다. 바쁘신 와중에도 너그럽게 양해해 주시면 감사하겠습니다.';
  }

  function composeRecommendation(rel, target, f, pol, tone) {
    var m = f.raw.match(/(대학원|장학금|유학|인턴|취업|회사|원서|지원)/);
    var p = m ? m[1] : '[지원처]';
    var who = rel.key === 'professor' ? '교수님' : '';
    var refName = who ? '교수님 추천서' : '추천서';

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + p + ' 지원에 ' + refName + ' 좀 써 줘. 필요 서류 알려 줘.';
      if (pol === 2) return sp + p + ' 지원에 ' + refName + '가 필요한데 써 주실 수 있을까요?';
      if (pol === 3) return sp + p + ' 지원에 ' + refName + '가 필요해서 연락드려요. 써 주실 수 있을까요?';
      if (pol === 4) return sp + p + ' 지원을 위해 ' + refName + '를 부탁드리고 싶습니다. 가능하실까요?';
      return sp + p + ' 지원을 위해 ' + refName + '를 부탁드리고 싶습니다. 가능하실지 여쭙겠습니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + p + ' 지원에 ' + refName + ' 좀 써 줘. 필요 서류 알려 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + p + ' 지원에 ' + refName + ' 부탁해요. 가능한 일정 알려 주세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + p + ' 지원을 위해 ' + refName + '를 부탁드리고 싶어요. 가능하실지 확인 부탁드려요.';
      if (pol === 4) return formalLead(rel, target, pol) + p + ' 지원을 위해 ' + refName + ' 작성이 가능하신지 확인 부탁드립니다.';
      return formalLead(rel, target, pol) + p + ' 지원을 위해 ' + refName + ' 작성이 가능하신지 확인 부탁드리겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + p + ' 지원에 ' + refName + ' 좀 써 줘. 필요 서류 알려 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + p + ' 지원에 ' + refName + '가 필요한데, 써 주실 수 있을까요? 필요 서류 알려 주시면 준비할게요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + p + ' 지원에 ' + refName + '가 필요해서 연락드려요. 혹시 추천서를 써 주실 수 있을까요? 필요 서류 알려 주시면 준비하겠습니다.';
    if (pol === 4) return formalLead(rel, target, pol) + p + ' 지원을 위해 ' + refName + '를 부탁드리고 싶어 연락드렸습니다. 필요한 서류와 일정을 안내해 주시면 감사하겠습니다. 감사합니다.';
    return formalLead(rel, target, pol) + p + ' 지원을 위해 ' + refName + '를 부탁드리고 싶어 연락드렸습니다. 일정과 필요 서류를 안내해 주시면 감사하겠습니다. 바쁘신 와중에 번거롭게 해 드려 송구합니다. 감사합니다.';
  }

  function composeMeeting(rel, target, f, pol, tone) {
    var kind = /상담/.test(f.raw) ? (/성적/.test(f.raw) ? '성적 관련 상담' : '상담') : '면담';
    var whenPhrase = f.when ? f.when + ' ' : '';

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + kind + ' 좀 잡을 수 있어? 편한 때 알려 줘.';
      if (pol === 2) return sp + kind + ' 시간 잡을 수 있을까요? 편하신 때 알려 주세요.';
      if (pol === 3) return sp + kind + ' 시간을 잡을 수 있을까요? 편하신 날짜와 시간 알려 주세요.';
      if (pol === 4) return sp + kind + ' 시간을 잡을 수 있을지 여쭙습니다. 편하신 시간을 알려 주십시오.';
      return sp + kind + ' 시간을 잡을 수 있을지 여쭙습니다. 편하신 시간을 알려 주시면 감사하겠습니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + kind + ' 좀 잡을 수 있어? 편한 때 알려 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + kind + ' 시간 잡을 수 있을까요? 편하신 때 알려 주세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + whenPhrase + kind + ' 시간을 잡고 싶습니다. 편하신 날짜와 시간을 알려 주세요.';
      if (pol === 4) return formalLead(rel, target, pol) + whenPhrase + kind + ' 일정을 잡을 수 있을지 확인 부탁드립니다. 편하신 시간을 알려 주시면 맞춰 방문하겠습니다.';
      return formalLead(rel, target, pol) + whenPhrase + kind + ' 일정을 잡을 수 있을지 확인 부탁드리겠습니다. 편하신 시간을 알려 주시면 맞춰 방문하겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + whenPhrase + kind + ' 좀 잡을 수 있어? 편한 때 알려 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + whenPhrase + kind + ' 시간 잡을 수 있을까요? 편하신 때 알려 주세요.';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' ' + whenPhrase + kind + ' 시간을 잡을 수 있을까요? 편하신 날짜와 시간 알려 주시면 맞춰서 방문하겠습니다.';
    if (pol === 4) return formalLead(rel, target, pol) + whenPhrase + kind + ' 일정을 잡을 수 있을지 여쭙고 싶어 연락드렸습니다. 편하신 날짜와 시간을 알려 주시면 맞춰 방문하겠습니다. 감사합니다.';
    return formalLead(rel, target, pol) + whenPhrase + kind + ' 일정을 잡을 수 있을지 여쭙고 싶어 연락드렸습니다. 편하신 날짜와 시간을 알려 주시면 맞춰 방문하겠습니다. 바쁘신 와중에 번거롭게 해 드려 송구합니다. 감사합니다.';
  }

  function composeGrade(rel, target, f, pol, tone) {
    var word = /출석/.test(f.raw) ? '출석' : (/점수/.test(f.raw) ? '점수' : '성적');
    var wordGwa = waGwa(word);

    if (tone === 'short') {
      var sp = shortPrefix(rel, target, pol);
      if (pol === 1) return sp + '[과목명] ' + word + ' 좀 확인해 줘.';
      if (pol === 2) return sp + '[과목명] ' + word + ' 관련해서 확인하고 싶은 게 있어요.';
      if (pol === 3) return sp + '[과목명] ' + word + ' 관련해서 확인하고 싶은 게 있어요.';
      if (pol === 4) return sp + '[과목명] ' + word + ' 관련해 확인할 부분이 있어 문의드립니다.';
      return sp + '[과목명] ' + word + ' 관련해 확인할 부분이 있어 여쭙고 싶습니다.';
    }
    if (tone === 'firm') {
      if (pol === 1) return greetPrefix(rel, target, pol) + '[과목명] ' + word + ' 좀 확인해 줘. 내역 알려 줘.';
      if (pol === 2) return greetPrefix(rel, target, pol) + '[과목명] ' + word + ' 관련해서 확인 부탁해요. 내역 알려 주세요.';
      if (pol === 3) return greetPrefix(rel, target, pol) + ' [과목명] ' + word + ' 관련해 확인 부탁드려요. 산출 내역을 알려 주세요.';
      if (pol === 4) return formalLead(rel, target, pol) + '[과목명] ' + wordGwa + ' 관련해 확인 부탁드립니다. 산출 내역을 알려 주시면 감사하겠습니다.';
      return formalLead(rel, target, pol) + '[과목명] ' + wordGwa + ' 관련해 확인 부탁드리겠습니다. 산출 내역을 알려 주시면 감사하겠습니다.';
    }
    if (pol === 1) return greetPrefix(rel, target, pol) + '[과목명] ' + word + ' 좀 확인해 줘. 내역 알려 줘.';
    if (pol === 2) return greetPrefix(rel, target, pol) + '[과목명] ' + word + ' 관련해서 확인하고 싶은 게 있어요. 확인해 주실 수 있을까요?';
    if (pol === 3) return greetPrefix(rel, target, pol) + ' [과목명] ' + wordGwa + ' 관련해서 확인하고 싶은 부분이 있어요. 산출 내역을 확인해 주실 수 있을까요?';
    if (pol === 4) return formalLead(rel, target, pol) + '[과목명] ' + wordGwa + ' 관련해 확인드릴 부분이 있어 연락드렸습니다. 산출 내역이나 채점 기준을 확인해 주시면 감사하겠습니다. 감사합니다.';
    return formalLead(rel, target, pol) + '[과목명] ' + wordGwa + ' 관련해 확인드릴 부분이 있어 연락드렸습니다. 산출 내역이나 채점 기준을 확인해 주시면 감사하겠습니다. 바쁘신 와중에 번거롭게 하여 송구합니다. 감사합니다.';
  }

  function composeGeneral(rel, target, f, pol, tone) {
    var voc = vocative(rel, target, pol);
    var core = f.raw;
    /* 말머리 호칭·추임새 정리 */
    core = core.replace(/^(?:[가-힣]{1,4}\s?(?:교수님|팀장님|부장님|사장님|대표님|매니저님|점장님|선배님)|교수님|팀장님|사장님|매니저님|점장님|선배님)[,\s]+/, '');
    core = core.replace(/(죄송요|미안요|감사요)$/, function (m) { return m === '죄송요' ? '죄송해요' : m === '미안요' ? '미안해요' : '감사해요'; });
    core = core.replace(/(~\s*)$/, '');
    core = core.replace(/안\s?됨$/, '안 돼요');
    core = core.replace(/(귀찮아|귀찮아요)$/, '부담스러워요');
    core = core.replace(/(못\s?갈\s?듯|못갈\s?듯|못\s?감|못감)$/, '못 갈 것 같아요');
    core = core.replace(/(할\s?듯|할듯)$/, '할 것 같아요');
    core = core.replace(/(갈\s?듯|갈듯)$/, '갈 것 같아요');
    core = core.replace(/(먹을\s?듯|먹을듯)$/, '먹을 것 같아요');

    if (pol >= 4) {
      core = toFormal(core);
      var g4 = formalOpen(rel, target, pol);
      var out4 = (g4 ? g4 + ' ' : '') + core;
      if (!/[.!?？]$/.test(out4)) out4 += '.';
      return out4;
    }
    if (pol === 2 || pol === 3) {
      core = toPolite(core);
      var g3 = greetPrefix(rel, target, pol);
      var out3 = (g3 ? g3 + ' ' : '') + core;
      if (!/[.!?？]$/.test(out3)) out3 += (pol === 3 ? '.' : '');
      return out3;
    }
    core = toCasual(core);
    var g1 = greetPrefix(rel, target, pol);
    return (g1 ? g1 : '') + core;
  }

  /* ── 최종 다듬기 ─────────────────────────────────────────── */
  function finalPolish(s) {
    var t = String(s || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/\s+([,.!?])/g, '$1');
    t = t.replace(/\.{2,}/g, '.');
    t = t.replace(/([.!?])\s*(미안|죄송합니다|죄송해요|송구합니다)/g, '$1 $2');
    t = t.replace(/\s+/g, ' ').trim();
    return t;
  }

  /* ── 공개 API ────────────────────────────────────────────── */
  function clampPoliteness(v) {
    var n = parseInt(v, 10);
    if (!isFinite(n) || n === 0) return 0;
    return Math.max(1, Math.min(5, n));
  }

  function convert(input) {
    var opts = (input && typeof input === 'object') ? input : {};
    var target = String(opts.target == null ? '' : opts.target).trim().slice(0, 30);
    var message = String(opts.message == null ? '' : opts.message).trim().slice(0, 800);
    var cleaned = cleanMessage(message);
    if (!cleaned) {
      return { ok: false, error: 'empty_message', result: '' };
    }
    var rel = detectRelation(target);
    var intent = detectIntent(cleaned);
    var facts = extractFacts(message, cleaned, rel, intent);

    /* 예의 단계: 사용자가 고른 값(1~5) 우선, 없으면 상대에 맞는 기본값 */
    var requested = clampPoliteness(opts.politeness);
    var auto = requested === 0;
    var pol = auto ? rel.defaultPoliteness : requested;

    /* tone 이 'polite' 이면 한 단계 정중하게 */
    var tone = String(opts.tone || 'default').toLowerCase();
    if (tone !== 'polite' && tone !== 'short' && tone !== 'firm') tone = 'default';
    if (tone === 'polite' && !opts._bumped) {
      pol = Math.min(5, pol + 1);
    }

    var result;
    var tArg = tone === 'polite' ? 'default' : tone;
    switch (intent) {
      case 'absence':        result = composeAbsence(rel, target, facts, pol, tArg); break;
      case 'lateness':       result = composeLateness(rel, target, facts, pol, tArg); break;
      case 'postpone':       result = composePostpone(rel, target, facts, pol, tArg); break;
      case 'complaint':      result = composeComplaint(rel, target, facts, pol, tArg); break;
      case 'reminder':       result = composeReminder(rel, target, facts, pol, tArg); break;
      case 'refusal':        result = composeRefusal(rel, target, facts, pol, tArg); break;
      case 'inquiry':        result = composeInquiry(rel, target, facts, pol, tArg); break;
      case 'thanks':         result = composeThanks(rel, target, facts, pol, tArg); break;
      case 'apology':        result = composeApology(rel, target, facts, pol, tArg); break;
      case 'birthday':       result = composeBirthday(rel, target, facts, pol, tArg); break;
      case 'season':         result = composeSeason(rel, target, facts, pol, tArg); break;
      case 'congrats':       result = composeCongrats(rel, target, facts, pol, tArg); break;
      case 'comfort':        result = composeComfort(rel, target, facts, pol, tArg); break;
      case 'feedback':       result = composeFeedback(rel, target, facts, pol, tArg); break;
      case 'submission':     result = composeSubmission(rel, target, facts, pol, tArg); break;
      case 'recommendation': result = composeRecommendation(rel, target, facts, pol, tArg); break;
      case 'meeting':        result = composeMeeting(rel, target, facts, pol, tArg); break;
      case 'grade':          result = composeGrade(rel, target, facts, pol, tArg); break;
      default:               result = composeGeneral(rel, target, facts, pol, tArg); break;
    }

    result = finalPolish(result);
    if (!result) result = finalPolish(toLevel(cleaned, pol));

    var level = LEVELS[pol];
    var label = target || rel.label;
    return {
      ok: true,
      result: result,
      meta: TONES[tone].label + ' · ' + pol + ' ' + level.label + ' · ' + label + ' 톤',
      relation: rel.key,
      relationLabel: label,
      intent: intent,
      politeness: pol,
      politenessLabel: level.label,
      tone: tone,
      autoPoliteness: auto
    };
  }

  /* 상대 이름으로 추천 예의 단계 (1~5) */
  function suggestPoliteness(target) {
    return detectRelation(target).defaultPoliteness;
  }

  return {
    version: VERSION,
    convert: convert,
    suggestPoliteness: suggestPoliteness,
    detectRelation: detectRelation,
    detectIntent: function (message) { return detectIntent(cleanMessage(message)); },
    cleanMessage: cleanMessage,
    LEVELS: LEVELS,
    TONES: TONES,
    RELATIONS: RELATIONS,
    _internal: {
      vocative: vocative,
      greetPrefix: greetPrefix,
      topic: topic,
      hasBatchim: hasBatchim,
      toFormal: toFormal,
      toPolite: toPolite,
      toCasual: toCasual,
      rewriteQuestion: rewriteQuestion
    }
  };
});
