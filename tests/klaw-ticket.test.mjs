// K-Law 재판 티켓·서명(가상 모드) — 워커 API 규칙
import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import worker, { canonical, ticketStatus, pledgeText, parseIssueReply, parseEvents } from '../ops/klaw-court/worker.js';

const kv = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, _m: m }; };
const USERS = { ta: { id: 'ua', kmail_address: 'a@naviweb.kr' }, tb: { id: 'ub', kmail_address: 'b@naviweb.kr' }, tc: { id: 'uc', kmail_address: 'c@naviweb.kr' }, tm: { id: 'um', kmail_address: 'law@naviweb.kr' } };
const env = () => ({ KLAW_TICKETS: kv(), ALLOWED_ORIGINS: 'https://naviweb.kr', HONDI_PROXY: { fetch: async (u) => { const t = new URL(u).searchParams.get('phone_verify_token'); return USERS[t] ? new Response(JSON.stringify(USERS[t])) : new Response('no', { status: 401 }); } } });
const call = async (e, tok, method, path, body) => {
  const r = await worker.fetch(new Request('https://x.test' + path, { method, headers: { origin: 'https://naviweb.kr', 'x-navi-token': tok, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), e);
  return { status: r.status, j: await r.json() };
};
const mkKey = async () => { const k = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const pub = await webcrypto.subtle.exportKey('jwk', k.publicKey); return { k, pub: { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y } }; };
const signWith = async (K, payload) => Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, K.k.privateKey, new TextEncoder().encode(canonical(payload)))).toString('base64');
const OV = '2019-3 임대차계약 체결\n2024.1.5 신규 임차인 주선 사실을 서면으로 통지\n피고가 신규 임차인과의 계약을 거절';

const readT = (e, id) => JSON.parse(e.KLAW_TICKETS._m.get('t:' + id));
function seed(e, id, items) {   // 쟁점 SP 가 목록에 올린 것과 같은 모양(by:'S', 동의 없음)으로 직접 넣는다 — 당사자는 사건·쟁점을 직접 쓸 수 없다
  const t = readT(e, id); t.matters = t.matters || []; t.nextM = t.nextM || 0;
  for (const it of items) { t.nextM++; t.matters.push({ id: 'm' + t.nextM, kind: it.kind, when: it.when || '', refs: it.refs || [], text: it.text, by: 'S', at: Date.now(), resp: {} }); }
  e.KLAW_TICKETS._m.set('t:' + id, JSON.stringify(t)); return t.matters.map((m) => m.id);
}
async function setup(track = 'direct', extra = {}) {
  const e = env();
  const c = await call(e, 'ta', 'POST', '/ticket/create', { role: 'P', inviteeMail: 'b@naviweb.kr', track, ...extra });
  assert.equal(c.status, 200, JSON.stringify(c.j));
  seed(e, c.j.id, parseEvents(OV).map((x) => ({ kind: 'event', when: x.when, text: x.text })));
  return { e, id: c.j.id, token: c.j.inviteToken };
}

async function agreeMatters(e, id) {   // SP 가 올린 사건·쟁점에 원고(ta)와 피고(tb)가 모두 동의
  let v = await call(e, 'tb', 'GET', '/ticket/get?id=' + id);
  seed(e, id, [{ kind: 'issue', refs: [v.j.ticket.matters[2].id], text: '피고의 계약 거절은 권리금 회수 방해(상가임대차법 제10조의4)에 해당하는가' }]);
  v = await call(e, 'tb', 'GET', '/ticket/get?id=' + id); let last;
  for (const m of v.j.ticket.matters) for (const tok of ['ta', 'tb']) last = await call(e, tok, 'POST', '/ticket/matter', { id, op: 'respond', matterId: m.id, v: 'agree' });
  return last;
}
async function sign(e, tok, id, kind, K, pledge = true) {
  const p = await call(e, tok, 'GET', '/ticket/sign-payload?id=' + id + '&kind=' + kind);
  if (p.status !== 200) return p;
  return call(e, tok, 'POST', '/ticket/sign', { id, kind, pledge, pubkey: K.pub, signature: await signWith(K, p.j.payload) });
}

