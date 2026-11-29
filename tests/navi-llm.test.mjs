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

test('공용 LLM 문서: 새 제목과 취지, 현재는 외부 모델을 쓴다는 설명', () => {
  const d = R('navi-llm.html');
  assert.ok(d.includes('<h1>개인 및 기관 전용 LLM: 100만 명이 함께 만드는 AI 클라우드</h1>'));
  for (const w of ['해외 거대 LLM으로 한국인의 민감한 개인 정보가 무제한 빠져나가는', '매 개인마다 그만의 전용 LLM을 할당합니다', '오직 한 사람의 데이터만 저장하고, 관리합니다', '아직 구축 전입니다']) assert.ok(d.includes(w), w);
});
