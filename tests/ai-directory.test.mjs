import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fsmod from 'node:fs';
const require_ = () => fsmod;
import { SCENARIOS } from './fixtures/guide-scenarios.mjs';
const R = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const DIR = JSON.parse(R('ai-directory.json'));
const AD = (await import('../ai-directory.js')).default;
AD._set(DIR);
globalThis.AIDirectory = AD;
const PV = (await import('../plan-view.js')).default;
const AC = (await import('../ai-call.js')).default;

function toPlan(line) {
  const [kind, title, , items] = line.split('|');
  let out = `# 과제: ${title}\n종류: ${kind}\n목적: ${title}\n상태: 진행\n\n## 할 일\n`;
  let n = 0; let grp = '';
  for (let it of items.split(';')) {
    if (it.startsWith('§')) { const [s, b] = it.slice(1).split('›'); grp = `구분: ${s} › ${b}\n`; out += grp; continue; }
    if (!grp) { grp = '구분: 진행 › 실행\n'; out += grp; }
    let appr = it.endsWith('!'); if (appr) it = it.slice(0, -1);
    const [name, site, who] = it.split('@');
    out += `- [ ] ${name} | ~2027-01-${String(10 + (n++ % 18)).padStart(2, '0')}\n  · 사이트: ${site}\n  · 주체: ${who}\n  · 내용: ${name}을 진행한다.\n  · 승인: ${appr ? '사용자' : '없음'}\n`;
  }
  return out;
}

test('목록: 인프라·전문직·정부가 모두 있고 판이 있다', () => {
  assert.ok(DIR.version); assert.equal(DIR.infra.length, 27); assert.ok(DIR.experts.length >= 60); assert.ok(DIR.gov.length >= 400);
  const note = AD.note('변호사', '세금 신고');
  assert.ok(note.includes('~~~consult') && note.includes('변호사') && note.length < 6000, 'note ' + note.length);
});

test('목록 원천 동기: 화면의 전문직·정부·인프라 키가 목록에 모두 있다', () => {
  const html = R('desktop.html');
  const infra = new Set(DIR.infra.map((o) => o.id));
  for (const k of ['kmail', 'k119', 'klaw', 'ktax', 'kmarket', 'kcity', 'ksocial']) assert.ok(infra.has(k), k);
  const allExp = new Set(); DIR.experts.forEach((e) => { allExp.add(e.id); (e.subs || []).forEach((x) => allExp.add(x.id)); });
  const em = /const _EXP_SP = \{([^}]*)\}/.exec(html); assert.ok(em);
  for (const m of em[1].matchAll(/'([^']+)':'([^']+)'/g)) assert.ok(allExp.has(m[2]), '전문직 ' + m[2]);
  const gm = /const _GOV_SP = \{([^}]*)\}/.exec(html); assert.ok(gm);
  for (const m of gm[1].matchAll(/'([^']+)':\s*'([^']+)'/g)) assert.ok(DIR.gov.some((g) => g.id === m[2]), '정부 ' + m[2]);
});

test('consult 블록 해석: 의사↔변호사', () => {
  const r = AD.parseConsult('답입니다.\n~~~consult\n[{"to":"의사","q":"진단서의 과실 소견을 검토해 주세요"}]\n~~~');
  assert.equal(r.rest, '답입니다.'); assert.equal(r.requests.length, 1);
  assert.equal(r.requests[0].target.kind, 'expert');
  const r2 = AD.parseConsult('~~~consult\n[{"to":"변호사 AI","q":"의료 사건 관할"}]\n~~~');
  assert.equal(r2.requests[0].target.kind, 'expert');
  assert.deepEqual(AD.parseConsult('그냥 글').requests, []);
  assert.deepEqual(AD.parseConsult('~~~consult\n깨진 JSON\n~~~').requests, []);
  assert.ok(AD.parseConsult('~~~consult\n[{"to":"a","q":"1"},{"to":"b","q":"2"},{"to":"c","q":"3"}]\n~~~').requests.length <= 2);
});

test('wrapAsk: SP 마다 한 번, 판이 바뀌면 다시', () => {
  const seen = {};
  const a = AD.wrapAsk('안녕', 'x', seen, '세무사'); assert.ok(a.includes('[나비웹 AI 목록'));
  assert.equal(AD.wrapAsk('또', 'x', seen, '세무사'), '또');
  assert.ok(AD.wrapAsk('다른', 'y', seen, '의사').includes('[질문]'));
});

test('hondi-chat 은 모든 질문 경로에서 목록을 붙이고 consult 를 낸다', () => {
  const s = R('hondi-chat.js'); assert.ok(/AIDirectory/.test(s) && /consult/.test(s));
});

test('SP 가 쓰는 파일이 프록시 허용 목록에 있다', () => {
  const p = R('ops/naviweb-proxy/mail-paths.js');
  for (const f of ['ai-directory.js', 'ai-directory.json', 'ai-call.js', 'plan-view.js']) assert.ok(p.includes(f), f);
});

test('모든 인프라·전문직·분야 총괄 AI 에 역할 문구가 있다', () => {
  for (const o of DIR.infra) assert.ok(o.role, '인프라 ' + o.id);
  for (const o of DIR.experts) assert.ok(o.role, '전문직 ' + o.id);
  for (const o of DIR.gov.filter((g) => g.tier === '중앙 영역')) assert.ok(o.role, '분야 ' + o.id);
  const n = AD.note('일머리', '특허 출원'); assert.ok(n.includes('변리사(특허·상표') && n.includes('SP 작성') && n.includes('서류 작성'));
});