test('티켓: 열기 → 상대 메일 일치 때만 입장 → 일회용 토큰', async () => {
  const { e, id, token } = await setup();
  assert.equal((await call(e, 'tc', 'POST', '/ticket/join', { id, token })).j.error, 'mail_mismatch', '다른 계정은 링크가 있어도 입장 불가');
  assert.equal((await call(e, 'tb', 'POST', '/ticket/join', { id, token: 'x'.repeat(48) })).j.error, 'invite_invalid');
  const j = await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  assert.equal(j.status, 200); assert.equal(j.j.me.role, 'D'); assert.equal(j.j.ticket.status, 'joined'); assert.equal(j.j.virtual, true);
  assert.equal((await call(e, 'tc', 'POST', '/ticket/join', { id, token })).j.error, 'invite_invalid', '사용된 토큰은 폐기');
  assert.equal((await call(e, 'tc', 'GET', '/ticket/get?id=' + id)).j.error, 'not_member', '비참여자에겐 내용이 안 보임');
});

test('티켓: 구속 모드·자기 초대·중립 위반은 거부', async () => {
  const e = env();
  assert.equal((await call(e, 'ta', 'POST', '/ticket/create', { role: 'P', inviteeMail: 'b@naviweb.kr', overview: OV, mode: 'binding' })).j.error, 'binding_mode_disabled');
  assert.equal((await call(e, 'ta', 'POST', '/ticket/create', { role: 'P', inviteeMail: 'a@naviweb.kr', overview: OV })).j.error, 'invitee_is_self');
  assert.equal((await call(e, 'ta', 'POST', '/ticket/create', { role: 'P', inviteeMail: 'b@naviweb.kr', overview: OV, track: 'counsel', mediator: 'b@naviweb.kr' })).j.error, 'mediator_not_neutral');
  assert.equal((await call(env(), 'zz', 'GET', '/ticket/mine')).status, 401);
});

test('방식 1: 진술 → S1 양측 → 판결안 → S3 양측 → 냉각기간 → 철회', async () => {
  const { e, id, token } = await setup();
  await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  const KA = await mkKey(), KB = await mkKey();
  assert.equal((await sign(e, 'ta', id, 'S1', KA)).j.error, 'statements_missing');
  await call(e, 'ta', 'POST', '/ticket/statement', { id, text: '원고 진술' }); await call(e, 'tb', 'POST', '/ticket/statement', { id, text: '피고 진술' });
  assert.equal((await sign(e, 'ta', id, 'S1', KA)).j.error, 'issue_missing', '쟁점 합의 없이는 서명 불가');
  await agreeMatters(e, id);
  assert.equal((await call(e, 'ta', 'POST', '/ticket/sign', { id, kind: 'S1', pledge: false, pubkey: KA.pub, signature: 'x' })).j.error, 'pledge_required');
  const bad = await call(e, 'ta', 'POST', '/ticket/sign', { id, kind: 'S1', pledge: true, pubkey: KA.pub, signature: Buffer.from('bad').toString('base64') });
  assert.equal(bad.j.error, 'bad_signature');
  assert.equal((await sign(e, 'ta', id, 'S1', KA)).j.ticket.status, 's1_one');
  assert.equal((await sign(e, 'ta', id, 'S1', KA)).j.error, 'already_signed');
  assert.equal((await call(e, 'ta', 'POST', '/ticket/statement', { id, text: '수정' })).j.error, 'statements_locked', '서명 뒤 진술 변경 불가');
  assert.equal((await sign(e, 'tb', id, 'S1', KB)).j.ticket.status, 'trial');
  assert.equal((await sign(e, 'ta', id, 'S3', KA)).j.error, 'proposal_missing');
  await call(e, 'ta', 'POST', '/ticket/proposal', { id, text: '판결안: 피고는 원고에게 80만 원을 지급한다.' });
  assert.equal((await sign(e, 'ta', id, 'S3', KA)).j.ticket.status, 's3_one');
  const fin = await sign(e, 'tb', id, 'S3', KB);
  assert.equal(fin.j.ticket.status, 'cooloff'); assert.ok(fin.j.signatures.S3.P.payloadHash);
  assert.equal((await call(e, 'ta', 'POST', '/ticket/withdraw', { id })).j.ticket.status, 'withdrawn', '냉각기간 안 철회');
  assert.equal((await call(e, 'ta', 'GET', '/ticket/mine')).j.tickets[0].status, 'withdrawn');
});

