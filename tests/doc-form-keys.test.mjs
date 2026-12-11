import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const j = JSON.parse(readFileSync(new URL('../doc-form-keys.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../desktop.html', import.meta.url), 'utf8');
const norm = t => String(t || '').toLowerCase().replace(/[\s·()\[\]\-_/ㆍ,]/g, '');

test('서식 DB 키 연결표: 형식과 중복', () => {
  assert.ok(j.keys.length >= 200);
  const seen = new Set();
  for (const k of j.keys) {
    assert.equal(k.agency, '지식재산처');
    assert.ok(k.name && k.n === norm(k.name).replace(/\(별지.*$/, '') || k.n.length > 0);
    assert.ok(typeof k.formNo === 'string');
    assert.ok(!seen.has(k.n), '중복 키: ' + k.n); seen.add(k.n);
  }
  for (const n of ['상표등록출원서', '특허출원서', '디자인등록출원서']) assert.ok(seen.has(norm(n)), n);
});

test('desktop.html: 서류를 고르면 서식 DB 키를 서류 쪽에 함께 보낸다', () => {
  assert.match(html, /\/doc-form-keys\.json/);
  assert.match(html, /_docHost\.formKey = _docFormKeyOf\(site, title\)/);
  assert.match(html, /type: 'navi-doc-submit', text: t, pick: !!pick, resume: !!resume, formKey: fk \|\| undefined/);
  assert.match(html, /async function _cmpDocComboPick\(b\)/);
});

test('서식 DB 키 연결표: 이름이 조금 다른 목록 항목(alias)은 같은 서식 키를 가리킨다', () => {
  const al = j.keys.filter(k => k.alias);
  assert.ok(al.length >= 4);
  for (const a of al) assert.ok(j.keys.some(k => !k.alias && k.name === a.name && k.agency === a.agency && k.formNo === a.formNo), a.alias);
});
