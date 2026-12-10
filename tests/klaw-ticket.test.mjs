// K-Law 재판 티켓·서명(가상 모드) — 워커 API 규칙
import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import worker, { canonical, ticketStatus, pledgeText } from '../ops/klaw-court/worker.js';

const kv = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, _m: m }; };
const USERS = { ta: { id: 'ua', kmail_address: 'a@naviweb.kr' }, tb: { id: 'ub', kmail_address: 'b@naviweb.kr' }, tc: { id: 'uc', kmail_address: 'c@naviweb.kr' }, tm: { id: 'um', kmail_address: 'law@naviweb.kr' } };
const env = () => ({ KLAW_TICKETS: kv(), ALLOWED_ORIGINS: 'https://naviweb.kr', HONDI_PROXY: { fetch: async (u) => { const t = new URL(u).searchParams.get('phone_verify_token'); return USERS[t] ? new Response(JSON.stringify(USERS[t])) : new Response('no', { status: 401 }); } } });
const call = async (e, tok, method, path, body) => {
  const r = await worker.fetch(new Request('https://x.test' + path, { method, headers: { origin: 'https://naviweb.kr', 'x-navi-token': tok, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), e);
  return { status: r.status, j: await r.json() };
};
const mkKey = async () => { const k = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const pub = await webcrypto.subtle.exportKey('jwk', k.publicKey); return { k, pub: { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y } }; };
const signWith = async (K, payload) => Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, K.k.privateKey, new TextEncoder().encode(canonical(payload)))).toString('base64');
const OV = '사건 개요: 중고 거래 대금 분쟁입니다. 100만 원.';

async function setup(track = 'direct', extra = {}) {
  const e = env();
  const c = await call(e, 'ta', 'POST', '/ticket/create', { role: 'P', inviteeMail: 'b@naviweb.kr', overview: OV, track, ...extra });
  assert.equal(c.status, 200, JSON.stringify(c.j));
  return { e, id: c.j.id, token: c.j.inviteToken };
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

test('서명 키가 중간에 바뀌면 거부', async () => {
  const { e, id, token } = await setup(); await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  await call(e, 'ta', 'POST', '/ticket/statement', { id, text: 'a' }); await call(e, 'tb', 'POST', '/ticket/statement', { id, text: 'b' });
  const K1 = await mkKey(), K2 = await mkKey(), KB = await mkKey();
  await sign(e, 'ta', id, 'S1', K1); await sign(e, 'tb', id, 'S1', KB);
  await call(e, 'ta', 'POST', '/ticket/proposal', { id, text: '판결안 본문 열 글자 이상입니다' });
  assert.equal((await sign(e, 'ta', id, 'S3', K2)).j.error, 'key_changed');
});

test('방식 2: 조정인 선임(S2) 뒤에야 조정안·S3, 조정인만 조정안을 올린다', async () => {
  const { e, id, token } = await setup('counsel', { mediator: 'law@naviweb.kr' });
  await call(e, 'tb', 'POST', '/ticket/join', { id, token });
  await call(e, 'ta', 'POST', '/ticket/statement', { id, text: 'a' }); await call(e, 'tb', 'POST', '/ticket/statement', { id, text: 'b' });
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
const mkv = (role, o = {}) => ({ me: { role }, statements: o.st || { P: 1, D: 1 }, signatures: { S1: o.s1 || {}, S2: o.s2 || {}, S3: o.s3 || {} }, ticket: { status: o.status || 'joined', track: o.track || 'direct', mediator: o.med || '', proposal: o.pr || null, parties: { P: { joined: true }, D: { joined: o.dj !== false } } } });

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
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 } })), '');
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 }, pr: {} })), 'S3');
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 }, track: 'counsel', med: 'm@x.kr' })), 'S2');
  assert.equal(ui.nextKind(mkv('P', { s1: { P: 1, D: 1 }, s2: { P: 1 }, track: 'counsel', med: 'm', pr: {} })), '', '조정안이 있어도 S2 가 양쪽 끝나야');
  assert.equal(ui.nextKind(mkv('M')), '', '조정인은 서명하지 않는다');
  assert.equal(ui.nextKind(mkv('P', { status: 'cooloff', s1: { P: 1, D: 1 }, pr: {} })), '');
});
