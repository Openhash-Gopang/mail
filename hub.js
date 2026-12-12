/* ═════════════════════════════════════════════════
   hub.js — 일머리 화면의 공통 틀(2026-11-28)
   - 대상은 탭 셋(과제·메일·서류), 만드는 동작은 "＋ 새로 만들기" 하나, 상태·역할·유형은 거르기, 주소록은 메일 화면·양식함은 서류 화면의 머리글 단추, 설정은 ⋮.
   - 여기서 그리는 것: 머리글과 탭, "← 일머리" 줄, 새 과제 대화창, 과제 지정 대화창, 서류 탭 목록.
   - 의존(desktop.html 의 HubHost 로 주입). 과제 목록은 task-home.js, 소속 기록은 task-links.js.
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var TABS = [['tasks', '과제'], ['mail', '메일'], ['docs', '서류']];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function host() { return root.HubHost; }
  function T(s) { var H = host(); return H && H.t ? H.t(s) : s; }
  function doc() { return root.document; }
  function $(id) { return doc().getElementById(id); }

  // ── 검색: 탭마다 하나. 항목을 고르고 기간을 정할 수 있다 ──
  var FIELDS = {
    tasks: [['all', '전체 항목'], ['title', '과제 이름'], ['no', '식별 코드(색인)'], ['next', '다음 할 일'], ['event', 'Event 내용']],
    mail: [['all', '전체 항목'], ['subject', '제목'], ['from', '보낸 사람'], ['to', '받는 사람'], ['body', '내용'], ['label', '태그(라벨)'], ['task', '과제 이름·식별 코드']],
    docs: [['all', '전체 항목'], ['title', '서류 이름'], ['agency', '기관'], ['state', '상태'], ['task', '과제 이름·식별 코드']]
  };
  var DATE_LABEL = { tasks: null, mail: '받은·보낸 날짜', docs: '갱신 날짜' };
  var HINT = { mail: '받은·보낸 메일은 최근 200통 안에서 찾습니다. 캠페인은 제목과 날짜로 찾습니다.' };
  function freshQuery() { return { text: '', field: 'all', from: '', to: '', basis: 'due' }; }
  var query = { tasks: freshQuery(), mail: freshQuery(), docs: freshQuery() };
  function active(q) { return !!(q && (String(q.text || '').trim() || q.from || q.to)); }
  /** 메일 주소는 서버가 기호를 빼고 돌려주는 경우가 있어, 보낸 사람·받는 사람은 글자와 숫자만 맞춰 본다. */
  function loose(s) { return String(s || '').toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎ]/g, ''); }
  /** 순수 함수 — rec = { fields: {항목: 글}, date: 'YYYY-MM-DD' 또는 dates: {기준: [날짜]} } 가 검색 조건에 맞는가 */
  function match(q, rec) {
    if (!active(q)) return true;
    var f = (rec && rec.fields) || {}, needle = String(q.text || '').trim().toLowerCase();
    if (needle) {
      var keys = q.field && q.field !== 'all' ? [q.field] : Object.keys(f);
      var hit = keys.some(function (k) {
        var v = String(f[k] || '').toLowerCase();
        if (v.indexOf(needle) >= 0) return true;
        return (k === 'from' || k === 'to') && !!loose(needle) && loose(v).indexOf(loose(needle)) >= 0;
      });
      if (!hit) return false;
    }
    if (q.from || q.to) {
      var list = rec.dates ? rec.dates[q.basis] || [] : [rec.date];
      return list.some(function (d) { return !!d && (!q.from || d >= q.from) && (!q.to || d <= q.to); });
    }
    return true;
  }
  function searchHtml(tab) {
    var q = query[tab], name = { tasks: '과제', mail: '메일', docs: '서류' }[tab];
    var attr = function (k) { return ' data-hubq="' + tab + '" data-k="' + k + '"'; };
    var options = function (list, cur) { return list.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === cur ? ' selected' : '') + '>' + esc(T(x[1])) + '</option>'; }).join(''); };
    var date = function (k, label) { return '<input type="date"' + attr(k) + ' value="' + esc(q[k]) + '" aria-label="' + esc(T(label)) + '">'; };
    return '<div class="hub-search" role="search" aria-label="' + esc(T(name + ' 검색')) + '">' +
      '<select' + attr('field') + ' aria-label="' + esc(T('검색 항목')) + '">' + options(FIELDS[tab], q.field) + '</select>' +
      '<input type="search" class="hub-q"' + attr('text') + ' placeholder="' + esc(T(name + ' 검색')) + '" aria-label="' + esc(T(name + ' 검색어')) + '" value="' + esc(q.text) + '">' +
      '<span class="hub-range">' + (DATE_LABEL[tab] ? '<span>' + esc(T(DATE_LABEL[tab])) + '</span>' : '<select' + attr('basis') + ' aria-label="' + esc(T('날짜 기준')) + '">' + options([['due', '기한'], ['event', 'Event 날짜']], q.basis) + '</select>') +
      date('from', '시작 날짜') + '<span aria-hidden="true">~</span>' + date('to', '끝 날짜') + '</span>' +
      '<button type="button" class="tk-link" data-hubclear="' + tab + '">' + esc(T('지우기')) + '</button>' +
      (HINT[tab] ? '<small class="hub-search-hint">' + esc(T(HINT[tab])) + '</small>' : '') + '</div>';
  }

  // ── 머리글과 탭 ───────────────────────────────
  /** 만들기 단추: 과제 화면은 새 과제 하나, 메일·서류는 그 화면의 것만 */
  var NEW = { mail: [['new-mail', '메일 쓰기'], ['new-campaign', '메일 캠페인']], docs: [['new-doc', '서류 작성'], ['othersite', '다른 사이트에 입력']] };
  function newHtml(active) {
    if (!NEW[active]) return '<span class="hub-new"><button type="button" class="btn btn-sm btn-outline" data-hub-act="plan-db" title="' + esc(T('같은 일을 해 본 계획서를 찾아 봅니다')) + '">' + esc(T('계획서 DB')) + '</button> <button type="button" class="btn btn-sm btn-primary" data-hub-act="new-task">＋ ' + esc(T('새 과제')) + '</button></span>';
    return '<details class="tk-more hub-new"><summary class="btn btn-sm btn-primary">＋ ' + esc(T('새로 만들기')) + '</summary><div>' + NEW[active].map(function (x) { return '<button type="button" data-hub-act="' + x[0] + '">' + esc(T(x[1])) + '</button>'; }).join('') + '</div></details>';
  }
  function headerHtml(tab) {
    return '<div class="hub-head"><div class="cs-modes hub-tabs" role="tablist" aria-label="' + esc(T('일머리')) + '">' + TABS.map(function (x) {
        return '<button type="button" role="tab" class="cs-mode' + (x[0] === tab ? ' on' : '') + '" aria-selected="' + (x[0] === tab) + '" data-hub-act="tab-' + x[0] + '">' + esc(T(x[1])) +
          (x[0] === 'mail' ? '<span class="unread-badge" data-for="inbox" hidden></span>' : '') + '</button>';
      }).join('') + '</div><span class="hub-sp"></span>' + (tab === 'mail' ? '<button type="button" class="btn btn-sm btn-outline" data-hub-act="contacts">' + esc(T('주소록')) + '</button>' : '') +
      (tab === 'docs' ? '<button type="button" class="btn btn-sm btn-outline" data-hub-act="forms">' + esc(T('양식함')) + '</button>' : '') +
      '<details class="tk-more"><summary aria-label="' + esc(T('설정')) + '">⋮</summary><div>' + (tab === 'tasks' ? '<button type="button" data-hub-act="notif">' + esc(T('알림 설정')) + '</button>' : '') + '<button type="button" data-hub-act="sim">' + esc(T('시뮬레이션')) + '</button></div></details>' +
      newHtml(tab) + '</div>' + searchHtml(tab);
  }
  function fillHeaders() {
    var list = doc().querySelectorAll('[data-hub]');
    Array.prototype.forEach.call(list, function (el) { el.innerHTML = headerHtml(el.getAttribute('data-hub')); });
    var H = host(); if (H && H.unreadBadge) H.unreadBadge();
  }
  /** 돌아갈 곳 — 주소록은 메일, 양식함은 서류에 속한다 */
  var BACK = { contacts: ['tab-mail', '메일'], mail: ['tab-mail', '메일'], myforms: ['tab-docs', '서류'], othersite: ['tab-docs', '서류'] };
  var BACK_TO = { tasks: ['tab-tasks', '과제'], mail: ['tab-mail', '메일'], docs: ['tab-docs', '서류'] };
  /** 돌아가는 줄: [data-back] 안을 채운다. note 가 있으면 소속 과제를 알리고 바꿀 수 있게 한다. */
  function fillBack(el, title, note, parent, fromTask) {
    var to = fromTask ? ['home', '과제'] : BACK_TO[parent] || BACK[el.getAttribute && el.getAttribute('data-back')] || ['home', '일머리'];
    el.innerHTML = '<button type="button" class="tk-link" data-hub-act="' + to[0] + '">← ' + esc(T(to[1])) + '</button>' + (title ? '<b>' + esc(T(title)) + '</b>' : '') +
      (note ? '<span class="hub-ctx">' + esc(note) + ' <button type="button" class="tk-link" data-hub-act="ctx-pick">' + esc(T('바꾸기')) + '</button></span>' : '');
  }

  // ── 대화창 ───────────────────────────────────
  var modalEl = null, lastFocus = null;
  function closeModal() {
    if (!modalEl) return;
    try { modalEl.dispatchEvent(new root.Event('hub-closed')); } catch (e) {}
    modalEl.remove(); modalEl = null;
    try { if (lastFocus) lastFocus.focus(); } catch (e) {}
  }
  function modal(label, html) {
    closeModal();
    lastFocus = doc().activeElement;
    var ov = doc().createElement('div'); ov.className = 'hub-ov';
    ov.innerHTML = '<div class="hub-dlg" role="dialog" aria-modal="true" aria-label="' + esc(label) + '"><div class="hub-dlg-h"><h3>' + esc(label) + '</h3><button type="button" class="hub-x" aria-label="닫기">×</button></div>' + html + '</div>';
    ov.addEventListener('click', function (ev) { if (ev.target === ov || (ev.target.closest && ev.target.closest('.hub-x'))) closeModal(); });
    ov.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); closeModal(); } });
    doc().body.appendChild(ov); modalEl = ov;
    return ov;
  }

  // ── 새 과제 ───────────────────────────────────
  /** 고른 값에 따라 쓸 수 있는 단추: 상의 = 자체 진행, 바로 만들기 = 업무 기능이 켜진 경우 */
  function newTaskChoices(role, caseOn) {
    return { consult: role === 'solo', direct: !!caseOn, roles: caseOn ? ['solo', 'provider', 'consumer'] : ['solo'], email: role !== 'solo' };
  }
  function openNewTask() {
    var H = host(), caseOn = H.caseOn();
    var radio = function (name, v, label, on) { return '<label class="hub-radio"><input type="radio" name="' + name + '" value="' + v + '"' + (on ? ' checked' : '') + '> ' + label + '</label>'; };
    var ov = modal('새 과제',
      '<label class="hub-f">목표<textarea id="nt-goal" rows="2" maxlength="200" placeholder="예: 상표 출원, 대여금 청구 소송"></textarea></label>' +
      '<fieldset class="hub-f" id="nt-roles"><legend>역할</legend>' + radio('nt-role', 'solo', '자체 진행', true) + (caseOn ? radio('nt-role', 'provider', '맡은 일') + radio('nt-role', 'consumer', '맡긴 일') : '') + '</fieldset>' +
      '<div id="nt-peer" hidden><label class="hub-f">상대방 메일 주소 (초대권을 보낼 곳)<input id="nt-email" type="email" placeholder="client@example.com"></label><label class="hub-radio"><input type="checkbox" id="nt-send" checked> 만들면서 초대 메일을 바로 보내기 (내 K-Mail 주소로 발송, 사건 제목은 메일에 넣지 않음)</label></div>' +
      '<div class="hub-hint" id="nt-hint"></div><div class="hub-msg" id="nt-msg" role="alert"></div>' +
      '<div class="hub-dlg-f"><button type="button" class="btn btn-sm btn-outline" id="nt-consult">일머리 SP와 상의해 만들기</button><button type="button" class="btn btn-sm btn-primary" id="nt-direct">바로 만들기</button></div>');
    var val = function (n) { var e = ov.querySelector('input[name="' + n + '"]:checked'); return e ? e.value : ''; };
    function sync() {
      var c = newTaskChoices(val('nt-role'), caseOn);
      $('nt-peer').hidden = !c.email;
      $('nt-consult').disabled = !c.consult; $('nt-direct').disabled = !c.direct;
      $('nt-hint').textContent = c.consult ? '“일머리 SP와 상의해 만들기”는 계획서를, “바로 만들기”는 기록할 빈 과제를 만듭니다.' : '상대와 함께 하는 일은 “바로 만들기”로 만든 뒤 상대를 초대합니다.';
    }
    ov.addEventListener('change', sync); sync();
    $('nt-consult').addEventListener('click', function () {
      var goal = $('nt-goal').value.trim(); closeModal();
      H.startGuide(goal);
    });
    $('nt-direct').addEventListener('click', function () {
      var btn = this, role = val('nt-role'), name = role === 'provider' ? 'caseprov' : role === 'consumer' ? 'casecons' : 'casesolo';
      if (role === 'solo' && H.createPlanTask) {   // 자체 진행 = 계획 항목(과제). 업무로 만들지 않는다(2026-12-12)
        var pr = H.createPlanTask($('nt-goal').value); if (pr && pr.ok) { closeModal(); return; }
        if ($('nt-msg')) $('nt-msg').textContent = (pr && pr.error) || '만들지 못했습니다.'; return;
      }
      btn.disabled = true;
      Promise.resolve(H.createCase(name, { title: $('nt-goal').value, email: $('nt-email').value, sendMail: $('nt-send').checked })).then(function (r) {
        if (r && r.ok) { closeModal(); H.openCase(name, r.id); return; }
        btn.disabled = false; if ($('nt-msg')) $('nt-msg').textContent = (r && r.error) || '만들지 못했습니다.';
      }).catch(function (e) { btn.disabled = false; if ($('nt-msg')) $('nt-msg').textContent = (e && e.message) || '만들지 못했습니다.'; });
    });
    $('nt-goal').focus();
  }

  // ── 계획서 DB ─────────────────────────────────
  /** 승인된 공용 계획서(task_procedures)를 업무 이름으로 찾아 보고, 고른 계획서로 새 과제를 만든다(2026-12-05). 사용자의 목표 원문은 보내지 않고 검색어만 보낸다. */
  function planRowsHtml(p) {
    var steps = Array.isArray(p.steps) ? p.steps : [];
    var rows = steps.map(function (st, i) {
      var who = st.actor === 'user' ? '사람' : '나비 AI';
      return '<tr><td>' + (st.seq || i + 1) + '</td><td>' + esc(st.site || '') + '</td><td>' + esc(st.kind || '') + '</td><td>' + esc(st.action || '') + (st.after && st.after.length ? '<small> (선행 ' + esc(st.after.join(',')) + ')</small>' : '') + '</td><td>' + esc((st.docs_in || []).join(', ')) + '</td><td>' + esc((st.docs_out || []).join(', ')) + '</td><td>' + who + '</td></tr>';
    }).join('');
    return '<table class="pdb-t"><thead><tr><th>순번</th><th>사이트</th><th>행위</th><th>할 일</th><th>받는 서류</th><th>내는 서류</th><th>주체</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function planCardHtml(p, i) {
    return '<details class="pdb-card"' + (i === 0 ? ' open' : '') + '><summary><b>' + esc(p.title) + '</b> <small>' + esc(p.agency || '') + ' · 제' + esc(p.version) + '판 · 확인 ' + esc(p.verified_at || '미상') + '</small>' +
      (p.needs_recheck ? ' <span class="pdb-warn">공식 출처를 다시 확인한 뒤 쓰세요</span>' : '') + '</summary>' + planRowsHtml(p) +
      '<div class="hub-dlg-f"><button type="button" class="btn btn-sm btn-primary" data-pdb-use="' + i + '">이 계획서로 새 과제 만들기</button></div></details>';
  }
  /** 예시(2026-12-09): 일을 예로, 계획서를 작성하고 하나씩 처리하는 모습의 애니메이션. "예시" 단추는 페이지 제목 "일머리" 오른쪽에 있다(naviweb-pagetitle.js).
   *  종류는 대화창 위의 목록에서 고른다. manual/ilmeori-example.html?s=<id> 가 manual/ilmeori-sc-<id>.js 의 시나리오를 읽어 보여 준다.
   *  시나리오는 가상 데이터만 쓰고 아무것도 저장·전송하지 않는다. 이전 5탭 애니메이션(560px)보다 세로를 길게(740px) 둔다.
   *  say = 사용자가 처음에 이렇게 말해 볼 수 있는 예(2026-12-09). */
  var EXAMPLE_SRC = 'manual/ilmeori-example.html?v=20261209f';
  var EXAMPLES = [
    { id: 'restaurant', name: '식당 창업', say: ['식당을 열고 싶어요', '노형동에 국수집을 내려고 해요'] },
    { id: 'civil', name: '민사 압류 소송', say: ['빌려준 돈을 못 받고 있어요', '대여금 소송을 하고 상대 은행 계좌를 압류하고 싶어요', '법원에서 보정명령이 왔어요'] },
    { id: 'treatment', name: '진료 및 치료', say: ['무릎이 아파서 병원에 가려고 해요', '진료 예약부터 보험 청구까지 챙겨 주세요'] },
    { id: 'taxclient', name: '세무 고객', say: ['세금 신고를 세무사에게 맡기고 싶어요', '카페 장부와 부가세 신고를 맡길 곳을 찾아 주세요'] },
    { id: 'patent', name: '특허 출원', say: ['이 아이디어를 특허로 내고 싶어요', '특허를 낼 만한지 먼저 알아봐 주세요'] },
    { id: 'redevelop', name: '도시 재개발', say: ['우리 동네가 재개발된대요, 어떻게 해야 해요?', '조합원 동의서를 받았는데 서명해도 되는지 모르겠어요'] },
    { id: 'wedding', name: '결혼 준비', say: ['내년 봄에 결혼해요', '예식장 계약서부터 혼인신고까지 챙겨 주세요'] },
    { id: 'housing', name: '주택 구매와 이사', say: ['내 집을 사서 이사하고 싶어요', '4억 이하 아파트를 사려는데 순서를 알려 주세요'] },
    { id: 'birthday', name: '생일 장보기', say: ['토요일 가족 생일상 장을 보려고요', '여섯 명 생일 저녁 메뉴와 장보기 목록을 만들어 주세요'] },
    { id: 'major', name: '고교 1년생 전공·입시', say: ['무슨 전공을 가야 할지 모르겠어요', '고1인데 대학 입시를 어떻게 준비해야 해요?'] },
    { id: 'math', name: '고교 2년생 수학 성적 향상', say: ['수학 성적을 올리고 싶어요', '기말고사까지 6주 남았는데 수학 계획을 짜 주세요'] },
    { id: 'abroad', name: '영어 어학연수', say: ['어학연수를 가고 싶은데 어느 나라가 좋을까요?', '12주 영어 연수를 예산 1,800만 원으로 알아봐 주세요'] }
  ];
  function exampleOf(id) { for (var i = 0; i < EXAMPLES.length; i++) if (EXAMPLES[i].id === id) return EXAMPLES[i]; return EXAMPLES[0]; }
  function exampleSrc(id) { return EXAMPLE_SRC + '&s=' + encodeURIComponent(id); }
  function exampleSayHtml(ex) { return esc(T('이렇게 말해 보세요')) + ' — ' + ex.say.map(function (x) { return '“' + esc(T(x)) + '”'; }).join(' · '); }
  function openExample(id) {
    var ex = exampleOf(id);
    var opts = EXAMPLES.map(function (x) { return '<option value="' + x.id + '"' + (x.id === ex.id ? ' selected' : '') + '>' + esc(T(x.name)) + '</option>'; }).join('');
    var ov = modal('예시: ' + ex.name,
      '<div class="hub-ex-pick" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 8px"><label for="hub-ex-sel" style="font-size:13.5px;color:var(--sub)">' + esc(T('예시 종류')) + '</label>' +
      '<select id="hub-ex-sel" style="border:1px solid var(--bdr);border-radius:8px;padding:7px 8px;font:inherit;font-size:14px;background:var(--sur);color:var(--txt);max-width:100%">' + opts + '</select>' +
      '<span id="hub-ex-say" style="font-size:13px;color:var(--sub)">' + exampleSayHtml(ex) + '</span></div>' +
      '<iframe id="hub-ex-frame" src="' + exampleSrc(ex.id) + '" title="' + esc(T('사용자의 계획서를 작성하고 하나씩 처리하는 모습 애니메이션')) + '" style="display:block;width:100%;height:760px;max-height:calc(100vh - 170px);border:0;background:transparent"></iframe>');
    var dlg = ov.querySelector('.hub-dlg'); if (dlg) { dlg.style.maxWidth = '1040px'; dlg.style.padding = '12px 14px'; }
    var fr = ov.querySelector('#hub-ex-frame'), sel = ov.querySelector('#hub-ex-sel'), on = function (e) {
      if (!fr || !e.data || typeof e.data.naviAnimH !== 'number' || e.source !== fr.contentWindow) return;
      fr.style.height = Math.max(560, e.data.naviAnimH) + 'px';
    };
    sel.addEventListener('change', function () {
      var x = exampleOf(sel.value);
      fr.src = exampleSrc(x.id);
      var h = ov.querySelector('.hub-dlg-h h3'); if (h) h.textContent = '예시: ' + x.name;
      var say = ov.querySelector('#hub-ex-say'); if (say) say.innerHTML = exampleSayHtml(x);
      var d = ov.querySelector('.hub-dlg'); if (d) d.setAttribute('aria-label', '예시: ' + x.name);
    });
    root.addEventListener('message', on);
    ov.addEventListener('hub-closed', function () { root.removeEventListener('message', on); });
  }
  function openPlanDb() {
    var H = host(); if (!H || !H.searchPlans) return;
    var found = [];
    var ov = modal('계획서 DB',
      '<div class="hub-hint">같은 일을 이미 해 본 계획서를 찾습니다. 승인된 계획서만 나옵니다. 예: 민사 소송, 위치기반서비스 신고, 개인사업자 등록</div>' +
      '<div class="hub-f" style="display:flex;gap:6px"><input type="search" class="hub-q" id="pdb-q" maxlength="100" placeholder="업무 이름" aria-label="업무 이름" style="flex:1"><button type="button" class="btn btn-sm btn-primary" id="pdb-go">검색</button></div>' +
      '<div id="pdb-out" class="hub-picklist" aria-live="polite"></div><div class="hub-msg" id="pdb-msg" role="alert"></div>');
    function search() {
      var q = $('pdb-q').value.trim(); if (q.length < 2) { $('pdb-msg').textContent = '업무 이름을 두 글자 이상 입력해 주세요.'; return; }
      $('pdb-msg').textContent = ''; $('pdb-out').textContent = '찾는 중…';
      Promise.resolve(H.searchPlans(q)).then(function (r) {
        if (modalEl !== ov) return;
        found = (r && r.procedures) || [];
        $('pdb-out').innerHTML = found.length ? found.map(planCardHtml).join('') : '<div class="hub-hint">승인된 계획서가 아직 없습니다. “새 과제”에서 일머리 SP와 상의해 만들면, 그 과정이 다음 사용자의 계획서가 됩니다.</div>';
      }).catch(function () { if (modalEl === ov) { $('pdb-out').textContent = ''; $('pdb-msg').textContent = '계획서 DB를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'; } });
    }
    $('pdb-go').addEventListener('click', search);
    $('pdb-q').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); search(); } });
    ov.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-pdb-use]'); if (!b) return;
      var p = found[parseInt(b.getAttribute('data-pdb-use'), 10)]; if (!p) return;
      closeModal(); H.startFromPlan(p);
    });
    $('pdb-q').focus();
  }

  // ── 소속 과제 ─────────────────────────────────
  function titleFor(task, link) {
    if (task === 'etc') return T('기타');
    var H = root.TaskHome; return (H && H.titleOf(task)) || (link && link.task === task && link.taskTitle) || '이름을 확인하지 못한 과제';
  }
  /** 메일·서류 한 건의 "과제" 칸: 언제나 과제 하나(정하지 않았으면 기타)를 보여 주고, 누르면 옮긴다. */
  function linkButton(item, kind, label, box) {
    var L = root.TaskLinks; if (!L) return '';
    var task = L.taskOf(item);
    return '<button type="button" class="hub-link' + (task !== 'etc' ? ' on' : '') + '" title="' + esc(T('소속 과제 바꾸기')) + '" data-linkitem="' + esc(item) + '" data-kind="' + esc(kind) + '" data-label="' + esc(label || '') + '" data-box="' + esc(box || '') + '">' + esc(titleFor(task, L.get(item))) + '</button>';
  }
  /** 과제 하나를 고르는 대화창. 맨 위는 기타. onPick(과제 번호, 과제 이름) */
  function choose(current, label, onPick) {
    var th = root.TaskHome;
    var ov = modal('소속 과제', '<div class="hub-hint">' + esc(label || '') + '</div><input type="search" class="hub-q" id="pk-q" placeholder="과제 검색" aria-label="과제 검색"><div id="pk-list" class="hub-picklist">불러오는 중…</div><div class="hub-hint" data-notice="hub-one-task">메일과 서류는 과제 하나에 속합니다. 이 기록은 이 기기(브라우저)에만 저장됩니다.</div>');
    function row(key, title, sub) { return '<button type="button" data-pk="' + esc(key) + '"' + (current === key ? ' class="on" aria-current="true"' : '') + '><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></button>'; }
    function draw() {
      var el = $('pk-list'); if (!el || modalEl !== ov) return;
      var needle = $('pk-q').value.trim().toLowerCase();
      var rows = th.rows().filter(function (r) { return !needle || (r.title + ' ' + r.no).toLowerCase().indexOf(needle) >= 0; });
      el.innerHTML = row('etc', '기타', '어느 과제인지 정하지 않음') + rows.map(function (r) { return row(r.key, r.title, r.no + ' · ' + r.stage); }).join('');
    }
    ov.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-pk]'); if (!b) return;
      var key = b.getAttribute('data-pk'), title = key === 'etc' ? '기타' : th.titleOf(key);
      closeModal(); onPick(key, title);
    });
    $('pk-q').addEventListener('input', draw); $('pk-q').focus();
    draw();
    Promise.resolve(th.sync(false)).then(draw).catch(draw);
  }
  function pick(item, info) {
    var L = root.TaskLinks, H = host();
    choose(L.taskOf(item), info.label, function (key, title) {
      if (!L.set(item, key, { kind: info.kind, label: info.label, box: info.box, taskTitle: title })) H.toast('이 브라우저에 저장하지 못했습니다. 화면을 닫으면 바꾼 소속이 사라집니다.');
      H.linksChanged(item);
    });
  }

  // ── 서류 탭 ───────────────────────────────────
  var CHIPS = [['all', '전체'], ['draft', '작성 중'], ['written', '작성 완료'], ['agent', '도우미 진행'], ['sent', '제출·접수·발급'], ['failed', '마치지 못함']];
  var GROUP = { draft: 'draft', written: 'written', running: 'agent', upload: 'agent', issued: 'sent', reported: 'sent', filed: 'sent', failed: 'failed' };
  function kstDay(v) { var n = typeof v === 'number' ? v : Date.parse(String(v || '').replace(' ', 'T')); return n && !isNaN(n) ? new Date(n + 9 * 3600000).toISOString().slice(0, 10) : ''; }
  /** 검색에 쓰는 과제의 글: 이름과 식별 코드 */
  function taskText(key) {
    if (!key || key === 'etc') return T('기타');
    var H = root.TaskHome, r = H && H.rows ? H.rows().filter(function (x) { return x.key === key; })[0] : null;
    return r ? r.title + ' ' + r.no : titleFor(key, null);
  }
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  /** 서류 한 건에 한 줄: 작성 중(draft)·작성 완료(done) 서류에, 같은 이름의 작성·제출 이력(history)을 합친다.
      history = DocHistory.rows(...) 의 source 'history' 줄. 이름이 같은 서류가 여럿이면 가장 최근 것에 합친다. */
  function docRows(drafts, done, history) {
    function base(it, state, label) { return { id: it.id, source: 'doc', title: it.title || '(제목 없음)', site: it.site || '', agency: '', state: state, label: label, at: it.updated || 0, hasFile: !!(it.hasFile || it.extraCount), base: state, histIds: [], canMark: false }; }
    var rows = (done || []).map(function (it) { return base(it, 'written', '작성 완료'); }).concat((drafts || []).map(function (it) { return base(it, 'draft', '작성 중'); }));
    var docs = rows.slice().sort(function (a, b) { return (a.base === 'written' ? 0 : 1) - (b.base === 'written' ? 0 : 1) || b.at - a.at; }), byTitle = {};
    docs.forEach(function (r) { var k = norm(r.title); if (!byTitle[k]) byTitle[k] = r; });
    (history || []).slice().sort(function (a, b) { return b.at - a.at; }).forEach(function (h) {
      var k = norm(h.title), r = byTitle[k];
      if (!r) { r = { id: h.id, source: 'history', title: h.title || '(제목 없음)', site: '', agency: h.agency || '', state: h.state, label: h.label, at: h.at, hasFile: h.hasFile, base: '', histIds: [h.id], canMark: h.canMark, fileId: h.hasFile ? h.id : '' }; byTitle[k] = r; rows.push(r); return; }
      if (!r.histIds.length) { r.state = h.state; r.label = h.label; r.agency = h.agency || r.agency; r.canMark = h.canMark; r.at = Math.max(r.at, h.at); r.markId = h.id; }
      r.histIds.push(h.id);
      if (h.hasFile && !r.hasFile && !r.fileId) r.fileId = h.id;
    });
    rows.forEach(function (r) { if (r.source === 'history') r.markId = r.histIds[0]; });
    return rows.sort(function (a, b) { return b.at - a.at; });
  }
  /** 다음에 할 동작 하나 [act, 이름] */
  function nextAction(r) {
    if (r.base === 'draft' && (r.state === 'draft' || r.state === 'failed')) return ['resume', '이어 쓰기'];
    if (r.base === 'written' && r.hasFile && (r.state === 'written' || r.state === 'failed')) return ['submit', '기관에 올리기'];
    if (r.hasFile || r.fileId) return ['dl', '파일 받기'];
    return null;
  }
  function moreActions(r) {
    var a = [];
    if (r.base === 'draft') { a.push(['resume', '이어 쓰기']); if (r.hasFile) a.push(['done', '작성 완료']); }
    if (r.hasFile || r.fileId) a.push(['dl', '파일 받기']);
    if (r.base && r.hasFile) { a.push(['mail', '메일에 첨부']); if (r.base === 'written') a.push(['submit', '기관에 올리기(도우미)']); }
    if (r.canMark) a.push(['filed', '제출 완료로 표시']);
    a.push(['del', '삭제']);
    return a;
  }
  var docView = { chip: 'all', task: 'all', agency: 'all' }, docData = null, docSeq = 0, docBound = null;
  function filterDocs(rows, v, q, taskOf, agencyOf, taskText) {
    var cond = typeof q === 'string' ? { text: q, field: 'all' } : q;
    return rows.filter(function (r) {
      return (v.chip === 'all' || GROUP[r.state] === v.chip) && (v.task === 'all' || (taskOf(r) || 'etc') === v.task) &&
        (v.agency === 'all' || agencyOf(r) === v.agency) && match(cond, { fields: { title: r.title, agency: agencyOf(r), state: r.label, task: taskText ? taskText(r) : '' }, date: kstDay(r.at) });
    });
  }
  function paintDocs() {
    var el = $('hub-docs'); if (!el || !docData) return;
    var H = host(), L = root.TaskLinks;
    var taskOf = function (r) { return L ? L.taskOf('doc:' + r.id) : 'etc'; };
    var agencyOf = function (r) { return r.agency || (r.site ? H.siteLabel(r.site) : ''); };
    var rows = docData.rows, shown = filterDocs(rows, docView, query.docs, taskOf, agencyOf, function (r) { return taskText(taskOf(r)); });
    var tasks = {}, agencies = {};
    rows.forEach(function (r) { var k = taskOf(r); if (k !== 'etc') tasks[k] = titleFor(k, L.get('doc:' + r.id)); if (agencyOf(r)) agencies[agencyOf(r)] = 1; });
    if (docView.task !== 'all' && docView.task !== 'etc' && !tasks[docView.task]) docView.task = 'all';
    var sel = function (name, label, items) { return '<label class="tk-sel"><span>' + label + '</span><select data-docsel="' + name + '">' + items.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (docView[name] === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>'; };
    el.innerHTML = '<div class="tk-filters"><div role="group" aria-label="상태">' + CHIPS.map(function (c) {
      var n = c[0] === 'all' ? rows.length : rows.filter(function (r) { return GROUP[r.state] === c[0]; }).length;
      return '<button type="button" class="tk-chip' + (docView.chip === c[0] ? ' on' : '') + '" aria-pressed="' + (docView.chip === c[0]) + '" data-docchip="' + c[0] + '">' + c[1] + ' ' + n + '</button>';
    }).join('') + '</div><div class="tk-fsel">' + sel('task', '과제', [['all', '전체'], ['etc', '기타']].concat(Object.keys(tasks).map(function (k) { return [k, tasks[k]]; }))) +
      sel('agency', '기관', [['all', '전체']].concat(Object.keys(agencies).sort().map(function (k) { return [k, k]; }))) + '</div></div>' +
      (shown.length ? '<div class="hub-table"><div class="hub-tr hub-th"><span>서류</span><span>상태</span><span>과제</span><span>갱신</span><span>다음 동작</span></div>' + shown.map(function (r) {
        var nx = nextAction(r);
        return '<div class="hub-tr" data-doc="' + esc(r.id) + '"><span class="tk-name"><b>' + esc(r.title) + '</b><small>' + esc(agencyOf(r) || '') + '</small></span><span><span class="tk-tag ' + (GROUP[r.state] === 'sent' ? 'done' : GROUP[r.state] === 'failed' ? 'hold' : GROUP[r.state] === 'agent' ? 'run' : 'off') + '">' + esc(r.label) + '</span></span><span>' + linkButton('doc:' + r.id, 'doc', r.title, '') + '</span><span>' + esc(H.fmtDt(r.at)) + '</span><span class="hub-acts">' +
          (nx ? '<button type="button" class="btn btn-sm btn-outline" data-docact="' + nx[0] + '">' + nx[1] + '</button>' : '') +
          '<details class="tk-more"><summary aria-label="더보기">⋮</summary><div>' + moreActions(r).map(function (a) { return '<button type="button" data-docact="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div></details></span></div>';
      }).join('') + '</div>' : '<div class="tk-empty">' + (rows.length ? '이 조건에 맞는 서류가 없습니다.' : '아직 작성하거나 제출한 서류가 없습니다. “＋ 새로 만들기 ▸ 서류 작성”으로 시작하세요.') + '</div>') +
      (docData.noHistory ? '<div class="tk-source">작성·제출 이력은 지금 연결된 내 기록(PDV)에서 읽을 수 없어 빠져 있습니다.</div>' : '') +
      '<div class="tk-sub" data-notice="hub-docs-local">서류는 이 기기에만 보관됩니다. 같은 이름의 작성·제출 이력은 한 줄로 합쳐 보여 줍니다.</div>';
  }
  function renderDocs() {
    var el = $('hub-docs'); if (!el) return Promise.resolve();
    bindDocs(el);
    if (!docData) el.innerHTML = '<div class="loading-row"><span class="spinner"></span>불러오는 중…</div>';
    var my = ++docSeq;
    return Promise.resolve(host().loadDocs()).then(function (d) {
      if (my !== docSeq) return;
      docData = { rows: docRows(d.drafts, d.done, d.history), noHistory: !!d.noHistory }; paintDocs();
    }).catch(function () {
      if (my !== docSeq) return; docData = null;
      el.innerHTML = '<div class="tk-source bad" role="alert">내 기록(PDV) 연결을 확인하지 못해 서류를 불러오지 못했습니다. <button type="button" class="tk-link" data-docretry="1">다시 시도</button></div>';
    });
  }
  function bindDocs(el) {
    if (docBound === el) return; docBound = el;
    el.addEventListener('click', function (ev) {
      var t = ev.target;
      var chip = t.closest('[data-docchip]'); if (chip) { docView.chip = chip.getAttribute('data-docchip'); paintDocs(); return; }
      if (t.closest('[data-docretry]')) { renderDocs(); return; }
      var b = t.closest('[data-docact]'); if (!b || !docData) return;
      var id = b.closest('[data-doc]').getAttribute('data-doc'), r = docData.rows.filter(function (x) { return x.id === id; })[0];
      if (r) Promise.resolve(host().docAction(r, b.getAttribute('data-docact'))).then(function (changed) { if (changed) renderDocs(); });
    });
    el.addEventListener('change', function (ev) { var s = ev.target.closest('[data-docsel]'); if (s) { docView[s.getAttribute('data-docsel')] = s.value; paintDocs(); } });
  }

  // ── 공통 동작 ─────────────────────────────────
  function onClick(ev) {
    var t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
    Array.prototype.forEach.call(doc().querySelectorAll('details.tk-more[open]'), function (d) { if (!d.contains(t) || t.closest('details.tk-more > div button')) d.open = false; });
    var l = t.closest('[data-linkitem]');
    if (l) { ev.preventDefault(); ev.stopPropagation(); pick(l.getAttribute('data-linkitem'), { kind: l.getAttribute('data-kind'), label: l.getAttribute('data-label'), box: l.getAttribute('data-box') }); return; }
    var c = t.closest('[data-hubclear]');
    if (c) {
      var tab = c.getAttribute('data-hubclear'); query[tab] = freshQuery();
      var box = c.closest('[data-hub]'); if (box) box.innerHTML = headerHtml(tab);
      if (host() && host().unreadBadge) host().unreadBadge();
      searchChanged(tab); return;
    }
    var b = t.closest('[data-hub-act]'); if (!b || !host()) return;
    var act = b.getAttribute('data-hub-act');
    if (act === 'new-task') openNewTask(); else if (act === 'plan-db') openPlanDb(); else if (act === 'example') openExample(b.getAttribute('data-ex')); else host().act(act);
  }
  function searchChanged(tab) {
    if (tab === 'tasks') { if (root.TaskHome) root.TaskHome.search(query.tasks); }
    else if (tab === 'docs') paintDocs();
    else if (host()) host().searchMail();
  }
  function onInput(ev) {
    var i = ev.target && ev.target.closest && ev.target.closest('[data-hubq]'); if (!i) return;
    var tab = i.getAttribute('data-hubq'), k = i.getAttribute('data-k'); if (query[tab][k] === i.value) return;
    query[tab][k] = i.value;
    searchChanged(tab);
  }
  if (root.document && root.document.addEventListener) { root.document.addEventListener('click', onClick, true); root.document.addEventListener('input', onInput); }

  var api = { match: match, taskText: taskText, FIELDS: FIELDS, fillHeaders: fillHeaders, fillBack: fillBack, openNewTask: openNewTask, openPlanDb: openPlanDb, openExample: openExample, EXAMPLES: EXAMPLES, planCardHtml: planCardHtml, pick: pick, choose: choose, showDocsOf: function (task) { docView.task = task; docView.chip = 'all'; docView.agency = 'all'; }, linkButton: linkButton, renderDocs: renderDocs, modal: modal, closeModal: closeModal,
    query: function (tab) { return query[tab] || ''; },
    _pure: { match: match, FIELDS: FIELDS, docRows: docRows, nextAction: nextAction, moreActions: moreActions, filterDocs: filterDocs, newTaskChoices: newTaskChoices, headerHtml: headerHtml, planCardHtml: planCardHtml, EXAMPLES: EXAMPLES } };
  root.Hub = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
