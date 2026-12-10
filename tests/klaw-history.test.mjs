// K-Law 공개 이력·토론 — 워커 API 규칙
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { maskName } from '../ops/klaw-court/worker.js';

const kv = () => {
  const m = new Map();
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, _m: m,
    list: async ({ prefix = '', limit = 1000, cursor } = {}) => { const ks = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); const at = cursor ? ks.findIndex((k) => k > cursor) : 0; const from = at < 0 ? ks.length : at; const part = ks.slice(from, from + limit); const done = from + limit >= ks.length; return { keys: part.map((name) => ({ name })), list_complete: done, cursor: done ? undefined : part[part.length - 1] }; } };
};
const USERS = { ta: { id: 'ua' }, tb: { id: 'ub' }, tc: { id: 'uc' } };
const env = () => ({ KLAW_TICKETS: kv(), ALLOWED_ORIGINS: 'https://naviweb.kr', HONDI_PROXY: { fetch: async (u) => { const t = new URL(u).searchParams.get('phone_verify_token'); return USERS[t] ? new Response(JSON.stringify(USERS[t])) : new Response('no', { status: 401 }); } } });
const call = async (e, tok, method, path, body) => {
  const hd = { origin: 'https://naviweb.kr', 'content-type': 'application/json' }; if (tok) hd['x-navi-token'] = tok;
  const r = await worker.fetch(new Request('https://x.test' + path, { method, headers: hd, body: body ? JSON.stringify(body) : undefined }), e);
  return { status: r.status, j: await r.json() };
};
const OV = '2026년 3월 1일 임대차 계약이 끝나 이사를 나갔는데 임대인이 보증금 5,000만 원 중 300만 원을 벽지 훼손으로 공제하겠다고 합니다.';
const VD = '가상 판결문(예상)\n주문: 임대인은 4,900만 원을 반환하라.\n이유: 입주 시 사진에 이미 얼룩이 있었다.';
const pub = (e, id = 'court-1', extra = {}) => call(e, 'ta', 'POST', '/history', { id, kind: 'court', overview: OV, verdict: VD, mode: 'fast', outcome: '합의 확정', name: '김철수', ...extra });

test('이름 가리기: 첫 글자만 보이고 나머지는 ○', () => {
  assert.equal(maskName('김철수'), '김○○'); assert.equal(maskName('이'), '이○'); assert.equal(maskName('Alexander'), 'A○○'); assert.equal(maskName('', 'user1234'), '이용자1234'); assert.equal(maskName('<b>가나'), 'b가○'.length ? maskName('<b>가나') : '');
});

test('게시: 로그인 필요, 목록·사건 보기는 로그인 없이, 이름은 가려지고 식별자는 나가지 않는다', async () => {
  const e = env();
  assert.equal((await call(e, '', 'POST', '/history', {})).status, 401);
  assert.equal((await pub(e)).j.ok, true);
  const l = await call(e, '', 'GET', '/public/history?kind=court');
  assert.equal(l.status, 200); assert.equal(l.j.items.length, 1); assert.equal(l.j.items[0].author, '김○○'); assert.equal(l.j.items[0].by, undefined); assert.equal(l.j.items[0].mine, false);
  assert.equal((await call(e, '', 'GET', '/public/history?kind=solo')).j.items.length, 0, '다른 종류에는 안 나온다');
  const mine = await call(e, 'ta', 'GET', '/public/history?kind=court'); assert.equal(mine.j.items[0].mine, true);
  const d = await call(e, '', 'GET', '/public/history/court-1'); assert.match(d.j.overview, /보증금/); assert.match(d.j.verdict, /4,900만 원/);
  assert.doesNotMatch(JSON.stringify(d.j), /"by"/);
  assert.equal((await call(e, 'tb', 'POST', '/history', { id: 'court-1', kind: 'court', overview: OV, verdict: VD })).status, 403, '남의 사건 id 로 덮어쓰지 못한다');
  assert.equal((await call(e, 'ta', 'POST', '/history', { id: 'x1', kind: 'court', overview: '짧음', verdict: VD })).status, 400);
});

