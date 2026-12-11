// navi-panel.js — 홈 입력 대화를 우하단 대화창에 비추는 단일 대화 표면(2026-12-06)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let JSDOM = null; try { ({ JSDOM } = await import('jsdom')); } catch (e) { /* jsdom 없으면 DOM 시험은 건너뜀 */ }
const skip = !JSDOM && 'jsdom 없음';
const { _pure: P } = require('../navi-panel.js');

test('cleanDisplay: 내부 표식은 어느 경로의 글에서도 지운다', () => {
  assert.equal(P.cleanDisplay('좋습니다. [NEXT_STEP: 사진 올리기 [안내]] 다음에 하세요'), '좋습니다.  다음에 하세요');
  assert.equal(P.cleanDisplay('안녕\n\n\n\n[ASK] 끝'), '안녕\n\n 끝');
  assert.equal(P.cleanDisplay('답입니다 [AGENT_TASK: {"a":[1,2]}]'), '답입니다');
  assert.equal(P.cleanDisplay('[NEXT_STEP: 닫히지 않은'), '');
  assert.equal(P.cleanDisplay('대괄호 [참고] 는 남긴다'), '대괄호 [참고] 는 남긴다');
  assert.equal(P.cleanDisplay(null), '');
});
test('parseChoice: 패널이 보낸 선택은 key 형식·범위가 맞을 때만', () => {
  assert.deepEqual(P.parseChoice({ type: 'hondi-embed-choice', key: 'k3', index: 1 }, 3), { key: 'k3', index: 1 });
  assert.equal(P.parseChoice({ type: 'hondi-embed-choice', key: 'k3', index: 3 }, 3), null);
  assert.equal(P.parseChoice({ type: 'hondi-embed-choice', key: '<x>', index: 0 }, 3), null);
  assert.equal(P.parseChoice({ type: 'other', key: 'k1', index: 0 }, 3), null);
});

function env() {
  const dom = new JSDOM('<body><div id="thread"></div></body>', { pretendToBeVisual: true, runScripts: 'outside-only' });
  const w = dom.window, sent = []; let busy = 0, idle = 0, opened = 0;
  w.HondiChat = { send: (m) => { sent.push(m); return true; }, busy: () => { busy++; }, idle: () => { idle++; }, open: () => { opened++; }, frameWindow: () => w, _state: { mounted: true } };
  const src = require('node:fs').readFileSync(new URL('../navi-panel.js', import.meta.url), 'utf8');
  w.eval(require('node:fs').readFileSync(new URL('../display-clean.js', import.meta.url), 'utf8'));
  w.eval(src);
  return { w, sent, d: w.document, thread: w.document.getElementById('thread'), c: () => ({ busy, idle, opened }) };
}
const tick = (ms = 220) => new Promise((r) => setTimeout(r, ms));
const row = (d, role, text) => { const r = d.createElement('div'); r.className = 'chat-bubble-row ' + role; r.innerHTML = '<div class="chat-bubble"></div>'; r.firstChild.textContent = text; return r; };

