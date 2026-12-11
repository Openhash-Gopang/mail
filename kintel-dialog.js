/* K-Intel 우하단 대화창(변리사 AI) ↔ 화면·나비웹 도우미 연결.
 * 1) wrap: 사용자가 말할 때마다 현재 화면 상태(출원 종류·진행도·다음 차례·항목 현황·청구항 점검)를 자동으로 붙여 변리사 AI 가 지금 상황을 알게 한다.
 * 2) onReply: 답 끝의 ~~~kintel-fill 블록(【항목】 글)을 읽어 서식을 직접 채운다(빈 항목은 바로, 이미 쓴 항목은 단추로 덮어쓰기, 되돌리기 가능).
 *    ~~~kintel-agent 블록은 "나비웹 도우미로 선행기술 검색" 단추가 되고, 도우미가 보고한 결과는 대화창에 알리고 선행기술 칸에 넣는다.
 * 3) 상표: 고시상품명칭 DB(kintel-goods.js)로 지정상품을 대조해 변리사 AI 에 붙이고, DB 가 없거나 오래되면 나비웹 도우미로 갱신한다(받은 파일은 사용자가 확인한 뒤 넣는다).
 * 4) nudge: 화면에 들어오거나 다음 차례가 바뀌면 다음 작업을 먼저 제안한다(AI 호출 없이 화면 상태만으로).
 * 화면(manual/naviweb-kintel.html, 같은 출처 iframe#kintel-frame)의 window.kintelForm 만 쓴다. 전역: window.KintelDialog */