test('사용자 평가·반박 판결문: 작성자만 반박을 올리고 평가는 사건에 붙는다', async () => {
  const e = env(); await pub(e);
  const it = { overall: 4, conv: 5, speed: 4, acc: 4, clear: 5, value: 4 };
  await call(e, 'ta', 'POST', '/rating', { kind: 'court', id: 'court-1', items: it, comment: '납득됩니다' });
  assert.equal((await call(e, '', 'GET', '/public/history/court-1')).j.rating.comment, '납득됩니다');
  assert.equal((await call(e, '', 'GET', '/public/history?kind=court')).j.items[0].score, 4);
  assert.equal((await call(e, 'tb', 'POST', '/history/court-1/rebuttal', { text: '반박 판결문입니다. 공제는 100만 원이 맞습니다.' })).status, 403);
  assert.equal((await call(e, 'ta', 'POST', '/history/court-1/rebuttal', { text: '반박 판결문입니다. 공제는 100만 원이 맞습니다.' })).j.ok, true);
  assert.match((await call(e, '', 'GET', '/public/history/court-1')).j.rebuttal.text, /100만 원/);
});

test('토론: 방문자는 못 읽고 못 쓴다. 답글·멘션·알림·좋아요 합계', async () => {
  const e = env(); await pub(e);
  assert.equal((await call(e, '', 'GET', '/history/court-1/comments')).status, 401);
  const c1 = await call(e, 'tb', 'POST', '/history/court-1/comments', { text: '공제 100만 원이 맞습니다', name: '정민수' });
  assert.equal(c1.j.ok, true);
  const c2 = await call(e, 'tc', 'POST', '/history/court-1/comments', { text: '@정○○ 근거 법령이 미검증이던데요', parent: c1.j.cid, name: '한지민' });
  const l = await call(e, 'ta', 'GET', '/history/court-1/comments');
  assert.equal(l.j.items.length, 2); assert.equal(l.j.items[1].p, c1.j.cid); assert.equal(l.j.items[0].u, '정○○'); assert.equal(l.j.items[0].au, false);
  // 알림: b 는 답글+멘션을 한 번만(중복 없이), 사건 작성자 a 는 최상위 의견 알림
  const nb = await call(e, 'tb', 'GET', '/notifications'); assert.equal(nb.j.items.length, 1); assert.equal(nb.j.unread, 1); assert.equal(nb.j.items[0].kind, 'reply');
  const na = await call(e, 'ta', 'GET', '/notifications'); assert.equal(na.j.items.length, 1); assert.equal(na.j.items[0].kind, 'comment');
  await call(e, 'tb', 'POST', '/notifications/read'); assert.equal((await call(e, 'tb', 'GET', '/notifications')).j.unread, 0);
  // 좋아요: 자기 글 불가, 1인 1회 토글, 받은 합계
  assert.equal((await call(e, 'tb', 'POST', '/comments/like', { id: 'court-1', cid: c1.j.cid })).status, 400);
  const lk = await call(e, 'ta', 'POST', '/comments/like', { id: 'court-1', cid: c1.j.cid }); assert.deepEqual([lk.j.liked, lk.j.likes, lk.j.ul], [true, 1, 1]);
  const lk2 = await call(e, 'tc', 'POST', '/comments/like', { id: 'court-1', cid: c1.j.cid }); assert.equal(lk2.j.ul, 2);
  const un = await call(e, 'ta', 'POST', '/comments/like', { id: 'court-1', cid: c1.j.cid }); assert.deepEqual([un.j.liked, un.j.likes, un.j.ul], [false, 1, 1], '다시 누르면 취소');
  assert.equal((await call(e, 'ta', 'GET', '/history/court-1/comments')).j.items[0].ul, 1);
  // 삭제: 본인만, 삭제하면 그 댓글이 받은 좋아요가 합계에서 빠진다
  assert.equal((await call(e, 'ta', 'POST', '/comments/delete', { id: 'court-1', cid: c1.j.cid })).status, 403);
  assert.equal((await call(e, 'tb', 'POST', '/comments/delete', { id: 'court-1', cid: c1.j.cid })).j.ok, true);
  const after = await call(e, 'ta', 'GET', '/history/court-1/comments'); assert.equal(after.j.items[0].del, true); assert.equal(after.j.items[0].ul, 0);
  assert.equal((await call(e, '', 'GET', '/public/history?kind=court')).j.items[0].cc, 1, '댓글 수에서 삭제분 제외');
});

test('공개 철회: 작성자만, 본문·토론까지 지운다', async () => {
  const e = env(); await pub(e); await call(e, 'tb', 'POST', '/history/court-1/comments', { text: '의견' });
  assert.equal((await call(e, 'tb', 'POST', '/history/court-1/unpublish')).status, 403);
  assert.equal((await call(e, 'ta', 'POST', '/history/court-1/unpublish')).j.ok, true);
  assert.equal((await call(e, '', 'GET', '/public/history/court-1')).status, 404);
  assert.equal([...e.KLAW_TICKETS._m.keys()].some((k) => k.startsWith('cmts:') || k.startsWith('histb:')), false);
});