test('옛 이름은 현행 SP 로: 특허청→지식재산처, 통계청→국가데이터처, 기재부→재정경제부', () => {
  for (const [old, now] of [['특허청', '지식재산처'], ['통계청', '국가데이터처'], ['기재부', '재정경제부'], ['기획재정부', '재정경제부']]) {
    const h = AD.resolve(old)[0]; assert.ok(h, old); assert.equal(AD.target(h).kind, 'gov'); assert.equal(DIR.gov.find((g) => g.id === h.id).name, now, old);
  }
});

test('목록에 없는 이름은 SP 작성 요청 대상이 되고, 서류 작성은 서류 화면이다', () => {
  const u = AC.calls({ d: { '사이트': '가나다진흥원' } }); assert.deepEqual(u.map((x) => x.kind), ['author']); assert.equal(u[0].target.id, 'SP-AUTHOR');
  assert.deepEqual(AC.calls({ d: { '사이트': '서류 작성' } }).map((x) => x.label), ['서류 작성에서 열기']);
  assert.ok(AD.resolve('식약처').length && AD.resolve('식약처')[0].kind === 'gov');
});

test('범위 목록의 모든 기관·부서에 전용 SP(정식 또는 초안)가 있다', async () => {
  const { UNIVERSE } = await import('../scripts/sp-draft/universe.mjs'); const miss = [];
  for (const u of UNIVERSE) { const h = AD.resolve(u[0])[0]; if (!h || AD.target(h).kind !== 'gov') miss.push(u[0]); for (const a of u.slice(3)) if (!AD.resolve(a).length) miss.push(u[0] + '←' + a); }
  assert.deepEqual(miss, []);
});

test('초안 SP: 검수 전 표시·첫머리 문구·인라인 한도·자동 등록', () => {
  const dr = DIR.gov.filter((g) => g.draft); assert.ok(dr.length >= 22);
  for (const g of dr) {
    const t = DIR.drafts[g.id]; assert.ok(t, g.id);
    if (g.review === 'before') {
      assert.ok(t.trimStart().startsWith('<!--NOTICE-->') && t.includes('초안이며, 검수 전'), g.id + ' 첫머리 문구');
      assert.ok(t.includes('확인 필요') && t.includes('§LEGAL-BASIS') && t.includes('legal_basis_last_verified: 없음'), g.id);
      assert.equal(g.tier, '검수 전 초안');
    }
    assert.ok(t.length < 7500, g.id + ' ' + t.length);
  }
  const n = AD.note('변호사', '출입국 체류 연장'); assert.ok(n.includes('검수 전 초안 SP') && n.includes('출입국·외국인청'));
  const t = AD.target(AD.resolve('출입국')[0]); assert.equal(AC._pure.nameOf(t), '출입국·외국인청 AI〔검수 전〕');
  const m = AC.spMsg(t); assert.ok(m.spText.includes('초안이며, 검수 전') && m.sp.startsWith('inline:draft:') && m.label.includes('검수 전'));
});

test('초안 파일(sp-drafts)과 목록이 같은 이름이다', () => {
  const { readdirSync } = fsmod; const files = readdirSync(new URL('../sp-drafts/', import.meta.url)).filter((f) => /^SP-DRAFT-.*\.md$/.test(f));
  assert.equal(files.length, DIR.gov.filter((g) => g.draft).length);
});

test('호출 단추 이름에 AI 가 중복되지 않는다', () => {
  const c = AC.calls({ d: { '사이트': '변리사 AI·세무사 AI' } });
  assert.deepEqual(c.map((x) => x.label), ['변리사 AI에게 맡기기', '세무사 AI에게 맡기기']);
});

test('시나리오 100건', () => {
  assert.equal(SCENARIOS.length, 100);
  const gaps = []; let items = 0, called = 0;
  for (const line of SCENARIOS) {
    const [kind, title, req] = line.split('|');
    const P = PV.parse(toPlan(line));
    if (!P.structured) { gaps.push(`${title}: 구조형 아님`); continue; }
    const all = P.groups.flatMap((g) => g.items);
    const sites = all.map((i) => i.d['사이트']).join(' ');
    // ① 필요한 AI 는 목록에서 풀리고
    for (const r of req.split(',')) {
      if (!AD.resolve(r).length) gaps.push(`${title}: 목록에 없는 AI "${r}"`);
      // ② 계획서 항목 중 하나는 그 AI 를 지정해야 한다
      const tk = (h) => { const t = AD.target(h); return t ? t.kind + ':' + t.id : ''; };
      if (!all.some((i) => AD.resolve(i.d['사이트']).some((h) => AD.resolve(r).some((q) => tk(q) === tk(h))))) gaps.push(`${title}: 항목이 "${r}" 를 부르지 않는다`);
    }
    // ③ 모든 항목의 사이트가 풀려서 부를 수 있다. 풀리지 않으면 공백.
    for (const it of all) {
      items++;
      const site = it.d['사이트'];
      if (/^(사용자|서류 작성|메일)$/.test(site)) continue;
      const cl = AC.calls(it);
      if (!cl.length) gaps.push(`${title}/${it.name}: 사이트 "${site}" 를 부를 수 없다`); else called++;
      if (it.d['승인'] === '사용자' && !/\S/.test(it.d['내용'] || '')) gaps.push(`${title}/${it.name}: 내용 없음`);
    }
  }
  console.log(`항목 ${items}개 중 호출 가능 ${called}개, 공백 ${gaps.length}건`);
  if (gaps.length) console.log(gaps.slice(0, 200).join('\n'));
  assert.equal(gaps.length, 0, gaps.slice(0, 40).join('\n'));
});