(function (root) {
  'use strict';
  var SLOT = 'K-Intel 선행기술 검색', GSLOT = 'K-Intel 상품 DB 갱신', ASLOT = 'K-Intel 출원인 확인', GURL = 'https://www.kipo.go.kr/ko/kpoContentView.do?menuCd=SCD0201120', lastNudge = '', undo = null, statusOn = false, fileOn = false, gPanel = null, gLast = 0;
  function form() {
    try { var f = document.getElementById('kintel-frame'); var w = f && f.contentWindow; return w && w.kintelForm ? w.kintelForm : null; } catch (e) { return null; }
  }
  function frameDoc() { try { return document.getElementById('kintel-frame').contentDocument; } catch (e) { return null; } }
  function clip(t, n) { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; }
  function state(F) {
    var st = F.steps(), req = st.filter(function (s) { return !s.opt; }), done = req.filter(function (s) { return F.get(s.id).length >= 2; }), next = req.filter(function (s) { return F.get(s.id).length < 2; })[0] || null;
    return { kind: F.kind(), label: F.label(), steps: st, req: req, done: done, next: next, claims: F.hasClaims() };
  }
  /* 화면 상태 요약 — 자동 첨부(사용자가 쓴 말이 아님) */
  function summary(F) {
    var s = state(F), lines = [];
    lines.push('출원 종류: ' + s.label + ' / 필수 항목 ' + s.done.length + '/' + s.req.length + ' 완료');
    lines.push('다음 차례: ' + (s.next ? s.next.n : '(필수 항목은 모두 채워짐 — 점검·가상 심사 단계)'));
    lines.push('항목 현황:');
    s.steps.forEach(function (x) { var v = F.get(x.id); lines.push('- ' + x.n + (x.opt ? '(선택)' : '') + ': ' + (v ? '작성됨 «' + clip(v, 60) + '»' : '비어 있음')); });
    var d = frameDoc(), prior = d && d.getElementById('fPrior') ? d.getElementById('fPrior').value.trim() : '';
    lines.push('입력자가 알려 준 선행기술: ' + (prior ? clip(prior, 120) : '없음'));
    var chk = d ? Array.prototype.map.call(d.querySelectorAll('#chkList li:not(.ok):not(.na)'), function (li) { return clip(li.textContent, 80); }).slice(0, 5) : [];
    if (chk.length) lines.push('화면 점검에서 걸린 것: ' + chk.join(' / '));
    return lines.join('\n').slice(0, 3200);
  }
  var PROTOCOL = '[답하는 방법] 위 화면 상태를 보고, 사용자의 말에 답한다. 사용자가 다음 작업을 물으면 "다음 차례" 항목부터 무엇을 어떻게 쓸지 짧게 제안한다. 사용자가 써 달라고 했거나 다음 차례를 네가 쓰는 것이 분명히 도움이 될 때는 서식을 직접 채운다: 답 끝에 아래 블록 하나를 붙인다(항목 이름은 화면 현황의 이름 그대로, 사용자가 말하지 않은 사실·수치는 지어내지 말고 [확인 필요: 무엇]으로 남긴다).\n' +
    '~~~kintel-fill\n【항목 이름】\n본문\n~~~\n' +
    '청구범위는 `【청구범위】` 아래 `청구항 1. …` 줄들로 쓴다. 출원 종류를 바꿔야 하면 블록 첫 줄에 `종류: 특허|실용신안|상표|디자인`을 쓴다. 선행기술 검색이 필요하면 사용자가 원할 때 나비웹 도우미에게 맡길 수 있다: 답 끝에 `~~~kintel-agent\n{"query":"검색어"}\n~~~`. 블록 밖의 설명은 짧게, 한국어로, 등록·거절 같은 심사 결과는 말하지 않는다.';
  var GOODS_RULE = '[상표 지정상품 규칙] 지정상품·서비스업의 명칭·류·유사군코드는 아래 “상품 DB”(지식재산처 고시상품명칭)와 [지정상품 검증]에 나온 것만 확정 명칭으로 쓴다. 기억으로 고시 명칭이나 유사군코드를 지어내지 않는다. “일치”는 그대로 쓰고, “비슷한 고시 명칭”은 제안만 하며, “고시 명칭에 없음”은 심사에서 보정을 요구받을 수 있다고 알린다. 사용자가 상품 DB 갱신을 말하거나 상품 DB 가 없거나 “오래됨”이면(없으면 먼저 사용자에게 알리고), 답 끝에 `~~~kintel-agent\n{"task":"goods-refresh"}\n~~~` 를 붙여 나비웹 도우미로 갱신하자고 제안한다(받은 파일은 사용자가 확인해야 DB 에 들어간다). 선행 상표와 지정상품이 겹치는지는 KIPRIS 에서 확인한 것만 말한다.';
  /* 상표 출원서는 사용자가 아니라 변리사 AI 와 도우미가 채운다. 사용자는 승인만 한다. */
  var TM_RULE = '[상표 출원서 작성 규칙] 상표 출원서의 항목은 사용자에게 값을 달라고 묻지 말고 네가 정해 `~~~kintel-fill` 로 직접 채운다. 사용자는 마지막에 [승인]만 한다. (1) 출원인·출원인 코드: 직접 지어내지 말고, 비어 있으면 답 끝에 `~~~kintel-agent\n{"task":"applicant-read"}\n~~~` 를 붙여 나비웹 도우미가 특허로 로그인 계정의 출원인 정보를 읽어 채우게 한다. 명의(개인·법인)는 사용자가 이 대화에서 말한 사실과 도우미가 읽은 출원인 목록 중 맞는 것으로 네가 고르고, 고른 이유를 한 줄로 말한다. 맞는 명의가 없으면 그것만 알린다. (2) 지정상품·서비스업과 류(38류 등)는 사용자가 말한 서비스와 상품 DB, 선행 상표 위험을 보고 네가 정한다: 포함하는 류와 뺀 류를 이유 한 줄씩과 함께 밝히고, 확정 명칭은 DB 에 있는 것만 쓴다. (3) 출원 구분(처음이면 상표등록출원)·권리 구분(일반 상품·서비스면 상표)·상표 유형(서식의 8가지 중 하나)·도면(사진) 개수·상표의 설명·시각적 표현·견본 파일명·우선권·특례·수수료 칸의 류 개수·첨부서류도 네가 쓴다. 분할·변경·추가등록·재출원이면 원출원 번호가 필요하다. 견본 파일 선택은 사용자 몫이라 이름만 적고, 수수료는 금액을 지어내지 않는다. 항목 이름은 `kintelForms` 의 상표등록출원서 항목과 같게 쓴다. (4) 사용자에게 묻는 것은 사용자만 아는 사실이 꼭 필요할 때 한 번에 하나만, 나머지는 [확인 필요: 무엇]으로 남긴다. 제출·수수료·로그인은 사용자가 직접 한다고만 알린다.';
  function goodsCtx(F, userText) {
    try {
      if (!root.KintelGoods) return '';
      var G = root.KintelGoods; G.load();
      return '\n\n' + G.describe(F.get('goods'), userText) + '\n\n' + GOODS_RULE + '\n\n' + TM_RULE;
    } catch (e) { return ''; }
  }
  function formsCtx(text, kind) {
    try { return root.KintelForms ? '\n\n' + root.KintelForms.describe(text, kind) : ''; } catch (e) { return ''; }
  }
  function wrap(text) {
    var F = form();
    if (!F) return text + '\n\n[화면 상태] K-Intel 화면이 아직 열리지 않아 읽지 못했다. 사용자에게 화면이 열린 뒤 다시 말해 달라고 하거나 일반 안내만 한다.';
    var out; try { out = '[화면 상태 — 자동 첨부, 사용자가 쓴 말 아님]\n' + summary(F) + '\n\n' + PROTOCOL + (F.kind() === 'trademark' ? goodsCtx(F, text) : '') + formsCtx(text, F.kind()) + '\n\n[사용자의 말]\n' + text; } catch (e) { return text; }
    return out;
  }
  /* ---- 답 처리 ---- */
  var KIND = { '특허': 'patent', '실용신안': 'utility', '상표': 'trademark', '디자인': 'design' };
  function takeBlocks(txt) {
    var fills = [], agents = [];
    var rest = String(txt).replace(/~~~kintel-fill[ \t]*\r?\n([\s\S]*?)\r?\n~~~/g, function (m, b) { fills.push(b); return ''; })
      .replace(/~~~kintel-agent[ \t]*\r?\n([\s\S]*?)\r?\n~~~/g, function (m, b) { try { agents.push(JSON.parse(b)); } catch (e) { /* 깨진 블록은 버린다 */ } return ''; })
      .replace(/\n{3,}/g, '\n\n').trim();
    return { text: rest, fills: fills, agents: agents };
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function btn(label, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.style.cssText = 'margin:6px 6px 0 0;border:1px solid var(--bdr,#d8dee6);background:var(--sur,#fff);color:var(--pri,#0b57d0);border-radius:999px;padding:5px 12px;font:inherit;font-size:13px;cursor:pointer'; b.onclick = fn; return b; }
  function applyFill(body, el, panel) {
    var F = form(); if (!F) { panel.appendChild(document.createTextNode('화면을 읽지 못해 서식에 쓰지 못했습니다.')); return; }
    var km = /^\s*종류\s*[:：]\s*(\S+)\s*\r?\n/.exec(body);
    if (km) { var k = KIND[km[1]] || km[1]; if (k !== F.kind() && F.setKind(k)) { body = body.slice(km[0].length); } else body = body.slice(km[0].length); }
    var d = F.parseDraft(body), ids = Object.keys(d), put = [], clash = [];
    var prev = {}; ids.forEach(function (id) { prev[id] = F.get(id); });
    ids.forEach(function (id) { if (!prev[id]) { F.set(id, d[id]); put.push(id); } else clash.push(id); });
    var names = function (a) { var st = F.steps(); return a.map(function (id) { var s = st.filter(function (x) { return x.id === id; })[0]; return s ? s.n : id; }); };
    if (put.length) { F.refresh(); undo = { F: F, prev: prev, ids: put }; }
    var note = document.createElement('div'); note.style.cssText = 'margin-top:8px;font-size:13px;color:var(--hint,#5b6676)';
    note.textContent = (put.length ? '서식에 썼습니다: ' + names(put).join(', ') + '. ' : '') + (clash.length ? '이미 내용이 있어 두었습니다: ' + names(clash).join(', ') + '. ' : '') + (!ids.length ? '서식 항목으로 읽을 수 있는 글이 없었습니다.' : '');
    panel.appendChild(note);
    if (put.length) panel.appendChild(btn('되돌리기', function () { try { undo.ids.forEach(function (id) { undo.F.set(id, ''); }); undo.F.refresh(); } catch (e) { /* 화면이 바뀜 */ } undo = null; this.remove(); note.textContent = '쓴 내용을 되돌렸습니다.'; }));
    if (clash.length) panel.appendChild(btn('이미 쓴 항목도 덮어쓰기', function () { var F2 = form(); if (!F2) return; var bak = {}; clash.forEach(function (id) { bak[id] = F2.get(id); F2.set(id, d[id]); }); F2.refresh(); undo = { F: F2, prev: bak, ids: [] }; this.remove(); note.textContent = '덮어썼습니다: ' + names(clash).join(', ') + '. (이전 내용은 복구되지 않으니 필요하면 화면에서 확인하세요.)'; }));
    nudgeSoon();
  }
  function hookFile() {
    if (fileOn || !root.NaviAgent || !NaviAgent.onFile) return; fileOn = true;
    NaviAgent.onFile(function (f) {
      if (!f || String(f.label || '').indexOf(GSLOT) < 0) return;
      var kb = f.data && f.data.byteLength ? Math.round(f.data.byteLength / 1024) : 0, name = f.name || '고시상품명칭.xlsx';
      say('도우미가 지식재산처 누리집에서 받은 파일입니다: ' + name + (kb ? ' (' + kb + 'KB)' : '') + '. 아래 단추를 누르면 상품 DB 에 넣습니다. 파일이 맞는지 확인해 주세요.');
      var host = gPanel || document.body, b = btn('이 파일을 상품 DB 에 넣기: ' + name, async function () {
        var self = this; self.disabled = true;
        try {
          var m = await KintelGoods.ingest(f.data, { name: name, label: String(name).replace(/\.xlsx?$/i, '') });
          say('상품 DB 를 갱신했습니다: ' + m.label + ', ' + m.count + '개 항목(' + m.classes + '개 류), 유사군코드가 있는 항목 ' + m.withCode + '개' + (m.memoryOnly ? '. 이 브라우저에는 저장하지 못해 지금 화면에서만 씁니다' : '') + '. 이제 지정상품을 고시 명칭과 대조합니다.');
          self.remove(); nudgeSoon();
        } catch (e) { self.disabled = false; say('이 파일을 상품 DB 로 읽지 못했습니다. ' + (e && e.message ? e.message : '')); }
      });
      host.appendChild(b);
    });
  }
  function startGoodsRefresh(panel) {
    panel.appendChild(btn('나비웹 도우미로 고시상품명칭 갱신', async function () {
      var self = this; self.disabled = true; gPanel = panel;
      if (!root.NaviAgent) { self.disabled = false; say('나비웹 도우미를 부를 수 없는 화면입니다.'); return; }
      var info = null; try { info = await NaviAgent.detect(); } catch (e) { info = null; }
      if (!info) { self.disabled = false; say('나비웹 도우미(Chrome 확장)가 연결되지 않았습니다. 확장을 켠 뒤 다시 눌러 주세요.'); return; }
      hookFile(); hookStatus();
      var goal = '지식재산처 누리집(' + GURL + ')의 “지식재산처 고시상품명칭 (Excel)” 목록에서 가장 최신 판(목록 맨 위, 예: 13판)의 엑셀(.xlsx) 파일 하나만 내려받아 send_file_to_navi 로 나비웹에 보내세요. 유사상품 심사기준 PDF 등 다른 파일은 받지 마세요. 로그인이 필요하면 사용자에게 넘기세요. 받은 파일의 이름(판 표기)을 report_status 의 note 에 적어 state "sent" 로 보고하세요. 파일을 받지 못하면 지어내지 말고 이유를 알리세요. 어떤 것도 제출·저장하지 마세요.';
      var ok = false; try { ok = await NaviAgent.queue({ playbook: '', goal: goal, title: 'K-Intel 상품 DB 갱신', slot: GSLOT, url: GURL }); } catch (e) { ok = false; }
      self.disabled = false; gLast = Date.now();
      say(ok ? '나비웹 도우미가 지식재산처 누리집에서 최신 고시상품명칭 엑셀을 받아 옵니다. 누리집 접근을 허용하라는 안내가 나오면 허용해 주세요. 파일이 도착하면 넣을지 여쭙겠습니다.' : '도우미에 맡기지 못했습니다. 확장 프로그램이 켜져 있는지 확인해 주세요.');
    }));
  }
  function startApplicant(panel) {
    panel.appendChild(btn('나비웹 도우미로 특허로 출원인 정보 읽기', async function () {
      var self = this; self.disabled = true;
      if (!root.NaviAgent) { self.disabled = false; say('나비웹 도우미를 부를 수 없는 화면입니다.'); return; }
      var info = null; try { info = await NaviAgent.detect(); } catch (e) { info = null; }
      if (!info) { self.disabled = false; say('나비웹 도우미(Chrome 확장)가 연결되지 않았습니다. 확장을 켠 뒤 다시 눌러 주세요.'); return; }
      hookStatus();
      var goal = '특허로(https://www.patent.go.kr)에 로그인된 계정의 출원인 정보를 읽기만 하세요. 로그인 화면이 나오면 사용자가 공동인증서로 직접 로그인하도록 넘기고 기다리세요(인증서·비밀번호는 절대 대신 입력하지 마세요). 화면 위쪽에 보이는 로그인 사용자 이름과 특허고객번호(출원인 코드, 12자리 숫자)를 읽고, 가능하면 My특허로의 특허고객정보 조회 화면에서 등록된 출원인(개인·법인)의 성명(명칭)·출원인 코드·주소도 읽으세요. 화면에 보이는 그대로만 적고 모르는 값은 빼세요. report_status 의 note 에 한 출원인당 한 줄로 “성명|출원인코드|주소” 형식으로 적어 state "sent" 로 보고하세요. 어떤 것도 입력·수정·제출하지 마세요.';
      var ok = false; try { ok = await NaviAgent.queue({ playbook: '', goal: goal, title: 'K-Intel 출원인 확인', slot: ASLOT, url: 'https://www.patent.go.kr' }); } catch (e) { ok = false; }
      self.disabled = false;
      say(ok ? '나비웹 도우미가 특허로에서 출원인 정보를 읽습니다. 로그인이 필요하면 공동인증서 로그인만 직접 해 주세요. 읽은 값은 출원서에 넣고 알려 드리겠습니다.' : '도우미에 맡기지 못했습니다. 확장 프로그램이 켜져 있는지 확인해 주세요.');
    }));
  }
  function fmtCode(c) { c = String(c || '').replace(/\D/g, ''); return c.length === 12 ? c[0] + '-' + c.slice(1, 5) + '-' + c.slice(5, 11) + '-' + c[11] : String(c || ''); }
  function takeApplicants(note) {
    return String(note || '').split(/\n+/).map(function (l) { var a = l.split('|').map(function (x) { return x.trim(); }); return a.length >= 2 && a[0] ? { name: a[0], code: fmtCode(a[1]), addr: a[2] || '' } : null; }).filter(Boolean);
  }
  function startAgent(q, F, panel) {
    if (q && q.task === 'goods-refresh') return startGoodsRefresh(panel);
    if (q && q.task === 'applicant-read') return startApplicant(panel);
    var query = clip(q && q.query, 80); if (!query) return;
    panel.appendChild(btn('나비웹 도우미로 선행기술 검색: ' + query, async function () {
      var self = this; self.disabled = true;
      if (!root.NaviAgent) { self.disabled = false; say('나비웹 도우미를 부를 수 없는 화면입니다.'); return; }
      var info = null; try { info = await NaviAgent.detect(); } catch (e) { info = null; }
      if (!info) { self.disabled = false; say('나비웹 도우미(Chrome 확장)가 연결되지 않았습니다. 확장을 켠 뒤 다시 눌러 주세요.'); return; }
      hookStatus();
      var kd = F && F.label ? F.label() : '특허';
      var goal = 'KIPRIS(특허정보검색서비스)에서 "' + query + '"로 ' + kd + ' 선행 출원을 검색하세요. 로그인·보안문자·본인인증이 나오면 사용자에게 넘기세요. 검색 결과 상위 5건의 출원(등록)번호·명칭·출원인을 화면에 보이는 그대로 읽어, report_status 의 note 에 한 줄씩 적어 state "sent" 로 보고하세요. 읽지 못한 건은 지어내지 말고 빼세요. 어떤 것도 제출·저장하지 마세요.';
      var ok = false; try { ok = await NaviAgent.queue({ playbook: '', goal: goal, title: 'K-Intel 선행기술 검색', slot: SLOT, url: 'https://www.kipris.or.kr' }); } catch (e) { ok = false; }
      self.disabled = false;
      say(ok ? '나비웹 도우미가 KIPRIS에서 “' + query + '”를 검색합니다. 로그인이나 보안문자가 나오면 도우미가 알려 드립니다. 결과는 여기와 ‘선행기술’ 칸에 넣겠습니다.' : '도우미에 맡기지 못했습니다. 확장 프로그램이 켜져 있는지 확인해 주세요.');
    }));
  }
  function hookStatus() {
    if (statusOn || !root.NaviAgent || !NaviAgent.onStatus) return; statusOn = true;
    NaviAgent.onStatus(function (s) {
      if (s && String(s.label || '').indexOf(ASLOT) >= 0) {
        if (s.state === 'failed') { say('출원인 정보를 읽지 못했습니다. ' + (s.note || '') + ' 특허로 로그인 상태를 확인하고 다시 말씀해 주세요.'); return; }
        if (s.state === 'sent') {
          var L = takeApplicants(s.note), F = form();
          if (!L.length) { say('도우미가 출원인 정보를 읽지 못했습니다. ' + (s.note || '')); return; }
          var f = L[0], put = [];
          if (F && F.kind() === 'trademark') {
            if (!F.get('applicant') && F.set('applicant', f.name)) put.push('출원인 ' + f.name);
            if (!F.get('applicantCode') && f.code && F.set('applicantCode', f.code)) put.push('출원인 코드 ' + f.code);
            if (put.length) F.refresh();
          }
          say('도우미가 특허로에서 읽은 출원인입니다:\n' + L.map(function (x) { return '- ' + x.name + ' / ' + x.code + (x.addr ? ' / ' + x.addr : ''); }).join('\n') + (put.length ? '\n\n출원서에 넣었습니다: ' + put.join(', ') + '. 명의가 맞지 않으면 “법인 명의로”처럼 말씀해 주세요. 제가 목록에서 맞는 출원인으로 바꾸겠습니다.' : '\n\n출원인 칸은 이미 채워져 있어 그대로 두었습니다.'));
        }
        return;
      }
      if (s && String(s.label || '').indexOf(GSLOT) >= 0) {
        if (s.state === 'failed') say('상품 DB 갱신을 끝내지 못했습니다. ' + (s.note || '') + ' 누리집 접근 허용·로그인 요구 여부를 확인하고 다시 말씀해 주세요.');
        else if (s.state === 'sent' && s.note) say('도우미 보고: ' + s.note);
        return;
      }
      if (!s || String(s.label || '').indexOf(SLOT) < 0) return;
      if (s.state === 'sent' && s.note) {
        var d = frameDoc(), p = d && d.getElementById('fPrior');
        if (p && !p.value.trim()) { p.value = clip(String(s.note).replace(/\n+/g, ' / '), 480); try { p.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* 값만 들어감 */ } }
        say('도우미가 읽어 온 선행기술입니다(번호는 KIPRIS에서 다시 확인하세요). ‘선행기술’ 칸에도 넣었습니다.\n\n' + s.note);
      } else if (s.state === 'failed') say('선행기술 검색을 끝내지 못했습니다. ' + (s.note || ''));
    });
  }
  function say(t) { try { if (root.InfraHost) InfraHost.say(t, true); } catch (e) { /* 대화창 없음 */ } }
  function onReply(txt) {
    var b = takeBlocks(txt);
    return { text: b.text || (b.fills.length ? '서식을 채웠습니다.' : txt), attach: function (el) {
      if (!b.fills.length && !b.agents.length) return;
      var panel = document.createElement('div'); el.appendChild(panel);
      b.fills.forEach(function (f) { applyFill(f, el, panel); });
      b.agents.forEach(function (a) { startAgent(a, form(), panel); });
    } };
  }
  /* ---- 다음 작업 제안(화면 상태만으로, AI 호출 없음) ---- */
  /* ---- 출원 종류(특허·실용신안·상표·디자인)가 바뀌면 예시·안내·다음 작업 제안을 그 종류에 맞춘다 ---- */
  var UI = {
    trademark: { ph: '예: 상표 출원서 초안 만들어 주세요', ex: ['상표 출원서 초안 만들어 주세요', '출원인 정보를 도우미로 읽어 주세요', '지정상품에 38류를 넣어야 하나요?', '선행 상표를 도우미로 찾아 주세요'] },
    design: { ph: '예: 물품 이름은 어떻게 쓰나요?', ex: ['디자인 출원서 초안 만들어 주세요', '물품 이름은 어떻게 쓰나요?', '도면은 어떻게 준비하나요?', '선행 디자인을 도우미로 찾아 주세요'] },
    patent: { ph: '예: 청구항 1을 어떻게 써야 하나요?', ex: ['다음에 뭘 해야 하나요?', '지금 차례 항목을 써 주세요', '선행기술을 도우미로 찾아 주세요', '청구항은 어떻게 써야 하나요?'] },
    utility: { ph: '예: 청구항 1을 어떻게 써야 하나요?', ex: ['다음에 뭘 해야 하나요?', '지금 차례 항목을 써 주세요', '선행기술을 도우미로 찾아 주세요', '청구항은 어떻게 써야 하나요?'] }
  };
  var uiKind = '', uiForm = null;
  function syncKind(announce) {
    var F = form(); if (!F || !root.InfraHost || !InfraHost.cur || String(InfraHost.cur() || '').indexOf('kintel') < 0) return;
    var k = F.kind(), u = UI[k]; if (!u) return;
    var changed = k !== uiKind || F !== uiForm;
    if (InfraHost.setExamples && (changed || (InfraHost.examples && InfraHost.examples()[0] !== u.ex[0]))) InfraHost.setExamples(u.ex, u.ph);
    if (changed) { var first = !uiKind; uiKind = k; uiForm = F; if (!first && announce !== false) { say2('출원 종류가 **' + F.label() + '**(으)로 바뀌었습니다. 아래 안내와 예시도 ' + F.label() + ' 기준으로 바꿨습니다.'); lastNudge = ''; nudgeSoon(); } }
  }
  var nTimer = 0;
  function nudgeSoon() { clearTimeout(nTimer); nTimer = setTimeout(nudge, 600); }
  function nudge() {
    var F = form(); if (!F || !root.InfraHost || !InfraHost.cur || !InfraHost.cur() || String(InfraHost.cur()).indexOf('kintel') < 0) return;
    var s = state(F), key = s.kind + ':' + (s.next ? s.next.id : 'done') + ':' + s.done.length; if (key === lastNudge) return; lastNudge = key;
    if (s.kind === 'trademark' && root.KintelGoods) {
      var gs = KintelGoods.status();
      if ((!gs.has || gs.stale) && Date.now() - gLast > 600000) { gLast = Date.now(); say2((gs.has ? '상품 DB 를 받은 지 ' + gs.ageDays + '일이 지났습니다. ' : '지정상품을 고시 명칭과 대조하려면 상품 DB 가 필요합니다. ') + '“상품 DB 를 갱신해 주세요”라고 하시면 나비웹 도우미가 지식재산처 누리집에서 최신 고시상품명칭 엑셀을 받아 옵니다.'); return; }
    }
    if (s.kind === 'trademark' && !F.get('applicant')) { say2('상표 출원서는 제가 초안을 쓰고, 출원인 정보는 나비웹 도우미가 특허로에서 읽어 옵니다. 지정상품·류(38류 포함 여부)도 제가 정해 이유와 함께 보여 드립니다. “상표 출원서 초안 만들어 주세요”라고 하시면 시작하고, 마지막에 승인만 하시면 됩니다.'); return; }
    var msg = s.next ? '지금은 **' + s.next.n + '** 차례입니다(' + s.done.length + '/' + s.req.length + ' 완료). “' + s.next.n + ' 써 주세요”라고 하시면 제가 초안을 서식에 씁니다. 직접 쓰실 내용이 있으면 말씀해 주세요.'
      : '필수 항목을 모두 채웠습니다. 화면의 ‘출원서 점검’ 결과를 확인하고, 선행기술이 있으면 알려 주세요. 가상 심사를 돌려 보시겠어요? “선행기술을 도우미로 찾아 주세요”라고 하시면 KIPRIS 검색을 맡깁니다.';
    say2(msg);
  }
  function say2(t) { try { InfraHost.say(t, false); } catch (e) { /* 대화창 없음 */ } }
  function hooks() { try { if (typeof setInterval === 'function') setInterval(function () { try { syncKind(); } catch (e) { /* 화면이 아직 없음 */ } }, 1200); syncKind(false); } catch (e) { /* 폴링 없이도 동작 */ } try { if (root.KintelGoods) KintelGoods.load(); hookFile(); } catch (e) { /* DB 없이도 동작 */ } setTimeout(nudge, 1800); return { wrap: wrap, onReply: onReply, screenNote: false }; }
  root.KintelDialog = { formsCtx: formsCtx, syncKind: syncKind, goodsCtx: goodsCtx, GOODS_RULE: GOODS_RULE, TM_RULE: TM_RULE, takeApplicants: takeApplicants, hooks: hooks, wrap: wrap, summary: summary, takeBlocks: takeBlocks, onReply: onReply, nudge: nudge, _state: state };
})(typeof window !== 'undefined' ? window : globalThis);
