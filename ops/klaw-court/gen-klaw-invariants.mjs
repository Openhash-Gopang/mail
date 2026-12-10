// 방법론 압축 전 기준선(불변 항목)을 뽑아 klaw_v19_invariants.json 으로 저장한다.
// 압축 뒤에도 아래 항목이 모두 남아 있어야 tests/klaw-invariants.test.mjs 가 통과한다.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const dir = dirname(fileURLToPath(import.meta.url));
const sp = readFileSync(join(dir, 'klaw_v19_0.md'), 'utf8');
const uniq = (a) => [...new Set(a)];
const sec = (h) => { const i = sp.indexOf(h); const j = sp.indexOf('\n## ', i + 3); return sp.slice(i, j < 0 ? undefined : j); };
const nums = (t) => uniq([...t.matchAll(/[−+-]?\d+(?:\.\d+)?/g)].map(m => m[0]));
const inv = {
  ruleIds: uniq([...sp.matchAll(/^\*\*\[(\d+(?:-\d+)?)\]\s/gm)].map(m => m[1])),
  axiomIds: uniq([...sp.matchAll(/\*\*공리 ([A-Z](?:-\d)?) \[/g)].map(m => m[1])),
  tags: uniq([...sp.matchAll(/`([^`\n]{2,80})`/g)].map(m => m[1])),
  formats: uniq([...sp.matchAll(/^- \*\*\[(A-\d+)\]/gm)].map(m => m[1])),
  steps: uniq([...sp.matchAll(/^- \*\*((?:0|A|B|C)-[0-9A-Za-zα-ωσπνδ]+(?:-[0-9A-Za-zα-ωσπνδ]+)*)/gm)].map(m => m[1])),
  sections: uniq([...sp.matchAll(/^\*\*(0-[0-9A-C](?:-\d)?)\./gm)].map(m => m[1])),
  deductions: uniq([...sp.matchAll(/[−-]\d+(?:\.\d+)?\s*점/g)].map(m => m[0].replace(/\s+/g, ''))),
  appendixCNums: nums(sec('## 부록 C')),
  part3Nums: nums(sec('## 제3부')),
  grades: uniq([...sp.matchAll(/\b확신도\s*\d+\/10|\b\d+\/10\b/g)].map(m => m[0].replace(/\s+/g, ''))),
};
writeFileSync(join(dir, 'klaw_v19_invariants.json'), JSON.stringify(inv, null, 1) + '\n');
for (const k of Object.keys(inv)) console.log(k, inv[k].length);
