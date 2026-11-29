// 작성 중 서류·편지 동기화 — 두 브라우저 ↔ 실제 서버 코드(HONDI_DIR 이 있으면) 또는 같은 규칙의 가짜 서버 (2026-11-30)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = ['task-account.js', 'task-links.js', 'draft-sync.js'].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const HONDI = process.env.HONDI_DIR;
const real = HONDI ? await import(HONDI + '/src/worker/task-sync-handler.js') : null;

function server() {
  if (real) {
    const m = new Map(); let clock = 1;
    const store = {
      async get(g, n) { return m.get(g + n) || null; }, async put(g, n, v) { m.set(g + n, { ...v, g, n }); }, async remove(g, n) { m.delete(g + n); },
      async listMeta(g, p = '') { return [...m.values()].filter((v) => v.g === g && v.n.startsWith(p)).map((v) => ({ name: v.n, ts: v.ts })); },
    };
    const s = real.makeTaskSyncServer({ auth: async () => ({ ok: true, guid: '2601:db80:1:2' }), store, secret: 'k'.repeat(44), now: () => (clock += 1000) });
    return async (op, body) => { const r = await s[op]({ ...body, v: 2, phone_verify_token: 't' }); return JSON.parse(JSON.stringify(r.json)); };
  }
  const drafts = new Map(), blobs = new Set(), data = new Map();
  return async (op, b) => {
    if (op === 'dlist') return { ok: true, account: 'acct', drafts: [...drafts.keys()].map((k) => ({ h: k.split('/')[0], rev: k.split('/')[1] })) };
    if (op === 'dget') return { ok: true, manifest: JSON.parse(drafts.get(b.h + '/' + b.rev)) };
    if (op === 'bput') { data.set(`${b.h}/${b.sha}/${b.i}`, b.data); return { ok: true }; }
    if (op === 'bget') return { ok: true, data: data.get(`${b.h}/${b.sha}/${b.i}`) };
    const missing = (b.manifest.files || []).flatMap((f) => Array.from({ length: f.chunks }, (_, i) => ({ sha: f.sha, i }))).filter((x) => !data.has(`${b.h}/${x.sha}/${x.i}`));
    if (missing.length) return { ok: false, code: 'MISSING_BLOB', missing };
    drafts.set(b.h + '/' + b.rev, JSON.stringify(b.manifest)); for (const p of b.parents || []) if (p !== b.rev) drafts.delete(b.h + '/' + p);
    return { ok: true };
  };
}
const TOKEN = '+821011111111:9999999999999.sig';
/** 중계(pdv-draft-bridge)처럼 일부 필드만 보낸 갱신은 이전 값을 둔다 */
function browser(srv) {
  const disk = new Map(), pdv = new Map(); let t = 0, open = '';
  const mk = (m) => ({ getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
  const ctx = { localStorage: mk(disk), sessionStorage: mk(new Map()), crypto: globalThis.crypto, TextEncoder, btoa, atob, console, KAuth: { getToken: () => TOKEN }, location: { hash: '', reload() {} } };
  ctx.window = ctx; vm.createContext(ctx); for (const s of SRC) vm.runInContext(s, ctx);
  const put = (item) => {
    const prev = pdv.get(item.id), x = { title: '', site: '', text: '', subject: '', body: '', campaignId: '', messages: [], fileName: '', fileMime: '', fileData: null, extras: [], ...prev, ...item };
    x.status = prev?.status === 'done' && item.status !== 'draft' ? 'done' : item.status || 'draft'; x.updated = ++t;
    if (item.dropFile && !item.fileData) { x.fileData = null; x.fileName = ''; x.fileMime = ''; }
    delete x.dropFile; pdv.set(item.id, x);
  };
  ctx.DraftSyncHost = {
    call: async (op, p) => {
      if (op === 'list') return { items: [...pdv.values()].filter((x) => !p.status || x.status === p.status).map(({ fileData, extras, messages, ...s }) => ({ ...s })) };
      if (op === 'get') { if (!pdv.has(p.id)) throw new Error('NOT_FOUND'); return { item: { ...pdv.get(p.id) } }; }
      if (op === 'put') { put(p.item); return {}; }
      pdv.delete(p.id); return {};
    },
    openId: () => open, changed() {},
  };
  const api = async (op, body) => { const r = await srv(op, JSON.parse(JSON.stringify(body))); if (!r.ok) throw Object.assign(new Error(r.message || r.code), { code: r.code, missing: r.missing }); return r; };
  const A = ctx.TaskAccount;
  return {
    pdv, ctx, id: (n) => A.draftPrefix() + n, put, open: (id) => { open = id; },
    edit: (id, text) => put({ id, status: 'draft', text }),
    remove: (id) => { pdv.delete(id); ctx.DraftSync.noteGone(id); },
    done: (id) => { put({ id, status: 'done' }); ctx.DraftSync.noteGone(id); },
    sync: async () => { const r = await ctx.DraftSync.run(api, ''); assert.equal(r.failed, 0, r.why); return r; },
    drafts: () => [...pdv.values()].filter((x) => x.status === 'draft').sort((a, b) => a.id < b.id ? -1 : 1),
  };
}
const bytes = (n, seed) => { const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (i * 31 + seed) & 255; return u.buffer; };
const doc = (b, extra) => ({ id: b.id('d1'), kind: 'doc', status: 'draft', title: '상표 출원서', site: 'ip', text: '출원 내용', ...extra });
const same = (a, b) => assert.deepEqual(Buffer.from(new Uint8Array(a)), Buffer.from(new Uint8Array(b)));

test(`서류의 글·작성본·첨부(조각 여러 개)와 편지 대화가 다른 창에 그대로 나타난다${real ? ' (실제 서버 코드)' : ''}`, async () => {
  const s = server(), a = browser(s), b = browser(s);
  const main = bytes(3_500_001, 1), att = bytes(10, 2);
  a.put(doc(a, { fileData: main, fileName: '출원서.docx', fileMime: 'application/x', extras: [{ label: '위임장', name: 'a.pdf', mime: 'application/pdf', data: att }] }));
  a.put({ id: a.id('l1'), kind: 'letter', status: 'draft', title: '문의', messages: [{ role: 'user', content: '문의 편지' }], subject: '문의', body: '본문' });
  await a.sync(); await b.sync();
  assert.equal(b.drafts().length, 2);
  const got = b.pdv.get(a.id('d1'));
  assert.equal(got.text, '출원 내용'); assert.equal(got.fileName, '출원서.docx');
  same(got.fileData, main); same(got.extras[0].data, att);
  assert.equal(b.pdv.get(a.id('l1')).messages[0].content, '문의 편지');
  await a.sync(); await b.sync();
  assert.equal(a.drafts().length, 2); assert.equal(b.drafts().length, 2);
});

test('한쪽에서만 고치면 다른 쪽이 따라간다 — 파일을 뺀 것도', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put(doc(a, { fileData: bytes(5, 1), fileName: 'x.docx' })); await a.sync(); await b.sync();
  b.put({ id: a.id('d1'), status: 'draft', text: '고친 내용', dropFile: true }); await b.sync(); await a.sync();
  assert.equal(a.pdv.get(a.id('d1')).text, '고친 내용');
  assert.equal(a.pdv.get(a.id('d1')).fileData, null);
  assert.equal(a.drafts().length, 1);
});

test('두 곳에서 고치면 둘 다 남고, 여러 번 맞춰도 사본이 늘지 않는다', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put(doc(a)); await a.sync(); await b.sync();
  a.edit(a.id('d1'), 'A에서 고침'); b.edit(a.id('d1'), 'B에서 고침');
  await a.sync(); await b.sync();
  for (let i = 0; i < 3; i++) { await a.sync(); await b.sync(); }
  for (const x of [a, b]) assert.deepEqual(x.drafts().map((d) => d.text).sort(), ['A에서 고침', 'B에서 고침']);
});

