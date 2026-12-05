/**
 * doc-personal.js — 서류 작성 화면의 (1) 서류 종류별 전문가 페르소나 SP 호출, (2) PDV 개인정보 기입 판정 (2026-12-02, 주피터 지시)
 *
 * (1) 서류 화면(navi-pro)이 서류를 고르면 navi-doc-expert { pid } 를 알린다. 이 모듈이 pid → 직역(변리사·변호사·회계사·감정평가사…)으로 옮기고,
 *     대화창에 그 분야 전문가 페르소나 SP 를 부르도록 label·SP 머리말을 만든다(desktop.html _docChatEnsure).
 * (2) 개인정보(이름·주소·전화번호·이메일)는 나만의 AI 비서(나비)가 PDV 에서 읽어 서류에 기입한다. 주민등록번호 등은 절대 보내지 않는다.
 * 전역: window.DocPersonal = { expertFor, personaPreface, pdvValues, pdvDoneText, PDV_KEYS }
 */
(function (root) {
  'use strict';
  var PDV_KEYS = ['name', 'address', 'phone', 'email', 'blood', 'height', 'weight'];   // blood·height·weight: 건강 정보(2026-12-05)
  var LABEL = { name: '이름', address: '주소', phone: '전화번호', email: '이메일', blood: '혈액형', height: '신장', weight: '체중' };
  // pid 접두어 → 직역. 앞에서부터 맞는 첫 항목을 쓴다.
  var RULES = [
    [/^(patent-attorney|ip)(-|$)/, '변리사'], [/^(lawyer|law|pro)(-|$)/, '변호사'], [/^judicial-scrivener(-|$)/, '법무사'],
    [/^(tax-accounting|tax|accountant|tax-accountant)(-|$)/, '세무·회계'], [/^appraiser(-|$)/, '감정평가사'],   // 회계사·세무사는 하나로 통합(2026-12-06)
    [/^(doctor|hospital|physician)(-|$)/, '의사'],
  ];
  var SP = { '변호사': 'SP_lawyer', '법무사': 'SP_judicial-scrivener', '세무·회계': 'SP_tax-accounting', '변리사': 'SP_patent-attorney', '감정평가사': 'SP_appraiser', '의사': 'SP_physician' };
  /** 서류 pid → { name, sp, label } 또는 null(전문가 페르소나가 없는 서류 — 서류 도우미 그대로). */
  function expertFor(pid) {
    var p = String(pid || '').toLowerCase().slice(0, 60);
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(p)) { var n = RULES[i][1]; return { name: n, sp: SP[n], label: n + ' 보조 AI' }; }
    return null;
  }
  /** 전문가 pid → 서류 사이트 id(양식함의 분야). 모르면 ''. */
  var SITE = [[/^(patent-attorney|ip)(-|$)/, 'ip'], [/^(lawyer|law|judicial-scrivener)(-|$)/, 'law'], [/^(tax-accounting|tax|accountant|tax-accountant)(-|$)/, 'tax'], [/^appraiser(-|$)/, 'appraiser'], [/^(doctor|hospital|physician)(-|$)/, 'doctor'], [/^school(-|$)/, 'school'], [/^kgov(-|$)/, 'c:행정'], [/^jeju(-|$)/, 'jeju']];   // 관공서 민원은 '행정' 분류(제주 한정이 아니다)
  function siteFor(pid) { var p = String(pid || '').toLowerCase().slice(0, 60); for (var i = 0; i < SITE.length; i++) if (SITE[i][0].test(p)) return SITE[i][1]; return ''; }
  /** 양식함 분야(서류 사이트 id) → 전문가 pid. 모르면 ''. */
  var PID = { ip: 'patent-attorney', law: 'lawyer', tax: 'tax-accounting', doctor: 'hospital', appraiser: 'appraiser', school: 'school-docs', jeju: 'jeju' };
  function pidForSite(site) { var k = String(site || ''); return k === 'c:행정' ? 'kgov' : (PID[k] || ''); }
  /** 서류 도우미 SP 앞에 붙이는 전문가 페르소나 머리말. */
  function personaPreface(ex, title) {
    if (!ex) return '';
    return '[전문가 페르소나] 너는 ' + ex.name + ' 분야의 전문가 페르소나(' + ex.sp + ')로 이 서류 작성을 돕는다' + (title ? ' — 서류: 「' + String(title).slice(0, 80) + '」' : '') + '. ' +
      ex.name + '의 관행·법령·서식 기준으로 항목을 짚고 검토한다. 예시·샘플·가상의 인물·금액·날짜는 만들어 넣지 않는다. 사용자가 시킨 내용만 서류에 쓰고, 이름·주소·전화번호·이메일은 나만의 AI 비서가 PDV 에서 직접 기입하므로 묻지 않는다. 주민등록번호는 묻지도 쓰지도 않는다.\n';
  }
  /** PDV 에서 읽은 값 중 허용 키만, 길이·형식을 걸러 돌려준다(주민등록번호·카드번호처럼 보이는 값은 버린다). */
  function pdvValues(raw) {
    var out = {}; raw = raw || {};
    PDV_KEYS.forEach(function (k) {
      var v = String(raw[k] == null ? '' : raw[k]).replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!v || /\d{6}-?[1-4]\d{6}/.test(v) || /\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/.test(v)) return;
      out[k] = v;
    });
    return out;
  }
  function pdvDoneText(labels) {
    var l = (Array.isArray(labels) ? labels : []).map(function (x) { return String(x).slice(0, 30); }).filter(Boolean).slice(0, 8);
    return l.length ? '나만의 AI 비서가 내 데이터 금고(PDV)에서 ' + l.join('·') + ' 칸을 서류에 기입했습니다. 맞는지 확인해 주세요.' : '';
  }
  var API = { pidForSite: pidForSite, siteFor: siteFor, expertFor: expertFor, personaPreface: personaPreface, pdvValues: pdvValues, pdvDoneText: pdvDoneText, PDV_KEYS: PDV_KEYS, LABEL: LABEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.DocPersonal = API;
})(typeof window !== 'undefined' ? window : globalThis);
