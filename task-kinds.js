/* ═════════════════════════════════════════════════
   task-kinds.js — 과제 종류와 종류별 하위 메뉴 내용(2026-12-02)
   - 과제 상세의 탭(할 일·Event·메일·서류·식별 카드·계획·결과)은 모든 과제가 같지만, 탭 안의 내용은 과제의 종류에 맞아야 한다.
     예: 특허 출원에는 "사건번호"가 아니라 "출원번호"를, 소송에는 그 반대를 보인다. 종류별 내용은 여기서 미리 정해 둔다.
   - 종류 이름은 task-card.js 의 TYPES 와 같다(카드에 저장되는 값). 종류를 고르지 않은 과제(일반)는 제목·종류·목적의 낱말로 추정한다.
     추정은 보이는 내용만 바꾸며 어떤 기록도 만들지 않는다. 사용자가 식별 카드 탭에서 직접 고르면 그것이 우선한다.
   - 항목: ids(식별 카드: [값 종류, 이름, 입력 예]) · todos(추천 할 일) · events(Event 로 적을 말) · docs(흔히 쓰는 서류) ·
     who(소통 기록의 "누구와" 예) · stages(진행 단계) · results(끝났을 때의 결과)
   - added = 그 종류를 목록에 넣은 일시. 목록에 없는 새 종류의 과제가 처음 나오면 위 항목을 모두 작성해 여기에 더한다(작성 전에는 '일반').
   - 과제 상세 머리 오른쪽 위의 "과제 종류" 단추가 이 목록을 오른쪽에서 밀려 나오는 패널로 보여 주고, /task-kinds.html 이 같은 목록 전체를 보여 준다.
   - 이 값은 안내용 추천이다. 사용자의 기록으로 저장되지 않으며 법적 판단·절차를 보장하지 않는다.
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var ALL_IDS = [['appno', '출원번호', '예: 10-2026-0012345'], ['caseno', '사건번호', '예: 2026가단12345'], ['rcptno', '접수번호', '접수증에 적힌 번호'], ['party', '기관·상대 이름', '예: ○○시청, ○○ 주식회사'], ['addr', '확인한 메일 주소', '예: name@example.go.kr']];
  var ADDED = '2026-12-02 13:20';   // 처음 이 목록에 넣은 일시(한국 시각). 새 종류를 더할 때는 그 일시를 적는다.
  var PROFILES = {
    '일반': { added: ADDED, ids: ALL_IDS, todos: ['자료 정리', '관계자에게 연락', '결과 확인'], events: ['담당자와 통화함', '서류를 제출함', '결과를 통지받음'], docs: [], who: '누구와', stages: [], results: ['완료', '취하'] },
    '특허·상표': {
      added: ADDED,
      match: /특허|상표|실용신안|디자인\s*등록|출원|발명|지식재산/,
      ids: [['appno', '출원번호', '예: 10-2026-0012345'], ['rcptno', '출원 접수번호', '접수증에 적힌 번호'], ['party', '특허청·대리인(변리사) 이름', '예: 특허청, ○○ 특허법인'], ['addr', '확인한 메일 주소', '예: name@example.go.kr']],
      todos: ['선행기술 조사', '명세서·청구범위 초안 작성', '도면 작성', '출원서 제출', '출원료 납부', '심사청구', '의견제출통지서 대응', '보정서 제출', '등록료 납부'],
      events: ['출원서를 제출함', '출원료를 납부함', '심사청구를 함', '의견제출통지서를 받음', '보정서를 제출함', '등록결정을 받음'],
      docs: ['특허출원서', '명세서', '청구범위', '요약서', '도면', '의견서', '보정서'],
      who: '예: 변리사, 특허청 심사관',
      stages: ['준비', '출원', '심사청구', '심사', '등록 또는 거절', '등록 후 유지(연차료)'],
      results: ['등록', '거절', '취하', '포기']
    },
    '소송': {
      added: ADDED,
      match: /소송|소장|재판|항소|상고|민사|형사|고소|고발|가압류|가처분|지급명령|조정/,
      ids: [['caseno', '사건번호', '예: 2026가단12345'], ['rcptno', '전자소송 접수번호', '접수증에 적힌 번호'], ['party', '법원·상대방 이름', '예: ○○지방법원, 상대방 ○○○'], ['addr', '확인한 메일 주소', '예: name@example.go.kr']],
      todos: ['소장·답변서 작성', '증거 정리', '변론기일 확인', '준비서면 제출', '증인 신청', '판결 확인', '항소 여부 결정'],
      events: ['소장을 접수함', '답변서를 받음', '변론기일에 출석함', '준비서면을 제출함', '판결을 선고받음', '항소장을 제출함'],
      docs: ['소장', '답변서', '준비서면', '증거설명서', '항소장'],
      who: '예: 담당 변호사, 법원 사무관',
      stages: ['소 제기', '답변·준비절차', '변론', '판결', '항소·상고', '집행'],
      results: ['승소', '일부 승소', '패소', '화해·조정', '취하']
    },
    '행정·민원': {
      added: ADDED,
      match: /민원|행정|인허가|허가|신고|정보공개|행정심판|국민신문고|신청/,
      ids: [['rcptno', '민원 접수번호', '접수증에 적힌 번호'], ['party', '담당 기관·부서 이름', '예: ○○시청 ○○과'], ['addr', '확인한 메일 주소', '예: name@example.go.kr']],
      todos: ['신청서 작성', '구비서류 준비', '접수', '보완 요구 확인', '처분 결과 확인', '이의신청 여부 결정'],
      events: ['민원을 접수함', '보완 요구를 받음', '보완서류를 제출함', '처리 결과를 통지받음'],
      docs: ['민원 신청서', '정보공개 청구서', '이의신청서', '행정심판 청구서'],
      who: '예: ○○시청 담당자',
      stages: ['신청 준비', '접수', '보완', '처리', '결과 통지', '불복(이의·심판)'],
      results: ['인용·허가', '일부 인용', '기각·불허', '취하']
    },
    '거래·계약': {
      added: ADDED,
      match: /계약|거래|임대|매매|구매|납품|용역|견적/,
      ids: [['party', '거래 상대 이름', '예: ○○ 주식회사'], ['rcptno', '계약·주문 번호', '계약서나 주문서의 번호'], ['addr', '확인한 메일 주소', '예: name@example.com']],
      todos: ['조건 협의', '계약서 검토', '계약 체결', '대금 지급·수령', '이행 확인', '정산', '계약 종료·갱신'],
      events: ['조건을 협의함', '계약을 체결함', '대금을 지급함', '납품·이행을 확인함', '계약을 종료함'],
      docs: ['계약서', '내용증명', '해지 통보서', '합의서', '견적 요청서'],
      who: '예: 거래 상대 담당자',
      stages: ['협의', '체결', '이행', '정산', '종료·갱신'],
      results: ['정상 종료', '합의 해지', '분쟁 전환', '갱신']
    },
    '세무·회계': {
      added: ADDED,
      match: /세무|세금|부가세|부가가치세|소득세|법인세|종합소득|국세|지방세|회계|결산|경정/,
      ids: [['rcptno', '신고 접수번호', '접수증에 적힌 번호'], ['party', '세무서·세무대리인 이름', '예: ○○세무서, ○○ 세무회계'], ['addr', '확인한 메일 주소', '예: name@example.go.kr']],
      todos: ['자료 수집', '장부 정리', '신고서 작성', '신고·납부', '증빙 보관', '결정통지 확인', '이의신청 여부 결정'],
      events: ['신고서를 제출함', '세금을 납부함', '결정통지를 받음', '소명자료를 제출함'],
      docs: ['신고서', '소명자료 제출서', '이의신청서', '경정청구서'],
      who: '예: 세무사, 세무서 담당자',
      stages: ['자료 준비', '신고', '납부', '결정통지', '불복'],
      results: ['신고 완료', '경정', '환급', '과세 처분 확정']
    }
  };
  var TYPES = Object.keys(PROFILES);   // 일반이 맨 앞
  /** 추정할 때 먼저 보는 순서 — 겹치는 낱말이 있어도 더 구체적인 종류가 먼저다(특허 소송 → 특허·상표, 부가세 신고 → 세무·회계) */
  var ORDER = ['특허·상표', '세무·회계', '소송', '거래·계약', '행정·민원'];
  /** 글(제목·종류·목적)에서 종류를 추정한다. 맞는 것이 없으면 '일반'. */
  function infer(text) {
    var t = String(text || '');
    for (var i = 0; i < ORDER.length; i++) if (PROFILES[ORDER[i]].match.test(t)) return ORDER[i];
    return TYPES[0];
  }
  /** type = 카드에 저장된 종류(없거나 '일반'이면 추정), text = 제목 등. → { label, auto, profile } */
  function resolve(type, text) {
    if (type && type !== TYPES[0] && PROFILES[type]) return { label: type, auto: false, profile: PROFILES[type] };
    var g = infer(text);
    return { label: g, auto: g !== TYPES[0], profile: PROFILES[g] };
  }

  // ── 목록 화면(오른쪽에서 밀려 나오는 패널, 전체 목록 페이지) ─────────────
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function row(title, items) { return items && items.length ? '<dt>' + esc(title) + '</dt><dd>' + items.map(esc).join(' · ') + '</dd>' : ''; }
  /** 종류 하나: 이름·추가 일시와, 하위 메뉴마다 들어가는 내용 */
  function kindHtml(label, open) {
    var P = PROFILES[label], who = P.who && P.who !== '누구와' ? [P.who.replace(/^예:\s*/, '')] : [];
    return '<details class="tkk-item"' + (open ? ' open' : '') + '><summary><b>' + esc(label) + '</b>' + (open ? '<span class="tkk-cur">이 과제</span>' : '') + '<small>추가 ' + esc(P.added || '') + '</small></summary><dl>' +
      row('할 일 · 추천', P.todos) + row('Event · 흔한 기록', P.events) + row('메일·서류 · 흔히 쓰는 서류', P.docs) + row('식별 카드 · 항목', P.ids.map(function (x) { return x[1]; })) + row('소통 기록 · 상대 예', who) + row('계획·결과 · 진행 단계', P.stages) + row('계획·결과 · 결과', P.results) + '</dl></details>';
  }
  /** 전체 목록. cur = 지금 보는 과제의 종류(펼쳐 둔다), allOpen = 모두 펼침 */
  function listHtml(cur, allOpen) { return TYPES.map(function (t) { return kindHtml(t, allOpen || t === cur); }).join(''); }
  var CSS = '#tkk-panel{position:fixed;top:0;right:0;bottom:0;width:min(440px,92vw);z-index:1001;background:var(--sur,#fff);border-left:1px solid var(--bdr,#dde2ea);box-shadow:-8px 0 28px rgba(20,30,50,.18);display:flex;flex-direction:column;transform:translateX(100%);visibility:hidden;transition:transform .22s ease,visibility 0s linear .22s}' +
    '#tkk-panel.on{transform:none;visibility:visible;transition:transform .22s ease}#tkk-scrim{position:fixed;inset:0;z-index:1000;background:rgba(20,30,50,.28);opacity:0;visibility:hidden;transition:opacity .22s}#tkk-scrim.on{opacity:1;visibility:visible}' +
    '.tkk-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--bdr,#dde2ea)}.tkk-head b{font-size:16px}.tkk-x{background:none;border:0;font-size:18px;cursor:pointer;color:inherit;padding:4px 8px}' +
    '.tkk-note{padding:10px 16px 0;font-size:13px;line-height:1.6;color:var(--sub,#5a6577)}.tkk-body{flex:1;overflow:auto;padding:10px 16px}.tkk-foot{padding:12px 16px;border-top:1px solid var(--bdr,#dde2ea);font-size:13.5px}.tkk-foot a{color:var(--pri,#0b57d0);font-weight:700}' +
    '.tkk-item{border:1px solid var(--bdr,#dde2ea);border-radius:10px;margin:0 0 8px;background:var(--sur,#fff)}.tkk-item>summary{display:flex;align-items:baseline;gap:8px;padding:10px 12px;cursor:pointer;list-style:none}.tkk-item>summary::-webkit-details-marker{display:none}' +
    '.tkk-item>summary small{margin-left:auto;font-size:12px;color:var(--hint,#7a8496)}.tkk-cur{font-size:11.5px;font-weight:700;color:var(--pri,#0b57d0);background:#E8F0FE;border-radius:999px;padding:1px 8px}' +
    '.tkk-item dl{margin:0;padding:0 12px 10px;font-size:13.5px;line-height:1.65}.tkk-item dt{margin-top:8px;font-size:12px;font-weight:700;color:var(--hint,#7a8496)}.tkk-item dd{margin:2px 0 0;overflow-wrap:anywhere}';
  function style() { var d = root.document; if (!d || d.getElementById('tkk-style')) return; var st = d.createElement('style'); st.id = 'tkk-style'; st.textContent = CSS; d.head.appendChild(st); }
  function panel() {
    var d = root.document; if (!d || !d.body) return null;
    var p = d.getElementById('tkk-panel'); if (p) return p;
    style();
    var sc = d.createElement('div'); sc.id = 'tkk-scrim'; sc.setAttribute('data-tkk', 'close'); d.body.appendChild(sc);
    p = d.createElement('aside'); p.id = 'tkk-panel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', '과제 종류 목록'); p.setAttribute('aria-hidden', 'true');
    p.innerHTML = '<div class="tkk-head"><b>과제 종류 목록</b><button type="button" class="tkk-x" data-tkk="close" aria-label="닫기">✕</button></div>' +
      '<div class="tkk-note">종류마다 하위 메뉴(할 일·Event·메일·서류·식별 카드·계획·결과)에 보이는 내용이 미리 정해져 있습니다. 목록에 없는 새 종류의 과제가 처음 나오면 그 내용을 작성해 이 목록에 더합니다.</div>' +
      '<div class="tkk-body"></div><div class="tkk-foot"><a href="/task-kinds.html" target="_blank" rel="noopener">정리된 목록 전체 보기 ↗</a></div>';
    d.body.appendChild(p);
    return p;
  }
  function openPanel(cur) {
    var p = panel(); if (!p) return;
    p.querySelector('.tkk-body').innerHTML = listHtml(cur, false);
    p.classList.add('on'); p.setAttribute('aria-hidden', 'false'); root.document.getElementById('tkk-scrim').classList.add('on');
    var x = p.querySelector('.tkk-x'); if (x) x.focus();
  }
  function closePanel() {
    var d = root.document, p = d && d.getElementById('tkk-panel'); if (!p) return;
    p.classList.remove('on'); p.setAttribute('aria-hidden', 'true'); var sc = d.getElementById('tkk-scrim'); if (sc) sc.classList.remove('on');
  }
  if (root.document) {
    root.document.addEventListener('click', function (ev) {
      var t = ev.target; if (!t || !t.closest) return;
      var o = t.closest('[data-act="kinds-open"]');
      if (o) openPanel(o.getAttribute('data-cur') || ''); else if (t.closest('[data-tkk="close"]')) closePanel();
    });
    root.document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closePanel(); });
    // 전체 목록 페이지(task-kinds.html): #tk-kinds-list 가 있으면 모두 펼쳐 그린다.
    var fill = function () { var el = root.document.getElementById('tk-kinds-list'); if (el) { style(); el.innerHTML = listHtml('', true); } };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', fill); else fill();
  }
  var api = { TYPES: TYPES, PROFILES: PROFILES, infer: infer, resolve: resolve, listHtml: listHtml, kindHtml: kindHtml, openPanel: openPanel, closePanel: closePanel };
  root.TaskKinds = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
