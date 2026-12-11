/* K-Intel 변리사 AI 작성 보조 — 지시→초안→적용, 청구항 구성, 도면·도면 부호, 나비웹 도우미 입력창.
 * naviweb-kintel.html 의 window.kintelForm 창구만 쓴다(출원서 값은 그쪽이 가진다). 워커 domain 'intel', 방법론 제5부. */
(function () {
  'use strict';
  var F = window.kintelForm;
  if (!F) return;
  var $ = function (q) { return document.querySelector(q); };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function msg(id, t, bad) { var e = $(id); if (e) { e.textContent = t || ''; e.style.color = bad ? '#b3261e' : ''; } }

  /* ---------- 공통: 변리사 AI 호출 ---------- */
  var COMMON = '이 호출은 K-Intel **작성 보조**다. 방법론 본문(K-Intel v0.2)의 제0부 한계와 제5부를 그대로 따른다. 너는 **변리사 AI**이며 심사하지 않는다(등록·거절·승소·패소를 말하지 않는다). 한국어로 쓰고, 입력자가 말하거나 출원서에 적지 않은 사실·수치·문헌 번호는 지어내지 않으며 꼭 필요하면 [확인 필요: 무엇]으로 남긴다. 입력자의 지시와 의견을 우선하되 법령상 문제가 있으면 그 문장 뒤에 [주의: 이유]를 붙인다.';
  var busy = false, ctrl = null;
  function setBusy(b, which) {
    busy = b;
    ['#asRun', '#asRev', '#clAI', '#dwRun'].forEach(function (q) { var e = $(q); if (e) e.disabled = b; });
    var st = $('#asStop'); if (st) st.hidden = !b;
  }
  async function ai(system, user, maxTok) {
    ctrl = { stop: false };
    return F.callAI('plaintiff', system, user, maxTok || 4000);
  }
  function stopAll() { try { var bs = $('#bStop'); if (bs) bs.click(); } catch (e) { /* 중지만 빠진다 */ } }
  function ctx(task, extra) {
    return F.caseText() + '\n\n[작업] ' + task + (extra ? '\n' + extra : '');
  }
  function names(ids) { var st = F.steps(); return ids.map(function (id) { var s = st.filter(function (x) { return x.id === id; })[0]; return s ? s.n : id; }); }

  /* ---------- 1. 지시 → 초안 → 적용 ---------- */
  var EXS = [
    '이 발명을 처음부터 끝까지 써 줘. 배터리 셀 사이에 방열판을 끼워 셀 간 온도 편차를 3℃ 이내로 줄이는 배터리 팩이야. 방열판 재질은 알루미늄이고 두께는 0.5~2mm 범위로 하고 싶어.',
    '청구항은 독립항 1개를 가능한 한 넓게, 종속항 4개는 재질·두께·배치·결합 방식으로 하나씩 좁혀서 써 줘.',
    '배경기술은 종래 배터리 팩이 하부에만 방열판을 둔다는 점을 중심으로, 해결하려는 과제는 셀 사이 온도 편차로 다시 써 줘. 과장하는 표현은 빼 줘.',
    '상표 ‘나비웹’을 소프트웨어(9류)와 소프트웨어 제공 서비스(42류)로 등록하고 싶어. 지정상품·서비스업을 구체적으로 정리해 줘.'
  ];
  Array.prototype.forEach.call(document.querySelectorAll('[data-asex]'), function (b) {
    b.addEventListener('click', function () { $('#asIn').value = EXS[+b.getAttribute('data-asex')]; $('#asIn').focus(); });
  });
  function fillScope() {
    var sel = $('#asScope'), cur = sel.value, h = '<option value="*empty">비어 있는 항목 전부</option><option value="*all">모든 항목(다시 쓰기)</option>';
    F.steps().forEach(function (s) { h += '<option value="' + s.id + '">' + esc(s.n) + '만</option>'; });
    sel.innerHTML = h; if (cur && sel.querySelector('option[value="' + cur + '"]')) sel.value = cur;
  }
  function scopeIds() {
    var v = $('#asScope').value, st = F.steps();
    if (v === '*all') return st.map(function (s) { return s.id; });
    if (v === '*empty') return st.filter(function (s) { return !F.get(s.id); }).map(function (s) { return s.id; });
    return [v];
  }
  var DRAFT = {};
  function showDraft(map) {
    DRAFT = map; var ids = Object.keys(map), h = '';
    if (!ids.length) { $('#asOut').innerHTML = '<p class="hint">쓸 수 있는 항목이 나오지 않았습니다. 지시를 더 구체적으로 적어 다시 해 보세요.</p>'; return; }
    var st = F.steps();
    st.filter(function (s) { return map[s.id]; }).forEach(function (s) {
      var had = !!F.get(s.id);
      h += '<div class="draft"><label><input type="checkbox" data-dk="' + s.id + '"' + (had ? '' : ' checked') + '> ' + esc(s.n) + (had ? ' <span class="tag">— 기존 내용을 바꿉니다</span>' : '') + '</label><pre>' + esc(map[s.id]) + '</pre></div>';
    });
    h += '<div class="row"><button class="btn pri" id="asApply" type="button">고른 항목 적용</button><button class="btn" id="asAll" type="button">모두 적용</button><button class="btn" id="asDrop" type="button">버리기</button></div>';
    $('#asOut').innerHTML = h;
    $('#asApply').addEventListener('click', function () { applyDraft(false); });
    $('#asAll').addEventListener('click', function () { applyDraft(true); });
    $('#asDrop').addEventListener('click', function () { DRAFT = {}; $('#asOut').innerHTML = ''; });
  }
  function applyDraft(all) {
    var n = 0;
    Array.prototype.forEach.call(document.querySelectorAll('[data-dk]'), function (c) {
      var id = c.getAttribute('data-dk'); if ((all || c.checked) && DRAFT[id] != null && F.set(id, DRAFT[id])) n++;
    });
    DRAFT = {}; $('#asOut').innerHTML = ''; F.refresh(); fillScope(); clLoad(true);
    msg('#asMsg', n ? n + '개 항목에 적용했습니다. [확인 필요]·[주의] 표시를 찾아 고치세요.' : '적용할 항목이 없습니다.');
  }
  async function runDraft() {
    var instr = $('#asIn').value.trim(); if (!instr) { msg('#asMsg', '지시와 의견을 먼저 적어 주세요.', true); return; }
    var ids = scopeIds(); if (!ids.length) { msg('#asMsg', '비어 있는 항목이 없습니다. 쓸 범위에서 ‘모든 항목’이나 한 항목을 고르세요.', true); return; }
    var list = names(ids);
    var system = COMMON + '\n\n[역할] 제5부 5-1에 따라 **항목 초안**을 쓴다. 아래 항목만, 이 이름 그대로 `【항목 이름】` 제목을 붙여 쓴다: ' + list.join(' / ') + '. 설명·인사·맺음말을 붙이지 않는다.' +
      (F.hasClaims() ? ' 청구범위는 5-2 원칙으로 `청구항 1. …` 형식 한 줄씩.' : '') + (F.kind() === 'trademark' ? ' 지정상품은 5-4에 따라 류별로 한 줄씩.' : '');
    setBusy(true); msg('#asMsg', '변리사 AI가 쓰는 중입니다…');
    try {
      var out = await ai(system, ctx('초안 쓰기', '[쓸 항목] ' + list.join(', ') + '\n[지시와 의견]\n' + instr), 6000);
      var d = F.parseDraft(out), keep = {}; ids.forEach(function (id) { if (d[id]) keep[id] = d[id]; });
      showDraft(keep); msg('#asMsg', Object.keys(keep).length ? '초안을 받았습니다. 고른 항목을 적용하세요.' : '');
    } catch (e) { msg('#asMsg', F.errText(e), true); } finally { setBusy(false); }
  }
  async function runReview() {
    if (!F.assemble()) { msg('#asMsg', '검토할 내용이 아직 없습니다.', true); return; }
    var system = COMMON + '\n\n[역할] 제5부 5-1의 **검토 요청**이다. 고치지 말고 문제점만 `- [항목] 문제 → 고치는 방향` 목록으로 쓴다. 문제가 없으면 없다고 쓴다.';
    setBusy(true); msg('#asMsg', '변리사 AI가 검토하는 중입니다…');
    try {
      var out = await ai(system, ctx('검토 요청', '[지시와 의견]\n' + ($('#asIn').value.trim() || '(없음)')), 3000);
      $('#asOut').innerHTML = '<div class="rev">' + esc(out) + '</div>'; msg('#asMsg', '검토 의견입니다. 항목은 바뀌지 않았습니다.');
    } catch (e) { msg('#asMsg', F.errText(e), true); } finally { setBusy(false); }
  }
  $('#asRun').addEventListener('click', runDraft);
  $('#asRev').addEventListener('click', runReview);
  $('#asStop').addEventListener('click', stopAll);

  /* ---------- 2. 청구항 구성 ---------- */
  var CL = [];
  function splitClaims(t) {
    var parts = String(t || '').split(/(?:^|\n)\s*청구항\s*\d+\s*[.:)]?\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    return parts;
  }
  function refsOf(t) { var r = [], re = /제\s*(\d+)\s*항/g, m; while ((m = re.exec(t))) r.push(+m[1]); return r; }
  function isDep(t) { return /^\s*(?:제\s*\d+\s*항|청구항\s*\d+)/.test(t) || /^\s*제\s*\d+\s*항/.test(t); }
  function clRender() {
    var h = '';
    CL.forEach(function (t, i) {
      var dep = isDep(t);
      h += '<div class="cl-i"><div class="no">청구항 ' + (i + 1) + '<span class="bd' + (dep ? ' dep' : '') + '">' + (dep ? '종속' : '독립') + '</span></div><textarea rows="3" data-cl="' + i + '" aria-label="청구항 ' + (i + 1) + '">' + esc(t) + '</textarea><button class="btn" type="button" data-cldel="' + i + '" aria-label="청구항 ' + (i + 1) + ' 삭제">삭제</button></div>';
    });
    $('#clList').innerHTML = h || '<p class="hint">청구항이 없습니다. 독립항을 추가하거나 AI에게 제안을 받으세요.</p>';
    clCheck();
  }
  function clCheck() {
    var rows = [], kd = F.kind();
    var cited = {};
    CL.forEach(function (t, i) { var r = refsOf(t); if (r.length > 1) r.forEach(function (n) { cited[n] = (cited[n] || 0) + 1; }); });
    if (!CL.length) { $('#clChk').innerHTML = ''; return; }
    rows.push([!isDep(CL[0]), '청구항 1은 독립항', '첫 항은 다른 항을 인용하지 않는 독립항이어야 합니다.']);
    var bad = [], multiNest = [], draw = [], meth = [];
    CL.forEach(function (t, i) {
      var no = i + 1, r = refsOf(t);
      if (r.some(function (n) { return n >= no; })) bad.push(no);
      if (r.length > 1 && /^\s*제\s*\d+\s*항\s*(?:또는|내지|중)/.test(t) === false && /(?:및|와|과)\s*제\s*\d+\s*항/.test(t)) bad.push(no);
      if (r.length > 1 && CL.some(function (u, j) { var rr = refsOf(u); return j > i && rr.indexOf(no) >= 0 && rr.length > 1; })) multiNest.push(no);
      if (/도면에\s*(도시|표시|나타)|명세서(에|의)\s*기재된?\s*바와\s*같이/.test(t)) draw.push(no);
      if (kd === 'utility' && /방법[.\s]*$/.test(t.replace(/\.\s*$/, '')) ) meth.push(no);
      if ((t.match(/(?:다|한다|이다)\.\s*(?=\S)/g) || []).length) bad.push(no);
    });
    var uniq = function (a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); };
    bad = uniq(bad);
    rows.push([!bad.length, '인용 번호와 문장', bad.length ? '청구항 ' + bad.join(', ') + ': 뒤의 항을 인용했거나 인용 방식(택일)·문장 수가 맞지 않을 수 있습니다.' : '인용은 앞선 항만 가리킵니다.']);
    rows.push([!multiNest.length, '다수종속항의 중첩', multiNest.length ? '청구항 ' + multiNest.join(', ') + ': 다수종속항을 다른 다수종속항이 인용합니다.' : '중첩 없음']);
    rows.push([!draw.length, '도면·설명 인용 표현', draw.length ? '청구항 ' + draw.join(', ') + ': “도면에 도시된 바와 같이” 류는 쓰지 않습니다.' : '없음']);
    if (kd === 'utility') rows.push([!meth.length, '실용신안은 방법 청구항 불가', meth.length ? '청구항 ' + meth.join(', ') + ': 방법 청구항으로 보입니다.' : '방법 청구항 없음']);
    var ind = CL.filter(function (t) { return !isDep(t); }).length;
    rows.push([ind <= 3, '독립항 수', '독립항 ' + ind + '개' + (ind > 3 ? ' — 많으면 발명의 단일성에서 문제가 될 수 있습니다.' : '')]);
    $('#clChk').innerHTML = rows.map(function (r) { return '<li><span class="' + (r[0] ? 'ok' : 'ng') + '">' + (r[0] ? '✓' : '✗') + '</span><span><b>' + esc(r[1]) + '</b> — ' + esc(r[2]) + '</span></li>'; }).join('');
  }
  function clLoad(quiet) {
    if (!F.hasClaims()) return;
    CL = splitClaims(F.get('claims')); clRender();
    if (!quiet) msg('#clMsg', CL.length ? CL.length + '개 항을 불러왔습니다.' : '청구범위 칸이 비어 있습니다.');
  }
  function clSerialize() { return CL.map(function (t, i) { return '청구항 ' + (i + 1) + '. ' + t.replace(/^\s*청구항\s*\d+\s*[.:)]?\s*/, '').trim(); }).join('\n'); }
  $('#clList').addEventListener('input', function (e) {
    var i = e.target.getAttribute('data-cl'); if (i == null) return; CL[+i] = e.target.value;
    var row = e.target.closest('.cl-i'), dep = isDep(e.target.value), bd = row.querySelector('.bd'); bd.textContent = dep ? '종속' : '독립'; bd.classList.toggle('dep', dep); clCheck();
  });
  $('#clList').addEventListener('click', function (e) {
    var d = e.target.closest('[data-cldel]'); if (!d) return; CL.splice(+d.getAttribute('data-cldel'), 1); clRender();
  });
  $('#clAdd').addEventListener('click', function () { CL.push(''); clRender(); var t = document.querySelector('[data-cl="' + (CL.length - 1) + '"]'); if (t) t.focus(); });
  $('#clDep').addEventListener('click', function () { CL.push('제1항에 있어서, '); clRender(); var t = document.querySelector('[data-cl="' + (CL.length - 1) + '"]'); if (t) t.focus(); });
  $('#clLoad').addEventListener('click', function () { clLoad(false); });
  $('#clApply').addEventListener('click', function () {
    var list = CL.filter(function (t) { return t.trim(); }); if (!list.length) { msg('#clMsg', '반영할 청구항이 없습니다.', true); return; }
    CL = list; F.set('claims', clSerialize()); F.refresh(); clRender(); msg('#clMsg', '청구범위 단계에 ' + CL.length + '개 항을 반영했습니다.');
  });
  $('#clAI').addEventListener('click', async function () {
    var instr = $('#asIn').value.trim();
    var system = COMMON + '\n\n[역할] 제5부 5-2에 따라 **청구항만** 제안한다. `【청구범위】` 제목 아래 `청구항 1. …` 형식으로 한 줄에 한 항씩, 다른 말은 쓰지 않는다. 입력자가 항 수를 말하지 않았으면 독립항 1개와 종속항 4~6개로 한다.';
    setBusy(true); msg('#clMsg', '변리사 AI가 청구항을 짜는 중입니다…');
    try {
      var out = await ai(system, ctx('청구항 제안', '[지시와 의견]\n' + (instr || '(없음 — 현재 명세서의 내용에 맞게)')), 4000);
      var d = F.parseDraft(out), t = d.claims || F.parseDraft('【청구범위】\n' + out).claims || '';
      var list = splitClaims(t); if (!list.length) throw new Error('청구항을 받지 못했습니다. 지시를 더 구체적으로 적어 다시 해 보세요.');
      CL = list; clRender(); msg('#clMsg', list.length + '개 항을 제안받았습니다. 고친 뒤 ‘청구범위에 반영’을 누르세요.');
    } catch (e) { msg('#clMsg', F.errText(e), true); } finally { setBusy(false); }
  });

  /* ---------- 3. 도면과 도면 부호 ---------- */
  var OK_EL = 'svg g line polyline polygon rect circle ellipse path text tspan defs marker title desc'.split(' ');
  var OK_AT = 'viewBox xmlns x y x1 y1 x2 y2 cx cy r rx ry width height points d fill stroke stroke-width stroke-dasharray stroke-linecap stroke-linejoin transform font-size font-family text-anchor dominant-baseline marker-end marker-start id orient refX refY markerWidth markerHeight markerUnits'.split(' ');
  /* AI 가 준 SVG 를 허용한 요소·속성만 남겨 다시 쓴다(스크립트·외부 주소·이벤트·이미지 불가). 실패하면 ''. */
  function sanitizeSvg(src) {
    try {
      src = String(src || ''); if (src.length > 20000) return '';
      var doc = new DOMParser().parseFromString(src, 'image/svg+xml');
      if (doc.getElementsByTagName('parsererror').length) return '';
      var root = doc.documentElement; if (!root || root.localName !== 'svg') return '';
      var ids = {}; Array.prototype.forEach.call(doc.querySelectorAll('[id]'), function (e) { ids[e.getAttribute('id')] = 1; });
      (function walk(el) {
        Array.prototype.slice.call(el.children).forEach(function (c) {
          if (OK_EL.indexOf(c.localName) < 0) { c.parentNode.removeChild(c); return; }
          walk(c);
        });
        Array.prototype.slice.call(el.attributes).forEach(function (a) {
          var n = a.name, v = a.value;
          if (n === 'xmlns') return;
          if (OK_AT.indexOf(n) < 0 || /^on/i.test(n)) { el.removeAttribute(n); return; }
          if (/javascript:|data:|expression\(|@import|<|&#/i.test(v)) { el.removeAttribute(n); return; }
          if (/url\(/i.test(v) && !/^url\(#[\w-]+\)$/.test(v.trim())) el.removeAttribute(n);
        });
      })(root);
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', '0 0 640 420');
      root.removeAttribute('width'); root.removeAttribute('height');
      return new XMLSerializer().serializeToString(root);
    } catch (e) { return ''; }
  }
  var FIGS = [];
  function svgNos(svg) {
    var out = [], re = /<text[^>]*>([^<]*)<\/text>/g, m;
    while ((m = re.exec(svg))) { var t = m[1].trim(); if (/^(?:\d{1,3}|S\d{2,3})$/.test(t) && out.indexOf(t) < 0) out.push(t); }
    return out;
  }
  function figsRender() {
    $('#dwFigs').innerHTML = FIGS.map(function (f, i) {
      return '<figure>' + f.svg + '<figcaption><input type="text" data-fn="' + i + '" value="' + esc(f.name) + '" aria-label="도면 이름 ' + (i + 1) + '" maxlength="40"><button class="btn" type="button" data-fdl="' + i + '">SVG 저장</button><button class="btn" type="button" data-fdel="' + i + '">삭제</button></figcaption></figure>';
    }).join('');
  }
  $('#dwFigs').addEventListener('input', function (e) { var i = e.target.getAttribute('data-fn'); if (i != null) FIGS[+i].name = e.target.value; });
  $('#dwFigs').addEventListener('click', function (e) {
    var d = e.target.closest('[data-fdel]'), s = e.target.closest('[data-fdl]');
    if (d) { FIGS.splice(+d.getAttribute('data-fdel'), 1); figsRender(); }
    if (s) {
      var f = FIGS[+s.getAttribute('data-fdl')], url = URL.createObjectURL(new Blob([f.svg], { type: 'image/svg+xml' })), a = document.createElement('a');
      a.href = url; a.download = 'kintel-' + (f.name.replace(/[^0-9A-Za-z가-힣]+/g, '-') || 'figure') + '.svg'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }
  });
  function symLines() {
    return $('#dwSym').value.split('\n').map(function (l) { var m = /^\s*(S?\d{1,3})\s*[:：.\-]\s*(.+?)\s*$/.exec(l); return m ? { no: m[1], name: m[2] } : null; }).filter(Boolean);
  }
  function jsonOf(t) {
    t = String(t || '').replace(/```(?:json)?/g, ''); var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('도면 응답을 읽지 못했습니다. 다시 시도하세요.');
    return JSON.parse(t.slice(a, b + 1));
  }
  $('#dwRun').addEventListener('click', async function () {
    var instr = $('#dwIn').value.trim() || $('#asIn').value.trim(); if (!instr) { msg('#dwMsg', '그릴 도면을 먼저 적어 주세요.', true); return; }
    var system = COMMON + '\n\n[역할] 제5부 5-3에 따라 **도면 초안**을 만든다. 출력은 JSON 객체 하나뿐이다(앞뒤 설명·코드블록 금지): {"figures":[{"name":"도 1","kind":"분해 사시도","desc":"도 1은 …이다.","svg":"<svg …>…</svg>"}],"symbols":[{"no":"10","name":"셀"}],"note":"한 줄"}. 도면은 최대 4개, svg 한 개는 5000자 이하, JSON 문자열 안의 따옴표는 이스케이프하거나 svg 속성에 작은따옴표를 쓴다. 부호는 도면의 `<text>`에 숫자만 넣고 symbols와 일치시킨다. ' + (F.kind() === 'design' ? '디자인이므로 부호는 쓰지 않고 symbols는 빈 배열로 한다.' : '');
    setBusy(true); msg('#dwMsg', '변리사 AI가 도면을 그리는 중입니다…');
    try {
      var out = await ai(system, ctx('도면 초안', '[그릴 도면]\n' + instr), 9000), j = jsonOf(out), n = 0, dropped = 0;
      FIGS = [];
      (j.figures || []).slice(0, 4).forEach(function (f, i) {
        var svg = sanitizeSvg(f && f.svg); if (!svg) { dropped++; return; }
        FIGS.push({ name: String(f.name || '도 ' + (i + 1)).slice(0, 40), kind: String(f.kind || '').slice(0, 40), desc: String(f.desc || '').slice(0, 200), svg: svg }); n++;
      });
      if (j.symbols && j.symbols.length) $('#dwSym').value = j.symbols.filter(function (s) { return s && /^S?\d{1,3}$/.test(String(s.no)); }).map(function (s) { return s.no + ': ' + String(s.name || '').slice(0, 40); }).join('\n');
      figsRender();
      msg('#dwMsg', n ? n + '개 도면 초안을 받았습니다(개념도 — 치수·축척은 정확하지 않습니다).' + (dropped ? ' 안전하지 않거나 깨진 ' + dropped + '개는 버렸습니다.' : '') + (j.note ? ' ' + String(j.note).slice(0, 120) : '') : '쓸 수 있는 도면을 받지 못했습니다.', !n);
    } catch (e) { msg('#dwMsg', F.errText(e), true); } finally { setBusy(false); }
  });
  $('#dwSymApply').addEventListener('click', function () {
    var L = symLines(); if (!L.length) { msg('#dwMsg', '부호표가 비어 있거나 “10: 셀” 형식이 아닙니다.', true); return; }
    if (!F.set('symbols', L.map(function (x) { return x.no + ': ' + x.name; }).join('\n'))) { msg('#dwMsg', '이 출원 종류에는 ‘부호의 설명’ 단계가 없습니다.', true); return; }
    F.refresh(); msg('#dwMsg', '‘부호의 설명’에 ' + L.length + '개를 반영했습니다.');
  });
  $('#dwDescApply').addEventListener('click', function () {
    if (!FIGS.length) { msg('#dwMsg', '도면이 없습니다.', true); return; }
    var t = FIGS.map(function (f) { return f.desc && f.desc.indexOf(f.name) === 0 ? f.desc : f.name + '은 ' + (f.kind || '도면') + '이다.'; }).join('\n');
    F.set('drawings', t); F.refresh(); msg('#dwMsg', '‘' + (F.kind() === 'design' ? '도면 구성' : '도면의 간단한 설명') + '’에 반영했습니다.');
  });
  $('#dwChk').addEventListener('click', function () {
    var tab = symLines().map(function (x) { return x.no; }), inSvg = [], inText = [], all = F.steps().filter(function (s) { return s.id !== 'symbols'; }).map(function (s) { return F.get(s.id); }).join('\n'), m, re = /\((S?\d{1,3})\)/g;
    FIGS.forEach(function (f) { svgNos(f.svg).forEach(function (n) { if (inSvg.indexOf(n) < 0) inSvg.push(n); }); });
    while ((m = re.exec(all))) if (inText.indexOf(m[1]) < 0) inText.push(m[1]);
    var minus = function (a, b) { return a.filter(function (x) { return b.indexOf(x) < 0; }); }, rows = [];
    if (FIGS.length) { var a = minus(inSvg, tab); rows.push([!a.length, '도면에 있고 부호표에 없는 부호', a.length ? a.join(', ') : '없음']); var b = minus(tab, inSvg); rows.push([!b.length, '부호표에 있고 도면에 없는 부호', b.length ? b.join(', ') : '없음']); }
    var c = minus(inText, tab); rows.push([!c.length, '본문·청구항 괄호 부호가 부호표에 없음', c.length ? c.join(', ') : '없음']);
    var d = FIGS.length ? minus(inText, inSvg) : []; if (FIGS.length) rows.push([!d.length, '본문 부호가 도면에 없음', d.length ? d.join(', ') : '없음']);
    if (!tab.length && !inText.length && !FIGS.length) rows = [[true, '점검할 부호가 없습니다', '도면 초안을 만들거나 부호표를 적으세요.']];
    $('#dwRes').innerHTML = rows.map(function (r) { return '<li><span class="' + (r[0] ? 'ok' : 'ng') + '">' + (r[0] ? '✓' : '✗') + '</span><span><b>' + esc(r[1]) + '</b> — ' + esc(r[2]) + '</span></li>'; }).join('');
  });

  /* ---------- 4. 나비웹 도우미 입력창 ---------- */
  $('#agPut').addEventListener('click', function () {
    var t = $('#agBox').value, d = F.parseDraft(t), n = 0;
    if (!/【[^】]+】/.test(t)) { msg('#agMsg', '【기술분야】처럼 대괄호 제목이 있는 글이어야 합니다.', true); return; }
    Object.keys(d).forEach(function (id) { if (F.set(id, d[id])) n++; });
    F.refresh(); fillScope(); clLoad(true); msg('#agMsg', n ? n + '개 항목에 넣었습니다.' : '이 출원 종류에 맞는 항목 제목을 찾지 못했습니다.', !n);
  });

  /* 출원 종류가 바뀌면 보조 칸도 그 종류에 맞게 */
  function sync() {
    var k = F.kind();
    fillScope(); DRAFT = {}; $('#asOut').innerHTML = '';
    $('#clTool').hidden = !F.hasClaims(); $('#dwTool').hidden = k === 'trademark';
    var ex = document.querySelector('[data-asex="3"]'); if (ex) ex.hidden = k !== 'trademark';
    var ex1 = document.querySelector('[data-asex="1"]'); if (ex1) ex1.hidden = !F.hasClaims();
    clLoad(true);
    $('#dwSymApply').hidden = k === 'design';
    var dd = $('#dwDescApply'); if (dd) dd.textContent = k === 'design' ? '‘도면 구성’에 반영' : '‘도면의 간단한 설명’에 반영';
  }
  F.onKind(sync); sync();
  window.KintelAssist = { sanitizeSvg: sanitizeSvg, splitClaims: splitClaims, refsOf: refsOf, svgNos: svgNos, sync: sync };
})();
