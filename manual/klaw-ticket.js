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
var ERR = { unauthorized: '나비웹 로그인이 확인되지 않습니다. 로그인한 뒤 새로 고침하세요.', tickets_unavailable: '티켓 저장소가 아직 연결되지 않았습니다(관리자: 워커에 KLAW_TICKETS 연결 필요).', mail_mismatch: '이 링크는 다른 메일 주소로 보낸 초대입니다. 초대받은 메일 주소의 계정으로 로그인하세요.', invite_invalid: '초대 링크가 만료되었거나 이미 사용되었습니다. 상대방에게 다시 보내 달라고 하세요.', not_member: '이 티켓의 당사자가 아닙니다.', bad_invitee_mail: '상대방 메일 주소를 확인하세요.', invitee_is_self: '본인 주소로는 초대할 수 없습니다.', bad_overview: '일어난 사건을 한 줄에 하나씩 적어 주세요.', mediator_not_neutral: '조정인은 당사자와 다른 중립 변호사여야 합니다.', statements_missing: '양쪽 진술이 모두 있어야 서명할 수 있습니다.', counterpart_not_joined: '상대방이 아직 입장하지 않았습니다.', statements_locked: '서명이 시작된 뒤에는 진술을 고칠 수 없습니다.', pledge_required: '서약에 체크해야 서명할 수 있습니다.', already_signed: '이미 서명했습니다.', key_changed: '이 티켓에 처음 서명한 기기와 다른 기기입니다. 처음 서명한 기기에서 서명하세요.', ticket_closed: '닫힌 티켓입니다.', bad_signature: '서명 검증에 실패했습니다.', proposal_missing: '판결안(조정안)이 아직 올라오지 않았습니다.', s1_required: '절차 합의 서명이 먼저입니다.', s2_required: '조정인 선임 서명이 먼저입니다.', event_missing: '사건 개요에 합의된 사건이 하나도 없습니다.', bad_refs: '관련 사건 선택이 올바르지 않습니다.', referenced_event: '쟁점이 연결된 사건은 지울 수 없습니다. 먼저 그 쟁점을 고치거나 지우세요.', bad_proof: '증명 자료 이름을 2자 이상 100자 이하로 적어 주세요.', bad_proof_hash: '해시는 64자리 16진수(SHA-256)여야 합니다. 모르면 비워 두세요.', too_many_proofs: '한 사건에 붙일 수 있는 증명은 각자 5건까지입니다.', key_missing: '쟁점 SP의 전용 API 키(KLAW_KEY_ISSUE)가 워커에 아직 등록되지 않았습니다. 관리자가 등록한 뒤 다시 시도하세요.', issue_sp_failed: '쟁점 SP가 응답하지 못했습니다. 잠시 뒤 다시 보내 주세요.', issue_sp_unavailable: '쟁점 SP 본문을 읽지 못했습니다. 잠시 뒤 다시 시도하세요.', issue_sp_limit: '이 티켓에서 쟁점 SP와 나눌 수 있는 대화 횟수를 모두 썼습니다.', bad_chat: '2000자 이하로 입력해 주세요.', refusal: '쟁점 SP가 이 발언에 응답하지 않았습니다. 표현을 바꿔 다시 보내 주세요.', issue_missing: '쟁점이 하나도 합의되지 않았습니다. 다툼 없는 사실과 쟁점을 올리고 상대방과 합의하세요.', matters_unagreed: '아직 상대방이 동의하지 않은 사실·쟁점이 있습니다. 모두 합의해야 서명할 수 있습니다.', matters_locked: '절차 합의 서명이 시작된 뒤에는 사실·쟁점을 바꿀 수 없습니다.', own_matter: '내가 올린 항목에는 상대방만 동의·이의할 수 있습니다.', proposer_only: '올린 사람만 고치거나 지울 수 있습니다.', agreed_matter: '양쪽이 동의한 항목은 지울 수 없습니다(상대방이 이의로 바꾸면 지울 수 있습니다).', bad_matter: '내용을 2자 이상 1000자 이하로 적어 주세요.', too_many_matters: '항목이 너무 많습니다(최대 40개).', binding_mode_disabled: '실제 효력(구속) 모드는 아직 열려 있지 않습니다.' };
function eText(o) { return ERR[o.j && o.j.error] || (o.status === 401 ? ERR.unauthorized : '오류 ' + o.status + (o.j && o.j.error ? ' (' + o.j.error + ')' : '')); }
var STATUS = { open: '상대방 입장 대기', joined: '진술 작성 중', s1_one: '절차 합의 서명 1/2', trial: '재판 진행(판결안 대기)', s2_one: '조정인 선임 서명 1/2', mediation: '조정인 조정 중', proposal: '판결안 수락 대기', s3_one: '수락 서명 1/2', cooloff: '냉각기간(철회 가능)', agreed: '합의 확정', withdrawn: '철회됨', expired: '기한 만료' };
var ROLE = { P: '원고', D: '피고', M: '조정인', S: '쟁점 SP' };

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

var V = { me: null, mine: [], cur: null, view: null, busy: '', msg: '', msgBad: false, timer: 0, form: { role: 'P', track: 'direct' }, draft: {}, ui: {} };
function say(t, bad) { V.msg = t || ''; V.msgBad = !!bad; }
function dv(id, d) { return V.draft[id] != null ? V.draft[id] : (d || ''); }