test('열어 둔 초안은 덮지 않고, 닫은 뒤에 맞춘다', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put(doc(a)); await a.sync(); await b.sync();
  b.open(a.id('d1'));
  a.edit(a.id('d1'), '새 내용'); await a.sync(); await b.sync();
  assert.equal(b.pdv.get(a.id('d1')).text, '출원 내용');
  b.open(''); await b.sync();
  assert.equal(b.pdv.get(a.id('d1')).text, '새 내용');
  assert.equal(b.drafts().length, 1);
});

test('열어 둔 채 계속 쓰는 초안도 올라간다', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put(doc(a)); a.open(a.id('d1')); await a.sync(); a.edit(a.id('d1'), '이어 쓰는 중'); await a.sync(); await b.sync();
  assert.equal(b.pdv.get(a.id('d1')).text, '이어 쓰는 중');
});

test('지우면 다른 창에서도 지워지고 되살아나지 않는다. 기록 없이 사라진 것은 서버에서 되받는다', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put(doc(a)); await a.sync(); await b.sync();
  b.pdv.clear(); await b.sync();
  assert.equal(b.drafts().length, 1, '저장소가 비었다는 이유로는 지우지 않는다');
  a.remove(a.id('d1')); await a.sync(); await b.sync(); await a.sync(); await b.sync();
  assert.equal(a.drafts().length, 0); assert.equal(b.drafts().length, 0);
});

test('지운 것과 고친 것이 겹치면 고친 것이 남는다', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put(doc(a)); await a.sync(); await b.sync();
  b.edit(a.id('d1'), '지우는 동안 고침'); await b.sync();
  a.remove(a.id('d1')); await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual(a.drafts().map((d) => d.text), ['지우는 동안 고침']);
  assert.deepEqual(b.drafts().map((d) => d.text), ['지우는 동안 고침']);
});

test('작성 완료하면 다른 창의 초안은 사라지고, 완료본은 초안으로 되돌아가지 않는다', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put(doc(a)); await a.sync(); await b.sync();
  a.done(a.id('d1')); await a.sync(); await b.sync(); await a.sync();
  assert.equal(b.drafts().length, 0);
  assert.equal(a.pdv.get(a.id('d1')).status, 'done');
});

test('다른 계정 표시의 초안은 올리지 않는다', async () => {
  const s = server(), a = browser(s), b = browser(s);
  a.put({ id: 'u0000000000000000-d9', kind: 'doc', status: 'draft', title: '남의 것', text: 'x' });
  a.put({ id: 'dlegacy', kind: 'doc', status: 'draft', title: '옛 것', text: 'x' });
  await a.sync(); await b.sync();
  assert.equal(b.drafts().length, 0);
});