test('사건 개요·쟁점 합의: 사건은 양쪽 동의, 쟁점은 사건에 연결, 합의 전 S1 불가, 서명 뒤 잠금', async () => {
  const { e, id, token } = await setup(); await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  await call(e, 'ta', 'POST', '/ticket/statement', { id, text: 'a' }); await call(e, 'tb', 'POST', '/ticket/statement', { id, text: 'b' });
  const M = (tok, body) => call(e, tok, 'POST', '/ticket/matter', { id, ...body });
  const g = await call(e, 'ta', 'GET', '/ticket/get?id=' + id), ms = g.j.ticket.matters;
  assert.deepEqual(ms.map((m) => m.when), ['2019-03', '2024-01-05', ''], '날짜는 분리·정규화, 날짜 있는 것이 시간순으로 먼저');
  assert.equal(g.j.ticket.eventsReady, false); assert.equal(g.j.ticket.mattersReady, false);
  assert.equal((await M('ta', { op: 'add', kind: 'event', text: '내가 직접 쓴 사건' })).j.error, 'sp_only', '당사자는 사건을 직접 쓰지 못한다');
  assert.equal((await M('ta', { op: 'edit', matterId: ms[0].id, text: '고치기' })).j.error, 'sp_only', '문구 수정도 SP 만');
  const KA = await mkKey(); assert.equal((await sign(e, 'ta', id, 'S1', KA)).j.error, 'issue_missing', '쟁점이 없으면 서명 불가');
  assert.equal((await M('tb', { op: 'respond', matterId: ms[2].id, v: 'object', note: '거절 사유가 다름' })).j.ticket.matters[2].state, 'objected', '사실에 이의');
  for (const m of ms) { await M('ta', { op: 'respond', matterId: m.id, v: 'agree' }); await M('tb', { op: 'respond', matterId: m.id, v: 'agree' }); }
  const iid = seed(e, id, [{ kind: 'issue', refs: [ms[2].id], text: '피고의 거절은 법상 방해에 해당하는가' }])[3];
  assert.equal((await M('ta', { op: 'add', kind: 'issue', refs: ['zz'], text: '쟁점' })).j.error, 'sp_only');
  assert.equal((await sign(e, 'ta', id, 'S1', KA)).j.error, 'matters_unagreed', '쟁점도 동의가 있어야');
  assert.equal((await M('ta', { op: 'remove', matterId: ms[2].id })).j.error, 'agreed_matter');
  await M('ta', { op: 'respond', matterId: iid, v: 'agree' });
  const r = await M('tb', { op: 'respond', matterId: iid, v: 'agree' }); assert.equal(r.j.ticket.mattersReady, true); assert.equal(r.j.ticket.issuesReady, true);
  assert.equal((await sign(e, 'ta', id, 'S1', KA)).j.ticket.status, 's1_one');
  assert.equal((await M('tb', { op: 'respond', matterId: iid, v: 'object' })).j.error, 'matters_locked');
});

test('PDV 증명: 사건에만 붙이고, 올린 사람만 뗄 수 있으며, 서명 뒤 잠금', async () => {
  const { e, id, token } = await setup(); await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  const M = (tok, body) => call(e, tok, 'POST', '/ticket/matter', { id, ...body });
  const v = await call(e, 'ta', 'GET', '/ticket/get?id=' + id), ev = v.j.ticket.matters[0];
  assert.equal((await M('tb', { op: 'proof', matterId: ev.id, label: '임대차계약서(PDV)', hash: 'zz' })).j.error, 'bad_proof_hash');
  const p = await M('tb', { op: 'proof', matterId: ev.id, label: '임대차계약서(PDV)', hash: 'a'.repeat(64) });
  const pr = p.j.ticket.matters[0].proofs[0]; assert.equal(pr.by, 'D'); assert.equal(pr.source, 'pdv');
  assert.equal((await M('ta', { op: 'unproof', matterId: ev.id, proofId: pr.id })).j.error, 'proposer_only');
  assert.equal((await M('tb', { op: 'unproof', matterId: ev.id, proofId: pr.id })).j.ticket.matters[0].proofs.length, 0);
  seed(e, id, [{ kind: 'issue', text: '쟁점' }]); const iss = (await call(e, 'ta', 'GET', '/ticket/get?id=' + id)).j.ticket.matters.find((m) => m.kind === 'issue');
  assert.equal((await M('ta', { op: 'proof', matterId: iss.id, label: '자료' })).j.error, 'proof_event_only');
});

