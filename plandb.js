/**
 * plandb.js — 일머리 SP 와 계획서 DB(공용 표준 업무 절차)를 잇는 보조 (2026-12-05, 주피터 지시)
 *
 * 흐름: 새 과제의 첫 말 → 화면이 /procedures/search 로 같은 목표의 승인된 계획서를 찾아 [계획서 DB 검색 결과]로 SP 에 붙인다
 *       → SP 가 그것을 바탕으로(없으면 새로) 계획서를 쓰고, 사용자와 수행하며 갱신한다
 *       → 끝나면 SP 가 ~~~plandb 블록(JSON 한 개)을 낸다: final(템플릿이 없었음) · used(템플릿대로 끝남) · change(달랐음)
 *       → 화면이 사용자의 동의를 받은 뒤 /procedures/final · used · change 로 올린다(목표 원문·사건 내용·개인 정보는 올리지 않는다).
 * 이 파일은 DOM·네트워크 없이 문장·요청만 만든다.
 * 전역: window.PlanDb = { blockOf, templateOf, noteFor, requestFor, consentText, resultText, ID_RE }
 */
(function (root) {
  'use strict';
  var KINDS = ['final', 'used', 'change'];
  var ID_RE = /^[A-Za-z0-9]{10,20}$/;
  var clean = function (v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); };

  // SP 답변에서 ~~~plandb 블록을 떼어 { rest, spec } 로 돌려준다. 블록이 없으면 spec 은 null, 깨졌으면 spec.error.
  function blockOf(text) {
    var t = String(text == null ? '' : text), m = /~~~plandb\s*\n([\s\S]*?)\n?~~~/.exec(t);
    if (!m) return { rest: t, spec: null };
    var rest = (t.slice(0, m.index) + t.slice(m.index + m[0].length)).trim(), spec;
    try { spec = JSON.parse(m[1]); } catch (e) { return { rest: rest, spec: { error: 'JSON' } }; }
    if (!spec || typeof spec !== 'object' || KINDS.indexOf(spec.kind) < 0) return { rest: rest, spec: { error: 'KIND' } };
    return { rest: rest, spec: spec };
  }

  // 계획서 글에서 "계획서 DB 「제목」 제N판(id)" 를 찾는다. 계획서 DB 의 계획서로 시작한 과제만 있다.
  function templateOf(planText) {
    var m = /계획서 DB 「([^」]+)」 제(\d+)판\(([A-Za-z0-9]{10,20})\)/.exec(String(planText || ''));
    return m ? { title: m[1], version: Number(m[2]), id: m[3] } : null;
  }

  // 새 과제의 목표로 찾은 결과를 SP 입력에 붙일 글로 만든다. found = /procedures/search 응답 | null(검색 실패)
  function noteFor(found) {
    var list = found && found.status === 'hit' && Array.isArray(found.procedures) ? found.procedures.slice(0, 2) : [];
    if (!found) return '\n[계획서 DB 검색 결과] 검색하지 못했습니다. 일반 지식으로 초안을 쓰고, 계획서 DB 에 올리는 일은 하지 않는다.\n';
    if (!list.length) return '\n[계획서 DB 검색 결과] 같은 목표의 승인된 계획서가 없습니다. 일반 지식으로 초안을 쓰고, 끝나면 최종본을 올릴 수 있게 ~~~plandb(kind=final)를 낸다.\n';
    return '\n[계획서 DB 검색 결과] 같은 목표의 승인된 계획서가 있습니다. 이것을 바탕으로 계획서를 쓴다.\n' + list.map(function (p, i) {
      var steps = (p.steps || []).slice(0, 14).map(function (s, j) {
        return '   ' + (s.seq || j + 1) + '. ' + clean(s.action, 120) + ' (' + [s.actor === 'user' ? '사람' : '나비 AI', clean(s.site, 40), s.kind].filter(Boolean).join(' · ') + ')';
      }).join('\n');
      return (i + 1) + ') 「' + clean(p.title, 80) + '」 제' + (p.version || 1) + '판(' + p.id + ') · ' + clean(p.agency, 60) + (p.needs_recheck ? ' · 확인한 지 오래됨' : '') + '\n' + steps;
    }).join('\n') + '\n';
  }

  // 올릴 요청 { path, body } 를 만든다. 올릴 수 없으면 { error }.
  function requestFor(spec, tpl) {
    if (!spec || spec.error) return { error: '올릴 내용을 읽지 못했습니다' };
    if (spec.kind === 'final') {
      if (!spec.procedure || typeof spec.procedure !== 'object') return { error: '최종본 내용이 없습니다' };
      return { path: '/procedures/final', body: { procedure: spec.procedure } };
    }
    if (!tpl || !ID_RE.test(tpl.id)) return { error: '이 과제는 계획서 DB 의 계획서에서 시작하지 않아 이용·수정 기록을 올릴 수 없습니다' };
    if (spec.kind === 'used') return { path: '/procedures/used', body: { template_id: tpl.id } };
    var ch = Array.isArray(spec.changes) ? spec.changes.slice(0, 10) : [];
    if (!ch.length) return { error: '올릴 수정이 없습니다' };
    return { path: '/procedures/change', body: { template_id: tpl.id, changes: ch } };
  }

  // 동의를 받을 때 보여 줄 글 — 무엇이 올라가고 무엇이 올라가지 않는지.
  function consentText(spec, tpl) {
    var what = spec.kind === 'final' ? '이번에 한 일의 절차(단계·사이트·서류 이름)를 이 업무의 첫 계획서로'
      : spec.kind === 'used' ? '「' + (tpl ? tpl.title : '계획서') + '」를 수정 없이 끝냈다는 사실을'
      : '「' + (tpl ? tpl.title : '계획서') + '」와 실제가 달랐던 점(' + ((spec.changes || []).length) + '건)을';
    return '계획서 DB 에 ' + what + ' 올릴까요? 목표 원문·사건 내용·이름·번호 같은 개인 자료는 올라가지 않습니다.';
  }

  // 서버 응답을 사용자에게 보일 글로.
  function resultText(path, res) {
    if (!res || res.ok === false) return '계획서 DB 에 올리지 못했습니다' + (res && res.message ? ': ' + res.message : '') + '.';
    if (path === '/procedures/final') return res.status === 'template_created' ? '이 업무의 첫 계획서(제' + res.version + '판)로 올렸습니다. 다음 이용자부터 이 계획서를 씁니다.' : '이미 이 업무의 계획서(제' + res.version + '판)가 있어 새로 만들지 않았습니다.';
    if (path === '/procedures/used') return '수정 없이 끝낸 이용으로 기록했습니다.';
    var c = { apply: 0, verify: 0, ignore: 0 };
    (res.results || []).forEach(function (r) { if (r && c[r.triage] != null) c[r.triage]++; });
    var out = ['즉시 반영 ' + c.apply + '건', '추후 검증 ' + c.verify + '건', '무시 ' + c.ignore + '건'].join(' · ');
    if (res.applied) out += ' — 계획서가 제' + res.applied.version + '판으로 바뀌었습니다.';
    if (res.reverted) out += ' — 제' + res.reverted.retired_version + '판을 되돌려 제' + res.reverted.back_to + '판으로 복귀했습니다.';
    return out;
  }

  var API = { blockOf: blockOf, templateOf: templateOf, noteFor: noteFor, requestFor: requestFor, consentText: consentText, resultText: resultText, ID_RE: ID_RE };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.PlanDb = API;
})(typeof window !== 'undefined' ? window : globalThis);
