// K-Intel 상품 DB(2026-12-11): 고시상품명칭 엑셀 읽기·지정상품 검증·갱신 판단
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import vm from 'node:vm';

const src = readFileSync(new URL('../kintel-goods.js', import.meta.url), 'utf8');
function load() {
  const win = {}; const ctx = { window: win, Blob, Response, TextDecoder, DecompressionStream, Date, Math, JSON, String, Object, Array, Uint8Array, Error, parseInt, indexedDB: undefined, localStorage: undefined };
  vm.runInNewContext(src, ctx); return win.KintelGoods;
}
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) { // files: {name: string}
  const parts = [], cd = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8'), def = deflateRawSync(raw), nm = Buffer.from(name), c = crc(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(c, 14); lh.writeUInt32LE(def.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    parts.push(lh, nm, def);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(c, 16); ch.writeUInt32LE(def.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    cd.push(ch, nm); off += lh.length + nm.length + def.length;
  }
  const cdb = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cd.length / 2, 8); e.writeUInt16LE(cd.length / 2, 10); e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  const out = Buffer.concat([...parts, cdb, e]); return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xlsx(rows, { shared = true } = {}) {
  const ss = []; const si = (t) => { let i = ss.indexOf(t); if (i < 0) { ss.push(t); i = ss.length - 1; } return i; };
  const col = (i) => String.fromCharCode(65 + i);
  const sheet = '<?xml version="1.0"?><worksheet><sheetData>' + rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => v === '' || v == null ? '' : typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : shared ? `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(String(v))}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const sst = '<?xml version="1.0"?><sst>' + ss.map((t) => `<si><t>${esc(t)}</t></si>`).join('') + '</sst>';
  return zip({ '[Content_Types].xml': '<Types/>', 'xl/workbook.xml': '<workbook/>', 'xl/worksheets/sheet1.xml': sheet, ...(shared ? { 'xl/sharedStrings.xml': sst } : {}) });
}
function fixtureRows() {
  const rows = [['지식재산처 고시상품명칭'], ['류', '고시 상품명칭', '영문명칭', '유사군코드', '비고']];
  const base = [[9, '인공지능 소프트웨어', 'S2001'], [9, '다운로드 가능한 챗봇 소프트웨어', 'G390802'], [9, '인스턴트 메시징 소프트웨어', 'G390802'], [9, '인터넷 채팅용 컴퓨터 소프트웨어', 'G390802'], [42, '소프트웨어를 서비스로 제공하는 업', 'S120907'], [42, '인공지능 소프트웨어 제공업', 'S120907'], [38, '인스턴트 메시징 서비스업', 'S120401']];
  base.forEach(([c, n, k]) => rows.push([c, n, 'en', k, '']));
  for (let c = 1; c <= 45; c++) for (let i = 0; i < 12; i++) rows.push([c, `시험 상품 ${c}-${i}`, '', `G${c}0${i}`, '']);
  return rows;
}

test('xlsx 읽기: 머리글을 이름으로 찾아 류·명칭·유사군코드를 읽는다', async () => {
  const K = load(); const m = await K.ingest(xlsx(fixtureRows()), { name: '고시상품명칭_13판.xlsx', label: '니스 13판' });
  assert.ok(m.count >= 540); assert.equal(m.classes, 45);
  const s = K.status(); assert.equal(s.has, true); assert.equal(s.label, '니스 13판'); assert.equal(s.stale, false);
});
test('xlsx 읽기: 문자열을 바로 담은 셀(inlineStr)도 읽고, 머리글 없는 표는 줄 모양으로 찾는다', async () => {
  const K = load(); const rows = fixtureRows().slice(2).map((r) => [r[0], r[1], r[3]]);
  const m = await K.ingest(xlsx(rows, { shared: false }), { name: 'x.xlsx' });
  assert.ok(m.count >= 540);
  assert.equal(K.check('9류: 인공지능 소프트웨어')[0].state, 'ok');
});
test('xlsx 읽기: 고시상품명칭이 아닌 작은 파일은 거절한다', async () => {
  const K = load();
  await assert.rejects(() => K.ingest(xlsx([['류', '상품명'], [9, '가'], [9, '나']]), { name: 'a.xlsx' }), /읽지 못했습니다/);
  await assert.rejects(() => K.ingest(new TextEncoder().encode('not a zip').buffer, {}), /xlsx/);
  assert.equal(K.status().has, false, '거절되면 DB 가 바뀌지 않는다');
});
test('지정상품 칸 검증: 일치 / 다른 류 / 비슷한 명칭 / 없음', async () => {
  const K = load(); await K.ingest(xlsx(fixtureRows()), { name: 'a.xlsx' });
  const r = K.check('9류: 인공지능 소프트웨어, 인스턴트 메시징 소프트웨어\n42류: 인스턴트 메시징 소프트웨어, 인공지능 소프트웨어 제공, 완전히 다른 물건');
  assert.equal(r[0].state, 'ok'); assert.equal(r[0].k, 'S2001'); assert.equal(r[1].state, 'ok');
  assert.equal(r[2].state, 'wrongcls'); assert.deepEqual([...r[2].classes].sort(), [9]);
  assert.equal(r[3].state, 'none'); assert.equal(r[3].near[0].n, '인공지능 소프트웨어 제공업', '"제공"만 쓰면 고시 명칭 "…제공업"을 제안');
  assert.equal(r[4].state, 'none'); assert.equal(r[4].near.length, 0);
});
test('지정상품 칸 읽기: "제9류", 쉼표·줄바꿈, 류 없는 줄', () => {
  const K = load(); const p = K.parseGoodsField('제9류: 가, 나;다\n42류 라\n마');
  assert.equal(JSON.stringify(p.map((x) => x.c + x.n)), JSON.stringify(['9가', '9나', '9다', '42라', '42마']));
});
test('사용자의 말에서 고시 명칭 찾기', async () => {
  const K = load(); await K.ingest(xlsx(fixtureRows()), { name: 'a.xlsx' });
  const l = K.lookup('나비는 인공지능 소프트웨어, 다운로드 가능한 챗봇 소프트웨어를 넣고 싶어요');
  const names = l.map((x) => x.it.n);
  assert.ok(names.includes('인공지능 소프트웨어')); assert.ok(names.includes('다운로드 가능한 챗봇 소프트웨어'));
});
test('갱신 판단: 35일이 지나면 오래됨', async () => {
  const K = load(); await K.ingest(xlsx(fixtureRows()), { name: 'a.xlsx' });
  const t = Date.now(); assert.equal(K.status(t + 34 * 86400000).stale, false); assert.equal(K.status(t + 36 * 86400000).stale, true);
  assert.equal(load().status().has, false, 'DB 가 없으면 갱신이 필요하다');
});
test('변리사 AI 에 붙일 요약: DB 상태·검증 결과·없을 때의 안내', async () => {
  const K = load(); assert.match(K.describe('9류: 가', ''), /상품 DB: 없음/);
  await K.ingest(xlsx(fixtureRows()), { name: 'a.xlsx', label: '니스 13판' });
  const d = K.describe('9류: 인스턴트 메시징 소프트웨어, 새로운 말', '챗봇 소프트웨어를 쓰고 싶어요');
  assert.match(d, /니스 13판/); assert.match(d, /일치: 9류 «인스턴트 메시징 소프트웨어»/); assert.match(d, /고시 명칭에 없음: 9류 «새로운 말»/);
});

/* ---- 대화창 연결 ---- */
async function dialogEnv(kind = 'trademark', goods = '9류: 인스턴트 메시징 소프트웨어, 새로운 말') {
  const listeners = { file: null, status: null }, said = [], queued = [];
  const F = { kind: () => kind, label: () => '상표', steps: () => [{ id: 'goods', n: '상품류 구분과 지정상품·서비스업' }], get: (id) => (id === 'goods' ? goods : ''), hasClaims: () => false, set() {}, refresh() {} };
  const doc = { getElementById: (id) => (id === 'kintel-frame' ? { contentWindow: { kintelForm: F }, contentDocument: { getElementById: () => null, querySelectorAll: () => [] } } : null), createElement: () => ({ style: {}, appendChild() {}, remove() {} }), body: { appendChild() {} }, createTextNode: (t) => t };
  const win = { document: doc, InfraHost: { say: (t) => said.push(t), cur: () => 'page:kintel' }, NaviAgent: { detect: async () => ({ version: '0.9.0' }), queue: async (j) => { queued.push(j); return true; }, onFile: (cb) => { listeners.file = cb; }, onStatus: (cb) => { listeners.status = cb; } } };
  const ctx = { window: win, document: doc, setTimeout: () => 0, clearTimeout() {}, Date, Math, JSON, String, Object, Array, Event: class {}, Blob, Response, TextDecoder, DecompressionStream, Uint8Array, Error, parseInt, console };
  ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(src, ctx); ctx.KintelGoods = win.KintelGoods; ctx.NaviAgent = win.NaviAgent; ctx.InfraHost = win.InfraHost; vm.runInContext(readFileSync(new URL('../kintel-dialog.js', import.meta.url), 'utf8'), ctx);
  return { win, ctx, listeners, said, queued, K: win.KintelGoods, D: win.KintelDialog };
}
test('대화창: 상표일 때 상품 DB 상태·지정상품 검증·규칙이 변리사 AI 에 붙는다', async () => {
  const e = await dialogEnv(); await e.K.ingest(xlsx(fixtureRows()), { name: 'a.xlsx', label: '니스 13판' });
  const out = e.D.wrap('챗봇 소프트웨어를 넣고 싶어요');
  assert.match(out, /상품 DB: 니스 13판/); assert.match(out, /일치: 9류 «인스턴트 메시징 소프트웨어»/); assert.match(out, /고시 명칭에 없음: 9류 «새로운 말»/);
  assert.match(out, /\[상표 지정상품 규칙\]/); assert.match(out, /goods-refresh/); assert.match(out, /지어내지 않는다/);
});
test('대화창: 상표가 아니면 상품 DB 를 붙이지 않고, DB 가 없으면 갱신하라고 알린다', async () => {
  const p = await dialogEnv('patent'); assert.doesNotMatch(p.D.wrap('안녕'), /상품 DB/);
  const t = await dialogEnv(); const out = t.D.wrap('안녕'); assert.match(out, /상품 DB: 없음/); assert.match(out, /goods-refresh/);
});
test('대화창: goods-refresh 블록 → 도우미 호출(상품 DB 갱신 슬롯), 파일이 오면 확인 단추', async () => {
  const e = await dialogEnv(); const made = [];
  const btnEl = () => ({ style: {}, set onclick(f) { this._f = f; }, remove() {}, appendChild() {} });
  e.ctx.document.createElement = () => { const b = btnEl(); made.push(b); return b; };
  const r = e.D.onReply('초안입니다.\n\n~~~kintel-agent\n{"task":"goods-refresh"}\n~~~');
  assert.equal(r.text, '초안입니다.');
  const panel = { appendChild: (x) => panel.kids.push(x), kids: [] }; const el = { appendChild: () => panel }; 
  e.ctx.document.createElement = (t) => { const b = btnEl(); b.tag = t; made.push(b); return b; };
  r.attach({ appendChild(x) { return x; } });
  const startBtn = made.find((b) => b._f && /고시상품명칭 갱신/.test(String(b.textContent)));
  assert.ok(startBtn, '갱신 단추가 만들어진다');
  await startBtn._f.call(startBtn);
  assert.equal(e.queued.length, 1); assert.equal(e.queued[0].slot, 'K-Intel 상품 DB 갱신'); assert.match(e.queued[0].goal, /고시상품명칭/); assert.match(e.queued[0].goal, /send_file_to_navi/); assert.match(e.queued[0].goal, /제출·저장하지 마세요/);
  assert.ok(e.listeners.file, '파일 수신을 등록'); 
  const buf = xlsx(fixtureRows()); e.listeners.file({ label: 'K-Intel 상품 DB 갱신', name: '고시상품명칭_13판.xlsx', data: buf });
  assert.ok(e.said.some((t) => /받은 파일입니다: 고시상품명칭_13판\.xlsx/.test(t)), '사용자에게 먼저 확인을 구한다');
  assert.equal(e.K.status().has, false, '확인 전에는 DB 가 바뀌지 않는다');
  const putBtn = made.find((b) => b._f && /상품 DB 에 넣기/.test(String(b.textContent))); assert.ok(putBtn);
  await putBtn._f.call(putBtn); assert.equal(e.K.status().has, true); assert.ok(e.said.some((t) => /상품 DB 를 갱신했습니다/.test(t)));
});
test('대화창: 상표 출원서는 사용자에게 묻지 않고 AI·도우미가 채운다(출원인 읽기 → 칸 채움)', async () => {
  const e = await dialogEnv(); const out = e.D.wrap('초안 만들어 주세요');
  assert.match(out, /\[상표 출원서 작성 규칙\]/); assert.match(out, /applicant-read/); assert.match(out, /38류/); assert.match(out, /사용자는 마지막에 \[승인\]만/);
  assert.deepEqual(JSON.parse(JSON.stringify(e.D.takeApplicants('도영민|420110267790|제주\n에이아이시티 주식회사|4-2026-000001-0|'))), [{ name: '도영민', code: '4-2011-026779-0', addr: '제주' }, { name: '에이아이시티 주식회사', code: '4-2026-000001-0', addr: '' }]);
  const made = []; const btnEl = () => ({ style: {}, set onclick(f) { this._f = f; }, remove() {}, appendChild() {} });
  e.ctx.document.createElement = () => { const b = btnEl(); made.push(b); return b; };
  const r = e.D.onReply('쓰겠습니다.\n\n~~~kintel-agent\n{"task":"applicant-read"}\n~~~'); r.attach({ appendChild(x) { return x; } });
  const b = made.find((m) => m._f && /출원인 정보 읽기/.test(String(m.textContent))); assert.ok(b); await b._f.call(b);
  assert.equal(e.queued[0].slot, 'K-Intel 출원인 확인'); assert.match(e.queued[0].goal, /대신 입력하지 마세요/); assert.match(e.queued[0].goal, /입력·수정·제출하지 마세요/);
});
test('대화창: 출원 종류가 바뀌면 예시·안내와 다음 작업 제안이 그 종류로 바뀐다', async () => {
  const e = await dialogEnv('patent'); const ex = []; e.win.InfraHost.setExamples = (l, ph) => ex.push({ l, ph }); e.win.InfraHost.examples = () => []; e.ctx.InfraHost = e.win.InfraHost;
  const F = e.ctx.document.getElementById('kintel-frame').contentWindow.kintelForm;
  e.D.syncKind(false); assert.match(ex.at(-1).l[3], /청구항/);
  let k = 'trademark'; F.kind = () => k; F.label = () => '상표'; e.D.syncKind();
  assert.match(ex.at(-1).l[0], /상표 출원서 초안/); assert.doesNotMatch(ex.at(-1).l.join(' '), /청구항/);
  assert.ok(e.said.some((t) => /상표\*\*\(으\)로 바뀌었습니다/.test(t)), '종류 변경을 대화창에 알린다');
});
test('대화창 공통: 모든 인프라 화면에서 화면 요약을 붙이고 바뀌면 알린다(K-Intel 은 자체 안내라 알림 줄 생략)', () => {
  const h = readFileSync(new URL('../infra-host.js', import.meta.url), 'utf8');
  assert.match(h, /function _ihScreenText/); assert.match(h, /화면이 바뀌었습니다/); assert.match(h, /typeof _ih\.cfg\.wrap !== 'function'/); assert.match(h, /screenNote !== false/);
  assert.match(readFileSync(new URL('../kintel-dialog.js', import.meta.url), 'utf8'), /screenNote: false/);
});
test('desktop: 상품 DB 모듈을 대화창보다 먼저 싣는다', () => {
  const d = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(d.indexOf('kintel-goods.js') > 0 && d.indexOf('kintel-goods.js') < d.indexOf('kintel-dialog.js'));
});
test('K-Intel 서식 지식: 목록·의도 판단·상세·미수집 서식 고지', () => {
  const win = {}; vm.runInNewContext(readFileSync(new URL('../kintel-forms.js', import.meta.url), 'utf8'), { window: win, String, Array, Object, RegExp });
  const K = win.KintelForms;
  assert.ok(K.FORMS.length >= 35);
  assert.ok(K.FORMS.every((f) => f.id && f.kind && f.name && f.no && f.when && Array.isArray(f.fields) && f.fields.length));
  assert.equal(new Set(K.FORMS.map((f) => f.id)).size, K.FORMS.length);
  ['trademark', 'design', 'utility', 'patent', 'common', 'registry'].forEach((k) => assert.ok(K.FORMS.some((f) => f.kind === k), k));
  assert.equal(K.match('거절이유통지를 받았어요 의견서 어떻게 써요', 'patent')[0].id, 'pt-opinion');
  assert.equal(K.match('거절이유통지를 받았어요 의견서', 'trademark')[0].id, 'tm-opinion');
  assert.ok(K.match('명세서 보정서 쓰고 싶어요', 'patent').some((f) => f.id === 'pt-amend'));
  assert.equal(K.match('상표 존속기간갱신 하고 싶어요', 'trademark')[0].id, 'rg-renew');
  const tm = K.FORMS.find((f) => f.id === 'tm-app').fields.join('|');
  assert.match(tm, /출원 구분/); assert.match(tm, /권리 구분/); assert.match(tm, /상표 유형/); assert.match(tm, /우선권주장/);
  const it = K.intent('거절이유를 받았습니다');
  assert.ok(it.some((x) => /의견/.test(x)) && it.some((x) => /보정서/.test(x)));
  assert.ok(K.intent('출원인을 양도받았어요').some((x) => /권리관계 변경신고서/.test(x)));
  assert.ok(K.intent('상표 출원하려고 해요').some((x) => /상표등록출원서/.test(x)));
  assert.ok(K.intent('디자인 출원하고 싶어요').some((x) => /디자인등록출원서/.test(x)));
  const d = K.describe('특허 출원하고 싶어요', 'patent');
  assert.match(d, /특허출원서/); assert.match(d, /아직 읽지 못한 것/); assert.match(d, /지어내지 않는다/); assert.match(d, /금액이 없다/);
  assert.match(K.describe('권리관계 양도'), /양도증서/);
});
test('K-Intel 서식 지식: 디자인 도면·별표·상품류 표와 상표 화면의 서식 항목', () => {
  const win = {}; vm.runInNewContext(readFileSync(new URL('../kintel-forms.js', import.meta.url), 'utf8'), { window: win, String, Array, Object, RegExp });
  const K = win.KintelForms;
  ['dg-drawing', 'dg-desc', 'dg-set', 'dg-opposition', 'dg-intl', 'cm-cert'].forEach((id) => assert.ok(K.FORMS.some((f) => f.id === id), id));
  assert.equal(Object.keys(K.CLASSES).length, 45); assert.match(K.CLASSES[9], /컴퓨터 소프트웨어/); assert.match(K.CLASSES[42], /디자인/);
  const h = readFileSync(new URL('../manual/naviweb-kintel.html', import.meta.url), 'utf8');
  ['appType', 'rightType', 'origNo', 'drawCount', 'visual', 'fee', 'attach'].forEach((id) => assert.ok(h.includes("id: '" + id + "'"), id));
  assert.match(h, /\['출원구분', 'appType'\]/);
});
test('K-Intel 서식 지식: 대화창 wrap 이 싣고, desktop 이 대화창보다 먼저 읽는다', () => {
  assert.match(readFileSync(new URL('../kintel-dialog.js', import.meta.url), 'utf8'), /formsCtx\(text, F\.kind\(\)\)/);
  const d = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
  assert.ok(d.indexOf('kintel-forms.js') > 0 && d.indexOf('kintel-forms.js') < d.indexOf('kintel-dialog.js'));
});

test('유사상품 심사기준 요지와 서비스업 유사군코드 216개가 변리사 AI 지식에 들어 있다', () => {
  const win = {}; vm.runInNewContext(readFileSync(new URL('../kintel-forms.js', import.meta.url), 'utf8'), { window: win, String, Array, Object, RegExp });
  const F = win.KintelForms;
  assert.equal(F.SCODES.length, 216);
  assert.ok(F.SCODES.every(r => /^S\d{4,8}$/.test(r[1]) && r[0] >= 35 && r[0] <= 45));
  assert.ok(F.SIM_RULES.some(x => /G390802/.test(x)) && F.SIM_RULES.some(x => /제7조/.test(x)));
  const d = F.describe('카페를 열 건데 상표 지정상품을 알려줘', 'trademark');
  assert.match(d, /유사상품 심사기준/);
  assert.match(d, /S120602/);
  assert.ok(!F.coverage.missing.some(x => /고시 상품명칭/.test(x)));
});