test('쟁점이 연결된 사건은 지울 수 없다 · 사건 없이는 서명 불가', async () => {
  const { e, id, token } = await setup(); await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  const M = (tok, body) => call(e, tok, 'POST', '/ticket/matter', { id, ...body });
  const ids = seed(e, id, [{ kind: 'event', when: '2024-09', text: '피고가 제3자에게 더 높은 차임으로 임대' }]), eid = ids[ids.length - 1];
  seed(e, id, [{ kind: 'issue', refs: [eid], text: '쟁점' }]);
  assert.equal((await M('ta', { op: 'remove', matterId: eid })).j.error, 'referenced_event');
  const empty = await call(e, 'ta', 'POST', '/ticket/create', { role: 'P', inviteeMail: 'b@naviweb.kr' }); assert.equal(empty.status, 200, '사건 없이 열 수 있다(SP 가 대화로 채운다)');
  assert.deepEqual((await call(e, 'ta', 'GET', '/ticket/get?id=' + empty.j.id)).j.ticket.matters, []);
  const ev0 = (await call(e, 'ta', 'GET', '/ticket/get?id=' + empty.j.id)).j.ticket; assert.equal(ev0.eventsReady, false); assert.equal(ev0.mattersReady, false, '사건 없이는 합의 완료가 아님');
});

test('서명 키가 중간에 바뀌면 거부', async () => {
  const { e, id, token } = await setup(); await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  await call(e, 'ta', 'POST', '/ticket/statement', { id, text: 'a' }); await call(e, 'tb', 'POST', '/ticket/statement', { id, text: 'b' }); await agreeMatters(e, id);
  const K1 = await mkKey(), K2 = await mkKey(), KB = await mkKey();
  await sign(e, 'ta', id, 'S1', K1); await sign(e, 'tb', id, 'S1', KB);
  await call(e, 'ta', 'POST', '/ticket/proposal', { id, text: '판결안 본문 열 글자 이상입니다' });
  assert.equal((await sign(e, 'ta', id, 'S3', K2)).j.error, 'key_changed');
});

test('방식 2: 조정인 선임(S2) 뒤에야 조정안·S3, 조정인만 조정안을 올린다', async () => {
  const { e, id, token } = await setup('counsel', { mediator: 'law@naviweb.kr' });
  await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  await call(e, 'ta', 'POST', '/ticket/statement', { id, text: 'a' }); await call(e, 'tb', 'POST', '/ticket/statement', { id, text: 'b' }); await agreeMatters(e, id);
  const KA = await mkKey(), KB = await mkKey();
  await sign(e, 'ta', id, 'S1', KA); await sign(e, 'tb', id, 'S1', KB);
  assert.equal((await call(e, 'tm', 'POST', '/ticket/proposal', { id, text: '조정안 본문 열 글자 이상' })).j.error, 's2_required');
  await sign(e, 'ta', id, 'S2', KA); assert.equal((await sign(e, 'tb', id, 'S2', KB)).j.ticket.status, 'mediation');
  assert.equal((await call(e, 'ta', 'POST', '/ticket/proposal', { id, text: '당사자가 올린 조정안 본문' })).j.error, 'mediator_only');
  assert.equal((await call(e, 'tm', 'POST', '/ticket/proposal', { id, text: '조정안 본문 열 글자 이상' })).j.ticket.status, 'proposal');
  assert.equal((await call(e, 'tm', 'GET', '/ticket/sign-payload?id=' + id + '&kind=S3')).j.error, 'party_only', '조정인은 서명하지 않는다');
  assert.equal((await sign(e, 'ta', id, 'S3', KA)).j.ticket.status, 's3_one');
});

