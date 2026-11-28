import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const R = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('소개 패널: "공용 LLM" 탭은 Whitepaper 오른쪽이고 navi-llm.html 을 연다', () => {
  const h = R('desktop.html');
  assert.ok(h.indexOf('id="intro-tab-llm"') > h.indexOf('id="intro-tab-wp"'));
  assert.ok(h.includes("llm: 'navi-llm.html?v=") && h.includes("_panelOpen('llm')"));
  assert.ok(R('ops/naviweb-proxy/mail-paths.js').includes('navi-llm.html'));
});

test('공용 LLM 문서: 추정치임과 모집 안내가 아님, 한계를 밝힌다', () => {
  const d = R('navi-llm.html');
  for (const w of ['출자자를 모집하는 안내가 아닙니다', '실측이 필요합니다', '약 540억 원', '약 1,900원', '외부 API보다는 비쌉니다', '누출 가능성 0', '법률 검토']) assert.ok(d.includes(w), w);
});
