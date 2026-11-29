// 계정 분리 — 한 브라우저를 두 계정이 써도 과제가 섞이지 않는다 (2026-11-30)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const url = (f) => new URL('../' + f, import.meta.url);
const SRC = ['task-account.js', 'task-links.js', 'task-events.js', 'task-card.js', 'task-sync.js'].filter((f) => existsSync(url(f))).map((f) => readFileSync(url(f), 'utf8'));
const tokenOf = (who) => who ? `+8210${who === 'A' ? '11111111' : '22222222'}:9999999999999.sig` : null;

function servers() {
  const by = {};
  const of = (t) => (by[t] ||= { rows: new Map(), ts: 0 });
  return {
    by: (who) => [...of(tokenOf(who)).rows.values()].map((r) => JSON.parse(r.state)),
    async fetch(u, o) {
      const op = u.split('/').pop(), b = JSON.parse(o.body), s = of(b.phone_verify_token), account = 'tag-' + b.phone_verify_token.slice(0, 13);
      const res = (j) => ({ ok: true, status: 200, json: async () => ({ ok: true, ...j }) });
      if (op === 'pull') return res({ account, devices: [...s.rows].map(([id, r]) => ({ id, ts: r.ts, state: JSON.parse(r.state) })) });
      if (op === 'push') { s.rows.set(b.device, { state: JSON.stringify(b.state), ts: ++s.ts }); return res({ ts: s.ts, account }); }
      s.rows.clear(); return res({});
    },
  };
}
/** 크롬 프로필 하나. open(who) = 그 계정으로 로그인한 상태에서 화면을 새로 연다(저장소는 남는다). */
function profile(server, initial = []) {
  const disk = new Map(initial), tab = new Map(), deletedDbs = [];
  const mk = (m) => ({ getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } });
  function open(who) {
    const ctx = { localStorage: mk(disk), sessionStorage: mk(tab), crypto: globalThis.crypto, console, who, reloads: 0, indexedDB: { deleteDatabase: (n) => deletedDbs.push(n) }, location: { hash: '', pathname: '/', search: '', reload: () => { ctx.reloads++; } },
      KAuth: { getToken: () => tokenOf(ctx.who) }, fetch: (u, o) => server.fetch(u, o), document: { cookie: 'hondi_pc=own', getElementById: () => null } };
    ctx.window = ctx; vm.createContext(ctx);
    for (const s of SRC) vm.runInContext(s, ctx);
    const st = () => ctx.TaskAccount ? ctx.TaskAccount.store : ctx.localStorage;
    const read = () => JSON.parse(st().getItem('navi_guide_plans_v1') || '{"plans":{}}').plans;
    const write = (p) => st().setItem('navi_guide_plans_v1', JSON.stringify({ cur: null, plans: p }));
    ctx.TaskSyncHost = { readPlans: read, writePlans: (plans, removed) => { const c = read(); for (const id of removed) delete c[id]; Object.assign(c, JSON.parse(JSON.stringify(plans))); write(c); return true; }, changed() {}, confirm: async () => true };
    return { ctx, titles: () => Object.values(read()).map((p) => p.text).sort(), add: (id, text) => { const p = read(); p[id] = { id, title: text, text, updated: Date.now() }; write(p); }, sync: () => ctx.TaskSync.run() };
  }
  return { disk, tab, deletedDbs, open };
}
const texts = (states) => [...new Set(states.flatMap((s) => Object.values(s.plans).map((p) => p.text)))].sort();

test('A 가 만들고 동기화하지 않은 과제는, B 가 같은 브라우저에서 먼저 동기화해도 B 에게 보이지도 올라가지도 않는다', async () => {
  const s = servers(), pc = profile(s);
  pc.open('A').add('a1', 'A의 과제');
  const b = pc.open('B');
  assert.deepEqual(b.titles(), []);
  await b.sync();
  assert.deepEqual(texts(s.by('B')), []);
  const a = pc.open('A'); await a.sync();
  assert.deepEqual(texts(s.by('A')), ['A의 과제']);
});