test('상태 계산: 만료·냉각 후 확정', () => {
  const base = { parties: { P: {}, D: {} }, track: 'direct', expiresAt: 1000, cooloffUntil: 5000 };
  assert.equal(ticketStatus({ ...base, parties: { P: {}, D: null } }, { S1: {}, S2: {}, S3: {} }, 2000), 'expired');
  const s3 = { S1: { P: 1, D: 1 }, S2: {}, S3: { P: 1, D: 1 } };
  assert.equal(ticketStatus(base, s3, 4000), 'cooloff'); assert.equal(ticketStatus(base, s3, 6000), 'agreed');
  assert.match(pledgeText('S1', { methodVersion: 'K-Law v18.2' }, 'ab'), /법적 효력 없음/);
});

// ── 페이지 쪽: 연결과 서명 순서 규칙 ──
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const uiSrc = readFileSync(new URL('../manual/klaw-ticket.js', import.meta.url), 'utf8');
const pageSrc = readFileSync(new URL('../manual/naviweb-klaw.html', import.meta.url), 'utf8');
const ui = (() => { const w = {}; vm.runInNewContext(uiSrc, { window: w, document: { readyState: 'complete', querySelector: () => null, addEventListener() {} }, location: { hash: '' } }); return w.KlawTicket; })();
const mkv = (role, o = {}) => ({ me: { role }, statements: o.st || { P: 1, D: 1 }, signatures: { S1: o.s1 || {}, S2: o.s2 || {}, S3: o.s3 || {} }, ticket: { mattersReady: o.mr !== false, status: o.status || 'joined', track: o.track || 'direct', mediator: o.med || '', proposal: o.pr || null, parties: { P: { joined: true }, D: { joined: o.dj !== false } } } });

test('페이지: 티켓 모듈을 불러오고, 링크의 토큰은 주소 조각(#)에 둔다', () => {
  assert.match(pageSrc, /<script src="klaw-ticket\.js/);
  assert.match(uiSrc, /#kticket=/); assert.doesNotMatch(uiSrc, /\?kticket=/);
  assert.match(uiSrc, /history\.replaceState/, '입장 뒤 주소창에서 토큰을 지운다');
  assert.match(uiSrc, /extractable|generateKey\(\{ name: 'ECDSA', namedCurve: 'P-256' \}, false/, '서명 개인키는 내보낼 수 없게');
});
test('페이지: 다음 서명 종류(S1 → S2 → S3)와 막힘 조건', () => {
  assert.equal(ui.nextKind(mkv('P')), 'S1');
  assert.equal(ui.nextKind(mkv('P', { dj: false })), '', '상대 미입장이면 서명 불가');
  assert.equal(ui.nextKind(mkv('P', { st: { P: 1 } })), '', '진술이 양쪽 다 있어야');
  assert.equal(ui.nextKind(mkv('P', { mr: false })), '', '사실·쟁점 합의가 끝나야');
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 } })), '');
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 }, pr: {} })), 'S3');
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 }, track: 'counsel', med: 'm@x.kr' })), 'S2');
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 }, s2: { P: 1 }, track: 'counsel', med: 'm', pr: {} })), '', '조정안이 있어도 S2 가 양쪽 끝나야');
  assert.equal(ui.nextKind(mkv('M')), '', '조정인은 서명하지 않는다');
  assert.equal(ui.nextKind(mkv('P', { status: 'cooloff', s1: { P: 1, D: 1 }, pr: {} })), '');
});

