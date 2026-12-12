// 과제 동기화 화면 쪽 — 합치기 규칙, 두 브라우저 ↔ 실제 서버 코드(있을 때), 켜짐·계정 조건 (2026-11-29)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const SRC = ['task-links.js', 'task-events.js', 'task-card.js', 'task-sync.js'].map(rd);

/** 가짜 서버: 기기별 상태를 그대로 보관한다(암호화는 서버 저장소의 시험이 맡는다). */
function fakeServer() {
  const rows = new Map(); let ts = 0; const log = [];
  return {
    rows, log, account: 'acct-a', fail: null,
    async fetch(url, opt) {
      const op = url.split('/').pop(), b = JSON.parse(opt.body); log.push(op);
      const res = (status, j) => ({ ok: status === 200, status, json: async () => j });
      if (this.fail) return res(502, { ok: false, code: 'L1_ERROR', message: this.fail });
      if (op === 'pull') return res(200, { ok: true, account: this.account, devices: [...rows].map(([id, r]) => (b.known || {})[id] === r.ts ? { id, ts: r.ts, unchanged: true } : { id, ts: r.ts, state: JSON.parse(r.state) }) });
      if (op === 'push') { rows.set(b.device, { state: JSON.stringify(b.state), ts: ++ts }); return res(200, { ok: true, ts, account: this.account }); }
      rows.clear(); return res(200, { ok: true, removed: 1 });
    },
  };
}
/** 크롬 프로필 하나 */
function browser(server, { ownPc = true, login = true } = {}) {
  const store = new Map();
  const localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => { if (ctx.full === k) throw new Error('quota'); store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
  const ctx = { localStorage, crypto: globalThis.crypto, console, full: null, login, KAuth: { getToken: () => ctx.login ? 'tok' : null }, fetch: (u, o) => server.fetch(u, o), document: { cookie: ownPc ? 'a=1; hondi_pc=own' : 'a=1', getElementById: () => null } };
  ctx.window = ctx; vm.createContext(ctx);
  for (const s of SRC) vm.runInContext(s, ctx);
  const read = () => JSON.parse(store.get('plans') || '{}');
  ctx.TaskSyncHost = {
    readPlans: read,
    writePlans: (plans, removed) => { const cur = read(); for (const id of removed) delete cur[id]; Object.assign(cur, JSON.parse(JSON.stringify(plans))); store.set('plans', JSON.stringify(cur)); return true; },
    changed: () => { ctx.changes = (ctx.changes || 0) + 1; }, confirm: async () => true,
  };
  return {
    ctx, store, read,
    add: (id, text, updated, extra) => { const p = read(); p[id] = { id, title: text, text, updated, ...extra }; store.set('plans', JSON.stringify(p)); },
    del: (id, at) => { const p = read(); delete p[id]; store.set('plans', JSON.stringify(p)); ctx.TaskSync.noteDeleted(id, at); },
    sync: () => ctx.TaskSync.run(),
  };
}
const J = (v) => JSON.parse(JSON.stringify(v));

test('한 창의 과제가 같은 계정의 다른 창에 나타난다 — 카드·Event·소속 포함, 원본은 그대로', async () => {
  const s = fakeServer(), a = browser(s), b = browser(s);
  a.add('g1', '# 과제: GitHub 장애 복구', 100, { card: { type: '일반', items: [{ kind: 'rcptno', value: '12345', source: 'user', at: 1 }] } });
  a.ctx.TaskLinks.set('mail:7', 'guide:g1', { label: '메일' }, 110);
  a.ctx.TaskEvents.mailSent({ task: 'guide:g1', item: 'mail:7', subject: '복구 요청', to: ['x@y.z'] }, 120);
  assert.equal(await a.sync(), true);
  assert.equal(await b.sync(), true);
  assert.deepEqual(b.read(), a.read());
  assert.equal(b.ctx.TaskLinks.get('mail:7').task, 'guide:g1');
  assert.equal(b.ctx.TaskEvents.all()[0].what, '복구 요청');
  assert.equal(b.ctx.changes, 1);
});

test('빈 창·빈 서버는 아무것도 지우지 않는다', async () => {
  const s = fakeServer(), a = browser(s), empty = browser(s);
  a.add('g1', 'A', 100); await a.sync(); await empty.sync(); await a.sync();
  assert.equal(a.read().g1.text, 'A'); assert.equal(empty.read().g1.text, 'A');
  s.rows.clear(); await a.sync();   // 서버가 비어도 다시 올린다
  assert.equal(a.read().g1.text, 'A');
});

test('더 나중에 고친 쪽이 이기고, 바뀌기 전 내용은 남긴다', async () => {
  const s = fakeServer(), a = browser(s), b = browser(s);
  a.add('g1', 'v1', 100); await a.sync(); await b.sync();
  a.add('g1', 'A 수정', 200); b.add('g1', 'B 수정', 300);
  await a.sync(); await b.sync(); await a.sync();
  assert.equal(a.read().g1.text, 'B 수정'); assert.equal(b.read().g1.text, 'B 수정');
  const kept = JSON.parse(a.store.get('navi_task_sync_replaced_v1'));
  assert.ok(kept.some((k) => k.plan.text === 'A 수정'));
});

test('지우기는 지운 기록으로만 전달되고, 지운 뒤 다시 고친 것은 살아난다', async () => {
  const s = fakeServer(), a = browser(s), b = browser(s), c = browser(s);
  a.add('g1', 'A', 100); a.add('g2', 'B', 100); await a.sync(); await b.sync(); await c.sync();
  b.ctx.TaskLinks.set('mail:1', 'guide:g1', {}, 110);
  a.del('g1', 500); await a.sync(); await b.sync();
  assert.deepEqual(Object.keys(b.read()), ['g2']);
  assert.equal(b.ctx.TaskLinks.taskOf('mail:1'), 'etc');
  assert.ok(JSON.parse(b.store.get('navi_task_sync_replaced_v1')).some((k) => k.plan.id === 'g1'));
  c.add('g1', '지운 뒤 다시 고침', 900); await c.sync(); await a.sync(); await b.sync();
  assert.equal(a.read().g1.text, '지운 뒤 다시 고침'); assert.equal(b.read().g1.text, '지운 뒤 다시 고침');
});

test('바뀐 것이 없으면 다시 올리지 않고, 두 창은 곧 같아진다', async () => {
  const s = fakeServer(), a = browser(s), b = browser(s);
  a.add('g1', 'A', 100); b.add('g2', 'B', 100);
  for (let i = 0; i < 3; i++) { await a.sync(); await b.sync(); }
  s.log.length = 0;
  await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual(s.log, ['pull', 'pull', 'pull']);
});

test('내 PC 가 아니면 켜기 전에는 요청을 보내지 않는다 · 끄면 멈춘다 · 로그인 전에는 보내지 않는다', async () => {
  const s = fakeServer(), pub = browser(s, { ownPc: false });
  pub.add('g1', 'A', 100);
  assert.equal(await pub.sync(), false); assert.equal(s.log.length, 0);
  assert.equal(await pub.ctx.TaskSync.turnOn(), true); assert.equal(s.rows.size, 1);
  pub.ctx.TaskSync.turnOff(); s.log.length = 0;
  assert.equal(await pub.sync(), false); assert.equal(s.log.length, 0);
  const out = browser(s, { login: false });
  assert.equal(await out.sync(), false); assert.equal(s.log.length, 0);
  assert.ok(out.ctx.TaskSync.barHtml().includes('로그인하면'));
});

test('다른 계정으로 로그인하면 올리지도 내려받지도 않는다', async () => {
  const s = fakeServer(), a = browser(s);
  a.add('g1', 'A 계정의 과제', 100); await a.sync();
  s.account = 'acct-b'; s.rows.clear(); s.rows.set('bbbbbbbbbbbbbbbb', { ts: 99, state: JSON.stringify({ v: 1, plans: { gb: { id: 'gb', text: 'B', updated: 1 } } }) });
  s.log.length = 0;
  assert.equal(await a.sync(), false);
  assert.deepEqual(s.log, ['pull']); assert.deepEqual(Object.keys(a.read()), ['g1']);
  assert.ok(a.ctx.TaskSync.barHtml().includes('다른 계정'));
});

test('서버 실패·저장 공간 부족에도 이 브라우저의 과제는 그대로다', async () => {
  const s = fakeServer(), a = browser(s), b = browser(s);
  a.add('g1', 'A', 100); await a.sync(); await b.sync();
  a.add('g1', 'A2', 200); s.fail = 'down';
  assert.equal(await a.sync(), false); assert.equal(a.read().g1.text, 'A2'); s.fail = null; await a.sync();
  b.ctx.full = 'navi_task_sync_replaced_v1';   // 바뀌기 전 내용을 남길 수 없으면 덮어쓰지 않는다
  assert.equal(await b.sync(), false); assert.equal(b.read().g1.text, 'A');
  b.ctx.full = null; assert.equal(await b.sync(), true); assert.equal(b.read().g1.text, 'A2');
});

test('올바르지 않은 원격 자료는 버린다', () => {
  const T = browser(fakeServer()).ctx.TaskSync;
  const bad = JSON.parse('{"v":1,"plans":{"__proto__":{"text":"x","updated":1},"a b":{"text":"x","updated":1},"ok":{"text":"y","updated":2},"no":{"updated":3}},"tombs":{"constructor":5},"events":[null,{"type":"mail.sent"}],"links":{"__proto__":{"task":"etc"},"zzz":{"task":"etc"}}}');
  const m = T.merge({}, [bad, null, 7]);
  assert.deepEqual(Object.keys(m.state.plans), ['ok']);
  assert.deepEqual(J(m.state), { v: 1, plans: { ok: { id: 'ok', text: 'y', updated: 2 } }, tombs: {}, events: [], links: {} });
  assert.equal(({}).text, undefined);
});

test('본문이 아직 없는 새 과제는 지우지 않는다', async () => {
  const s = fakeServer(), a = browser(s), b = browser(s);
  a.add('g1', 'A', 100); await a.sync();
  const p = b.read(); p.gnew = { id: 'gnew' }; b.store.set('plans', JSON.stringify(p));
  await b.sync();
  assert.deepEqual(Object.keys(b.read()).sort(), ['g1', 'gnew']);
});

test('desktop.html 연결 — 지우는 두 곳과 PDV 의 지운 기록, 되살아남 방지, 스크립트 등록', () => {
  const d = rd('desktop.html'), paths = rd('ops/naviweb-proxy/mail-paths.js');
  assert.equal(d.split('TaskSync.noteDeleted(').length - 1, 3);
  assert.ok(d.includes('TaskSync.deletedAt(id) >= ru'));
  assert.ok(d.includes('window.TaskSyncHost = {'));
  assert.ok(/<script src="task-sync\.js\?v=/.test(d));
  assert.ok(paths.includes('"task-sync.js"'));
  assert.ok(rd('task-home.js').includes('TaskSync.barHtml()'));
});

test('계획서 없이 이름만 있는 새 과제도 올린다(빈 본문)', () => {
  const T = browser(fakeServer()).ctx.TaskSync;
  const local = { v: 1, plans: { g9: { id: 'g9', title: '서버 저장 테스트', updated: 5 } } };
  const m = T.merge(local, []);
  assert.deepEqual(Object.keys(m.state.plans), ['g9']);
  assert.equal(m.state.plans.g9.text, '');
  assert.equal(m.state.plans.g9.title, '서버 저장 테스트');
});