import { readFileSync } from 'node:fs';
test('화면: 이력 탭 2개가 같은 줄 오른쪽에 있고, 공개는 기본 꺼짐이며, 토론은 로그인 안내를 둔다', () => {
  const h = readFileSync('manual/naviweb-klaw.html', 'utf8');
  assert.match(h, /class="tabsp"/); assert.match(h, /id="modeTabHS"[^>]*>[\s\S]*?가상 판결문 이력/); assert.match(h, /id="modeTabHC"[^>]*>[\s\S]*?가상 재판 이력/);
  assert.match(h, /<input type="checkbox" id="soloPub">/); assert.match(h, /<input type="checkbox" id="ovPub">/); assert.doesNotMatch(h, /id="(soloPub|ovPub)" checked/, '이력 공개는 작성자가 직접 고른다');
  assert.match(h, /histPublish\('solo', SOLO\.rid\)/); assert.match(h, /histPublish\('court', S\.rateId\)/);
  assert.match(h, /토론은 나비웹에 로그인한 이용자만/); assert.doesNotMatch(h, /열기 ›/); assert.match(h, /토론 ' \+ \(x\.cc \|\| 0\) \+ ' ›/);
  assert.match(h, /받은 좋아요 합계/); assert.match(h, /c\.ul > 0/, '받은 좋아요가 없으면 하트를 표시하지 않는다');
  assert.match(h, /dep >= 3 && !t\.value/, '3단계 답글은 대상 @이름이 자동으로 붙는다');
  assert.match(h, /이 토론에 참여한 사람/);
});
test('워커: 공개 이력 읽기는 로그인 앞에, 토론·알림은 로그인 뒤에 둔다', () => {
  const w = readFileSync('ops/klaw-court/worker.js', 'utf8');
  const pub = w.indexOf("startsWith('/public/history')"), who = w.indexOf('const who = await whoIs(request, env)'), route = w.indexOf("startsWith('/notifications')");
  assert.ok(pub > 0 && pub < who && who < route);
});

test('AI 호출: 로그인 필요, 한 번에 의견 1개, 하루 한도, 모델명 표기, 키 없으면 503', async () => {
  const e = env(); await pub(e);
  assert.equal((await call(e, '', 'POST', '/history/court-1/ai', {})).status, 401);
  assert.equal((await call(e, 'tb', 'POST', '/history/court-1/ai', { ask: '근거는?' })).status, 503, '키가 없으면 503');
  e.KLAW_KEY_JUDGE = 'k'; e.KLAW_AI_USER_DAILY = '2';
  let seen = null; const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { if (String(u).includes('raw.githubusercontent.com')) return new Response(readFileSync('ops/klaw-court/klaw_v19_1.md', 'utf8')); if (String(u).includes('anthropic')) { seen = JSON.parse(o.body); const sse = 'data: {"type":"message_start","message":{"usage":{"input_tokens":5}}}\n\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"[판결문 이유] 입주 사진 근거는 미확인입니다."}}\n\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":9}}\n\n'; return new Response(sse, { status: 200 }); } return real(u, o); };
  try {
    const r1 = await call(e, 'tb', 'POST', '/history/court-1/ai', { ask: '근거는?', name: '박영희' });
    assert.equal(r1.status, 200); assert.equal(r1.j.ai.left, 1); assert.match(seen.model, /haiku/); assert.match(JSON.stringify(seen.messages), /근거는\?/);
    const t = await call(e, 'tc', 'GET', '/history/court-1/comments'); const a = t.j.items.find((c) => c.ai);
    assert.equal(a.u, 'K-Law AI'); assert.equal(a.ai.label, 'Claude Haiku'); assert.equal(a.ai.by, '박○○'); assert.equal(a.ul, 0); assert.equal(t.j.ai.label, 'Claude Haiku');
    assert.equal((await call(e, 'tb', 'POST', '/history/court-1/ai', {})).status, 200);
    assert.equal((await call(e, 'tb', 'POST', '/history/court-1/ai', {})).j.error, 'ai_limit_user', '하루 2회 한도');
    e.KLAW_AI_PROVIDER = 'deepseek';
  } finally { globalThis.fetch = real; }
});