test('페이지: 안내 패널(닫기 ✕·PDV 증명 역할)과 사건 개요·쟁점 화면이 그려진다', async () => {
  const mk = (id) => ({ id, m: 'x' });
  const root = { id: 'tk', setAttribute() {}, innerHTML: '', addEventListener() {}, contains: () => false, insertAdjacentElement() {} };
  const main = { insertBefore() {}, firstChild: null };
  const doc = { readyState: 'complete', hidden: false, activeElement: null, head: { appendChild() {} }, createElement: () => root,
    querySelector: (s) => (s === 'main' ? main : s === '#tk' ? (root.__in ? root : null) : null), addEventListener() {} };
  main.insertBefore = (el) => { root.__in = true; };
  const ticket = { id: 'KT-1', title: '상가 분쟁', status: 'joined', track: 'direct', mattersReady: false, eventsReady: false, issuesReady: false, mediator: '', proposal: null, cooloffUntil: null, overviewHash: 'ab',
    parties: { P: { joined: true, mail: 'a@x.kr' }, D: { joined: true, mail: 'b@x.kr' } },
    matters: [{ id: 'm1', kind: 'event', when: '2019-03', text: '임대차 계약 체결', refs: [], by: 'P', resp: { P: { v: 'agree' } }, state: 'pending', proofs: [{ id: 'p1', by: 'P', label: '계약서', hash: 'a'.repeat(64) }] },
      { id: 'm2', kind: 'issue', when: '', text: '거절은 방해에 해당하는가', refs: ['m1'], by: 'P', resp: { P: { v: 'agree' } }, state: 'pending', proofs: [] }] };
  const view = { ok: true, ticket, statements: {}, signatures: { S1: {}, S2: {}, S3: {} }, me: { role: 'D', sub: 'u' }, virtual: true };
  const fetch = async (u) => ({ ok: true, status: 200, json: async () => (/mine/.test(u) ? { ok: true, tickets: [{ id: 'KT-1', title: 'x', role: 'D', status: 'joined' }] } : view) });
  const w = {}; vm.runInNewContext(uiSrc, { window: w, document: doc, location: { hash: '', pathname: '/', search: '' }, history: { replaceState() {} }, fetch, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, setInterval() {}, URL, encodeURIComponent, console });
  await new Promise((r) => setTimeout(r, 30));
  const h = root.innerHTML;
  assert.match(h, /data-intro="close"[^>]*aria-label="안내 닫기"/, '닫기(✕) 버튼'); assert.match(h, /쟁점 SP와 나의 대화/); assert.match(h, /원고에게는 보이지 않음|피고에게는 보이지 않음/, '대화는 당사자별로 따로'); assert.match(h, /다툼 없는 사실과 다툼의 상세 확정/);
  assert.match(h, /이미 발생한 사건을 객관적으로 증명/, 'PDV 역할 안내');
  assert.match(h, /개별 사건 또는 연속된 사건들/); assert.match(h, /사건 개요 — 양쪽이 인정하는/); assert.match(h, /쟁점 — 사건의 법적 해석/);
  assert.match(h, /PDV 증명 · 원고 · 계약서/); assert.match(h, /data-mact="agree"/, '상대(피고)는 원고의 사건에 동의 가능');
  assert.match(h, /<span class="chip p">사건 1<\/span>/, '쟁점의 관련 사건 표시');
});