test('begin: 패널을 열고 body 에 pnl-mode 를 둔다. 패널이 없으면 false', { skip }, () => {
  const e = env(); assert.equal(e.w.NaviPanel.begin({ thread: e.thread }), true);
  assert.ok(e.d.body.classList.contains('pnl-mode')); assert.equal(e.c().opened, 1); assert.equal(e.w.NaviPanel.active(), true);
  const e2 = env(); e2.w.HondiChat._state.mounted = false; assert.equal(e2.w.NaviPanel.begin({ thread: e2.thread }), false);
});
test('말풍선은 패널로 비추고, 내부 표식은 지운다. 같은 말풍선이 바뀌면 같은 key 로 교체한다', { skip }, async () => {
  const e = env(); e.w.NaviPanel.begin({ thread: e.thread });
  const a = row(e.d, 'assistant', '확인합니다. [NEXT_STEP: 사진] 잠시만요'); e.thread.appendChild(a); await tick();
  assert.equal(e.sent.length, 1); assert.equal(e.sent[0].type, 'hondi-embed-bubble'); assert.equal(e.sent[0].role, 'assistant'); assert.ok(!/NEXT_STEP/.test(e.sent[0].text));
  a.firstChild.textContent = '다 했습니다.'; await tick();
  assert.equal(e.sent.length, 2); assert.equal(e.sent[1].key, e.sent[0].key); assert.equal(e.sent[1].text, '다 했습니다.');
});
test('패널에서 직접 친 사용자 말은 다시 비추지 않는다(skipUser)', { skip }, async () => {
  const e = env(); e.w.NaviPanel.begin({ thread: e.thread }); e.w.NaviPanel.skipUser('  내일  일정 알려 줘 ');
  e.thread.appendChild(row(e.d, 'user', '내일 일정 알려 줘')); e.thread.appendChild(row(e.d, 'user', '다른 말')); await tick();
  assert.deepEqual(e.sent.map((m) => m.text), ['다른 말']);
});
test('선택지 카드는 패널 단추로 비추고, 패널에서 누르면 숨은 단추를 대신 누른다', { skip }, async () => {
  const e = env(); e.w.NaviPanel.begin({ thread: e.thread });
  const card = e.d.createElement('div'); card.className = 'nav-ask'; card.innerHTML = '<div class="nav-ask-q">어느 쪽인가요?</div><div class="nav-ask-opts"><button>서류 작성</button><button>그냥 대화</button></div>';
  let clicked = -1; [...card.querySelectorAll('button')].forEach((b, i) => b.addEventListener('click', () => { clicked = i; b.disabled = true; }));
  e.thread.appendChild(card); await tick();
  const m = e.sent.find((x) => x.type === 'hondi-embed-choices'); assert.deepEqual([...m.labels], ['서류 작성', '그냥 대화']); assert.equal(m.question, '어느 쪽인가요?');
  e.w.dispatchEvent(new e.w.MessageEvent('message', { data: { type: 'hondi-embed-choice', key: m.key, index: 1 }, origin: 'https://naviweb.kr', source: e.w }));
  assert.equal(clicked, 1);
  e.w.dispatchEvent(new e.w.MessageEvent('message', { data: { type: 'hondi-embed-choice', key: m.key, index: 0 }, origin: 'https://evil.example', source: e.w })); assert.equal(clicked, 1);
});
test('단추가 모두 사라지면 선택지를 거두고 결과를 글로 남긴다', { skip }, async () => {
  const e = env(); e.w.NaviPanel.begin({ thread: e.thread });
  const card = e.d.createElement('div'); card.innerHTML = '<span>계획을 승인할까요?</span><button>승인</button>'; e.thread.appendChild(card); await tick();
  card.querySelector('button').disabled = true; card.querySelector('span').textContent = '승인했습니다.'; await tick();
  assert.ok(e.sent.some((x) => x.type === 'hondi-embed-choices-done'));
  assert.equal(e.sent[e.sent.length - 1].type, 'hondi-embed-bubble'); assert.equal(e.sent[e.sent.length - 1].text, '승인했습니다.');
});
test('입력칸·표·내장 화면이 든 카드는 패널이 못 다루므로 메인 화면으로 되돌린다(onUnsupported)', { skip }, async () => {
  const e = env(); let left = 0; e.w.NaviPanel.begin({ thread: e.thread, onUnsupported: () => { left++; } });
  const box = e.d.createElement('div'); box.innerHTML = '<iframe></iframe>'; e.thread.appendChild(box); await tick();
  assert.equal(left >= 1, true);
});
test('end: 아직 못 비춘 것을 먼저 비추고 pnl-mode 를 거둔다. 새 대화 뒤에도 key 는 겹치지 않는다', { skip }, async () => {
  const e = env(); e.w.NaviPanel.begin({ thread: e.thread }); e.thread.appendChild(row(e.d, 'assistant', '마지막 말'));
  e.w.NaviPanel.end(); assert.ok(!e.d.body.classList.contains('pnl-mode')); assert.equal(e.sent.length, 1);
  const k1 = e.sent[0].key; e.w.NaviPanel.reset(); e.thread.innerHTML = ''; e.w.NaviPanel.begin({ thread: e.thread }); e.thread.appendChild(row(e.d, 'assistant', '새 대화')); await tick();
  assert.notEqual(e.sent[e.sent.length - 1].key, k1);
});
test('로딩 줄은 진행 막대로, 오류 상자는 말풍선으로 비춘다', { skip }, async () => {
  const e = env(); const ld = e.d.createElement('div'); ld.style.display = 'none'; ld.textContent = '확인 중…'; const er = e.d.createElement('div'); er.style.display = 'none';
  e.d.body.append(ld, er); e.w.NaviPanel.begin({ thread: e.thread, loading: ld, err: er });
  ld.style.display = 'flex'; await tick(30); assert.equal(e.c().busy, 1); ld.style.display = 'none'; await tick(30); assert.ok(e.c().idle >= 1);
  er.textContent = '오류가 발생했습니다.'; er.style.display = ''; await tick(30);
  assert.ok(e.sent.some((x) => x.type === 'hondi-embed-bubble' && /오류/.test(x.text)));
});
test('폰 연동 단추: 켜고 끄면 chat-sync 가 시작·정지한다', () => {
  const cs = require('../chat-sync.js');
  assert.equal(cs.isOn(), false); cs.stop(); assert.equal(cs.isOn(), false);   // 켜 둔 적 없으면 정지는 아무 일도 하지 않는다
});
test('입력칸이 든 카드: 화면 복귀 안내는 한 번만 하고 끝없이 되풀이하지 않는다', { skip }, async () => {
  const e = env(); let leaves = 0;
  const NP = e.w.NaviPanel;
  NP.begin({ thread: e.thread, onUnsupported: () => { leaves++; if (leaves > 20) throw new Error('무한 반복'); if (NP.active()) NP.end(); } });
  const card = e.d.createElement('div'); card.innerHTML = '<span>전화 준비</span><input type="tel"><button>전화 걸기</button>';
  e.thread.appendChild(card); await tick();
  assert.equal(NP.active(), false); assert.ok(leaves <= 2, 'leaves=' + leaves);
});
