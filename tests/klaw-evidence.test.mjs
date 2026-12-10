// K-Law 사건 관련 기록: 재판부 요청 서명(워커) · 받은 묶음 재검증 · 개요 섹션 문구
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { signEvidenceRequest, courtPublic, canonical } from '../ops/klaw-court/worker.js';

const require = createRequire(import.meta.url);
const KE = require('../manual/klaw-evidence.js');
const KC = require('../manual/klaw-court-engine.js');
const NOW = Date.parse('2026-12-10T12:00:00+09:00'), D = 86400000;

async function keypair() {
  const kp = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { pub: await webcrypto.subtle.exportKey('jwk', kp.publicKey), priv: await webcrypto.subtle.exportKey('jwk', kp.privateKey) };
}
const sign = async (priv, payload) => {
  const k = await webcrypto.subtle.importKey('jwk', priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return [...new Uint8Array(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, new TextEncoder().encode(canonical(payload))))].map((b) => b.toString(16).padStart(2, '0')).join('');
};
async function item(provider, rec, anchor = true) {
  const org = await KE.orgId(provider.pub), sig = await sign(provider.priv, { org, rec });
  const it = { org, orgName: '○○은행', orgPub: { kty: 'EC', crv: 'P-256', x: provider.pub.x, y: provider.pub.y }, rec, sig, anchor: null, openhash: 'none' };
  if (anchor) {
    const h = [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical({ org, rec, sig }))))].map((b) => b.toString(16).padStart(2, '0')).join('');
    it.anchor = { contentHash: h, entryHash: 'e'.repeat(64), blockHeight: 3, timestamp: rec.at + 1000 };
  }
  return it;
}
const bundle = (items, o = {}) => ({ schema: 'pdv-evidence/1', court: 'c1', case: 'KL-1', side: 'plaintiff', ts: NOW, count: items.length, excluded: 0, items, ...o });

test('worker: 재판부 서명 요청은 키가 있어야 하고 당사자·사건을 검사한다', async () => {
  assert.equal((await signEvidenceRequest({}, { side: 'plaintiff', case: 'A' })).error, 'court_key_missing');
  const k = await keypair(), env = { KLAW_COURT_KEY: JSON.stringify(k.priv) };
  assert.equal((await signEvidenceRequest(env, { side: 'judge', case: 'A' })).error, 'bad_side');
  assert.equal((await signEvidenceRequest(env, { side: 'defendant', case: ' ' })).error, 'bad_case');
  const { request: r } = await signEvidenceRequest(env, { side: 'defendant', case: 'KL-1', scope: { keywords: ['임대', ''], from: NOW - D } }, NOW);
  const cp = await courtPublic(env);
  assert.equal(r.org, cp.id); assert.equal(r.scope.keywords.length, 1);
  // PDV 가 검증하는 서명 대상과 같은 모양(JSON 을 한 번 거쳐도 같다)
  const wire = JSON.parse(JSON.stringify(r));
  assert.equal(await KE.verifySig(cp.publicKey, { org: wire.org, case: wire.case, side: wire.side, scope: wire.scope, ts: wire.ts, nonce: wire.nonce }, wire.sig), true);
  assert.equal(await KE.verifySig(cp.publicKey, { org: wire.org, case: 'KL-2', side: wire.side, scope: wire.scope, ts: wire.ts, nonce: wire.nonce }, wire.sig), false);
  assert.ok(!JSON.stringify(cp).includes('"d"'));   // 공개 정보에 개인키가 없다
});

test('verifyBundle: 재판부가 받은 묶음을 다시 검증한다', async () => {
  const p = await keypair(), at = NOW - 5 * D;
  const good = await item(p, { at, mtype: 'ev', title: '임대료 이체' });
  const forged = { ...(await item(p, { at, mtype: 'ev', title: '보증금 입금' })), rec: { at, mtype: 'ev', title: '보증금 0원' } };
  const noAnchor = await item(p, { at, mtype: 'ev', title: '계약서' }, false);
  const r = await KE.verifyBundle(bundle([good, forged, noAnchor], { excluded: 1 }), { case: 'KL-1', side: 'plaintiff', court: 'c1' }, null, NOW);
  assert.equal(r.items.length, 2);
  assert.equal(r.items.find((i) => i.rec.title === '임대료 이체').openhash, 'unconfirmed');   // 확인 훅이 없으면 앵커가 있어도 확인 못함
  assert.equal(r.items.find((i) => i.rec.title === '계약서').openhash, 'none');
  assert.equal(r.excluded.map((x) => x.error).sort().join(), 'BAD_SIGNATURE,PDV_EXCLUDED');
  const ok = await KE.verifyBundle(bundle([good]), {}, async () => true, NOW);
  assert.equal(ok.items[0].openhash, 'confirmed');
  const rej = await KE.verifyBundle(bundle([good]), {}, async () => false, NOW);
  assert.equal(rej.excluded[0].error, 'ANCHOR_REJECTED');
});