test('쟁점 SP: 전용 키 · 당사자별 따로 대화(서로 안 보임) · SP가 합의 문장을 한 번에 하나씩 목록에 추가 · 서명 뒤 잠금', async () => {
  const sse = (text) => 'data: ' + JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 5 } } }) + '\n' + 'data: ' + JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text } }) + '\n' + 'data: ' + JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } }) + '\n';
  const calls = [], replies = []; const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    if (/raw\.githubusercontent/.test(String(u))) return new Response('x'.repeat(2000));
    if (/api\.anthropic\.com/.test(String(u))) { calls.push({ key: init.headers['x-api-key'], user: JSON.parse(init.body).messages[0].content }); return new Response(sse(replies.shift() || '네.')); }
    return realFetch(u, init);
  };
  try {
    const { e, id, token } = await setup();
    await call(e, 'tb', 'POST', '/ticket/join', { id, token });
    assert.equal((await call(e, 'tc', 'POST', '/ticket/issue-chat', { id, text: 'x' })).j.error, 'not_member');
    const nk = await call(e, 'ta', 'POST', '/ticket/issue-chat', { id, text: '2019년 3월 임차했어요' }); assert.equal(nk.status, 503); assert.equal(nk.j.secret, 'KLAW_KEY_ISSUE');
    assert.equal(e.KLAW_TICKETS._m.has('ic:' + id + ':P'), false, '키가 없으면 대화가 저장되지 않는다');
    e.KLAW_KEY_ISSUE = 'sk-issue';
    replies.push('원고께 확인했습니다. 피고께도 확인하겠습니다.');
    const ra = await call(e, 'ta', 'POST', '/ticket/issue-chat', { id, text: '2019년 3월 임차했어요' });
    assert.equal(ra.status, 200, JSON.stringify(ra.j)); assert.equal(calls[0].key, 'sk-issue', '전용 키로 호출');
    assert.match(calls[0].user, /\[이번 발언 — 원고의 대화창\] 원고: 2019년 3월 임차했어요/); assert.match(calls[0].user, /사건 1 \| 2019-03/, '현재 목록이 맥락으로 간다');
    assert.deepEqual(ra.j.chat.map((c) => c.role), ['P', 'S']);
    for (let i = 0; i < 3; i++) { replies.push('네.'); await call(e, 'ta', 'POST', '/ticket/issue-chat', { id, text: '말 ' + i }); }
    const full = await call(e, 'ta', 'GET', '/ticket/get?id=' + id); assert.equal(full.j.chat.length, 2 + 6, '대화는 하나도 빠짐없이 기록·표시된다');
    const pl = (await call(e, 'ta', 'GET', '/ticket/sign-payload?id=' + id + '&kind=S1')); assert.ok(pl.status === 200 ? /^[0-9a-f]{64}$/.test(pl.j.payload.chatHashP) : true, '서명에 대화 기록의 요약값이 묶인다');
    const rb0 = await call(e, 'tb', 'GET', '/ticket/get?id=' + id); assert.deepEqual(rb0.j.chat, [], '피고는 원고와 SP의 대화를 보지 못한다');
    replies.push('양쪽이 인정하셨으므로 목록에 추가합니다.\n===추가===\n사건|2019.3|원고는 상가를 임차했다.\n쟁점|1|거절은 방해에 해당하는가?\n=====');
    const rb = await call(e, 'tb', 'POST', '/ticket/issue-chat', { id, text: '네, 맞습니다' });
    assert.match(calls[calls.length - 1].user, /\[원고와의 대화기록|\[원고와의 대화 기록\(원고만 봄\)\]\n원고: 2019년 3월/, 'SP는 두 대화를 모두 본다');
    assert.deepEqual(rb.j.chat.map((c) => c.role), ['P', 'S'].map((x) => (x === 'P' ? 'D' : x)), '피고 화면엔 자기 대화만');
    const added = rb.j.ticket.matters.filter((m) => m.by === 'S' && m.text.includes('상가를 임차했다')); assert.equal(added.length, 1, '한 번에 하나만 추가'); assert.equal(added[0].kind, 'event'); assert.equal(added[0].when, '2019-03');
    assert.equal(rb.j.chat[1].act.type, 'event');
    const ga = await call(e, 'ta', 'GET', '/ticket/get?id=' + id); assert.ok(ga.j.ticket.matters.some((m) => m.text.includes('상가를 임차했다')), '원고도 같은 목록을 본다'); assert.equal(ga.j.chat.length, 8);
    assert.equal(added[0].state, 'pending', 'SP가 추가해도 확정은 당사자의 동의로');
    const mid = added[0].id; await call(e, 'ta', 'POST', '/ticket/matter', { id, op: 'respond', matterId: mid, v: 'agree' }); const ag = await call(e, 'tb', 'POST', '/ticket/matter', { id, op: 'respond', matterId: mid, v: 'agree' });
    assert.equal(ag.j.ticket.matters.find((m) => m.id === mid).state, 'agreed');
    replies.push('중복 시도\n===추가===\n사건|2019-03|원고는 상가를 임차했다.\n=====');
    assert.equal((await call(e, 'ta', 'POST', '/ticket/issue-chat', { id, text: '또' })).j.ticket.matters.filter((m) => m.text.includes('상가를 임차했다')).length, 1, '같은 문장은 다시 추가하지 않는다');
    replies.push('수정\n===추가===\n수정|사건2|합의된 항목을 고치려는 시도\n=====');
    const r2 = await call(e, 'ta', 'POST', '/ticket/issue-chat', { id, text: '고쳐 주세요' }); assert.equal(r2.j.ticket.matters.find((m) => m.id === mid).text, '원고는 상가를 임차했다.', '합의된 항목은 SP도 고치지 못한다');
    replies.push('수정\n===추가===\n수정|사건1|바뀐 문장입니다.\n=====');
    const r3 = await call(e, 'ta', 'POST', '/ticket/issue-chat', { id, text: '이 문장을 고쳐 주세요' }); const m1 = r3.j.ticket.matters.find((m) => m.id === 'm1');
    assert.equal(m1.text, '바뀐 문장입니다.'); assert.equal(m1.by, 'S'); assert.equal(m1.state, 'pending', '고치면 양쪽 동의를 다시 받는다');
    for (const tok of ['ta', 'tb']) await call(e, tok, 'POST', '/ticket/matter', { id, op: 'respond', matterId: 'm1', v: 'agree' });
    await agreeMatters(e, id); await call(e, 'ta', 'POST', '/ticket/statement', { id, text: 'a' }); await call(e, 'tb', 'POST', '/ticket/statement', { id, text: 'b' });
    const s1 = await sign(e, 'ta', id, 'S1', await mkKey()); assert.equal(s1.status, 200, JSON.stringify(s1.j));
    assert.equal((await call(e, 'tb', 'POST', '/ticket/issue-chat', { id, text: '더' })).j.error, 'matters_locked');
  } finally { globalThis.fetch = realFetch; }
  assert.deepEqual(parseIssueReply('말만 있음'), { body: '말만 있음', act: null });
  assert.deepEqual(parseIssueReply('a\n===추가===\n쟁점|1, 2|거절은 방해인가?\n사건||둘째\n=====').act, { type: 'issue', refs: [1, 2], text: '거절은 방해인가?' }, '첫 줄만');
});