test('주인이 A 인 브라우저에서 B 가 만든 과제는 A 계정으로 올라가지 않는다', async () => {
  const s = servers(), pc = profile(s);
  const a = pc.open('A'); a.add('a1', 'A의 과제'); await a.sync();
  const b = pc.open('B'); b.add('b1', 'B의 과제'); await b.sync();
  const a2 = pc.open('A'); await a2.sync();
  assert.deepEqual(a2.titles(), ['A의 과제']);
  assert.deepEqual(texts(s.by('A')), ['A의 과제']);
  assert.deepEqual(texts(s.by('B')), ['B의 과제']);
});

test('화면을 연 채 계정이 바뀌면 올리지 않고 화면을 새로 연다', async () => {
  const s = servers(), pc = profile(s);
  const a = pc.open('A'); a.add('a1', 'A의 과제');
  a.ctx.who = 'B';
  await a.sync();
  assert.deepEqual(texts(s.by('B')), []);
  assert.equal(a.ctx.TaskAccount.check(), false);
  assert.equal(a.ctx.reloads, 1);
});

test('로그인하지 않으면 계정의 과제가 보이지 않고, 그때 적은 것은 남지 않는다', () => {
  const pc = profile(servers());
  pc.open('A').add('a1', 'A의 과제');
  const out = pc.open(null);
  assert.deepEqual(out.titles(), []);
  out.add('x', '로그아웃 상태');
  assert.deepEqual(pc.open('A').titles(), ['A의 과제']);
  assert.ok(![...pc.disk.values()].some((v) => v.includes('로그아웃 상태')));
});

test('계정을 알 수 없는 기존 자료는 한 번 삭제한다 — 그 밖의 설정은 남긴다', () => {
  const legacy = ['navi_guide_plans_v1', 'navi_task_events_v1', 'navi_task_links_v1', 'navi_task_cards_v1', 'navi_guide_tombs_v1', 'navi_task_sync_owner_v1', 'navi_task_sync_replaced_v1'];
  const pc = profile(servers(), [...legacy.map((k) => [k, '{"old":1}']), ['naviweb_skin', 'dark']]);
  pc.open('A');
  for (const k of legacy) assert.equal(pc.disk.has(k), false, k);
  assert.equal(pc.disk.get('naviweb_skin'), 'dark');
  assert.deepEqual(pc.deletedDbs, ['hondi_case_store']);
  pc.open('B');
  assert.deepEqual(pc.deletedDbs, ['hondi_case_store'], '두 번째부터는 지우지 않는다');
});

test('PDV 의 기존 초안·과제 사본만 지우고, 작성한 서류·양식·첨부·이력은 남긴다. 다른 계정의 초안은 목록에서 빠진다', async () => {
  const pc = profile(servers()), a = pc.open('A').ctx.TaskAccount;
  const items = [
    { id: 'dold', kind: 'doc', status: 'draft' }, { id: 'lold', kind: 'letter', status: 'draft' }, { id: 'guide-g1', kind: 'guide', status: 'draft' },
    { id: 'ddone', kind: 'doc', status: 'done' }, { id: 'form-1', kind: 'form', status: 'draft' }, { id: 'datt', kind: 'attach', status: 'draft' }, { id: 'dhis', kind: 'history', status: 'draft' },
    { id: a.draftPrefix() + 'dmine', kind: 'doc', status: 'draft' },
  ];
  const gone = [];
  const call = async (op, p) => { if (op === 'list') return { items: items.filter((x) => !gone.includes(x.id)) }; gone.push(p.id); return {}; };
  assert.equal(await a.purgeLegacyDrafts(call), 3);
  assert.deepEqual(gone.sort(), ['dold', 'guide-g1', 'lold']);
  assert.equal(await a.purgeLegacyDrafts(call), 0);
  const b = pc.open('B').ctx.TaskAccount;
  assert.equal(b.visible(items[7]), false);
  assert.equal(a.visible(items[7]), true);
  assert.equal(b.visible(items[3]), true);
});