// ── 입장 링크: #kticket=<id>.<token> ──
async function handleEntry() {
  var m = /[#&]kticket=([A-Za-z0-9-]+)\.([0-9a-f]+)/.exec(location.hash || ''); if (!m) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ }
  var o = await api('/ticket/join', { id: m[1], token: m[2] });
  if (o.ok) { V.cur = o.j.ticket.id; V.view = o.j; say('티켓에 입장했습니다. 이제 ' + ROLE[o.j.me.role] + '(으)로 참여합니다.'); } else say(eText(o), true);
}
async function loadMine() { var o = await api('/ticket/mine'); if (o.ok) V.mine = o.j.tickets; else if (o.status !== 401) say(eText(o), true); return o; }
async function loadCur() { if (!V.cur) return; var o = await api('/ticket/get?id=' + encodeURIComponent(V.cur)); if (o.ok) V.view = o.j; else say(eText(o), true); }

// ── 조작 ──
function nextKind(v) {
  var t = v.ticket, r = v.me.role, sg = v.signatures; if (r !== 'P' && r !== 'D') return '';
  if (['withdrawn', 'expired', 'agreed', 'cooloff'].indexOf(t.status) >= 0) return '';
  if (!sg.S1[r]) return (t.parties.P.joined && t.parties.D.joined && v.statements.P && v.statements.D && t.mattersReady) ? 'S1' : '';
  if (t.track === 'counsel' && !sg.S2[r]) return t.mediator ? 'S2' : '';
  if (t.proposal && !sg.S3[r]) return (t.track === 'counsel' && !(sg.S2.P && sg.S2.D)) ? '' : 'S3';
  return '';
}
function stepOf(v) {
  var t = v.ticket, sg = v.signatures, st = v.statements;
  if (!(t.parties.P.joined && t.parties.D.joined)) return 1;
  if (!t.eventsReady) return 2;
  if (!t.issuesReady) return 3;
  if (!(st.P && st.D)) return 4;
  if (!(sg.S1.P && sg.S1.D) || (t.track === 'counsel' && !(sg.S2.P && sg.S2.D))) return 5;
  if (!t.proposal) return 6;
  if (!(sg.S3.P && sg.S3.D)) return 7;
  return 8;
}
async function createTicket() {
  var f = V.form, ov = dv('tkEv').trim(), mail = dv('tkMail').trim(), med = dv('tkMed').trim(), title = dv('tkTitle').trim();
  if (V.busy) return; V.busy = 'create'; say(''); draw();
  var o = await api('/ticket/create', { role: f.role, track: f.track, inviteeMail: mail, mediator: med, events: ov, title: title });
  V.busy = '';
  if (!o.ok) { say(eText(o), true); draw(); return; }
  V.cur = o.j.id; var link = PAGE + '#kticket=' + o.j.id + '.' + o.j.inviteToken; V.draft = {};
  await loadMine(); await loadCur();
  var me = ROLE[f.role], other = ROLE[f.role === 'P' ? 'D' : 'P'];
  var s = await sendMail(mail, '[K-Law 가상 재판] ' + me + ' 쪽이 재판 티켓에 초대했습니다', me + ' 쪽이 K-Law 가상 재판 티켓을 열고 ' + other + '(으)로 초대했습니다.\n\n아래 링크를 열고 이 메일 주소의 나비웹 계정으로 로그인하면 같은 사건 화면에 들어옵니다. 링크는 ' + new Date(o.j.expiresAt).toLocaleDateString('ko-KR') + '까지 한 번만 쓸 수 있고, 사건 내용은 링크에 담겨 있지 않습니다.\n\n' + link + '\n\n들어오면 먼저 일어난 사건(사건 개요)에 동의하거나 이의를 내고, 그 사건들의 법적 해석에서 다투는 쟁점을 합의한 뒤 서명합니다.\n※ 지금은 시험용(가상) 모드로, 서명은 법적 효력이 없습니다.');
  V.lastLink = link;
  say(s ? '티켓을 열고 초대 메일을 보냈습니다.' : '티켓은 열렸지만 초대 메일을 보내지 못했습니다. 아래 링크를 상대방에게 직접 전달하세요.', !s); draw();
}
async function sendMail(to, subject, text) {
  try {
    var r = await fetch(PROXY + '/mail/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone_verify_token: loginToken(), to: to, subject: subject, text: text }) });
    return r.ok;
  } catch (e) { return false; }
}
async function simple(path, body, okMsg, clear) {
  if (V.busy) return; V.busy = path; say(''); draw();
  var o = await api(path, body); V.busy = '';
  if (o.ok) { V.view = o.j; say(okMsg || '', false); (clear || []).forEach(function (k) { delete V.draft[k]; }); V.ui = {}; await loadMine(); } else say(eText(o), true);
  draw();
}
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

// ── Material Design 화면 ──
var CSS = [
'#tk{--p:#0b57d0;--pc:#d3e3fd;--on-pc:#041e49;--s:#f8fafd;--sv:#e9eef6;--ol:#747775;--olv:#c4c7c5;--ok:#146c2e;--okc:#c4eed0;--er:#b3261e;--erc:#f9dedc;--wn:#7a4f00;--wnc:#fef7e0;--tx:#1f1f1f;--tx2:#444746;margin:0 0 28px;color:var(--tx);font-family:"Google Sans Text","Google Sans",Roboto,"Noto Sans KR",system-ui,sans-serif}',
'#tk *{box-sizing:border-box}#tk h2{font:400 22px/28px "Google Sans",Roboto,"Noto Sans KR",sans-serif;margin:0}#tk h3{font:500 16px/24px "Google Sans",Roboto,"Noto Sans KR",sans-serif;margin:0}',
'#tk .top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:0 0 4px}#tk .sub{color:var(--tx2);margin:2px 0 16px}',
'#tk .card{background:#fff;border:1px solid var(--olv);border-radius:16px;padding:20px 24px;margin:0 0 16px}#tk .card.t{background:var(--s);border-color:transparent}',
'#tk .sec{display:flex;align-items:center;gap:10px;margin:0 0 12px}#tk .sec .n{flex:none;width:28px;height:28px;border-radius:50%;background:var(--pc);color:var(--on-pc);font:500 14px/28px inherit;text-align:center}#tk .sec.done .n{background:var(--okc);color:var(--ok)}',
'#tk .chip{display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:8px;font:500 12px/16px inherit;background:var(--sv);color:var(--tx2);white-space:nowrap}#tk .chip.p{background:var(--pc);color:var(--on-pc)}#tk .chip.ok{background:var(--okc);color:var(--ok)}#tk .chip.er{background:var(--erc);color:var(--er)}#tk .chip.wn{background:var(--wnc);color:var(--wn)}',
'#tk .stp{display:flex;gap:0;margin:0 0 16px;overflow-x:auto;padding:4px 0}#tk .stp .s{flex:1 0 96px;position:relative;text-align:center;font-size:12px;line-height:16px;color:var(--tx2);padding-top:34px}#tk .stp .s:before{content:attr(data-n);position:absolute;top:0;left:50%;margin-left:-14px;width:28px;height:28px;border-radius:50%;background:var(--sv);color:var(--tx2);font:500 13px/28px inherit}#tk .stp .s:after{content:"";position:absolute;top:13px;left:calc(50% + 18px);right:calc(-50% + 18px);height:2px;background:var(--olv)}#tk .stp .s:last-child:after{display:none}#tk .stp .s.done:before{content:"✓";background:var(--ok);color:#fff}#tk .stp .s.done:after{background:var(--ok)}#tk .stp .s.cur:before{background:var(--p);color:#fff}#tk .stp .s.cur{color:var(--tx);font-weight:500}',
'#tk .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}#tk .grid3{display:grid;grid-template-columns:1fr 1fr;gap:16px 16px}',
'#tk .md-f{position:relative;margin:14px 0 4px}#tk .md-f input,#tk .md-f textarea,#tk .md-f select{width:100%;padding:15px 16px;border:1px solid var(--ol);border-radius:4px;background:transparent;color:var(--tx);font:400 14px/20px inherit;outline:none;transition:border-color .15s}#tk .md-f textarea{min-height:96px;resize:vertical}#tk .md-f select{appearance:none;padding-right:36px;background:#fff url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'20\' height=\'20\' viewBox=\'0 0 24 24\'%3E%3Cpath d=\'M7 10l5 5 5-5z\' fill=\'%23444746\'/%3E%3C/svg%3E") no-repeat right 10px center}',
'#tk .md-f label{position:absolute;left:12px;top:15px;padding:0 4px;background:#fff;color:var(--tx2);font:400 14px/20px inherit;pointer-events:none;transition:all .15s;max-width:calc(100% - 28px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#tk .md-f input:focus+label,#tk .md-f textarea:focus+label,#tk .md-f select+label,#tk .md-f input:not(:placeholder-shown)+label,#tk .md-f textarea:not(:placeholder-shown)+label{top:-9px;font-size:12px;line-height:16px}#tk .md-f input:focus,#tk .md-f textarea:focus,#tk .md-f select:focus{border-color:var(--p);box-shadow:inset 0 0 0 1px var(--p)}#tk .md-f input:focus+label,#tk .md-f textarea:focus+label,#tk .md-f select:focus+label{color:var(--p)}#tk .md-f .hint{display:block;margin:4px 16px 0;font-size:12px;line-height:16px;color:var(--tx2)}',
'#tk .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 24px;border-radius:100px;border:0;font:500 14px/20px inherit;cursor:pointer;white-space:nowrap}#tk .btn.f{background:var(--p);color:#fff}#tk .btn.f:hover{box-shadow:0 1px 3px rgba(60,64,67,.3)}#tk .btn.t{background:var(--pc);color:var(--on-pc)}#tk .btn.o{background:transparent;color:var(--p);border:1px solid var(--olv)}#tk .btn.x{background:transparent;color:var(--p);padding:0 12px}#tk .btn.d{background:transparent;color:var(--er);padding:0 12px}#tk .btn.sm{height:32px;padding:0 16px;font-size:13px}#tk .btn:disabled{opacity:.38;cursor:not-allowed;box-shadow:none}',
'#tk .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}',
'#tk .sg{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:0 0 16px}#tk .sgc{background:#fff;border:1px solid var(--olv);border-radius:16px;padding:16px 20px}#tk .sgc.me{border:2px solid var(--p);padding:15px 19px}#tk .sgc .who{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}#tk .ln{display:flex;gap:8px;align-items:flex-start;padding:3px 0;color:var(--tx2);font-size:13px;line-height:18px}#tk .ln.ok{color:var(--ok)}#tk .ln i{flex:none;font-style:normal;width:18px;text-align:center}',
'#tk .pl{display:flex;gap:12px;align-items:flex-start;background:var(--wnc);border-radius:12px;padding:12px 16px;margin:0 0 16px}#tk .pl input{flex:none;width:18px;height:18px;margin:2px 0 0;accent-color:var(--p)}#tk .pl .note{display:block;margin-top:4px;font-size:12px;color:var(--tx2)}',
'#tk .mi{border:1px solid var(--olv);border-radius:12px;padding:12px 16px;margin:0 0 8px;background:#fff}#tk .mi.ag{border-color:#9bd5ab;background:#f3fbf5}#tk .mi.ob{border-color:#e6a9a4;background:#fdf6f5}#tk .mi .tx{white-space:pre-wrap;word-break:break-word;margin:0 0 8px}#tk .mi .mt{display:flex;flex-wrap:wrap;gap:6px;align-items:center}#tk .mi .nt{margin:6px 0 0;font-size:12px;color:var(--er)}',
'#tk .mh{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px}',
'#tk .note{font-size:13px;line-height:18px;color:var(--tx2)}#tk .stm{white-space:pre-wrap;background:var(--s);border-radius:12px;padding:12px 16px;max-height:220px;overflow:auto;margin:6px 0}#tk .msg{display:flex;gap:8px;padding:12px 16px;border-radius:12px;margin:0 0 16px;background:var(--okc);color:var(--ok)}#tk .msg.bad{background:var(--erc);color:var(--er)}#tk code{word-break:break-all;font-size:12px}#tk ul.ls{list-style:none;margin:8px 0 0;padding:0}#tk ul.ls li{padding:10px 0;border-top:1px solid var(--sv)}#tk ul.ls a{color:var(--p);text-decoration:none;font-weight:500}',
'#tk .intro{position:relative;background:var(--pc);color:var(--on-pc);border-radius:16px;padding:16px 56px 12px 20px;margin:0 0 16px}#tk .intro .ih{display:flex;align-items:center;gap:10px;margin:0 0 8px}#tk .intro .ic{flex:none;width:24px;height:24px;border-radius:50%;background:var(--p);color:#fff;font:500 14px/24px inherit;text-align:center}#tk .intro ol{margin:0;padding-left:22px;font-size:14px;line-height:22px}#tk .intro li{margin:0 0 8px}#tk .intro .ex{margin:4px 0 0;padding:8px 12px;border-radius:8px;background:rgba(255,255,255,.6);font-size:13px;line-height:19px}#tk .intro .ix{position:absolute;top:8px;right:8px;width:40px;height:40px;border:0;border-radius:50%;background:transparent;color:var(--on-pc);font:500 18px/40px inherit;cursor:pointer}#tk .intro .ix:hover{background:rgba(4,30,73,.1)}#tk .intro .ix:focus-visible{outline:2px solid var(--p)}#tk .mi .when{color:var(--tx2)}#tk .grid.ev{grid-template-columns:160px 1fr}#tk .pf{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 0}#tk .pf .chip{height:auto;min-height:28px;white-space:normal}#tk .pfx{border:0;background:transparent;color:inherit;cursor:pointer;padding:0 0 0 4px;font:inherit}',
'#tk h2.stip{font:400 24px/32px "Google Sans",Roboto,"Noto Sans KR",sans-serif;margin:8px 0 16px}#tk h2.stip .no{color:var(--tx2);margin-right:8px}#tk .chat{max-height:420px;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:4px 2px 8px;margin:0 0 8px}#tk .bub{max-width:88%;border-radius:16px;padding:10px 14px;background:var(--s)}#tk .bub.me{align-self:flex-end;background:var(--pc);color:var(--on-pc)}#tk .bub.sp{align-self:flex-start;background:var(--s);border:1px solid var(--olv)}#tk .bub.ot{align-self:flex-start;background:var(--sv)}#tk .bub .bh{display:flex;align-items:center;gap:8px;margin:0 0 4px}#tk .bub p{margin:0;white-space:pre-wrap;word-break:break-word}#tk .sg-i{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:8px 0 0;padding:8px 10px;border-radius:12px;background:#fff;border:1px solid var(--olv)}@media(max-width:760px){#tk .grid,#tk .sg,#tk .grid3,#tk .grid.ev{grid-template-columns:1fr}#tk .card{padding:16px}}'
].join('');
function fp(x) { return x ? esc(String(x).slice(0, 8)) : ''; }
function fld(id, label, o) {
  o = o || {}; var v = dv(id, o.value), a = ' id="' + id + '" placeholder=" "' + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.dis ? ' disabled' : '');
  return '<div class="md-f">' + (o.multi ? '<textarea' + a + (o.rows ? ' rows="' + o.rows + '"' : '') + '>' + esc(v) + '</textarea>' : '<input type="' + (o.type || 'text') + '"' + a + ' value="' + esc(v) + '" autocomplete="off">') + '<label for="' + id + '">' + esc(label) + '</label>' + (o.hint ? '<span class="hint">' + esc(o.hint) + '</span>' : '') + '</div>';
}
function sel(id, label, val, opts) { return '<div class="md-f"><select id="' + id + '">' + opts.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === val ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select><label for="' + id + '">' + esc(label) + '</label></div>'; }
function msgHtml() { return V.msg ? '<div class="msg' + (V.msgBad ? ' bad' : '') + '" role="status">' + (V.msgBad ? '⚠' : '✓') + ' <span>' + esc(V.msg) + '</span></div>' : ''; }
var dis = function () { return V.busy ? ' disabled' : ''; };

var INTRO_KEY = 'naviweb_klaw_ticket_intro';
function introClosed() { try { return localStorage.getItem(INTRO_KEY) === '1'; } catch (e) { return false; } }
function introSet(c) { try { if (c) localStorage.setItem(INTRO_KEY, '1'); else localStorage.removeItem(INTRO_KEY); } catch (e) { /* 저장 불가 */ } V.introShut = c; }
function introHtml() {
  if (V.introShut == null) V.introShut = introClosed();
  if (V.introShut) return '<div class="row"><button class="btn x sm" type="button" data-intro="open">ⓘ 재판 진행 방식 안내 보기</button></div>';
  return '<div class="intro" role="note"><button class="ix" type="button" data-intro="close" aria-label="안내 닫기" title="닫기">✕</button><div class="ih"><span class="ic">ⓘ</span><h3>재판은 합의된 사건 경과를 법적으로 해석하는 절차입니다</h3></div>' +
    '<ol><li><b>사건 개요</b> — 원고와 피고가 <b>모두 인정하는 일련의 사건</b>을 시간 순으로 적습니다. 한쪽이 올리면 상대방이 동의하거나 이의를 내고, 이의가 나면 양쪽이 인정하는 범위로 문구를 고칩니다. 사실관계의 다툼은 재판 대상이 아니라 이 단계의 합의로 정리합니다.<div class="ex">예) “2019-03 원고는 피고 소유 상가 1층을 보증금 5천만 원, 월 250만 원, 2년으로 임차했다.” · 이의 → “‘직접 쓸 계획’이라고 말한 것은 맞지만 거짓이었는지는 모른다” → 문구를 “피고는 ‘건물을 직접 쓸 계획’이라고 말했다”로 좁혀 합의</div></li>' +
    '<li><b>PDV 증명</b> — 원고와 피고의 PDV(내 데이터 금고)는 <b>이미 발생한 사건을 객관적으로 증명</b>하는 역할을 합니다. 각 사건에 계약서·입금 내역·서면 통지 같은 PDV 자료를 연결하면, 이의가 난 사건도 자료를 보며 문구를 맞출 수 있습니다. PDV 자료는 사건의 증명일 뿐 해석이나 주장이 아닙니다.</li>' +
    '<li><b>쟁점</b> — 합의된 사건(<b>개별 사건 또는 연속된 사건들</b>)을 어떻게 법적으로 해석할 것인가에 관한 다툼입니다. 관련 사건을 고르고 쟁점 문구에 양쪽이 합의합니다.<div class="ex">예) “피고가 신규 임차인과의 계약을 거절한 것은 권리금 회수 기회 방해에 해당하는가?” (관련 사건: 신규 임차인 주선 통지, 계약 거절)</div></li>' +
    '<li><b>법적 주장과 재판</b> — 각자 쟁점별 입장을 적고, 가상 재판은 합의된 사건 경과를 전제로 쟁점의 법적 해석만 판단합니다.</li>' +
    '<li><b>서명</b> — 사건 개요와 쟁점이 모두 합의되어야 절차 합의에 서명할 수 있고, 서명 뒤에는 바꿀 수 없습니다. 지금은 시험용이며 법적 효력이 없습니다.</li></ol></div>';
}
function drawCreate() {
  var f = V.form, other = f.role === 'P' ? '피고' : '원고';
  return '<div class="top"><h2>재판 티켓 열기</h2><span class="chip wn">시험용 · 효력 없음</span></div>' +
    '<p class="sub">한 당사자가 티켓을 열고 상대방에게 메일로 초대 링크를 보냅니다. 상대방이 입장하면 <b>사건 개요(양쪽이 인정하는 일련의 사건)</b>와 <b>쟁점(그 사건들의 법적 해석)</b>을 합의하고, 각자 서명한 뒤 판결 결과를 수락합니다.</p>' + introHtml() +
    '<div class="card"><div class="sec"><span class="n">1</span><h3>누가, 어떤 방식으로</h3></div><div class="grid">' +
    sel('tkRole', '나는', f.role, [['P', '원고(P)'], ['D', '피고(D)']]) +
    sel('tkTrack', '진행 방식', f.track, [['direct', '방식 1 · 당사자 합의(변호사 없음, 무료)'], ['counsel', '방식 2 · 변호사 조정(추가 비용)']]) +
    fld('tkMail', other + ' 메일(초대할 상대방)', { type: 'email', hint: '상대방이 나비웹에서 쓰는 메일 주소입니다. 이 주소로 로그인한 계정만 입장할 수 있습니다.' }) +
    (f.track === 'counsel' ? fld('tkMed', '조정인(중립 변호사) 메일', { type: 'email', hint: '나중에 지정해도 됩니다. 당사자와 다른 사람이어야 합니다.' }) : '<div></div>') + '</div></div>' +
    '<div class="card"><div class="sec"><span class="n">2</span><h3>사건 개요 초안</h3></div>' + fld('tkTitle', '제목', { max: 80, hint: '예: 상가 임대차 권리금 분쟁' }) +
    fld('tkEv', '일어난 사건(시간 순, 한 줄에 하나)', { multi: true, rows: 7, max: 20000, hint: '줄 앞에 날짜(2019-03, 2024.1.5)를 쓰면 시각으로 분리됩니다. 주장·청구·평가는 쓰지 말고 양쪽이 인정할 사실만 적으세요. 상대방이 동의해야 사건 개요가 됩니다.' }) + '</div>' +
    msgHtml() + '<div class="row"><button class="btn f" id="tkCreate" type="button"' + dis() + '>티켓 열고 초대 메일 보내기</button></div>';
}
function sigCard(v, r) {
  var s1 = v.signatures.S1[r], s2 = v.signatures.S2[r], s3 = v.signatures.S3[r], mine = v.me.role === r, k = mine ? nextKind(v) : '', t = v.ticket;
  var ln = function (x, label) { return '<div class="ln' + (x ? ' ok' : '') + '"><i>' + (x ? '✓' : '○') + '</i><span>' + label + (x ? ' · ' + new Date(x.at).toLocaleString('ko-KR') + ' · 키 ' + fp(x.keyFp) : '') + '</span></div>'; };
  var names = { S1: '절차 합의', S2: '조정인 선임', S3: '판결안 수락' };
  var why = mine && !k && ['withdrawn', 'expired', 'agreed', 'cooloff'].indexOf(t.status) < 0 ? '<div class="note">지금 할 서명이 없습니다(앞 단계가 끝나면 열립니다).</div>' : '';
  return '<div class="sgc' + (mine ? ' me' : '') + '"><div class="who"><h3>' + ROLE[r] + (mine ? ' (나)' : '') + '</h3>' + (t.parties[r].joined ? '<span class="chip ok">입장</span>' : '<span class="chip er">입장 대기</span>') + '<span class="note">' + esc(t.parties[r].mail) + '</span></div>' +
    ln(s1, '절차 합의(S1)') + (t.track === 'counsel' ? ln(s2, '조정인 선임(S2)') : '') + ln(s3, '판결안 수락(S3)') +
    (mine ? '<div class="row"><button class="btn f" data-sign="' + k + '"' + ((!k || V.busy) ? ' disabled' : '') + '>' + (k ? ROLE[r] + ' 서명 · ' + names[k] : ROLE[r] + ' 서명') + '</button></div>' + why : '') + '</div>';
}
function stepper(v) {
  var cur = stepOf(v), L = ['입장', '사건 개요 합의', '쟁점 합의', '법적 주장', v.ticket.track === 'counsel' ? '절차 합의·조정인 서명' : '절차 합의 서명', v.ticket.track === 'counsel' ? '조정안' : '판결안', '수락 서명'];
  return '<div class="stp">' + L.map(function (x, i) { var n = i + 1; return '<div class="s' + (cur > n ? ' done' : cur === n ? ' cur' : '') + '" data-n="' + n + '">' + x + '</div>'; }).join('') + '</div>';
}
function matterItem(m, v, evs) {
  var r = v.me.role, party = r === 'P' || r === 'D', locked = !!(v.signatures.S1.P || v.signatures.S1.D), mine = m.by === r, u = V.ui, isEv = m.kind === 'event';
  var chip = function (x) { var e = m.resp[x]; return '<span class="chip ' + (!e ? 'wn' : e.v === 'agree' ? 'ok' : 'er') + '">' + ROLE[x] + ' ' + (!e ? '대기' : e.v === 'agree' ? '동의' : '이의') + '</span>'; };
  var refs = (m.refs || []).map(function (id) { var i = evs.findIndex(function (x) { return x.id === id; }); return i < 0 ? '' : '<span class="chip p">사건 ' + (i + 1) + '</span>'; }).join('');
  var h = '<div class="mi ' + (m.state === 'agreed' ? 'ag' : m.state === 'objected' ? 'ob' : '') + '" data-mid="' + m.id + '">';
  if (u.edit === m.id) h += (isEv ? fld('mEw' + m.id, '시각(선택)', { max: 20, value: m.when }) : '') + fld('mEd' + m.id, isEv ? '사건 문구 수정' : '쟁점 문구 수정', { multi: true, rows: 3, max: 1000, value: m.text, hint: '고치면 상대방의 동의·이의가 처음부터 다시 시작됩니다.' }) + '<div class="row"><button class="btn f sm" data-mact="editsave" data-m="' + m.id + '"' + dis() + '>저장</button><button class="btn x sm" data-mact="cancel">취소</button></div>';
  else h += '<p class="tx">' + (isEv ? '<b>사건 ' + (evs.findIndex(function (x) { return x.id === m.id; }) + 1) + '</b>' + (m.when ? ' · <span class="when">' + esc(m.when) + '</span>' : '') + ' — ' : '<b>쟁점</b> — ') + esc(m.text) + '</p>';
  h += '<div class="mt"><span class="chip' + (m.by === 'S' ? ' p' : '') + '">' + ROLE[m.by] + (m.by === 'S' ? ' 추가' : ' 제안') + '</span>' + chip('P') + chip('D') + (isEv ? '' : (refs ? '<span class="note">관련 사건</span>' + refs : '<span class="chip">사건 경과 전체</span>')) + '</div>';
  ['P', 'D'].forEach(function (x) { var e = m.resp[x]; if (e && e.v === 'object' && e.note) h += '<div class="nt">' + ROLE[x] + ' 이의 사유: ' + esc(e.note) + '</div>'; });
  if (isEv && (m.proofs || []).length) h += '<div class="pf">' + m.proofs.map(function (x) { return '<span class="chip ok" title="' + esc(x.label) + '">PDV 증명 · ' + ROLE[x.by] + ' · ' + esc(x.label) + (x.hash ? ' · ' + fp(x.hash) : '') + (party && !locked && x.by === r ? ' <button class="pfx" type="button" data-mact="unproof" data-m="' + m.id + '" data-p="' + esc(x.id) + '" aria-label="증명 떼기">✕</button>' : '') + '</span>'; }).join('') + '</div>';
  if (isEv && m.state === 'objected') h += '<div class="note" style="margin-top:6px">PDV 자료로 사실을 확인해 양쪽이 인정하는 범위로 문구를 고치면 다시 합의할 수 있습니다. 인정할 수 없는 부분은 사실로 적지 말고, 법적 해석의 다툼이라면 쟁점으로 올리세요.</div>';
  if (party && !locked && u.edit !== m.id) {
    h += '<div class="row">';
    if (!mine) h += '<button class="btn t sm" data-mact="agree" data-m="' + m.id + '"' + dis() + '>동의</button><button class="btn o sm" data-mact="objopen" data-m="' + m.id + '"' + dis() + '>이의</button>';
    else { h += '<button class="btn x sm" data-mact="edit" data-m="' + m.id + '">수정</button>'; if (m.state !== 'agreed') h += '<button class="btn d sm" data-mact="remove" data-m="' + m.id + '"' + dis() + '>삭제</button>'; }
    if (m.by === 'S' && m.state !== 'agreed') h += '<button class="btn d sm" data-mact="remove" data-m="' + m.id + '"' + dis() + '>삭제</button>';
    if (isEv) h += '<button class="btn x sm" data-mact="proofopen" data-m="' + m.id + '">+ 내 PDV 증명</button>';
    h += '</div>';
    if (u.obj === m.id) h += fld('mOb' + m.id, '이의 사유(선택)', { max: 300, hint: '어느 부분이 사실과 다른지 한 줄로 적으면 상대방이 문구를 고치기 쉽습니다.' }) + '<div class="row"><button class="btn f sm" data-mact="objsave" data-m="' + m.id + '"' + dis() + '>이의 제출</button><button class="btn x sm" data-mact="cancel">취소</button></div>';
    if (u.proof === m.id) h += fld('mPl' + m.id, '증명 자료 이름', { max: 100, hint: '내 PDV에서 이 사건을 증명하는 자료(계약서, 입금 내역, 서면 통지 등). 사건의 증명일 뿐 해석·주장은 적지 않습니다.' }) + fld('mPh' + m.id, '자료 해시(SHA-256, 선택)', { max: 64, hint: '시험용: PDV 자료 선택 연동 전이라 이름과 해시를 직접 연결합니다.' }) + '<div class="row"><button class="btn f sm" data-mact="proofsave" data-m="' + m.id + '"' + dis() + '>증명 연결</button><button class="btn x sm" data-mact="cancel">취소</button></div>';
  }
  return h + '</div>';
}
function eventsCard(v) {
  var t = v.ticket, r = v.me.role, party = r === 'P' || r === 'D', locked = !!(v.signatures.S1.P || v.signatures.S1.D), evs = t.matters.filter(function (m) { return m.kind === 'event'; }), ag = evs.filter(function (m) { return m.state === 'agreed'; }).length, ok = t.eventsReady;
  return '<div class="card"><div class="sec' + (ok ? ' done' : '') + '"><span class="n">' + (ok ? '✓' : '1') + '</span><h3>사건 개요 — 양쪽이 인정하는 일련의 사건</h3><span class="chip ' + (ok ? 'ok' : 'wn') + '">' + (ok ? '합의 완료' : '합의 ' + ag + '/' + evs.length) + '</span></div>' +
    '<p class="note" style="margin:0 0 12px">이미 일어난 일을 시간 순으로 나열합니다. 쟁점 SP가 두 당사자가 인정한 문장을 하나씩 추가하고(직접 올려도 됩니다), 상대방이 <b>동의하거나 이의</b>를 내고, 각자의 <b>PDV 자료로 사건을 증명</b>할 수 있습니다. 모든 사건에 양쪽이 동의해야 개요가 확정되며, 이 사건들이 재판의 전제가 됩니다.</p>' +
    (evs.map(function (m) { return matterItem(m, v, evs); }).join('') || '<p class="note">아직 올라온 사건이 없습니다.</p>') +
    (party && !locked ? '<div class="grid ev">' + fld('mNewWhen', '시각(선택)', { max: 20, hint: '2019-03 또는 2024-01-05' }) + fld('mNewevent', '사건 추가', { multi: true, rows: 2, max: 1000, hint: '주장·평가 없이 양쪽이 인정할 사실만' }) + '</div><div class="row"><button class="btn t sm" data-mact="add" data-kind="event"' + dis() + '>사건 추가</button></div>' : '') + '</div>';
}
function issuesCard(v) {
  var t = v.ticket, r = v.me.role, party = r === 'P' || r === 'D', locked = !!(v.signatures.S1.P || v.signatures.S1.D), evs = t.matters.filter(function (m) { return m.kind === 'event'; }), iss = t.matters.filter(function (m) { return m.kind === 'issue'; });
  var ag = iss.filter(function (m) { return m.state === 'agreed'; }).length, ok = t.issuesReady, sl = V.refSel || {};
  return '<div class="card"><div class="sec' + (ok ? ' done' : '') + '"><span class="n">' + (ok ? '✓' : '2') + '</span><h3>쟁점 — 사건의 법적 해석</h3><span class="chip ' + (ok ? 'ok' : 'wn') + '">' + (ok ? '합의 완료' : '합의 ' + ag + '/' + iss.length) + '</span></div>' +
    '<p class="note" style="margin:0 0 12px">합의된 사건을 <b>개별로 또는 연속된 경과로</b> 법적으로 어떻게 해석할지에 관한 다툼입니다. 관련 사건을 고르고(고르지 않으면 사건 경과 전체) 쟁점 문구에 양쪽이 합의합니다. 사실 자체에 대한 다툼은 쟁점이 아닙니다.</p>' +
    (iss.map(function (m) { return matterItem(m, v, evs); }).join('') || '<p class="note">아직 올라온 쟁점이 없습니다.</p>') +
    (party && !locked ? (evs.length ? '<div class="note" style="margin:8px 0 4px">관련 사건 선택</div><div class="row">' + evs.map(function (m, i) { return '<label class="chip ' + (sl[m.id] ? 'p' : '') + '" style="cursor:pointer"><input type="checkbox" data-ref="' + m.id + '"' + (sl[m.id] ? ' checked' : '') + ' style="margin:0 6px 0 0">사건 ' + (i + 1) + (m.when ? ' · ' + esc(m.when) : '') + '</label>'; }).join('') + '</div>' : '') + fld('mNewissue', '쟁점 추가', { multi: true, rows: 2, max: 1000, hint: '“…에 해당하는가?”처럼 법적 판단을 구하는 문장으로' }) + '<div class="row"><button class="btn t sm" data-mact="add" data-kind="issue"' + dis() + '>쟁점 추가</button></div>' : '') + '</div>';
}
function chatCard(v) {
  var t = v.ticket, r = v.me.role, party = r === 'P' || r === 'D', locked = !!(v.signatures.S1.P || v.signatures.S1.D), chat = v.chat || [], other = r === 'P' ? '피고' : '원고';
  if (!party) return '';
  var h = '<div class="card"><div class="sec"><span class="n">SP</span><h3>쟁점 SP와 나의 대화</h3><span class="chip p">' + ROLE[r] + '(나) 전용 · ' + other + '에게는 보이지 않음</span></div>' +
    '<p class="note" style="margin:0 0 12px"><b>쟁점 SP</b>는 원고와 피고 각자와 <b>따로</b> 대화하며, 두 당사자가 모두 인정한 문장을 아래 <b>‘다툼 없는 사실’</b>과 <b>‘쟁점’</b> 목록에 <b>하나씩 추가</b>합니다. 두 목록은 원고와 피고가 같이 봅니다. SP는 판단하거나 확정하지 않으며, 추가된 문장은 두 당사자가 각자 <b>동의</b>를 눌러야 합의가 됩니다. 상대 당사자에게 전달되는 것은 문장 형태의 사실·쟁점 후보뿐입니다.<br>예) “2019년 3월에 피고 건물 1층을 보증금 5천만 원, 월 250만 원에 2년 임차했습니다.” · “거절한 건 맞지만 건물을 직접 쓰려던 것입니다.” · “그 날짜는 기억이 불확실합니다.” · “그 문장은 인정합니다.”</p>';
  h += '<div class="chat" id="tkChat">' + (chat.length ? chat.map(function (c) {
    var sp = c.role === 'S', a = c.act;
    return '<div class="bub ' + (sp ? 'sp' : 'me') + '"><div class="bh"><span class="chip ' + (sp ? 'p' : '') + '">' + (sp ? '쟁점 SP' : ROLE[c.role] + ' (나)') + '</span><span class="note">' + new Date(c.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) + '</span></div><p>' + esc(c.text) + '</p>' +
      (a ? '<div class="sg-i"><span class="chip ok">' + (a.type === 'revise' ? '목록 문구 수정' : a.type === 'event' ? '다툼 없는 사실에 추가' : '쟁점에 추가') + '</span> <span>' + esc(a.text) + '</span></div>' : '') + '</div>';
  }).join('') : '<p class="note">아직 대화가 없습니다. 일어난 일과 다투는 점을 편하게 말씀해 주세요.</p>') + (V.busy === '/ticket/issue-chat' ? '<div class="bub sp"><p class="note">쟁점 SP가 정리하는 중…</p></div>' : '') + '</div>';
  if (!locked) h += fld('tkChatIn', ROLE[r] + '의 말', { multi: true, rows: 3, max: 2000, hint: '일어난 일(날짜·금액·서면)과 다투는 점을 나눠 적으면 정리가 쉽습니다. 이 대화는 ' + other + '에게 보이지 않습니다.' }) + '<div class="row"><button class="btn f" id="tkChatSend" type="button"' + dis() + '>쟁점 SP에게 보내기</button></div>';
  else h += '<p class="note">절차 합의 서명이 시작되어 대화는 읽기 전용입니다.</p>';
  return h + '</div>';
}
function importText(v) {
  var ev = v.ticket.matters.filter(function (m) { return m.kind === 'event' && m.state === 'agreed'; }), is = v.ticket.matters.filter(function (m) { return m.kind === 'issue' && m.state === 'agreed'; });
  return '[다툼 없는 사건 경과(원고·피고 합의)]\n' + ev.map(function (m, i) { return (i + 1) + '. ' + (m.when ? m.when + ' ' : '') + m.text; }).join('\n') + '\n\n[쟁점(합의된 사건의 법적 해석)]\n' + is.map(function (m, i) { return (i + 1) + '. ' + m.text + (m.refs && m.refs.length ? ' (관련 사건: ' + m.refs.map(function (id) { return ev.findIndex(function (x) { return x.id === id; }) + 1; }).join(', ') + ')' : ' (사건 경과 전체)'); }).join('\n');
}
function drawTicket() {
  var v = V.view, t = v.ticket, r = v.me.role, party = r === 'P' || r === 'D', k = party ? nextKind(v) : '', locked = !!(v.signatures.S1.P || v.signatures.S1.D), st = v.statements, closed = ['withdrawn', 'expired'].indexOf(t.status) >= 0;
  var h = '<div class="top"><h2>' + esc(t.title || '재판 티켓') + '</h2><span class="chip p">' + esc(STATUS[t.status] || t.status) + '</span><span class="chip wn">시험용 · 법적 효력 없음</span></div>' +
    '<p class="sub">티켓 ' + esc(t.id) + ' · ' + (t.track === 'counsel' ? '방식 2(변호사 조정) · 조정인 ' + esc(t.mediator || '미지정') : '방식 1(당사자 합의)') + ' · 내 역할 ' + esc(ROLE[r] || '참관') + '</p>' + msgHtml();
  h += introHtml(); if (!closed) h += stepper(v);
  h += '<div class="sg">' + sigCard(v, 'P') + sigCard(v, 'D') + '</div>';
  if (k) h += '<div class="pl"><input type="checkbox" id="tkPledge"><label for="tkPledge"><span id="tkPledgeT">서약을 불러오는 중…</span><span class="note">서약에 체크해야 서명 버튼이 서명을 남깁니다. 서명은 이 기기에 보관된 서명 키로 합니다.</span></label></div>';
  if (t.status === 'cooloff') h += '<div class="msg" style="background:var(--wnc);color:var(--wn)">양쪽이 수락했습니다. ' + new Date(t.cooloffUntil).toLocaleString('ko-KR') + '까지 철회할 수 있고, 그때까지 철회하지 않으면 확정됩니다(시험용이므로 효력은 없습니다).</div>';
  h += chatCard(v) + eventsCard(v) + issuesCard(v);
  if (t.mattersReady && $('#ov')) h += '<div class="row"><button class="btn o sm" type="button" data-mact="import">합의된 사건 개요·쟁점을 아래 ‘사건 개요’ 칸으로 가져오기</button></div>';
  h += '<div class="card"><div class="sec' + (st.P && st.D ? ' done' : '') + '"><span class="n">' + (st.P && st.D ? '✓' : '3') + '</span><h3>법적 주장 — 쟁점별 각자의 입장</h3></div><p class="note" style="margin:0 0 8px">합의된 사건 경과를 전제로, 각 쟁점을 어떻게 해석해야 하는지와 그 근거를 적습니다. 절차 합의 서명 전까지 고칠 수 있습니다.</p><div class="grid">';
  ['P', 'D'].forEach(function (x) {
    var mine = r === x, s = st[x]; h += '<div><div class="mh"><h3>' + ROLE[x] + (mine ? ' (나)' : '') + '</h3><span class="chip ' + (s ? 'ok' : 'wn') + '">' + (s ? '작성됨 · ' + fp(s.hash) : '미작성') + '</span></div>';
    if (mine && !locked && !closed) h += fld('tkSt', '내 법적 주장', { multi: true, rows: 6, max: 8000, value: s ? s.text : '', hint: '두 당사자가 서명하기 전까지 고칠 수 있습니다.' }) + '<div class="row"><button class="btn t sm" id="tkStSave" type="button"' + dis() + '>진술 저장</button></div>';
    else if (s && (mine || locked || (st.P && st.D))) h += '<div class="stm">' + esc(s.text) + '</div>';
    else if (s) h += '<p class="note">상대방이 진술을 작성했습니다(서명 단계에서 공개됩니다).</p>';
    h += '</div>';
  });
  h += '</div></div>';
  if (r === 'P' || r === 'D' || (r === 'M' && t.track === 'counsel')) {
    var canProp = t.track === 'counsel' ? r === 'M' : party, ready = v.signatures.S1.P && v.signatures.S1.D && (t.track !== 'counsel' || (v.signatures.S2.P && v.signatures.S2.D)), pr = t.proposal;
    h += '<div class="card"><div class="sec' + (pr ? ' done' : '') + '"><span class="n">' + (pr ? '✓' : '4') + '</span><h3>' + (t.track === 'counsel' ? '조정안' : '판결안(가상 재판 결과)') + '</h3>' + (pr ? '<span class="chip">' + ROLE[pr.by] + ' 제안 · ' + fp(pr.hash) + '</span>' : '') + '</div>';
    if (pr) h += '<div class="stm">' + esc(pr.text) + '</div>';
    if (canProp && ready && !(v.signatures.S3.P || v.signatures.S3.D) && !closed) h += fld('tkPr', t.track === 'counsel' ? '조정안' : '판결문(결론과 이유)', { multi: true, rows: 6, max: 120000, hint: t.track === 'counsel' ? '조정인이 확정한 조정안을 적어 주세요.' : '위 재판 화면의 최종 판결문을 복사해 붙여 넣으세요.' }) + '<div class="row"><button class="btn t sm" id="tkPrSave" type="button"' + dis() + '>' + (pr ? '다시 올리기' : '올리기') + '</button></div>';
    else if (!pr) h += '<p class="note">' + (ready ? '아직 올라오지 않았습니다.' : '절차 합의' + (t.track === 'counsel' ? '·조정인 선임' : '') + ' 서명이 끝나면 올릴 수 있습니다.') + '</p>';
    h += '</div>';
  }
  if (t.track === 'counsel' && party && !t.mediator && !(v.signatures.S2.P || v.signatures.S2.D)) h += '<div class="card">' + fld('tkMedSet', '조정인(중립 변호사) 메일', { type: 'email' }) + '<div class="row"><button class="btn t sm" id="tkMedSave" type="button">조정인 지정</button></div></div>';
  h += '<div class="row">' + (party && ['withdrawn', 'expired', 'agreed'].indexOf(t.status) < 0 ? '<button class="btn d" id="tkWd" type="button"' + dis() + '>티켓 철회</button>' : '') + '<button class="btn o" id="tkBack" type="button">티켓 목록 · 새 티켓</button></div>';
  if (V.lastLink && t.status === 'open') h += '<p class="note">메일이 닿지 않으면 이 링크를 상대방에게 직접 전달하세요(한 번만 쓸 수 있습니다): <code>' + esc(V.lastLink) + '</code></p>';
  return h;
}
function draw() {
  var root = $('#tk'); if (!root) return;
  var h = '<h2 class="stip"><span class="no">확정</span>다툼 없는 사실과 다툼의 상세 확정</h2>';
  if (V.view && V.cur) h += drawTicket();
  else {
    h += drawCreate();
    if (V.mine.length) h += '<div class="card t"><h3>내 티켓</h3><ul class="ls">' + V.mine.map(function (x) { return '<li><a href="#" data-open="' + esc(x.id) + '">' + esc(x.title || x.id) + '</a> <span class="chip">' + esc(ROLE[x.role] || '') + '</span> <span class="chip p">' + esc(STATUS[x.status] || x.status) + '</span></li>'; }).join('') + '</ul></div>';
  }
  var ae = document.activeElement, fid = ae && root.contains(ae) ? ae.id : '', ss = ae && ae.selectionStart;
  root.innerHTML = h;
  if (fid && $('#' + fid)) { var e = $('#' + fid); e.focus(); try { if (ss != null) e.setSelectionRange(ss, ss); } catch (x) { /* select 등 */ } }
  var pt = $('#tkPledgeT'); if (pt && V.view) { var k = nextKind(V.view); if (k) pledgeFor(k).then(function (t) { var e2 = $('#tkPledgeT'); if (e2) e2.textContent = t || '서약을 불러오지 못했습니다.'; }); }
}
function mt(id, op, extra) { return simple('/ticket/matter', Object.assign({ id: V.cur, op: op, matterId: id }, extra || {}), '', []); }
function on(e) {
  var c = e.target.closest && e.target.closest('button,a'); if (!c) return;
  var ia = c.getAttribute('data-intro'); if (ia) { introSet(ia === 'close'); return draw(); }
  if (c.getAttribute('data-sign')) return sign(c.getAttribute('data-sign'));
  if (c.getAttribute('data-open')) { e.preventDefault(); V.cur = c.getAttribute('data-open'); say(''); return loadCur().then(draw); }
  var ma = c.getAttribute('data-mact'), mid = c.getAttribute('data-m');
  if (ma === 'add') {
    var kd = c.getAttribute('data-kind'), tx = dv('mNew' + kd).trim(); if (tx.length < 2) { say(ERR.bad_matter, true); return draw(); }
    var body = { id: V.cur, op: 'add', kind: kd, text: tx };
    if (kd === 'event') body.when = dv('mNewWhen'); else body.refs = Object.keys(V.refSel || {}).filter(function (k) { return V.refSel[k]; });
    return simple('/ticket/matter', body, (kd === 'event' ? '사건을 올렸습니다.' : '쟁점을 올렸습니다.') + ' 상대방의 동의를 기다립니다.', ['mNew' + kd, 'mNewWhen']).then(function () { V.refSel = {}; draw(); });
  }
  if (c.id === 'tkChatSend') { var ct = dv('tkChatIn').trim(); if (!ct) return; return simple('/ticket/issue-chat', { id: V.cur, text: ct }, '', ['tkChatIn']).then(function () { var b = $('#tkChat'); if (b) b.scrollTop = b.scrollHeight; }); }
  if (ma === 'proofopen') { V.ui = { proof: mid }; return draw(); }
  if (ma === 'proofsave') return simple('/ticket/matter', { id: V.cur, op: 'proof', matterId: mid, label: dv('mPl' + mid), hash: dv('mPh' + mid) }, 'PDV 증명을 연결했습니다.', ['mPl' + mid, 'mPh' + mid]);
  if (ma === 'unproof') return simple('/ticket/matter', { id: V.cur, op: 'unproof', matterId: mid, proofId: c.getAttribute('data-p') }, '증명을 뗐습니다.', []);
  if (ma === 'import') { var ov = $('#ov'); if (ov && V.view) { ov.value = importText(V.view); try { ov.dispatchEvent(new Event('input', { bubbles: true })); } catch (x) { /* 무시 */ } say('합의된 사건 개요와 쟁점을 재판 화면의 ‘사건 개요’ 칸에 넣었습니다.'); draw(); try { ov.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (x) { /* 무시 */ } } return; }
  if (ma === 'agree') return simple('/ticket/matter', { id: V.cur, op: 'respond', matterId: mid, v: 'agree' }, '동의했습니다.', []);
  if (ma === 'objopen') { V.ui = { obj: mid }; return draw(); }
  if (ma === 'objsave') return simple('/ticket/matter', { id: V.cur, op: 'respond', matterId: mid, v: 'object', note: dv('mOb' + mid) }, '이의를 냈습니다. 이 사실은 ‘쟁점으로 돌리기’로 문구를 다시 합의할 수 있습니다.', ['mOb' + mid]);
  if (ma === 'edit') { V.ui = { edit: mid }; delete V.draft['mEd' + mid]; return draw(); }
  if (ma === 'editsave') { var bd = { id: V.cur, op: 'edit', matterId: mid, text: dv('mEd' + mid) }; if (V.draft['mEw' + mid] != null) bd.when = V.draft['mEw' + mid]; return simple('/ticket/matter', bd, '고쳤습니다. 상대방의 동의를 다시 받아야 합니다.', ['mEd' + mid, 'mEw' + mid]); }
  if (ma === 'cancel') { V.ui = {}; return draw(); }
  if (ma === 'remove') return mt(mid, 'remove');
  if (c.id === 'tkCreate') return createTicket();
  if (c.id === 'tkBack') { V.cur = null; V.view = null; V.lastLink = ''; V.draft = {}; V.ui = {}; say(''); return draw(); }
  if (c.id === 'tkStSave') return simple('/ticket/statement', { id: V.cur, text: dv('tkSt', (V.view.statements[V.view.me.role] || {}).text) }, '진술을 저장했습니다.', ['tkSt']);
  if (c.id === 'tkPrSave') return simple('/ticket/proposal', { id: V.cur, text: dv('tkPr') }, '올렸습니다. 이제 양쪽이 수락 서명을 할 수 있습니다.', ['tkPr']);
  if (c.id === 'tkMedSave') return simple('/ticket/mediator', { id: V.cur, mediator: dv('tkMedSet') }, '조정인을 지정했습니다.', ['tkMedSet']);
  if (c.id === 'tkWd') { if (V.ui.wd) return simple('/ticket/withdraw', { id: V.cur }, '철회했습니다.'); V.ui = { wd: 1 }; c.textContent = '정말 철회합니다(한 번 더 누르세요)'; return; }
}
function onInput(e) { var t = e.target; if (t.id && /^(tk|m)/.test(t.id) && t.id !== 'tkPledge') V.draft[t.id] = t.value; }
function onChange(e) {
  var rf = e.target.getAttribute && e.target.getAttribute('data-ref'); if (rf) { V.refSel = V.refSel || {}; V.refSel[rf] = e.target.checked; draw(); return; }
  if (e.target.id === 'tkRole') { V.form.role = e.target.value; draw(); }
  if (e.target.id === 'tkTrack') { V.form.track = e.target.value; draw(); }
}
async function init() {
  var host = document.querySelector('main'), h1 = $('#pgh'); if (!host || $('#tk')) return;
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  var root = document.createElement('section'); root.id = 'tk'; root.setAttribute('aria-label', '재판 티켓·서명');
  var rb = document.querySelector('.recbar');
  if (rb && rb.parentNode) rb.parentNode.insertBefore(root, rb);   // ‘재판 시뮬레이션 기록’ 섹션 바로 위
  else if (h1 && h1.parentNode === host) h1.insertAdjacentElement('afterend', root); else host.insertBefore(root, host.firstChild);
  root.addEventListener('click', on); root.addEventListener('input', onInput); root.addEventListener('change', onChange);
  root.innerHTML = '<p class="sub">재판 티켓을 불러오는 중…</p>';
  await handleEntry(); var o = await loadMine();
  if (o.status === 401) { root.innerHTML = '<div class="card t"><h2>재판 티켓</h2><p class="sub">티켓을 열거나 초대 링크로 들어오려면 나비웹에 로그인해야 합니다. 로그인한 뒤 이 화면을 새로 고침하세요.</p></div>'; return; }
  if (!V.cur && V.mine.length === 1 && V.mine[0].status !== 'withdrawn') V.cur = V.mine[0].id;
  await loadCur(); draw();
  V.timer = setInterval(function () { if (document.hidden || V.busy) return; var a = document.activeElement; if (a && a.closest && a.closest('#tk') && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName)) return; loadCur().then(function () { if (V.view) draw(); }); }, 8000);
}
window.KlawTicket = { init: init, nextKind: nextKind, stepOf: stepOf };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