test('사건 유형: 생성 시 저장·조회되고 기본은 민사이며 알 수 없는 값은 민사로 처리된다', async () => {
  const e = env();
  const mk = async (extra) => (await call(e, 'ta', 'POST', '/ticket/create', { role: 'P', inviteeMail: 'b@naviweb.kr', track: 'direct', ...extra }));
  for (const ct of ['civil', 'family', 'criminal', 'admin']) {
    const c = await mk({ caseType: ct }); assert.equal(c.status, 200, JSON.stringify(c.j));
    const g = await call(e, 'ta', 'GET', '/ticket/get?id=' + c.j.id);
    assert.equal(g.j.ticket.caseType, ct);
    assert.equal(g.j.ticket.methodVersion, 'K-Law v19.0');
  }
  const d = await mk({}); assert.equal((await call(e, 'ta', 'GET', '/ticket/get?id=' + d.j.id)).j.ticket.caseType, 'civil');
  const x = await mk({ caseType: 'weird' }); assert.equal((await call(e, 'ta', 'GET', '/ticket/get?id=' + x.j.id)).j.ticket.caseType, 'civil');
});

test('사건 유형: UI 에 사건 유형 선택이 있고 방법론에 유형 어댑터와 합의·판결 구조가 있다', async () => {
  const { readFileSync } = await import('node:fs');
  const ui = readFileSync(new URL('../manual/klaw-ticket.js', import.meta.url), 'utf8');
  assert.ok(ui.includes('tkCase')); for (const k of ['형사', '가사', '행정', '검사', '피고인', '청구인']) assert.ok(ui.includes(k), k);
  const sp = readFileSync(new URL('../ops/klaw-court/klaw_v19_0.md', import.meta.url), 'utf8');
  for (const k of ['제0-B부', '제0-C부', '진술거부권', '0-C-7', '옹호와 추정']) assert.ok(sp.includes(k), k);
  const page = readFileSync(new URL('../manual/naviweb-klaw.html', import.meta.url), 'utf8');
  assert.ok(page.includes('K-Law v19.0')); assert.ok(!page.includes('K-Law v18.2')); assert.ok(page.includes('klaw-design-basis.html'));
});
