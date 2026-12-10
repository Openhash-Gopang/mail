/* K-Law 재판 티켓·서명(가상 모드) — 한 당사자가 티켓을 열고 상대방에게 메일 링크를 보내면, 상대방이 로그인해 같은 사건에 들어와 서명한다.
   서명은 이 기기의 서명 키(ECDSA P-256, 내보낼 수 없는 키로 IndexedDB 에 보관)로 하며, 지금은 '시험용·법적 효력 없음'이다. (2026-12-10)
   워커: /ticket/* (ops/klaw-court/worker.js). 자체 완결 모듈 — 페이지의 #ov(사건 개요)·#url(워커 주소)만 참고한다. */
(function () {
'use strict';
var DEFAULT_URL = 'https://naviweb-klaw-court.tensor-city.workers.dev', PROXY = 'https://hondi-proxy.tensor-city.workers.dev', PAGE = 'https://naviweb.kr/manual/naviweb-klaw.html';
var $ = function (s, r) { return (r || document).querySelector(s); };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function loginToken() {
  try { var m = document.cookie.match(/(?:^|;\s*)hondi_pvt=([^;]*)/); if (m) return decodeURIComponent(m[1]); } catch (e) { /* 아래로 */ }
  try { var K = window.parent && window.parent.KAuth; if (K && K.getToken) return K.getToken() || ''; } catch (e) { /* 다른 출처 */ }
  return '';
}
function base() { var u = $('#url'); return ((u && u.value) || DEFAULT_URL).trim().replace(/\/+$/, ''); }
async function api(path, body, method) {
  var h = { 'content-type': 'application/json' }, lt = loginToken(); if (lt) h['x-navi-token'] = encodeURIComponent(lt);
  var r = await fetch(base() + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined });
  var j = await r.json().catch(function () { return {}; }); return { ok: r.ok && j.ok !== false, status: r.status, j: j };
}
var ERR = { unauthorized: '나비웹 로그인이 확인되지 않습니다. 로그인한 뒤 새로 고침하세요.', tickets_unavailable: '티켓 저장소가 아직 연결되지 않았습니다(관리자: 워커에 KLAW_TICKETS 연결 필요).', mail_mismatch: '이 링크는 다른 메일 주소로 보낸 초대입니다. 초대받은 메일 주소의 계정으로 로그인하세요.', invite_invalid: '초대 링크가 만료되었거나 이미 사용되었습니다. 상대방에게 다시 보내 달라고 하세요.', not_member: '이 티켓의 당사자가 아닙니다.', bad_invitee_mail: '상대방 메일 주소를 확인하세요.', invitee_is_self: '본인 주소로는 초대할 수 없습니다.', bad_overview: '사건 개요를 10자 이상 적어 주세요.', mediator_not_neutral: '조정인은 당사자와 다른 중립 변호사여야 합니다.', statements_missing: '양쪽 진술이 모두 있어야 서명할 수 있습니다.', counterpart_not_joined: '상대방이 아직 입장하지 않았습니다.', statements_locked: '서명이 시작된 뒤에는 진술을 고칠 수 없습니다.', pledge_required: '서약에 체크해야 서명할 수 있습니다.', already_signed: '이미 서명했습니다.', key_changed: '이 티켓에 처음 서명한 기기와 다른 기기입니다. 처음 서명한 기기에서 서명하세요.', ticket_closed: '닫힌 티켓입니다.', bad_signature: '서명 검증에 실패했습니다.', proposal_missing: '판결안(조정안)이 아직 올라오지 않았습니다.', s1_required: '절차 합의 서명이 먼저입니다.', s2_required: '조정인 선임 서명이 먼저입니다.', binding_mode_disabled: '실제 효력(구속) 모드는 아직 열려 있지 않습니다.' };
function eText(o) { return ERR[o.j && o.j.error] || (o.status === 401 ? ERR.unauthorized : '오류 ' + o.status + (o.j && o.j.error ? ' (' + o.j.error + ')' : '')); }
var STATUS = { open: '상대방 입장 대기', joined: '진술 작성 중', s1_one: '절차 합의 서명 1/2', trial: '재판 진행(판결안 대기)', s2_one: '조정인 선임 서명 1/2', mediation: '조정인 조정 중', proposal: '판결안 수락 대기', s3_one: '수락 서명 1/2', cooloff: '냉각기간(철회 가능)', agreed: '합의 확정', withdrawn: '철회됨', expired: '기한 만료' };
var ROLE = { P: '원고', D: '피고', M: '조정인' };

// ── 서명 키(이 기기, 내보낼 수 없는 개인키) ──
function idb() { return new Promise(function (ok, no) { var q = indexedDB.open('naviweb_klaw_ticket', 1); q.onupgradeneeded = function () { q.result.createObjectStore('k'); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }
async function idbGet(k) { var d = await idb(); return new Promise(function (ok, no) { var r = d.transaction('k').objectStore('k').get(k); r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
async function idbSet(k, v) { var d = await idb(); return new Promise(function (ok, no) { var t = d.transaction('k', 'readwrite'); t.objectStore('k').put(v, k); t.oncomplete = ok; t.onerror = function () { no(t.error); }; }); }
async function deviceKey() {
  var K = await idbGet('sign');
  if (!K) { K = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']); await idbSet('sign', K); }
  var pj = await crypto.subtle.exportKey('jwk', K.publicKey); return { priv: K.privateKey, pub: { kty: 'EC', crv: 'P-256', x: pj.x, y: pj.y } };
}
function b64(buf) { var s = ''; new Uint8Array(buf).forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }

var V = { me: null, mine: [], cur: null, view: null, busy: '', msg: '', msgBad: false, timer: 0, form: { role: 'P', track: 'direct' } };
function say(t, bad) { V.msg = t || ''; V.msgBad = !!bad; }

// ── 입장 링크: #kticket=<id>.<token> ──
async function handleEntry() {
  var m = /[#&]kticket=([A-Za-z0-9-]+)\.([0-9a-f]+)/.exec(location.hash || ''); if (!m) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ }
  var o = await api('/ticket/join', { id: m[1], token: m[2] });
  if (o.ok) { V.cur = o.j.ticket.id; V.view = o.j; say('티켓에 입장했습니다. 이제 ' + ROLE[o.j.me.role] + '(으)로 참여합니다.'); } else say(eText(o), true);
}
async function loadMine() { var o = await api('/ticket/mine'); if (o.ok) V.mine = o.j.tickets; else if (o.status !== 401) say(eText(o), true); return o; }
async function loadCur() { if (!V.cur) return; var o = await api('/ticket/get?id=' + encodeURIComponent(V.cur)); if (o.ok) V.view = o.j; else say(eText(o), true); }
async function refresh() { await loadMine(); await loadCur(); draw(); }

// ── 조작 ──
function nextKind(v) {
  var t = v.ticket, r = v.me.role, sg = v.signatures; if (r !== 'P' && r !== 'D') return '';
  if (['withdrawn', 'expired', 'agreed', 'cooloff'].indexOf(t.status) >= 0) return '';
  if (!sg.S1[r]) return (t.parties.P.joined && t.parties.D.joined && v.statements.P && v.statements.D) ? 'S1' : '';
  if (t.track === 'counsel' && !sg.S2[r]) return t.mediator ? 'S2' : '';
  if (t.proposal && !sg.S3[r]) return (t.track === 'counsel' && !(sg.S2.P && sg.S2.D)) ? '' : 'S3';
  return '';
}
async function createTicket() {
  var f = V.form, ov = (($('#tkOv') || {}).value || '').trim(), mail = (($('#tkMail') || {}).value || '').trim(), med = (($('#tkMed') || {}).value || '').trim(), title = (($('#tkTitle') || {}).value || '').trim();
  if (V.busy) return; V.busy = 'create'; say(''); draw();
  var o = await api('/ticket/create', { role: f.role, track: f.track, inviteeMail: mail, mediator: med, overview: ov, title: title });
  V.busy = '';
  if (!o.ok) { say(eText(o), true); draw(); return; }
  V.cur = o.j.id; var link = PAGE + '#kticket=' + o.j.id + '.' + o.j.inviteToken;
  await loadMine(); await loadCur();
  var me = ROLE[f.role], other = ROLE[f.role === 'P' ? 'D' : 'P'];
  var s = await sendMail(mail, '[K-Law 가상 재판] ' + me + ' 쪽이 재판 티켓에 초대했습니다', me + ' 쪽이 K-Law 가상 재판 티켓을 열고 ' + other + '(으)로 초대했습니다.\n\n아래 링크를 열고 이 메일 주소의 나비웹 계정으로 로그인하면 같은 사건 화면에 들어옵니다. 링크는 ' + new Date(o.j.expiresAt).toLocaleDateString('ko-KR') + '까지 한 번만 쓸 수 있고, 사건 내용은 링크에 담겨 있지 않습니다.\n\n' + link + '\n\n※ 지금은 시험용(가상) 모드로, 서명은 법적 효력이 없습니다.');
  V.lastLink = link;
  say(s ? '티켓을 열고 초대 메일을 보냈습니다.' : '티켓은 열렸지만 초대 메일을 보내지 못했습니다. 아래 링크를 상대방에게 직접 전달하세요(' + link + ').', !s); draw();
}
async function sendMail(to, subject, text) {
  try {
    var r = await fetch(PROXY + '/mail/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone_verify_token: loginToken(), to: to, subject: subject, text: text }) });
    return r.ok;
  } catch (e) { return false; }
}
async function simple(path, body, okMsg) { if (V.busy) return; V.busy = path; say(''); draw(); var o = await api(path, body); V.busy = ''; if (o.ok) { V.view = o.j; say(okMsg || '', false); await loadMine(); } else say(eText(o), true); draw(); }
async function sign(kind) {
  if (V.busy) return; var pl = $('#tkPledge'); if (!pl || !pl.checked) { say(ERR.pledge_required, true); draw(); return; }
  V.busy = 'sign'; say(''); draw();
  try {
    var p = await api('/ticket/sign-payload?id=' + encodeURIComponent(V.cur) + '&kind=' + kind); if (!p.ok) throw { o: p };
    var K = await deviceKey(), sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, K.priv, new TextEncoder().encode(p.j.canonical));
    var o = await api('/ticket/sign', { id: V.cur, kind: kind, pledge: true, pubkey: K.pub, signature: b64(sig) }); if (!o.ok) throw { o: o };
    V.view = o.j; say('서명했습니다(시험용 · 법적 효력 없음).'); await loadMine();
  } catch (e) { say(e && e.o ? eText(e.o) : '서명 키를 쓸 수 없습니다(' + ((e && e.message) || e) + ').', true); }
  V.busy = ''; draw();
}
async function pledgeFor(kind) { var p = await api('/ticket/sign-payload?id=' + encodeURIComponent(V.cur) + '&kind=' + kind); return p.ok ? p.j.pledge : ''; }

// ── 화면 ──
var CSS = '#tk{margin:0 0 24px;border:1px solid #c4c7c5;border-radius:16px;background:#f8fafd;padding:16px 20px;color:#1f1f1f}#tk h2{font:500 18px/26px inherit;margin:0 0 4px}#tk .sub{color:#444746;margin:0 0 12px}#tk .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}#tk label{font-weight:500}#tk input[type=text],#tk input[type=email],#tk textarea,#tk select{font:inherit;padding:8px 12px;border:1px solid #c4c7c5;border-radius:8px;background:#fff;max-width:100%}#tk textarea{width:100%;min-height:84px}#tk .btn2{height:40px;padding:0 20px;border-radius:100px;border:1px solid #c4c7c5;background:#fff;color:#0b57d0;font:500 14px/20px inherit;cursor:pointer}#tk .btn2.pri{background:#0b57d0;color:#fff;border-color:#0b57d0}#tk .btn2:disabled{opacity:.45;cursor:not-allowed}#tk .sg{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}#tk .sgc{border:1px solid #c4c7c5;border-radius:12px;background:#fff;padding:12px 16px}#tk .sgc.me{border-color:#0b57d0}#tk .sgc b{display:block;margin-bottom:4px}#tk .ok{color:#146c2e}#tk .bad{color:#b3261e}#tk .tag{display:inline-block;padding:2px 10px;border-radius:100px;background:#e8f0fe;color:#0b57d0;font-size:12px}#tk .tag.v{background:#fef7e0;color:#7a4f00}#tk .note{font-size:13px;color:#444746}#tk .pl{background:#fff;border:1px solid #c4c7c5;border-radius:8px;padding:10px 12px;margin:8px 0;font-size:13px}#tk .stm{white-space:pre-wrap;background:#fff;border:1px solid #e1e3e1;border-radius:8px;padding:8px 12px;max-height:200px;overflow:auto}#tk ul{margin:4px 0;padding-left:20px}@media(max-width:760px){#tk .sg{grid-template-columns:1fr}}';
function fp(x) { return x ? esc(String(x).slice(0, 8)) : ''; }
function drawCreate() {
  var f = V.form, ov = $('#ov'), pre = (($('#tkOv') || {}).value) || (ov && ov.value) || '';
  var other = f.role === 'P' ? '피고' : '원고';
  return '<h2>재판 티켓 열기 <span class="tag v">시험용 · 효력 없음</span></h2><p class="sub">한 당사자가 티켓을 열고 상대방에게 메일로 초대 링크를 보내면, 상대방이 로그인해 같은 사건에 들어옵니다. 두 당사자가 각자 서명해야 판결 결과를 수락한 것이 됩니다.</p>' +
    '<div class="row"><label>나는</label><select id="tkRole"><option value="P"' + (f.role === 'P' ? ' selected' : '') + '>원고(P)</option><option value="D"' + (f.role === 'D' ? ' selected' : '') + '>피고(D)</option></select>' +
    '<label>진행 방식</label><select id="tkTrack"><option value="direct"' + (f.track === 'direct' ? ' selected' : '') + '>방식 1 · 당사자 합의(변호사 없음, 무료)</option><option value="counsel"' + (f.track === 'counsel' ? ' selected' : '') + '>방식 2 · 변호사 조정(추가 비용)</option></select></div>' +
    '<div class="row"><label for="tkMail">' + other + ' 메일</label><input type="email" id="tkMail" size="30" placeholder="상대방의 나비웹 메일 주소" value="' + esc((($('#tkMail') || {}).value) || '') + '">' +
    (f.track === 'counsel' ? '<label for="tkMed">조정인 메일</label><input type="email" id="tkMed" size="30" placeholder="중립 변호사의 메일(나중에 지정 가능)" value="' + esc((($('#tkMed') || {}).value) || '') + '">' : '') + '</div>' +
    '<div class="row"><label for="tkTitle">제목</label><input type="text" id="tkTitle" size="40" maxlength="80" placeholder="예: 중고 거래 대금 분쟁" value="' + esc((($('#tkTitle') || {}).value) || '') + '"></div>' +
    '<label for="tkOv">사건 개요(두 당사자에게 똑같이 보입니다)</label><textarea id="tkOv" maxlength="20000" placeholder="아래 ‘사건 개요’에 쓴 내용이 있으면 자동으로 채워집니다.">' + esc(pre) + '</textarea>' +
    '<div class="row"><button class="btn2 pri" id="tkCreate" type="button"' + (V.busy ? ' disabled' : '') + '>티켓 열고 초대 메일 보내기</button></div>';
}
function sigCard(v, r) {
  var s1 = v.signatures.S1[r], s2 = v.signatures.S2[r], s3 = v.signatures.S3[r], mine = v.me.role === r, k = mine ? nextKind(v) : '', t = v.ticket;
  var line = function (n, x, label) { return '<div class="' + (x ? 'ok' : '') + '">' + (x ? '✓ ' : '· ') + label + (x ? ' · ' + new Date(x.at).toLocaleString('ko-KR') + ' · 키 ' + fp(x.keyFp) : '') + '</div>'; };
  var names = { S1: '절차 합의 서명', S2: '조정인 선임 서명', S3: '판결안 수락 서명' };
  return '<div class="sgc' + (mine ? ' me' : '') + '"><b>' + ROLE[r] + (mine ? ' (나)' : '') + ' · ' + (t.parties[r].joined ? esc(t.parties[r].mail || '입장함') : '<span class="bad">입장 대기 ' + esc(t.parties[r].mail) + '</span>') + '</b>' +
    line(1, s1, '절차 합의(S1)') + (t.track === 'counsel' ? line(2, s2, '조정인 선임(S2)') : '') + line(3, s3, '판결안 수락(S3)') +
    (mine ? '<div class="row"><button class="btn2 pri" data-sign="' + k + '"' + ((!k || V.busy) ? ' disabled' : '') + '>' + (k ? ROLE[r] + ' 서명 — ' + names[k] : '지금 할 서명 없음') + '</button></div>' : '') + '</div>';
}
function drawTicket() {
  var v = V.view, t = v.ticket, r = v.me.role, party = r === 'P' || r === 'D', k = party ? nextKind(v) : '', locked = !!(v.signatures.S1.P || v.signatures.S1.D);
  var st = v.statements, h = '<h2>' + esc(t.title || '재판 티켓') + ' <span class="tag">' + esc(STATUS[t.status] || t.status) + '</span> <span class="tag v">시험용 · 법적 효력 없음</span></h2>' +
    '<p class="sub">티켓 ' + esc(t.id) + ' · ' + (t.track === 'counsel' ? '방식 2(변호사 조정) · 조정인 ' + esc(t.mediator || '미지정') : '방식 1(당사자 합의)') + ' · 내 역할 ' + esc(ROLE[r] || '참관') + '</p>' +
    '<div class="sg">' + sigCard(v, 'P') + sigCard(v, 'D') + '</div>';
  if (k) h += '<div class="pl"><label><input type="checkbox" id="tkPledge"> <span id="tkPledgeT">서약을 불러오는 중…</span></label><div class="note">서약에 체크해야 위 서명 버튼이 서명을 남깁니다. 서명은 이 기기에 보관된 서명 키로 합니다.</div></div>';
  if (t.status === 'cooloff') h += '<p class="note">양쪽이 수락했습니다. ' + new Date(t.cooloffUntil).toLocaleString('ko-KR') + '까지 철회할 수 있고, 그때까지 철회하지 않으면 확정됩니다(시험용이므로 효력은 없습니다).</p>';
  h += '<h2 style="font-size:16px">사건 개요 <span class="note">(해시 ' + fp(t.overviewHash) + ')</span></h2><div class="stm">' + esc(t.overview) + '</div>';
  h += '<h2 style="font-size:16px;margin-top:12px">당사자 진술</h2>';
  ['P', 'D'].forEach(function (x) {
    var mine = r === x, s = st[x];
    h += '<div class="note">' + ROLE[x] + (mine ? ' (나)' : '') + (s ? ' · 해시 ' + fp(s.hash) : ' · 미작성') + '</div>';
    if (mine && !locked) h += '<textarea id="tkSt" maxlength="8000" placeholder="내 입장·주장·증거 요지를 적어 주세요. 두 당사자가 서명하기 전까지 고칠 수 있습니다.">' + esc(s ? s.text : '') + '</textarea><div class="row"><button class="btn2" id="tkStSave" type="button"' + (V.busy ? ' disabled' : '') + '>진술 저장</button></div>';
    else if (s && (mine || locked || (st.P && st.D))) h += '<div class="stm">' + esc(s.text) + '</div>';
    else if (s) h += '<div class="note">상대방이 진술을 작성했습니다(서명 단계에서 공개됩니다).</div>';
  });
  if (r === 'P' || r === 'D' || (r === 'M' && t.track === 'counsel')) {
    var canProp = t.track === 'counsel' ? r === 'M' : party, ready = v.signatures.S1.P && v.signatures.S1.D && (t.track !== 'counsel' || (v.signatures.S2.P && v.signatures.S2.D)), pr = t.proposal;
    h += '<h2 style="font-size:16px;margin-top:12px">' + (t.track === 'counsel' ? '조정안' : '판결안(가상 재판 결과)') + '</h2>';
    if (pr) h += '<div class="note">' + ROLE[pr.by] + '이(가) 올림 · 해시 ' + fp(pr.hash) + '</div><div class="stm">' + esc(pr.text) + '</div>';
    if (canProp && ready && !(v.signatures.S3.P || v.signatures.S3.D) && ['withdrawn', 'expired'].indexOf(t.status) < 0)
      h += '<textarea id="tkPr" maxlength="120000" placeholder="' + (t.track === 'counsel' ? '조정인이 확정한 조정안을 적어 주세요.' : '가상 재판의 최종 판결문(결론과 이유)을 붙여 넣으세요. 위 재판 화면의 결과를 복사해 올립니다.') + '"></textarea><div class="row"><button class="btn2" id="tkPrSave" type="button"' + (V.busy ? ' disabled' : '') + '>' + (pr ? '다시 올리기' : '올리기') + '</button></div>';
    else if (!pr) h += '<div class="note">' + (ready ? '아직 올라오지 않았습니다.' : '절차 합의' + (t.track === 'counsel' ? '·조정인 선임' : '') + ' 서명이 끝나면 올릴 수 있습니다.') + '</div>';
  }
  if (t.track === 'counsel' && party && !t.mediator && !(v.signatures.S2.P || v.signatures.S2.D)) h += '<div class="row"><label for="tkMedSet">조정인 메일</label><input type="email" id="tkMedSet" size="30"><button class="btn2" id="tkMedSave" type="button">조정인 지정</button></div>';
  if (party && ['withdrawn', 'expired', 'agreed'].indexOf(t.status) < 0) h += '<div class="row"><button class="btn2" id="tkWd" type="button"' + (V.busy ? ' disabled' : '') + '>티켓 철회(내가 그만둠)</button></div>';
  return h + '<div class="row"><button class="btn2" id="tkBack" type="button">← 티켓 목록·새 티켓</button></div>';
}
function draw() {
  var root = $('#tk'); if (!root) return; var keepSt = ($('#tkSt') || {}).value;
  var h = '';
  if (V.view && V.cur) h = drawTicket();
  else {
    h = drawCreate();
    if (V.mine.length) h += '<h2 style="font-size:16px;margin-top:16px">내 티켓</h2><ul>' + V.mine.map(function (x) { return '<li><a href="#" data-open="' + esc(x.id) + '">' + esc(x.title || x.id) + '</a> · ' + esc(ROLE[x.role] || '') + ' · ' + esc(STATUS[x.status] || x.status) + '</li>'; }).join('') + '</ul>';
  }
  if (V.msg) h += '<p class="' + (V.msgBad ? 'bad' : 'ok') + '" role="status">' + esc(V.msg) + '</p>';
  if (V.lastLink && V.view && V.view.me.role && V.view.ticket.status === 'open') h += '<div class="note">메일이 닿지 않으면 이 링크를 상대방에게 직접 전달하세요(한 번만 쓸 수 있습니다): <code>' + esc(V.lastLink) + '</code></div>';
  root.innerHTML = h;
  if (keepSt != null && $('#tkSt') && !V.justSaved) $('#tkSt').value = keepSt;
  var pt = $('#tkPledgeT'); if (pt && V.view) { var k = nextKind(V.view); if (k) pledgeFor(k).then(function (t) { var e = $('#tkPledgeT'); if (e) e.textContent = t || '서약을 불러오지 못했습니다.'; }); }
}
function on(e) {
  var tg = e.target, c = tg.closest && tg.closest('button,a'); if (!c) return;
  if (c.getAttribute('data-sign')) return sign(c.getAttribute('data-sign'));
  if (c.getAttribute('data-open')) { e.preventDefault(); V.cur = c.getAttribute('data-open'); say(''); return loadCur().then(draw); }
  if (c.id === 'tkCreate') return createTicket();
  if (c.id === 'tkBack') { V.cur = null; V.view = null; V.lastLink = ''; say(''); return draw(); }
  if (c.id === 'tkStSave') { V.justSaved = true; return simple('/ticket/statement', { id: V.cur, text: $('#tkSt').value }, '진술을 저장했습니다.').then(function () { V.justSaved = false; }); }
  if (c.id === 'tkPrSave') return simple('/ticket/proposal', { id: V.cur, text: $('#tkPr').value }, '올렸습니다. 이제 양쪽이 수락 서명을 할 수 있습니다.');
  if (c.id === 'tkMedSave') return simple('/ticket/mediator', { id: V.cur, mediator: $('#tkMedSet').value }, '조정인을 지정했습니다.');
  if (c.id === 'tkWd') { if (confirm('이 티켓을 철회할까요? 상대방에게도 철회로 보입니다.')) return simple('/ticket/withdraw', { id: V.cur }, '철회했습니다.'); }
}
function onChange(e) {
  if (e.target.id === 'tkRole') { V.form.role = e.target.value; draw(); }
  if (e.target.id === 'tkTrack') { V.form.track = e.target.value; draw(); }
}
async function init() {
  var host = document.querySelector('main'), h1 = $('#pgh'); if (!host || $('#tk')) return;
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  var root = document.createElement('section'); root.id = 'tk'; root.setAttribute('aria-label', '재판 티켓·서명');
  if (h1 && h1.parentNode === host) h1.insertAdjacentElement('afterend', root); else host.insertBefore(root, host.firstChild);
  root.addEventListener('click', on); root.addEventListener('change', onChange);
  root.innerHTML = '<p class="sub">재판 티켓을 불러오는 중…</p>';
  await handleEntry(); var o = await loadMine();
  if (o.status === 401) { root.innerHTML = '<h2>재판 티켓</h2><p class="sub">티켓을 열거나 초대 링크로 들어오려면 나비웹에 로그인해야 합니다. 로그인한 뒤 이 화면을 새로 고침하세요.</p>'; return; }
  if (!V.cur && V.mine.length === 1 && V.mine[0].status !== 'withdrawn') V.cur = V.mine[0].id;
  await loadCur(); draw();
  V.timer = setInterval(function () { if (document.hidden || V.busy) return; var a = document.activeElement; if (a && a.tagName === 'TEXTAREA') return; loadCur().then(function () { if (V.view) draw(); }); }, 20000);
}
window.KlawTicket = { init: init, nextKind: nextKind };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
