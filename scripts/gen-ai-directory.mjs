#!/usr/bin/env node
/* gen-ai-directory.mjs — 나비웹 AI 목록(ai-directory.json)을 만든다 (2026-12-09, 주피터 지시)
 *
 * 목록은 이 파일이 만드는 ai-directory.json 한 곳에만 있다. 일머리 SP·인프라 SP·전문직 SP·정부 SP 등 모든 SP 가 대화를 시작할 때
 * 이 목록을 받아 "나 말고 어떤 SP 가 있는지"를 안다(ai-directory.js). 목록은 원천에서 다시 뽑아 갱신한다:
 *   - 인프라 AI : 이 저장소의 infra-sp.js (InfraSP.KEYS)
 *   - 전문직 AI : hondi 저장소 prompts/SP_<직역>_v*.md (직역 = 접미사 -assistant·세부분야를 뺀 이름, 세부분야 = <직역>-<분야>)
 *   - 정부 AI   : hondi 저장소 prompts/SP-NN_*(영역별) + prompts/gov-tree 아래의 SP-*.md (문서명·소관부처를 머리말에서 읽음)
 * 쓰는 법: node scripts/gen-ai-directory.mjs <hondi 저장소 경로> [--check]   (--check 는 파일을 쓰지 않고, 바뀔 것이 있으면 종료 코드 1)
 * 주기 갱신: .github/workflows/ai-directory-refresh.yml 이 매주 hondi 를 받아 이 스크립트를 돌리고 바뀌면 PR 을 연다.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { INFRA_ROLE, EXP_ROLE, TIER_ROLE, CENTRAL_ROLE, DOC_AI, SUBSTITUTE, AUTHOR_AI, INSTANCE_TYPES } from './ai-roles.mjs';
import { join, relative, dirname } from 'node:path';
import { UNIVERSE } from './sp-draft/universe.mjs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const argv = process.argv.slice(2), CHECK = argv.includes('--check'), HONDI = argv.find((a) => !a.startsWith('--'));
if (!HONDI || !existsSync(join(HONDI, 'prompts'))) { console.error('사용법: node scripts/gen-ai-directory.mjs <hondi 저장소 경로> [--check]'); process.exit(2); }

// ── 전문직: 직역 슬러그 → 한글 이름(별칭). 목록에 없는 새 슬러그는 슬러그 그대로 올리고 stderr 로 알린다(이름을 여기에 더하면 된다). ──
const EXP_KO = {
  accountant: ['회계사', '공인회계사'], 'administrative-scrivener': ['행정사'], 'advanced-practice-nurse': ['전문간호사'], appraiser: ['감정평가사'], architect: ['건축사'],
  chef: ['조리사', '요리사'], 'childcare-teacher': ['보육교사'], 'clinical-psychologist': ['임상심리사'], curator: ['학예사'], 'customs-broker': ['관세사'],
  'dental-hygienist': ['치과위생사'], 'dental-technician': ['치과기공사'], dentist: ['치과의사'], dietitian: ['영양사'], 'electrical-safety-engineer': ['전기안전기술자'],
  'financial-planner': ['재무설계사'], 'fire-safety-manager': ['소방안전관리자'], 'gas-safety-engineer': ['가스안전기술자'], hairdresser: ['미용사'], 'health-educator': ['보건교육사'],
  hospital: ['병원'], 'industrial-safety-consultant': ['산업안전컨설턴트'], 'judicial-scrivener': ['법무사'], 'labor-attorney': ['노무사', '공인노무사'], 'landscape-engineer': ['조경기술자'],
  lawyer: ['변호사'], librarian: ['사서'], 'lifelong-educator': ['평생교육사'], 'loss-adjuster': ['손해사정사'], 'marine-engineer': ['기관사', '해기사'], 'marine-pilot': ['도선사'],
  'medical-lab-technologist': ['임상병리사'], 'mental-health-professional': ['정신건강전문요원'], midwife: ['조산사'], 'naval-architect': ['조선기술자'], 'navigation-officer': ['항해사'],
  nurse: ['간호사'], 'occupational-therapist': ['작업치료사'], optician: ['안경사'], paramedic: ['응급구조사'], 'patent-attorney': ['변리사'], pharmacist: ['약사'],
  'physical-therapist': ['물리치료사'], physician: ['의사', '의료'], 'professional-engineer': ['기술사'], professor: ['교수'], 'radiologic-technologist': ['방사선사'],
  'real-estate-agent': ['공인중개사', '중개사'], sanitarian: ['위생사'], 'school-counselor': ['학교상담사'], 'security-engineer': ['정보보안전문가', '보안전문가'], 'social-worker': ['사회복지사'],
  'speech-language-pathologist': ['언어재활사'], 'sports-instructor': ['체육지도자'], 'surveying-engineer': ['측량기술자', '지적기술자'], 'tax-accountant': ['세무사'],
  'tax-accounting': ['세무회계'], teacher: ['교사'], 'tour-guide': ['관광통역안내사'], 'traditional-medicine-doctor': ['한의사'], 'translator-interpreter': ['통번역사'],
  veterinarian: ['수의사'], 'weather-forecaster': ['기상예보관'], 'youth-counselor': ['청소년상담사']
};
const SKIP_SLUG = new Set(['EXPERT_BASE', 'DOC_FORM', 'LEGAL_REVIEW_BASE', 'PDV', 'SUGGEST_QUESTION', 'common_guardrails', 'common_medical_safety', 'form-builder', 'hierarchy_inheritance', 'hondi-guide', 'hondi', 'k-evaluation', 'advisor', 'legal-review', 'mobile_conversational', 'red_flag_registry', 'school-docs', 'token_efficiency']);
const SUB_KO = {
  lawyer: { administrative: '행정', antitrust: '공정거래', arbitration: '중재', auction: '경매', broadcasting: '방송', civil: '민사', collection: '채권추심', commercial: '상사', constitutional: '헌법', construction: '건설', corporate: '기업', criminal: '형사', damages: '손해배상', energy: '에너지', entertainment: '엔터테인먼트', environmental: '환경', execution: '집행', expropriation: '수용·보상', family: '가사', finance: '금융', foodpharma: '식품·의약', 'government-contract': '공공계약', guardianship: '후견', immigration: '출입국', inheritance: '상속', insolvency: '도산', insurance: '보험', 'international-arbitration': '국제중재', 'international-relations': '국제관계', 'international-transactions': '국제거래', it: 'IT', juvenile: '소년', legislation: '입법', maritime: '해상', military: '군사', 'overseas-investment': '해외투자', realestate: '부동산', redevelopment: '재개발·재건축', religious: '종교', 'school-violence': '학교폭력', securities: '증권', shipbuilding: '조선', sports: '스포츠', startup: '창업·벤처', trade: '무역', traffic: '교통' },
  'patent-attorney': { 'bio-pharma': '바이오·제약', 'chemistry-materials': '화학·소재', design: '디자인', 'ip-strategy': '지재권 전략', 'it-software': 'IT·소프트웨어', licensing: '라이선스', 'mechanical-electrical': '기계·전기', 'pct-international': 'PCT·해외출원', trademark: '상표', 'trial-litigation': '심판·소송' },
  physician: { anesthesiology: '마취통증', cardiothoracic: '흉부외과', dermatology: '피부과', document: '진단서·서류', emergency: '응급의학', ent: '이비인후과', 'internal-medicine': '내과', 'lab-medicine': '진단검사', neurology: '신경과', 'nuclear-medicine': '핵의학', obgyn: '산부인과', occupational: '직업환경', ophthalmology: '안과', orthopedics: '정형외과', pathology: '병리', pediatrics: '소아청소년과', plastic: '성형외과', preventive: '예방의학', psychiatry: '정신건강의학', 'radiation-oncology': '방사선종양', radiology: '영상의학', rehabilitation: '재활의학', surgery: '외과', urology: '비뇨의학' },
  accountant: { audit: '감사', 'due-diligence': '실사', forensic: '포렌식', ifrs: 'IFRS', 'internal-control': '내부통제', ipo: '상장', 'nonprofit-public': '비영리·공공', restructuring: '구조조정', valuation: '가치평가' }
};

// ── 정부: 영역별(K-시리즈 대응) + gov-tree ──
const AREA_KO = { klaw: '법원·법률', k119: '소방·응급', kpolice: '경찰·치안', khealth: '보건·의료', kmarket: '시장·유통', ktraffic: '교통', ktax: '국세청·세무', gdc: '은행·통화', kschool: '교육', kpublic: '행정(도청·시청)', kstock: '증권·금융당국', kdemocracy: '입법·정책', klogistics: '물류', kcleaner: '환경', kinsurance: '보험', ksearch: '검색', ktelecom: '통신', kestate: '부동산·국토', kmail: '우편·메일', kfoi: '정보공개' };
const TIERS = [['gov-tree/01-do', '도'], ['gov-tree/02-do-dept', '도 부서'], ['gov-tree/03b-collegial-agency', '합의제기관'], ['gov-tree/03-do-agency', '도 직속·사업소'], ['gov-tree/04-city', '시'], ['gov-tree/05-emd', '읍면동'], ['gov-tree/06-expert', '전문 대응'],
  ['gov-tree/09-national/enterprises', '공기업'], ['gov-tree/09-national/other', '기타공공기관'], ['gov-tree/09-national/qgov', '준정부기관'], ['gov-tree/09-national/policy-bodies', '정책기관'], ['gov-tree/09-national/unlisted', '비상장공공'], ['gov-tree/09-national/agencies', '수사·조사']];
const verOf = (f) => { const m = /_v(\d+(?:[._]\d+)*)\.(?:md|txt)$/.exec(f); return m ? m[1].split(/[._]/).map(Number) : [0]; };
const cmpVer = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n), st = statSync(p);
    if (st.isDirectory()) { if (!/^(archive|templates?|divisions|jurisdiction-staging|overlays)$/i.test(n)) walk(p, out); } else out.push(p);
  }
  return out;
}

const P = join(HONDI, 'prompts');
// 인프라
const req = createRequire(import.meta.url); globalThis.window = globalThis; req(join(ROOT, 'infra-sp.js'));
const I = globalThis.InfraSP;
const infra = I.KEYS.map((k) => { if (!INFRA_ROLE[k]) console.error('역할 없는 인프라 AI(ai-roles.mjs 에 더하세요):', k); return { id: k, name: I.name(k), role: INFRA_ROLE[k] || '' }; });

// 전문직
const files = readdirSync(P).filter((f) => /^SP_.+_v[\d_]+\.md$/.test(f));
const slugs = new Set(files.map((f) => f.replace(/^SP_/, '').replace(/_v[\d_]+\.md$/, '').replace(/-assistant$/, '')).filter((s) => !SKIP_SLUG.has(s) && !/^legal-review/.test(s)));
const bases = [...slugs].filter((s) => ![...slugs].some((o) => o !== s && s.startsWith(o + '-')));
const experts = bases.sort().map((s) => {
  const ko = EXP_KO[s]; if (!ko) console.error('이름 없는 직역(EXP_KO 에 한글 이름을 더하세요):', s);
  const subs = [...slugs].filter((x) => x.startsWith(s + '-')).sort().map((x) => { const k = x.slice(s.length + 1); return { id: 'SP_' + x, name: (SUB_KO[s] && SUB_KO[s][k]) || k }; });
  const e = { id: 'SP_' + s, name: (ko || [s])[0], aliases: (ko || []).slice(1), role: EXP_ROLE[(ko || [s])[0]] || '' };
  if (!e.role) console.error('역할 없는 전문직(ai-roles.mjs 에 더하세요):', e.name);
  if (subs.length > 60) e.subCount = subs.length; else if (subs.length) e.subs = subs;   // 교수(355)처럼 많은 세부분야는 개수만
  return e;
});

// 정부
const gov = [];
const area = readdirSync(P).filter((f) => /^SP-\d{2}_.+_v[\d_.]+\.(md|txt)$/.test(f)).reduce((m, f) => { const c = f.replace(/_v[\d_.]+\.(md|txt)$/, ''); if (!m[c] || cmpVer(verOf(f), verOf(m[c])) > 0) m[c] = f; return m; }, {});
for (const c of Object.keys(area).sort()) { const k = c.replace(/^SP-\d{2}_/, ''); if (AREA_KO[k]) gov.push({ id: c, name: AREA_KO[k], tier: '중앙 영역', sp: c, role: CENTRAL_ROLE[c] || '' }); }
for (const [dir, tier] of TIERS) {
  const base = join(P, dir); if (!existsSync(base)) continue;
  const best = {};
  for (const f of walk(base)) {
    const n = f.split('/').pop(); if (!/^SP-.+\.md$/.test(n) || /TEMPLATE|COMPLIANCE/i.test(n)) continue;
    const code = n.replace(/_v[\d._]+\.md$/, '');
    if (!best[code] || cmpVer(verOf(n), verOf(best[code])) > 0) best[code] = f;
  }
  for (const code of Object.keys(best).sort()) {
    const head = readFileSync(best[code], 'utf8').split('\n').slice(0, 16).join('\n');
    const nm = /문서명\s*:\s*(.+)/.exec(head), mi = /소관부처\s*:\s*(.+)/.exec(head);
    const name = (nm ? nm[1] : code).replace(/\s*[—-]\s*System Prompt.*$/i, '').trim();
    gov.push(Object.assign({ id: code, name, tier, sp: 'prompts/' + relative(P, best[code]) }, mi ? { ministry: mi[1].trim().slice(0, 30) } : {}));
  }
}

// ── 사이트·별칭: 계획서의 "사이트" 칸에 적히는 이름을 어느 AI 로 이어 줄지(kind:id). web 은 AI 가 아니라 사람이 로그인해 쓰는 사이트다(도우미가 대행). ──
const WEB = [
  { id: 'hometax', name: '홈택스', url: 'https://www.hometax.go.kr', ai: 'gov:SP-07_ktax' }, { id: 'gov24', name: '정부24', url: 'https://www.gov.kr', ai: 'gov:SP-10_kpublic' },
  { id: 'ecfs', name: '대법원 전자소송', url: 'https://ecfs.scourt.go.kr', ai: 'gov:SP-01_klaw' }, { id: 'patent', name: '특허로', url: 'https://www.patent.go.kr', ai: 'expert:SP_patent-attorney' },
  { id: 'g2b', name: '나라장터', url: 'https://www.g2b.go.kr', ai: 'infra:kjit' }, { id: 'iros', name: '인터넷등기소', url: 'https://www.iros.go.kr', ai: 'infra:kestate' },
  { id: 'wetax', name: '위택스', url: 'https://www.wetax.go.kr', ai: 'gov:SP-10_kpublic' }, { id: 'sbiz', name: '소상공인 상권정보', url: 'https://sg.sbiz.or.kr', ai: 'infra:kbiz' },
  { id: 'nhis', name: '4대사회보험 정보연계센터', url: 'https://www.4insure.or.kr', ai: 'gov:SP-10_kpublic' }, { id: 'customs', name: '유니패스', url: 'https://unipass.customs.go.kr', ai: 'expert:SP_customs-broker' },
  { id: 'molit', name: '정부24 건축행정(세움터)', url: 'https://www.eais.go.kr', ai: 'expert:SP_architect' }, { id: 'kosha', name: '안전보건공단', url: 'https://www.kosha.or.kr', ai: 'expert:SP_industrial-safety-consultant' }
];
const ALIAS = {
  '경영 지원 AI': 'infra:kbiz', '경영 보조 AI': 'infra:kbiz', '경영지원 AI': 'infra:kbiz', '사업자 AI': 'infra:kbiz', '기획 AI': 'infra:kplan', '목표 기획 AI': 'infra:kplan',
  '세무사 AI': 'expert:SP_tax-accountant', '회계사 AI': 'expert:SP_accountant', '변호사 AI': 'expert:SP_lawyer', '변리사 AI': 'expert:SP_patent-attorney', '법무사 AI': 'expert:SP_judicial-scrivener', '노무사 AI': 'expert:SP_labor-attorney',
  '행정사 AI': 'expert:SP_administrative-scrivener', '감정평가사 AI': 'expert:SP_appraiser', '공인중개사 AI': 'expert:SP_real-estate-agent', '건축사 AI': 'expert:SP_architect', '의사 AI': 'expert:SP_physician', '약사 AI': 'expert:SP_pharmacist',
  '세무 AI': 'infra:ktax', '회계 AI': 'infra:ktax', '법률 AI': 'infra:klaw', '법원 AI': 'gov:SP-01_klaw', '국세청 AI': 'gov:SP-07_ktax', '세무서': 'gov:SP-07_ktax', '법원': 'gov:SP-01_klaw', '국세청': 'gov:SP-07_ktax',
  '시청 AI': 'gov:SP-10_kpublic', '도청 AI': 'gov:SP-10_kpublic', '시청': 'gov:SP-10_kpublic', '도청': 'gov:SP-10_kpublic', 
  '소방서': 'gov:SP-02_k119', '경찰서': 'gov:SP-03_kpolice', '보건소': 'gov:SP-04_khealth', '경찰 AI': 'gov:SP-03_kpolice', '경찰': 'gov:SP-03_kpolice', '교육부': 'gov:SP-NAT-POLICY-MOE', '금융위원회': 'gov:SP-NAT-POLICY-FSC', '식약처': 'gov:SP-NAT-POLICY-MFDS', '공정위': 'gov:SP-NAT-POLICY-FTC', '고용부': 'gov:SP-NAT-POLICY-MOEL', '국토부': 'gov:SP-NAT-POLICY-MOLIT', '산업부': 'gov:SP-NAT-POLICY-MOTIE', '과기부': 'gov:SP-NAT-POLICY-MSIT', '과기정통부': 'gov:SP-NAT-POLICY-MSIT', '복지부': 'gov:SP-NAT-POLICY-MOHW', '환경부': 'gov:SP-NAT-POLICY-MOCEE', '행안부': 'gov:SP-NAT-POLICY-MOIS', '중기부': 'gov:SP-NAT-POLICY-MSS', '문체부': 'gov:SP-NAT-POLICY-MCST', '농식품부': 'gov:SP-NAT-POLICY-MAFRA', '해수부': 'gov:SP-NAT-POLICY-MOF', '국민권익위': 'gov:SP-NAT-POLICY-ACRC', '개인정보위': 'gov:SP-NAT-POLICY-PIPC', '서류 작성': 'doc:form', '서류 작성 AI': 'doc:form', '서류 SP': 'doc:form', '서류 도우미': 'doc:helper', '메일 SP': 'infra:kmail', '메일': 'infra:kmail'
};
// ── 초안 SP(검수 전): sp-drafts/*.md 를 읽어 목록에 자동 등록한다. review: done 이 되면 "초안·검수 전" 문구와 표시가 빠진다. ──
const norm = (x) => String(x).replace(/\s|·/g, '');
const drafts = {}; const DD = join(ROOT, 'sp-drafts');
if (existsSync(DD)) for (const f of readdirSync(DD).filter((n) => /^SP-DRAFT-.+\.md$/.test(n)).sort()) {
  const t = readFileSync(join(DD, f), 'utf8'), m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(t); if (!m) { console.error('머리글 없음', f); continue; }
  const h = Object.fromEntries(m[1].split('\n').map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  if (gov.some((g) => !g.draft && norm(g.name) === norm(h.name))) { console.error('정식 SP 가 생겼습니다 — 초안을 빼세요:', h.name); continue; }
  let body = m[2]; const done = h.review === 'done';
  if (done) body = body.replace(/<!--NOTICE-->[\s\S]*?<!--\/NOTICE-->\n*/, '');
  if (body.length > 7500) console.error('초안이 너무 깁니다(인라인 한도):', h.name, body.length);
  drafts[h.code] = body;
  gov.push({ id: h.code, name: h.name, tier: done ? h.kind : '검수 전 초안', kindOf: h.kind, inst: h.instance === 'yes' || undefined, ministry: h.parent, sp: 'inline:' + h.code, draft: true, review: done ? 'done' : 'before' });
}
// 개편·약칭: 범위 목록의 옛 이름·약칭을 현행 SP 로 잇는다(이미 쓰는 이름이면 건드리지 않는다).
for (const u of UNIVERSE) {
  const g = gov.find((x) => norm(x.name) === norm(u[0])); if (!g) continue;
  for (const a of u.slice(3)) if (!ALIAS[a] && !gov.some((x) => norm(x.name) === norm(a))) ALIAS[a] = 'gov:' + g.id;
}
const body = { infra, experts, gov, drafts, web: WEB, alias: ALIAS, doc: DOC_AI, author: AUTHOR_AI, substitutes: SUBSTITUTE, instanceTypes: INSTANCE_TYPES, tierRole: TIER_ROLE };
for (const n of SUBSTITUTE) { const hit = gov.find((g) => g.name === n || g.name.replace(/\s/g, '') === n.replace(/\s?AI$/, '')); if (hit) console.error('전용 SP 가 생겼습니다 — SUBSTITUTE·ALIAS 에서 빼세요:', n, hit.id); }
const version = createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 8);
const out = Object.assign({ version, counts: { infra: infra.length, experts: experts.length, expertSubs: experts.reduce((n, e) => n + (e.subs ? e.subs.length : 0), 0), gov: gov.length } }, body);
const text = JSON.stringify(out) + '\n';
const dest = join(ROOT, 'ai-directory.json');
const old = existsSync(dest) ? JSON.parse(readFileSync(dest, 'utf8')) : null;
const same = old && old.version === version;
if (CHECK) { console.log(same ? '최신입니다 ' + version : '바뀔 것이 있습니다 ' + (old && old.version) + ' → ' + version); process.exit(same ? 0 : 1); }
if (!same) writeFileSync(dest, text);
console.log((same ? '변경 없음 ' : '갱신 ') + version, JSON.stringify(out.counts));
