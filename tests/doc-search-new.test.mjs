import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const h = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const fn = (name) => { const a = h.indexOf('function ' + name + '('); return h.slice(a, h.indexOf('\n}\n', a) + 3); };

test('서류 검색: 결과가 없으면 서술형 풀이를 시작하고, 어느 경우에도 「새로 만들기」가 있다', () => {
  const f = fn('_cmpDocComboFilter');
  assert.match(f, /id="doc-desc-st" role="status" aria-live="polite"/);   // 진행 상태 줄(스크린리더에도 읽힌다)
  assert.match(f, /_docNewItem\(q\)/);
  assert.match(f, /!hits\.length && !foiHit && q\.length >= 6\) _docDescT = setTimeout\(\(\) => _docDescSearch\(q\), 600\)/);
  assert.match(f, /doc-combo-it:not\(\.doc-combo-new\)/);   // 새로 만들기는 처음 선택에서 빠진다
  assert.match(fn('_cmpDocComboKey'), /data-new'\) && _docComboSel < 0/);   // Enter 로 바로 만들어지지 않는다
});
test('서술형 검색: 경과 시간을 1초마다 보이고, 실패·시간 초과·0건에도 이유와 다음 길을 말한다', () => {
  const f = fn('_docDescSearch');
  assert.match(f, /초 \(최대 25초\)/); assert.match(f, /setInterval\(/); assert.match(f, /AbortSignal\.timeout\(25000\)/);
  for (const k of ['설명으로 찾으려면 로그인해 주세요', 'AI 사용 한도', '개인 정보는 빼고', '응답이 늦어지고 있어', '비슷한 서류도 목록에 없습니다', '설명을 이렇게 이해했습니다']) assert.ok(f.includes(k), k);
  assert.match(f, /\/doc-find\/expand/); assert.match(f, /NaviAgent\.mask/);
  assert.match(f, /if \(!live\(\)\) return;/);   // 입력이 바뀌었거나 팝업이 닫히면 늦은 결과는 버린다
});
test('「새로 만들기」: 전체 서류 사이트로 보내 서류 목록에 없는 서류임을 알리고, 사용자에게 안내한다', () => {
  const p = fn('_cmpDocComboPick');
  assert.match(p, /getAttribute\('data-new'\)/); assert.match(p, /sel\.value = 'all'/);
  assert.match(p, /\(서류 목록에 없는 서류입니다\)/); assert.match(p, /_drToast\('「'/);
  assert.match(fn('_docNewItem'), /data-new="1"/);
});
test('서술형 풀이를 직접 돌려 본다: 이름 → 목록 재검색(_docSearch)', async () => {
  const a = h.indexOf('function _docNorm'), b = h.indexOf('function _cmpDocComboSync');
  const src = h.slice(a, a + h.slice(a).indexOf('\nfunction _docIndexLoad')) + '\n' + h.slice(h.indexOf('/** 점수'), b);
  const m = new Function(src.replace(/let _docIndex = null[^\n]*\n/, '') + '; return { _docSearch, _docNorm };')();
  const idx = [{ n: m._docNorm('지급명령 신청서'), a: '', cn: m._docNorm('민사'), t: '지급명령 신청서', site: 'law' }, { n: m._docNorm('소장'), a: '', cn: '', t: '소장', site: 'law' }];
  assert.equal(m._docSearch(idx, '빌려준 돈 돌려받으려고 내는 서류', 5).length, 0, '문장 그대로는 이름으로 못 찾는다');
  assert.deepEqual(m._docSearch(idx, '지급명령', 5).map(d => d.t), ['지급명령 신청서']);
});
