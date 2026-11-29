/**
 * tests/pdv-bridge-origin.test.mjs — PDV 중계의 기준 저장소(https://naviweb.kr)와, 빈 새 저장소에 처음 연결할 때의 계획서 보존.
 * 실행: node --test tests/pdv-bridge-origin.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('desktop.html'), panel = read('pdv-panel.js');
function cut(src, from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, from);
  return src.slice(a, b);
}
const BRIDGE = cut(html, "const _DR_ORIGIN = ", '// ── 나비웹 도우미 ↔ 내 데이터 금고');
const SYNC = cut(html, "const _GP_SIG_KEY = ", '// ── 길잡이 알림');
const PANEL = cut(panel, '// 보관 서류: 서류 작성 중 PDV', "  var L=document.getElementById('kd-list');") + '  globalThis.__call=call;\n})();';

function page() {
  const frames = [], posted = [], listeners = [];
  const ctx = {
    setTimeout, clearTimeout, Promise, Error, Object, Date, Math, JSON,
    location: { origin: 'https://naviweb.kr', hostname: 'naviweb.kr' },
    window: { addEventListener: (t, f) => { if (t === 'message') listeners.push(f); } },
    document: {
      createElement: () => {
        const fr = { style: {}, setAttribute() {}, addEventListener(t, f) { if (t === 'load') fr.onload = f; } };
        fr.contentWindow = { postMessage: (msg, target) => posted.push({ msg, target }) };
        return fr;
      },
      body: { appendChild: (f) => frames.push(f) },
    },
  };
  vm.createContext(ctx);
  return { ctx, frames, posted, emit: (e) => listeners.forEach((f) => f(e)) };
}

test('서류 화면 중계: naviweb.kr/_h 를 열고, 그 출처·그 창의 응답만 받는다', async () => {
  const p = page();
  vm.runInContext(BRIDGE + '\nglobalThis.__call=_drCall;', p.ctx);
  const done = p.ctx.__call('caps', {}, 1000);
  assert.equal(p.frames[0].src, 'https://naviweb.kr/_h/pdv-draft-bridge.html');
  const win = p.frames[0].contentWindow;
  p.emit({ origin: 'https://hondi.net', source: win, data: { type: 'pdv-draft-ready' } });
  p.emit({ origin: 'https://naviweb.kr', source: {}, data: { type: 'pdv-draft-ready' } });
  assert.equal(p.posted.length, 0, '다른 출처·다른 창의 준비 신호는 무시');
  p.emit({ origin: 'https://naviweb.kr', source: win, data: { type: 'pdv-draft-ready' } });
  assert.equal(p.posted[0].target, 'https://naviweb.kr');
  p.emit({ origin: 'https://naviweb.kr', source: win, data: { type: 'pdv-draft-result', reqId: p.posted[0].msg.reqId, ok: true, kinds: ['guide'] } });
  assert.deepEqual((await done).kinds, ['guide']);
});

test('내 기록(보관 서류) 중계: 서류 화면과 같은 저장소를 쓴다', async () => {
  for (const withConst of [true, false]) {
    const p = page();
    vm.runInContext((withConst ? "const _DR_ORIGIN='https://naviweb.kr';\n" : '') + PANEL, p.ctx);
    const done = p.ctx.__call('list', {});
    assert.equal(p.frames[0].src, 'https://naviweb.kr/_h/pdv-draft-bridge.html');
    p.frames[0].onload();
    assert.equal(p.posted[0].target, 'https://naviweb.kr');
    const res = { type: 'pdv-draft-result', reqId: p.posted[0].msg.reqId, ok: true, items: [] };
    p.emit({ origin: 'https://naviweb.kr', source: p.frames[0].contentWindow, data: res });
    assert.deepEqual((await done).items, []);
  }
});

test('PDV 저장 경로에 옛 주소가 남지 않고, PDV 화면도 같은 저장소를 연다', () => {
  assert.ok(!BRIDGE.includes("'https://hondi.net'") && !PANEL.includes("'https://hondi.net'"));
  assert.ok(html.includes("const _PDV_URL = 'https://naviweb.kr/_h/pdv.html';"));
});

/** 계획서 동기화 코드를 가짜 저장소에 붙여 실행한다 */
async function sync({ plans, sigs, store }) {
  const ls = new Map([['navi_guide_pdvsig_v1', JSON.stringify(sigs || {})]]);
  const items = new Map((store || []).map((i) => [i.id, i]));
  const guide = { plans: structuredClone(plans), cur: null };
  const ctx = {
    setTimeout, clearTimeout, Date, Object, JSON, Number, String, Error,
    localStorage: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v) },
    document: { getElementById: () => null }, window: {},
    _guide: guide, _guideTitleOf: () => '제목', _guideStore() {}, _guideRender() {}, _guideNotifyCheck() {}, _drInit() {},
    _drCall: async (op, a) => {
      if (op === 'caps') return { kinds: ['guide'] };
      if (op === 'list') return { items: [...items.values()].map(({ body, ...rest }) => rest) };
      if (op === 'get') return { item: items.get(a.id) };
      if (op === 'put') { items.set(a.item.id, { ...a.item }); return { id: a.item.id }; }
      throw new Error('BAD_OP');
    },
  };
  vm.createContext(ctx);
  vm.runInContext(SYNC + '\nglobalThis.__sync=_guidePdvSync;', ctx);
  await ctx.__sync(true);
  return { plans: guide.plans, items };
}
const plan = (id, updated) => ({ id, title: '과제 ' + id, text: '본문 ' + id, updated });

test('빈 새 저장소: 예전에 올렸다는 기록(sig)이 있어도 계획서를 지우지 않고 모두 다시 올린다', async () => {
  const plans = { a: plan('a', 100), b: plan('b', 200) };
  const r = await sync({ plans, sigs: { a: '100:4', b: '200:4' }, store: [] });
  assert.deepEqual(Object.keys(r.plans).sort(), ['a', 'b']);
  assert.deepEqual([...r.items.keys()].sort(), ['guide-a', 'guide-b']);
  assert.equal(r.items.get('guide-a').body, '본문 a');
});

test('저장소에 남은 삭제 표시가 더 오래됐으면 계획서를 지우지 않는다', async () => {
  const r = await sync({ plans: { a: plan('a', 500) }, sigs: {}, store: [{ id: 'guide-a', kind: 'guide', site: 'deleted', subject: '100', body: '' }] });
  assert.ok(r.plans.a);
  assert.equal(r.items.get('guide-a').site, '');
});