test('verifyBundle: 다른 사건·당사자·재판부의 묶음, 오래된 묶음, 키 바꿔치기는 받지 않는다', async () => {
  const p = await keypair(), q = await keypair(), at = NOW - D, it = await item(p, { at, title: 'x' });
  assert.equal((await KE.verifyBundle(bundle([it]), { case: 'KL-2' }, null, NOW)).error, 'WRONG_CASE');
  assert.equal((await KE.verifyBundle(bundle([it]), { side: 'defendant' }, null, NOW)).error, 'WRONG_SIDE');
  assert.equal((await KE.verifyBundle(bundle([it]), { court: 'zz' }, null, NOW)).error, 'WRONG_COURT');
  assert.equal((await KE.verifyBundle(bundle([it], { ts: NOW - 2 * D }), {}, null, NOW)).error, 'STALE');
  assert.equal((await KE.verifyBundle({ schema: 'x', items: [] }, {}, null, NOW)).error, 'BAD_BUNDLE');
  const swapped = { ...it, orgPub: { kty: 'EC', crv: 'P-256', x: q.pub.x, y: q.pub.y } };   // 다른 기관 키를 끼워 넣음
  assert.equal((await KE.verifyBundle(bundle([swapped]), {}, null, NOW)).excluded[0].error, 'KEY_MISMATCH');
});

test('recordsText: 원고·피고 PDV 섹션과 확인 상태가 개요 뒤에 붙는다', () => {
  const S = KC.fresh(); S.overview = '원고는 임대료를 냈다고 주장한다.';
  assert.ok(!KC.build(Object.assign(S, { ovOk: true }), 'p0').user.includes('사건 관련 기록'));
  S.records = { plaintiff: { items: [{ orgName: '○○은행', openhash: 'confirmed', rec: { at: NOW, title: '임대료 이체', summary: '2026-11-01 80만원 이체' } }], excluded: 0 },
    defendant: { items: [], excluded: 2 } };
  const u = KC.build(S, 'p0').user;
  assert.ok(u.includes('[사건 관련 기록'));
  assert.ok(u.includes('■ 원고 PDV — 1건') && u.includes('■ 피고 PDV — 0건 (검증 실패·제외 2건)'));
  assert.ok(u.includes('OpenHash 확인됨') && u.includes('2026-11-01 80만원 이체') && u.includes('(인출된 기록 없음)'));
  assert.ok(u.indexOf('[사건 개요]') < u.indexOf('[사건 관련 기록'));
});

test('방법론 v19.0: 0-A(사건 관련 기록)는 기록의 취급만 담고 인출 절차는 증거 SP로 넘어갔으며 워커·엔진이 v18.2 를 가리킨다', async () => {
  const { readFileSync } = await import('node:fs');
  const sp = readFileSync(new URL('../ops/klaw-court/klaw_v19_0.md', import.meta.url), 'utf8');
  assert.ok(sp.startsWith('# K-Law 판결 방법론 v19.0'));
  const a0 = sp.slice(sp.indexOf('**0-A.'), sp.indexOf('**0-1.'));
  assert.ok(a0.includes('증거 SP')); assert.ok(!a0.includes('일회용 번호')); assert.ok(!a0.includes('③PDV가 요청마다'));
  for (const k of ['**0-A. 사건 관련 기록', '디지털 서명', 'OpenHash', '수정·삭제할 수 없고', '[사건 관련 기록 충돌]', 'OpenHash 확인 못함']) assert.ok(sp.includes(k), k);
  assert.ok(sp.length > 20000);
  assert.ok(readFileSync(new URL('../ops/klaw-court/worker.js', import.meta.url), 'utf8').includes('klaw_v19_0.md'));
  assert.ok(readFileSync(new URL('../ops/klaw-court/wrangler.toml', import.meta.url), 'utf8').includes('klaw_v19_0.md'));
  assert.equal(KC.VER, 'K-Law v19.0');
});

test('worker: GET /court-key 는 로그인 없이(허용된 출처에서) 공개키만 준다', async () => {
  const { default: w } = await import('../ops/klaw-court/worker.js');
  const k = await keypair(), env = { KLAW_COURT_KEY: JSON.stringify(k.priv), ALLOWED_ORIGINS: 'https://naviweb.kr' };
  const res = await w.fetch(new Request('https://w.example/court-key', { headers: { Origin: 'https://naviweb.kr' } }), env);
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.ok(j.id && j.publicKey.x && !JSON.stringify(j).includes('"d"'));
  assert.equal((await w.fetch(new Request('https://w.example/court-key', { headers: { Origin: 'https://evil.example' } }), env)).status, 403);
  assert.equal((await w.fetch(new Request('https://w.example/court-key', { headers: { Origin: 'https://naviweb.kr' } }), { ALLOWED_ORIGINS: 'https://naviweb.kr' })).status, 503);
});
