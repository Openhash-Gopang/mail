/**
 * tests/doc-helper.test.mjs — 서류 작성 도우미 인계(2026-11-04)의 순수 로직과 desktop.html 연결 (DOM 없음).
 * 실행: node --test tests/doc-helper.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../doc-helper.js');
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');

const ATT = [{ l: '집행권원 사본 1부', up: false }, { l: '송달증명원 1부', up: false }, { l: '채무자 재산목록 1부', up: true }];

test('matchLabel: 정확·정규화 일치, 후보가 하나일 때만 부분 일치, 모호하면 null', () => {
  const ls = ['1. 집행권원 사본 1부', '송달증명원 1부', '법인등기사항증명서 (제3채무자)', '법인등기사항증명서 (채무자)'];
  assert.equal(D.matchLabel('송달증명원 1부', ls), '송달증명원 1부');
  assert.equal(D.matchLabel('집행권원사본1부', ls), '1. 집행권원 사본 1부');
  assert.equal(D.matchLabel('송달증명원', ls), '송달증명원 1부');
  assert.equal(D.matchLabel('법인등기사항증명서', ls), null, '둘 이상이 겹치면 고르지 않는다');
  assert.equal(D.matchLabel('', ls), null); assert.equal(D.matchLabel('가', ls), null); assert.equal(D.matchLabel('없는 서류', ls), null);
});

test('applySlot: 원본을 바꾸지 않고 한 항목만 갱신, 모르는 상태·none·up 은 무시, 길이 제한', () => {
  const a = {}; const b = D.applySlot(a, '송달증명원 1부', 'queued', '');
  assert.deepEqual(a, {}); assert.equal(b['송달증명원 1부'].state, 'queued');
  const c = D.applySlot(b, '집행권원 사본 1부', 'failed', 'x'.repeat(200));
  assert.equal(Object.keys(c).length, 2); assert.equal(c['집행권원 사본 1부'].note.length, 80);
  assert.deepEqual(D.applySlot(c, '가나', 'bogus', ''), c);
  assert.deepEqual(D.applySlot(c, '가나', 'none', ''), c);
  assert.deepEqual(D.applySlot(c, '', 'queued', ''), c);
});

test('pendingLabels: 맡김·진행 중만 "끝나지 않은 일"', () => {
  let s = {}; for (const [l, st] of [['a서류', 'queued'], ['b서류', 'pending'], ['c서류', 'sent'], ['d서류', 'received'], ['e서류', 'failed']]) s = D.applySlot(s, l, st, '');
  assert.deepEqual(D.pendingLabels(s).sort(), ['a서류', 'b서류']);
  assert.deepEqual(D.pendingLabels(null), []);
});

test('attachCtx: 항목별 상태·도우미 연결·저장 여부를 SP 가 읽는 문장으로', () => {
  let s = D.applySlot({}, '송달증명원 1부', 'queued', '');
  s = D.applySlot(s, '집행권원 사본 1부', 'failed', '로그인 취소');
  const t = D.attachCtx({ attach: ATT, slots: s, agentOn: true, saved: false, planFor: (l) => /등기/.test(l) });
  assert.match(t, /첨부서류 3건:/);
  assert.match(t, /- 집행권원 사본 1부: 실패 — 로그인 취소/);
  assert.match(t, /- 송달증명원 1부: 맡김 — 사용자가 도우미를 시작하기를 기다림/);
  assert.match(t, /- 채무자 재산목록 1부: 파일 올림/);
  assert.match(t, /나비웹 도우미: 연결됨/); assert.match(t, /작성 완료 저장: 안 함/);
  assert.doesNotMatch(t, /\[전용 절차\]/);
  const u = D.attachCtx({ attach: [{ l: '법인등기사항증명서 (제3채무자)', up: false }], slots: {}, agentOn: false, saved: true, planFor: (l) => /등기/.test(l) });
  assert.match(u, /법인등기사항증명서 \(제3채무자\): 없음 \[전용 절차\]/); assert.match(u, /연결 안 됨/); assert.match(u, /저장: 함/);
});

test('attachCtx: 서류 화면이 목록을 안 알려 주면(옛 페이지) 그 사실과 맡긴 항목만 보인다', () => {
  const t = D.attachCtx({ attach: null, slots: D.applySlot({}, '송달증명원', 'pending', ''), agentOn: true });
  assert.match(t, /화면이 목록을 알려 주지 않았다/); assert.match(t, /- 송달증명원: 진행 중/);
});

test('planTask: 도우미가 없으면 맡기지 않는다', () => {
  const r = D.planTask({ slot: '송달증명원 1부', goal: '대법원 전자소송에서 송달증명원 발급 화면까지' }, { agentOn: false });
  assert.equal(r.ok, false); assert.equal(r.code, 'no-agent'); assert.match(r.msg, /확장 프로그램/);
});
test('planTask: 비밀번호·주민등록번호가 든 goal 은 거부한다', () => {
  for (const g of ['정부24에서 인감증명서 발급, 비밀번호는 1234', '주민번호 900101-1234567 로 조회', '계좌번호 123 로 결제', 'password 입력']) {
    const r = D.planTask({ slot: '인감증명서 1부', goal: g }, { agentOn: true }); assert.equal(r.code, 'secret', g);
  }
  assert.equal(D.planTask({ slot: '인감증명서 1부', goal: '정부24에서 인감증명서 발급 화면까지 진행' }, { agentOn: true }).ok, true);
});
test('planTask: 이미 맡김·진행·전송·받음 항목은 다시 맡기지 않고, 실패 항목은 다시 맡긴다', () => {
  const o = (st) => ({ agentOn: true, labels: ['송달증명원 1부'], slots: D.applySlot({}, '송달증명원 1부', st, '') });
  for (const st of ['queued', 'pending', 'sent', 'received']) assert.equal(D.planTask({ slot: '송달증명원', goal: '발급 화면까지 진행' }, o(st)).code, 'dup', st);
  assert.equal(D.planTask({ slot: '송달증명원', goal: '발급 화면까지 진행' }, o('failed')).ok, true);
});
test('planTask: job 은 항목 이름으로 맞추고, 인증·결제 경계 문구를 항상 붙이며, 500자를 넘지 않는다', () => {
  const r = D.planTask({ slot: '송달증명원', goal: '대법원 전자소송에서 송달증명원 발급 화면까지 진행' }, { agentOn: true, labels: ['송달증명원 1부'] });
  assert.equal(r.ok, true); assert.equal(r.label, '송달증명원 1부'); assert.equal(r.job.slot, '송달증명원 1부'); assert.equal(r.job.playbook, '');
  assert.ok(r.job.goal.endsWith(D.SUFFIX)); assert.match(r.job.goal, /결제는 사용자가 직접/); assert.match(r.job.title, /^첨부서류 발급 — 송달증명원 1부/);
  const long = D.planTask({ slot: '서류', goal: '가'.repeat(300) }, { agentOn: true });
  assert.ok(long.job.goal.length <= 500);
});
test('planTask: 전용 절차(playbook)가 있는 항목은 그 문구 뒤에 SP 의 goal(법인 이름)을 붙인다', () => {
  const slotPlan = (l) => /법인.*등기/.test(l) ? { playbook: 'iros-corp-ecourt', goal: '법인등기사항증명서를 전자소송용으로 결제대상목록에 담아 주세요. 결제는 하지 말고 목록에서 멈춰 주세요. 법인 이름: ' } : null;
  const r = D.planTask({ slot: '법인등기사항증명서', goal: '㈜가나다' }, { agentOn: true, labels: ['법인등기사항증명서 (제3채무자)'], slotPlan });
  assert.equal(r.job.playbook, 'iros-corp-ecourt'); assert.match(r.job.goal, /법인 이름: ㈜가나다/); assert.ok(r.job.goal.endsWith(D.SUFFIX));
  const bad = D.planTask({ slot: '송달증명원', goal: '발급 화면까지 진행' }, { agentOn: true, slotPlan: () => { throw new Error('x'); } });
  assert.equal(bad.ok, true); assert.equal(bad.job.playbook, '');
});
test('planTask: slot·goal 이 비면 조용히 버린다(msg 없음)', () => {
  assert.deepEqual(D.planTask({ slot: '', goal: 'x' }, { agentOn: true }), { ok: false, code: 'empty', msg: '' });
  assert.equal(D.planTask(null, { agentOn: true }).code, 'empty');
});

test('handBackDecision: cancel 은 항상, complete 는 작성 완료 저장 뒤에만, 그 밖은 거부', () => {
  assert.equal(D.handBackDecision('cancel', { saved: false }).ok, true);
  assert.equal(D.handBackDecision('complete', { saved: true }).ok, true);
  const r = D.handBackDecision('complete', { saved: false }); assert.equal(r.ok, false); assert.match(r.msg, /작성 완료로 저장/);
  assert.deepEqual(D.handBackDecision('offtopic', { saved: true }), { ok: false, msg: '' });
  assert.equal(D.handBackDecision('complete').ok, false);
});

test('handBackSummary: 첨부 현황·남은 것·진행 중인 도우미 일·다음 단계를 한 번에, 600자 이내', () => {
  let s = D.applySlot({}, '집행권원 사본 1부', 'received', ''); s = D.applySlot(s, '송달증명원 1부', 'pending', '');
  const t = D.handBackSummary({ title: '채권압류 및 추심명령 신청서', reason: 'complete', attach: ATT, slots: s });
  assert.match(t, /^「채권압류 및 추심명령 신청서」 작성을 마쳤습니다\./);
  assert.match(t, /첨부서류 3건 중 2건을 서류에 넣었습니다\. 남은 것: 송달증명원 1부\./);
  assert.match(t, /도우미가 맡은 1건은 브라우저에서 계속 진행됩니다\./); assert.match(t, /제출 안내가 필요하시면/);
  const c = D.handBackSummary({ title: '서류', reason: 'cancel', attach: null, slots: {} });
  assert.equal(c, '「서류」 작성 도우미를 마쳤습니다.');
  assert.ok(D.handBackSummary({ title: '서', reason: 'complete', attach: Array.from({ length: 20 }, (_, i) => ({ l: '아주 긴 첨부서류 이름 '.repeat(5) + i, up: false })), slots: {} }).length <= 600);
});

// ── desktop.html 연결(소스 단언) ─────────────────────────────────────────────
test('desktop.html: 도우미 SP — 시키지 않고 맡기며, 사용자 몫은 로그인·본인인증·결제뿐', () => {
  const sp = html.slice(html.indexOf('function _docChatSp()'), html.indexOf('function _docChatEnsure('));
  assert.match(sp, /주도권은 너에게 있다/);
  assert.match(sp, /"발급받아 오세요", "직접 신청하세요", "받아 주세요"라고 쓰지 않는다/);
  assert.match(sp, /\[AGENT_TASK: slot=<블록의 항목 이름 그대로>; goal=/);
  assert.match(sp, /사용자의 일은 로그인\(공동인증서 포함\)·본인인증·결제뿐이다/);
  assert.match(sp, /\[DOC_HANDBACK: reason=cancel\]/); assert.match(sp, /\[DOC_HANDBACK: reason=complete\]/);
  assert.match(sp, /나비웹 도우미: 연결 안 됨"이면[\s\S]*이때만 사용자가 직접 발급받도록 안내/);
  assert.match(sp, /서류의 제출·접수는 사용자가 한다/);
  assert.ok(sp.length < 7800, 'hondi 페이지는 spText 를 8000자까지만 받는다: ' + sp.length);
});
test('desktop.html: 첨부·도우미·저장 상태 블록을 항목보다 먼저 놓는다(5800자 절단 대비)', () => {
  const p = html.slice(html.indexOf('async function _docChatPush()'), html.indexOf('function _docChatHandBack('));
  assert.ok(p.indexOf('DocHelper.attachCtx') > 0 && p.indexOf('DocHelper.attachCtx') < p.indexOf("'\\n항목 ' + fields.length"));
  assert.match(p, /slice\(0, 5800\)/);
});
test('desktop.html: 태그 수신은 혼디 대화창 iframe·hondi.net 출처·도우미 세션 중일 때만', () => {
  const h = html.slice(html.indexOf("window.addEventListener('message', function (e) {   // 서류 도우미 SP 가 낸 태그"), html.indexOf('window.addEventListener(\'message\', function (e) {   // 대화창이 전송 직전에'));
  assert.match(h, /d\.type !== 'hondi-embed-agent-task' && d\.type !== 'hondi-embed-doc-handback'/);
  assert.match(h, /e\.source !== f\.contentWindow \|\| !_hcOrigin\(e\)/);   // 출처는 대화창 iframe 의 주소로 확인한다(_hcOrigin)
  assert.match(h, /if \(!_docChat\.on\) return;/);
  assert.match(h, /DocHelper\.handBackDecision\(String\(d\.reason \|\| ''\), \{ saved: _docChat\.saved \}\)/);
});
test('desktop.html: 마친 서류에서는 주도권을 다시 가져가지 않고, 다른 서류를 열면 다시 맡는다', () => {
  const e = html.slice(html.indexOf('function _docChatEnsure('), html.indexOf('function _docChatLeave('));
  assert.match(e, /_docChat\.doneKey === key && \(_docHost\.title \|\| ''\) === _docChat\.doneTitle\) return;/);
  assert.match(html, /!_docChat\.on && _docChat\.doneKey && _docHost\.title && _docHost\.title !== _docChat\.doneTitle/);
});
test('desktop.html: 저장 성공(두 경로)과 도우미 진행 상태가 _docChat 로 이어진다', () => {
  assert.match(html, /_drToast\('작성한 서류에 저장했습니다[^\n]*_docChatOnSaved\(\)/);
  assert.match(html, /\.then\(\(\) => _drCall\('done', \{ id \}\)\)\.then\(\(\) => \{ try \{ _docChatOnSaved\(\)/);
  assert.match(html, /function _agentOnStatus\(s\)[\s\S]{0,900}DocHelper\.applySlot\(_docChat\.slots/);
  assert.match(html, /navi-doc-slot-result'\) \{\s*\n\s*if \(_docChat\.on && window\.DocHelper\)[\s\S]{0,300}'received'/);
  assert.match(html, /<script src="doc-helper\.js\?v=\d+"><\/script>/);
});
test('desktop.html: 확장에 맡기면 도우미가 바로 시작하고 사용자에게 아이콘 클릭을 시키지 않는다', () => {
  const f = html.slice(html.indexOf('async function _docChatAgentTask('), html.indexOf("window.addEventListener('message', function (e) {   // 서류 도우미 SP 가 낸 태그"));
  assert.match(f, /NaviAgent\.queue\(r\.job\)/); assert.match(f, /화면의 안내에 따라 로그인해 주세요/);
  assert.doesNotMatch(f, /아이콘을 눌러/);
});

// ── 도우미가 이끄는 동안의 화면 (2026-11-04) ─────────────────────────
test('helperMode: 서류 모드 + 도우미 SP 주도권 + 서류 확정일 때만', () => {
  const ok = { cmpMode: 'doc', chatOn: true, confirmed: true };
  assert.equal(D.helperMode(ok), true);
  for (const k of ['chatOn', 'confirmed']) assert.equal(D.helperMode({ ...ok, [k]: false }), false, k);
  assert.equal(D.helperMode({ ...ok, cmpMode: 'default' }), false);
  assert.equal(D.helperMode(null), false);
});

test('slotAsk · isSendFailure', () => {
  assert.equal(D.slotAsk('송달증명원 1부'), '“송달증명원 1부” 항목을 도우미가 가져와 주세요.');
  assert.equal(D.slotAsk(''), '');
  assert.equal(D.isSendFailure('앞의 요청을 처리하는 중입니다. 잠시 뒤 다시 보내 주세요.'), true);
  assert.equal(D.isSendFailure('이 기관의 상담은 준비 중입니다.'), true);
  assert.equal(D.isSendFailure('집행문은 법원에서 발급합니다.'), false);
});

test('desktop.html: 메인 입력창·예시 버튼은 서류 검색 그대로, 도우미 줄은 연결 상태만, 가져오기 버튼은 도우미 SP 로', () => {
  assert.match(html, /if \(_cmpMode === 'doc'\) \{ await _docHostSubmit\(true\); return; \}/, '서류 모드의 메인 입력은 서류 검색·선택');
  assert.doesNotMatch(html, /cmp-helper-strip|cmp-helper-search|_docHelperSearch|data-helper="1"\] \.cmp-inrow/, '입력창을 접거나 안내줄을 두지 않는다');
  assert.match(html, /#tab-compose\[data-helper="1"\] \.doc-agent select[^{]*\.da-ext\{display:none!important\}/, '도우미 줄의 입력·선택·버튼은 숨김(연결 상태만)');
  assert.match(html, /연결됨';/, '연결 상태 문구');
  assert.doesNotMatch(html, /어느 사이트든 맡길 수 있습니다/);
  assert.match(html, /function _agentFetchSlot\(label(?:, fresh)?\) \{\n  if \(window\.DocHelper && _cmpMode === 'doc' && _docChat\.on\) \{[\s\S]{0,1000}_docHelperSend\(DocHelper\.slotAsk\(label(?:, fresh)?\)\)/, '항목의 "도우미가 가져오기"는(즉시 맡길 수 없는 것은) 도우미 SP 로');
  assert.match(html, /input\.value\.trim\(\) \|\| \(_docHost\.loaded && _docHost\.confirmed \? String\(_docHost\.title/, '입력창이 비어도 작성 중인 서류는 Draft 로 저장');
});

test('desktop.html: 서류를 작성하는 동안 입력창 잠금 — 서류 이름만 보이고, 예시·새 서류는 막고, Draft 저장 후 새 서류로 푼다', () => {
  assert.match(html, /function _docLocked\(\) \{ return _cmpMode === 'doc' && _docHost\.loaded && _docHost\.confirmed && !!_docHost\.writing; \}/);
  assert.match(html, /input\.readOnly = true;[\s\S]{0,260}if \(full\) input\.value = full;/, '잠그면 작성 중인 서류의 전체 이름을 보인다');
  assert.match(html, /async function _docHostSubmit\(pick, resume\) {\n  if \(_docLocked\(\)\) \{ _drToast\(_DOC_LOCK_MSG\); return; \}/, '잠긴 동안 Enter 로 서류를 바꿀 수 없다');
  assert.match(html, /_docHost\.confirmed = true; _docHelperSync\(\); _docLockOn\(\);/, '서류를 확정하면 잠근다');
  assert.match(html, /function _docHostInput\(\) \{\n  if \(_cmpMode !== 'doc'\) return;\n  if \(_docLocked\(\)\)/, '잠긴 동안 입력 변화는 서류에 보내지 않는다');
  assert.match(html, /function _cmpExToggle\(e\) \{ if \(e\) e\.stopPropagation\(\); if \(_docLocked\(\)\)/, '잠긴 동안 예시 단추도 막는다');
  assert.match(html, /#tab-compose\[data-docwrite="1"\] #cmp-ex-btn,#tab-compose\[data-docwrite="1"\] #cmp-mic-btn\{opacity:\.4;pointer-events:none\}/);
  assert.match(html, /class="btn btn-sm da-new" onclick="_docNewAfterSave\(this\)"[^>]*>Draft 저장 후 새 서류</);
  assert.match(html, /\.doc-agent \.da-new\{display:none\}\n#tab-compose\[data-docwrite="1"\] \.doc-agent \.da-new\{display:inline-flex\}/, '이 단추는 잠긴 동안에만 보인다');
  // 풀리는 곳: 작성 완료 저장 · 서류 페이지에서 직접 완료 · 모드 해제/새 서류
  assert.match(html, /await _drCall\('done', \{ id: cap\.id \}\); _docLockOff\(\);/);
  assert.match(html, /_drRecordDone\(d\); _docLockOff\(\);/);
  assert.match(html, /function _docHostReset\(\) \{\n  _docHost\.confirmed = false; _docHost\.writing = false;/);
  // 새 서류: 저장에 실패하면 서류를 지우지 않는다
  const fn = html.slice(html.indexOf('async function _docNewAfterSave'), html.indexOf('function _docHelperSend'));
  assert.ok(fn.indexOf("if (!_drAutoSave('new-doc'))") < fn.indexOf("_docHostPost({ type: 'navi-doc-input', text: '' })"), '저장이 먼저, 비우기는 그 뒤');
  assert.match(fn, /return false; \}/, '저장 실패 시 그대로 둔다');
});

test('desktop.html: 도우미 SP — 입력창 잠금을 알고, 다른 요청은 Draft 저장 동의를 한 번 받은 뒤 반납한다', () => {
  const sp = html.slice(html.indexOf('function _docChatSp()'), html.indexOf('function _docChatEnsure'));
  assert.match(sp, /\[입력창 잠금\]/);
  assert.match(sp, /\[다른 요청\][\s\S]{0,300}Draft 로 저장하고 넘어갈까요/);
  assert.match(sp, /\[DOC_HANDBACK: reason=cancel\] 만 쓴다/);
  assert.match(sp, /서류에 대한 질문이나 지시는 묻지 말고 바로 처리/);
  // 반납(cancel)을 받으면 Draft 저장 → 잠금 해제 경로로 간다
  assert.match(html, /if \(String\(d\.reason\) === 'cancel' && _docLocked\(\)\) \{[\s\S]{0,200}_docNewAfterSave\(null, 'cancel'\)/);
});

test('desktop.html: 서류 쪽이 후보가 여럿이라 고르지 않았다고(navi-doc-pending) 알리면 방금 건 잠금을 푼다', () => {
  assert.match(html, /d\.type === 'navi-doc-pending'\) \{[^\n]*\n    _docHost\.confirmed = false; _docHost\.writing = false; _docHelperSync\(\); _docLockSync\(\);/);
});

test('도우미 줄에는 입력칸·절차 선택·맡기기 버튼이 항상 숨겨진다(입력창 하나)', () => {
  assert.match(html, /\.doc-agent select,\.doc-agent input,\.doc-agent \.da-ext\{display:none!important\}/);
  assert.doesNotMatch(html, /data-helperbar/);
});

test('도우미 줄은 화면에 두지 않고, 버전은 맨 위 오른쪽 배지·Draft 버튼은 맨 위로', () => {
  assert.match(html, /\.doc-agent\{display:none!important\}/);
  assert.match(html, /<span class="agent-badge" id="agent-badge" hidden/);
  assert.match(html, /_agentBadge\('나비웹 도우미 ' \+ _agentInfo\.version\)/);
  assert.match(html, /id="agent-draft" hidden onclick="_docNewAfterSave\(this\)"/);
  assert.match(html, /const dr = document\.getElementById\('agent-draft'\); if \(dr\) dr\.hidden = false;/);
});

test('desktop.html: 내 서류함 — 메뉴·화면·PDV(kind=form) 보관·양식 파일 보관·★ 담기', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(readFileSync(new URL('../hub.js', import.meta.url), 'utf8'), /tab === 'docs' \? '<button[^']*data-hub-act="forms">/);   // 서류 화면 머리글의 '양식함' 단추
  assert.match(html, /id="tab-myforms" class="tab-panel"/);
  assert.match(html, /if \(name === 'myforms'\) _mfRender\(\)/);
  assert.match(html, /id="agent-fav"[^>]*onclick="_mfAddFav\(this\)"/);
  assert.match(html, /kind: 'form', box: 'fav'/);
  assert.match(html, /kind: 'form', box: 'upload'/);
  assert.match(html, /type: 'navi-doc-userform'/);
  assert.match(html, /_mfSaveUpload\(f, buf\)/);
  const src = html.slice(html.indexOf('function _mfHash'), html.indexOf('function _mfNewOpen'));
  const f = new Function(src + '; return { _mfParse };')();
  const form = f._mfParse('점검표', '# 기본\n성명* | 짧은글 | 이름\n보증금 | 금액:원\n구분 | 선택:신규/갱신\n사유 | 긴글');
  assert.equal(form.sections[0].f.length, 4);
  assert.equal(form.sections[0].f[0].req, 1);
  assert.equal(form.sections[0].f[1].u, '원');
  assert.deepEqual(form.sections[0].f[2].o, ['신규', '갱신']);
  assert.equal(f._mfParse('', 'x'), null);
});

test('desktop.html: 서류를 고르면 입력 필드를 화면에서 없애고, 홈으로 새 입력 필드를 부른다 · 맨 위 메뉴는 겹치지 않는다', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(html, /#tab-compose\[data-docopen="1"\]\.doc-live \.chat-composer\{display:none!important\}/);
  assert.match(html, /tab\.setAttribute\('data-docopen', '1'\)/);
  assert.doesNotMatch(html, /doc-fold|_docFold/);
  assert.match(html, /name === 'home' && _docLocked\(\)[^\n]*\n\s*_docNewAfterSave\(null\)\.then\(ok => \{ if \(ok\) _cmpSetMode\('default', \{ force: true \}\); \}\);/);
  assert.match(html, /if \(mode !== 'doc' && _docHost\.loaded\) \{ _docHost\.confirmed = false;/);
  assert.match(html, /header\.topbar:has\(#agent-draft:not\(\[hidden\]\)\) \.topbar-page/);
});

test('desktop.html: 후보를 눌러 고른 서류도 잠그고 접으며, 작성 중 입력창을 건드려도 서류가 사라지지 않는다', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(html, /d\.type === 'navi-doc-confirmed'\) \{[^}]*_docHost\.confirmed = true;[^}]*_docLockOn\(\);/s);
  assert.match(html, /_docHost\.confirmed && _docHost\.title && document\.getElementById\('tab-compose'\)\.classList\.contains\('doc-live'\)\) return;/);
});

test('desktop.html: 새 양식 만들기 — 왼쪽 캔버스 + 오른쪽 양식 작성 SP 대화창, 직접 크기 편집', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.match(html, /function _mfNewOpen\(\) \{ _mfbOpen\(null\); \}/);
  assert.match(html, /persona=form-builder&embed=1/);
  assert.match(html, /type: 'expert-embed-send'/);
  assert.match(html, /e\.origin !== _MFB_HONDI \|\| e\.source !== _MFB\.frame\.contentWindow/);
  assert.match(html, /data-act="edit">수정/);
  const a = html.indexOf('function _mfHash'), b = html.indexOf('function _mfNewOpen');
  const c = html.indexOf('const _MFB = '), d = html.indexOf('// mfb:model-end');
  assert.ok(c > b && d > c);
  const esc = 'const escHtml = s => String(s).replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[ch]));';
  const m = new Function(html.slice(a, b) + '\n' + esc + '\n' + html.slice(c, d) + '; return { _MFB, _mfbParseDsl, _mfbDsl, _mfbBuild, _mfbExtract, _mfbDiff, _mfbSpText, _mfbOpts };')();
  // SP 응답 → 양식 (크기 표기 폭N 줄N, 기본값과 같으면 저장하지 않음)
  const reply = '‘연락처’를 추가했습니다.\n```form\n제목: 점검표\n# 기본\n성명* | 짧은글 | 이름 | 폭4\n비고 | 긴글 | | 폭12 줄6\n일자 | 날짜 | | 폭6\n구분 | 선택:가/나\n금액 | 금액:원 | | 폭99\n```\n[NEXT_STEP: 더 추가]';
  const ex = m._mfbExtract(reply);
  assert.equal(ex.text, '‘연락처’를 추가했습니다.');
  assert.equal(ex.form.title, '점검표');
  const f = ex.form.secs[0].f;
  assert.deepEqual([f[0].w, f[1].w, f[1].r, f[2].w, f[4].w], [4, 0, 6, 0, 0]);   // 폭12(긴글 기본)·폭4(날짜 기본)·범위 밖은 0
  assert.equal(m._mfbExtract('블록 없는 답변').form, null);
  // 화면 상태 → 저장 JSON
  m._MFB.title = '점검표'; m._MFB.secs = ex.form.secs;
  const r = m._mfbBuild();
  assert.equal(r.form.sections[0].f[0].w, 4);
  assert.equal(r.form.sections[0].f[1].r, 6);
  assert.equal(r.form.sections[0].f[1].w, undefined);
  assert.equal(r.form.sections[0].f[3].o.length, 2);
  m._MFB.secs[0].f[3].o = '가';
  assert.match(m._mfbBuild().why, /선택지/);
  m._MFB.secs[0].f[3].o = '가/나'; m._MFB.title = '';
  assert.match(m._mfbBuild().why, /이름/);
  // 표기 왕복과 4000자 제한
  m._MFB.title = '점검표';
  const dsl = m._mfbDsl(false);
  assert.match(dsl, /^제목: 점검표\n# 기본\n성명\* \| 짧은글 \| 이름 \| 폭4\n비고 \| 긴글 \|  \| 줄6/);
  assert.equal(m._mfbParseDsl(dsl).secs[0].f[1].r, 6);
  assert.ok(m._mfbSpText('요청').startsWith('[현재 양식]\n```form\n제목: 점검표'));
  m._MFB.secs[0].f[0].h = '가'.repeat(80); for (let i = 0; i < 40; i++) m._MFB.secs[0].f.push({ id: 900 + i, l: '항목' + i, t: 'short', o: '', un: '', h: '나'.repeat(80), req: false, w: 0, r: 0 });
  assert.ok(m._mfbSpText('요청').length <= 4000);
  // SP 가 목록 기호·## 를 붙여도 읽는다
  assert.equal(m._mfbParseDsl('제목: x\n## 묶음\n- 성명* | 짧은글\n1. 소속').secs[0].f.map(x => x.l).join(), '성명,소속');
  // 변경 요약
  const old = [{ f: [{ l: 'A', t: 'short' }, { l: 'B', t: 'short' }, { l: 'C', t: 'short' }] }];
  const nw = [{ f: [{ l: 'C', t: 'short' }, { l: 'A', t: 'short', w: 4 }, { l: 'D', t: 'short' }] }];
  assert.deepEqual(m._mfbDiff(old, nw), { add: 1, del: 1, move: 1, mod: 1 });
});

test('새 양식 만들기: SP 답이 묶음 8개·항목 60개를 넘으면 넘는 줄은 건너뛰고(앞 묶음에 섞이지 않게) 몇 줄을 뺐는지 알린다', () => {
  const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  const a = html.indexOf('function _mfHash'), b = html.indexOf('function _mfNewOpen');
  const c = html.indexOf('const _MFB = '), d = html.indexOf('// mfb:model-end');
  const esc = 'const escHtml = s => String(s).replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[ch]));';
  const m = new Function(html.slice(a, b) + '\n' + esc + '\n' + html.slice(c, d) + '; return { _mfbParseDsl };')();
  let t = '제목: 큰 양식\n';
  for (let s = 1; s <= 10; s++) { t += '# 묶음' + s + '\n'; for (let i = 1; i <= 2; i++) t += '항목' + s + '-' + i + ' | 짧은글\n'; }
  const r = m._mfbParseDsl(t);
  assert.equal(r.secs.length, 8);
  assert.deepEqual(r.secs[7].f.map(x => x.l), ['항목8-1', '항목8-2']);   // 9·10번째 묶음의 항목이 8번째에 섞이지 않는다
  assert.equal(r.cut, 6);
  let u = '제목: 많은 항목\n# 하나\n'; for (let i = 1; i <= 70; i++) u += '칸' + i + ' | 짧은글\n';
  const r2 = m._mfbParseDsl(u);
  assert.equal(r2.secs[0].f.length, 60); assert.equal(r2.cut, 10);
  assert.equal(m._mfbParseDsl('제목: x\n# a\n성명 | 짧은글').cut, 0);
  assert.match(html, /한도를 넘는 ' \+ rep\.form\.cut \+ '줄은 뺐습니다/);
});

test('도우미 SP: 정부24 개인 민원서류는 이름을 묻지 않고 바로 맡긴다', () => {
  assert.match(html, /3-1\. 정부24 등에서 발급하는 개인 민원서류[^\n]*이름·성명·주민등록번호·주소를 묻지 않고[^\n]*바로 \[AGENT_TASK\]로 맡긴다/);
});

test('대화창: 어떤 말이든 먼저 "잠시 기다려 주십시오"를 답하고 진행 막대를 켜며, 끝나면 끈다', () => {
  const f = html.slice(html.indexOf("d.type !== 'hondi-embed-ai'"));
  assert.match(f, /HondiChat\.say\('잠시 기다려 주십시오\.'\); HondiChat\.busy\(/);
  assert.match(f, /finally \{ _embedCap = null; _embedBusy = false; try \{[^\n]*HondiChat\.idle\(\)/);
  assert.ok(f.indexOf('HondiChat.say(') < f.indexOf('_docAsk(text)'), '본 처리보다 먼저');
});

test('올린 첨부서류를 지우거나 새로 가져오면 도우미 진행 기록을 풀어 다시 맡길 수 있다', async () => {
  const DH = (await import('../doc-helper.js')).default || globalThis.DocHelper;
  const slots = { '주민등록등본': { state: 'received', note: '' } };
  const plan = (s) => DH.planTask({ slot: '주민등록등본', goal: '새로 발급' }, { agentOn: true, labels: ['주민등록등본'], slots: s });
  assert.equal(plan(slots).code, 'dup');          // 받은 기록이 남아 있으면 막힌다
  assert.equal(plan({}).ok, true);                 // 기록을 풀면(_slotReset) 다시 맡길 수 있다
  assert.match(DH.slotAsk('주민등록등본', true), /새로 발급받아 교체/);
});
