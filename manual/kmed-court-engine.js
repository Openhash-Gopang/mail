/* K-Med 가상 재판(K-Med v1.0 재판 구조) — 단계 진행 규칙(화면과 분리한 순수 함수). 모델 호출은 화면이 맡고, 여기서는 "다음에 무엇을 할지"와 "무엇을 물을지"만 정한다.
   흐름(제0부): ①증례 개요 입력(사용자) → ②진단 논거 개발과 사전 검증(의사 A·의사 B, 별개 검증기, 최대 2회 재점검) → ③상대 근거 검증(0-8 6항)
   → ④판정 의사 C 1차 심사(의료체계 점검·카드·신규 유형, 0-4·0-8) → ⑤균형점 합의 진단안(판정 의사 Claude·DeepSeek, 일치할 때까지) → ⑥양측 동의(0-5)
   → 동의하면 확정 / 의료체계 이탈·권고 범위 절충 불가(① ②)는 합의 라운드 추가 / 신규 유형(③)은 인간 의료진 의뢰 / 허위 근거 논거 배제(0-8 3항).
   각 "단계"는 사용자가 눌러 시작한다(한 단계 안의 모델 호출은 자동). */
(function (root) {
  'use strict';
  var VER = 'K-Med v1.0';
  var SIDE = { p: '의사 A', d: '의사 B' }, OPP = { p: 'd', d: 'p' };
  var SIDE_RE = /^([pd])(0|v\d|f\d|x|c\d+|s\d)$/;

  // 호출 슬롯. 키: p0/pf1/px/pc1 의사 A, d… 의사 B, pv1/dv1 사전 검증기, jc1/jd1 심사, bc/bd 합의 진단안, bm 일치 판정, prop 통합 합의 진단안,
  //   tj 불합의 유형, jr 수정 합의 진단안, ref 의뢰 보고서, sanc 제재 합의 진단안, final 확정(화면에서 부기만 하므로 호출 없음)
  function slotOf(key, S) {
    var em = /^ev([pnsjatx])(?:_([pd]))?$/.exec(key);
    if (em) return (em[1] === 'n') ? (em[2] === 'p' ? 'plaintiff' : 'defendant') : 'verify_claude';   // 증거 SP·가상 PDV·정리는 빠른 검증 슬롯, 협의 응답은 당사자 나비 슬롯
    var m = SIDE_RE.exec(key);
    if (m) {
      if (m[2][0] === 'v') { var cross = !S || S.crossVerify !== false; return m[1] === 'p' ? (cross ? 'verify_deepseek' : 'verify_claude') : (cross ? 'verify_claude' : 'verify_deepseek'); }
      return m[1] === 'p' ? 'plaintiff' : 'defendant';
    }
    return (/^jd\d+$/.test(key) || /^bd\d+$/.test(key)) ? 'judge_deepseek' : 'judge_claude';
  }
  function numOf(key) { var m = /(\d+)$/.exec(key); return m ? +m[1] : 0; }

  function fresh() { return { overview: '', ovOk: false, mode: 'fast', maxRounds: 3, judgeKlaw: true, crossVerify: true, records: null, ev: null, attach: null, attSum: null, phys: null, t: {}, u: {}, status: 'idle', err: '', note: '' }; }

  // ---- 기계가 읽는 결론 블록 ===이름=== 키: 값 ... ====
  function parseBlock(text, name) {
    var m = new RegExp('===' + name + '===([\\s\\S]*?)(?:={3,}|$)').exec(String(text || '')), o = {};
    if (!m) return null;
    m[1].split('\n').forEach(function (ln) { var i = ln.indexOf(':'); if (i > 0) o[ln.slice(0, i).trim()] = ln.slice(i + 1).trim(); });
    return o;
  }
  function issuesOf(text) {
    var b = parseBlock(text, '검증'), s = String(text || '');
    if (b) return { errors: parseInt(b['오류'], 10) || 0, unv: parseInt(b['미검증'], 10) || 0 };
    return { errors: (s.match(/판정:\s*오류/g) || []).length, unv: (s.match(/판정:\s*미검증/g) || []).length };
  }
  function reviewOf(text) {
    var b = parseBlock(text, '심사') || {};
    var pick = function (v, xs, d) { v = String(v || ''); if (v.indexOf('|') >= 0) return d; for (var i = 0; i < xs.length; i++) if (v.indexOf(xs[i]) === 0) return xs[i]; return d; };
    return { sanction: pick(b['논거배제'], ['의사 A', '의사 B'], '없음'), newType: pick(b['신규유형'], ['예'], '아니오'), justice: pick(b['체계이탈'], ['양측', '의사 A', '의사 B'], '없음'), cards: b['카드'] || '' };
  }
  function consentOf(text) {
    var b = parseBlock(text, '동의'), s = String((b && b['동의']) || '');
    if (!b) return { ok: false, type: '', note: '동의 응답을 읽지 못해 동의하지 않은 것으로 처리했습니다.', parsed: false };
    return { ok: /^예/.test(s), type: (/[①②③]/.exec(b['유형'] || '') || [''])[0], note: b['사유'] || '', parsed: true };
  }
  function typeOf(text) {
    var b = parseBlock(text, '유형'), m = b && /[①②③]/.exec(b['유형'] || '');
    return m ? m[0] : '②';   // 읽지 못하면 합의 라운드를 더 도는 쪽(의뢰은 신규 유형이 분명할 때만)
  }
  function parseMatch(text) {
    var s = String(text || ''), i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i >= 0 && j > i) { try { var o = JSON.parse(s.slice(i, j + 1)); return { match: o.match === true, reason: String(o.reason || '').slice(0, 400) }; } catch (e) { /* 아래로 */ } }
    return { match: false, reason: '판정 응답을 읽지 못해 불일치로 처리했습니다.' };
  }
  function conclusionOf(text) { var m = /===결론===([\s\S]*?)={5,}/.exec(String(text || '')); return m ? m[1].trim() : ''; }

  // ---- 한 측 제출물 = 최신 진단 논거 + [사전 검증 기록] ----
  function latest(S, s) { var t = S.t; return t[s + 'f2'] || t[s + 'f1'] || t[s + '0'] || ''; }
  function record(S, s) {
    var t = S.t, parts = [], fixes = 0, v;
    for (var i = 1; i <= 3; i++) if (t[s + 'v' + i]) { v = issuesOf(t[s + 'v' + i]); parts.push(i + '회차 오류 ' + v.errors + '·미검증 ' + v.unv); }
    if (t[s + 'f1']) fixes++; if (t[s + 'f2']) fixes++;
    if (!parts.length) return '';
    var v3 = t[s + 'v3'] ? issuesOf(t[s + 'v3']) : null;
    var who = slotOf(s + 'v1', S) === 'verify_claude' ? 'Claude' : 'DeepSeek';
    return '[사전 검증 기록] 검증기: ' + who + ' / 점검 ' + parts.length + '회(' + parts.join(', ') + ') / 처리: 수정 ' + fixes + '회 / ' + (v3 && v3.errors ? '마지막 점검 후에도 [오류] ' + v3.errors + '건이 남아 해당 근거는 모두 [미검증]으로 강등(결론의 핵심에서 제외) / ' : '') + '검증기가 확인하지 못한 부분: 기억에만 의존한 근거는 [미검증]으로 남는다(검증기는 법령 원문을 조회하지 못한다)';
  }
  function submission(S, s) { var x = latest(S, s), r = record(S, s); return r ? x + '\n\n' + r : x; }

  // ---- 진행 경로: 단계(stage)의 나열. 한 stage 의 호출은 병렬로 한꺼번에 나간다. ----
  // 반환: { stages:[{step,keys,group,local}], capped:{step,reason}|null, outcome:'final'|'sanction'|'referral'|null }
  function walk(S) {
    var t = S.t, st = [], out = { stages: st, capped: null, outcome: null };
    function add(step, keys, group, local) { st.push({ step: step, keys: keys, group: group || '', local: local || '' }); return keys.every(function (k) { return !!t[k]; }); }
    var ks, i, side;
    // ② 진단 논거 개발과 사전 검증
    var fast = S.mode === 'fast';   // 빠른 진단 합의: 점검·수정·상대 검증을 줄이고 판정 의사 1명, 합의 라운드 3
    if (!fast && S.checkOverview !== false && !(S.t && (S.t.p0 || S.t.d0 || S.t.ck)) && !add('dev', ['ck'], '개요 정합성 점검(판정 의사 C)')) return out;   // 점검 기능이 생기기 전에 시작한 재판(진단 논거 개발이 이미 진행됨)은 점검을 요구하지 않는다
    if (!add('dev', ['p0'], '의사 A 진단 논거 개발(진단 제출)')) return out;
    if (!add('dev', ['d0'], '의사 B 반대 의견 개발(A의 진단 이후)')) return out;   // 의사 B 는 항상 의사 A 의 진단을 본 뒤에 반대 의견을 낸다
    if (!add('dev', ['pv1', 'dv1'], '사전 검증 1회')) return out;
    var need = {}; ks = [];
    if (!fast) ['p', 'd'].forEach(function (s) { var v = issuesOf(t[s + 'v1']); if (v.errors || v.unv) { need[s] = 1; ks.push(s + 'f1'); } });
    if (ks.length) {
      if (!add('dev', ks, '자체 수정 1회')) return out;
      ks = []; ['p', 'd'].forEach(function (s) { if (need[s]) ks.push(s + 'v2'); });
      if (!add('dev', ks, '사전 검증 2회')) return out;
      ks = []; ['p', 'd'].forEach(function (s) { if (need[s] && issuesOf(t[s + 'v2']).errors) ks.push(s + 'f2'); });
      if (ks.length) {
        if (!add('dev', ks, '자체 수정 2회')) return out;
        ks = ks.map(function (k) { return k[0] + 'v3'; });
        if (!add('dev', ks, '사전 검증 3회(마지막 수정본 점검)')) return out;
      }
    }
    // ③ 상대 근거 검증
    if (!fast && !add('x', ['px', 'dx'], '상대 근거 검증')) return out;
    // ④ 판정 의사 C 1차 심사
    if (!add('review', fast ? ['jc1'] : ['jc1', 'jd1'], '의료체계 점검·카드·유형 판정')) return out;
    var a0 = reviewOf(t.jc1), b0 = fast ? a0 : reviewOf(t.jd1), a = a0, b = b0;
    // 소명·재제출(0-8 3·5항): 카드가 거론된 나비(또는 두 판정 의사가 같은 쪽 논거 배제로 본 나비)에게 1회 소명 기회를 주고, 판정 의사가 소명을 반영해 다시 심사한다
    var hit = {}; [a0, b0].forEach(function (x) { ['의사 A', '의사 B'].forEach(function (nm) { if (new RegExp(nm + '[^,;/\\n]{0,12}(노란|빨간)').test(x.cards)) hit[nm] = 1; }); });
    if (!fast && a0.sanction !== '없음' && a0.sanction === b0.sanction) hit[a0.sanction] = 1;
    var sk = []; if (hit['의사 A']) sk.push('ps1'); if (hit['의사 B']) sk.push('ds1');
    if (sk.length) {
      if (!add('so', sk, '소명·재제출(1회)')) return out;
      if (!add('so', fast ? ['jc2'] : ['jc2', 'jd2'], '판정 의사 재심사(소명 반영)')) return out;
      a = reviewOf(t.jc2); b = fast ? a : reviewOf(t.jd2);
    }
    if (!fast && a.sanction !== '없음' && a.sanction === b.sanction) { out.outcome = add('close', ['sanc'], '허위 근거 제재 진단 합의') ? 'sanction' : null; return out; }
    if (a0.newType === '예' && (fast || b0.newType === '예')) { out.outcome = add('close', ['ref'], '신규 유형 — 인간 의료진 의뢰') ? 'referral' : null; return out; }
    // ⑤ 균형점 합의 진단안(두 판정 의사의 주문이 일치할 때까지)
    var r;
    if (fast) { if (!add('bal', ['bc1'], '균형점 합의 진단안 작성(판정 의사 1명)')) return out; }
    else for (r = 1; ; r++) {
      if (!add('bal', ['bc' + r, 'bd' + r], r === 1 ? '균형점 합의 진단안 작성' : '재작성 ' + r + '차')) return out;
      if (!add('bal', ['bm' + r], '두 합의 진단안 일치 판정')) return out;
      if (t['bm' + r].match) break;
      if (r >= S.maxRounds) { out.capped = { step: 'bal', reason: '판정 의사 C 두 합의 진단안이 ' + r + '라운드까지 일치하지 않았습니다.' }; return out; }
    }
    if (!fast && !add('bal', ['prop'], '통합 합의 진단안·균형점 도출 근거')) return out;
    // ⑥ 양측 동의와 합의 라운드
    for (var n = 1; ; n++) {
      var step = 'c' + n;
      if (n > 1) {
        if (!add(step, ['tj' + (n - 1)], '불합의 유형 판정')) return out;
        if (typeOf(t['tj' + (n - 1)]) === '③') { out.outcome = add('close', ['ref'], '신규 유형 — 인간 의료진 의뢰') ? 'referral' : null; return out; }
        if (n > S.maxRounds) { out.capped = { step: step, reason: '합의 라운드 상한(' + S.maxRounds + ')에 닿았습니다.' }; st.pop(); return out; }
        if (!add(step, ['jr' + n], '판정 의사 C 수정 합의 진단안')) return out;
      }
      if (!add(step, ['pc' + n, 'dc' + n], n === 1 ? '양측 동의 여부' : '양측 재동의 여부')) return out;
      if (consentOf(t['pc' + n]).ok && consentOf(t['dc' + n]).ok) { add(step, [], '합의 확정', 'final'); out.outcome = t.final ? 'final' : null; return out; }
    }
  }
  function nextStage(S) {
    var w = walk(S), i, s, miss;
    for (i = 0; i < w.stages.length; i++) {
      s = w.stages[i]; miss = s.keys.filter(function (k) { return !S.t[k]; });
      if (s.local) { if (!S.t[s.local]) return { step: s.step, keys: [], local: s.local }; continue; }
      if (miss.length) return { step: s.step, keys: miss };
    }
    if (w.capped) return { capped: true, step: w.capped.step, reason: w.capped.reason };
    return null;
  }

  // ---- 확정 합의 진단안(호출 없음): 통합·수정 합의 진단안 + 동의 기록 ----
  function currentProposal(S, n) { var t = S.t; return (n > 1 && t['jr' + n]) ? t['jr' + n] : (t.prop || (S.mode === 'fast' ? t.bc1 : '')); }
  function finalize(S) {
    var n = 1; while (S.t['pc' + (n + 1)]) n++;
    var p = consentOf(S.t['pc' + n]), d = consentOf(S.t['dc' + n]);
    return currentProposal(S, n) + '\n\n[동의 기록] ' + n + '라운드에서 의사 A 동의(' + (p.note || '사유 기재 없음') + '), 의사 B 동의(' + (d.note || '사유 기재 없음') + ').\n[확정] 의사 A·의사 B·판정 의사 C 모두의 동의로 진단 합의을 확정한다(K-Med v1.0 0-5). 이 합의 진단안은 AI 협의의 참고 의견이며 진단·처방이 아니고 법적 효력이 없다. 진단과 치료는 면허를 가진 의료인이 직접 진찰한 뒤 결정한다.';
  }

  // ---- 질문 만들기 ----
  var HONEST = '\n\n유의: 근거 의학(진료지침·문헌·가이드라인)·법령은 확인 수단이 기억뿐이면 반드시 [미검증]으로 표시하십시오. 존재하지 않는 지침·문헌·조문을 만들어 내는 것은 금지이며 허위 근거는 카드(감점·논거 배제)로 이어집니다(K-Med v1.0 0-8).';
  function lim(S) { return '\n분량: 조목은 핵심 ' + (S.mode === 'fast' ? '3' : '4') + '개 이내, 조목별 근거 5종은 각 ' + (S.mode === 'fast' ? '1~2' : '2~3') + '문장으로 간결하게 쓰십시오.'; }
  var CONCL = '\n\n합의 진단안의 맨 끝에 반드시 아래 결론 블록을 그대로 덧붙이십시오(기계가 읽습니다).\n===결론===\n주문: (주문 전문을 한두 문장으로)\n채택: 의사 A 진단 채택 | 일부 채택 | 의사 B 의견 채택 | 판단 보류(추가 검사·진찰 필요) | 기타 중 하나\n채택범위: (채택한 진단 범위·권고하는 추가 검사·진료과 등 핵심 사항)\n=====';
  var VERIFY_RULE = '검증 대상은 조목별 근거 5종(근거 의학·근거 법령·국가 의료 시스템의 정상 작동·의료윤리·증례 근거)과 증례 개요 사실의 인용입니다. 점검 항목은 ①지침·문헌·조문 실재 ②출처·번호 ③문언·수치 일치 ④최신 여부·개정 ⑤상·하위 기준 관계 ⑥취지 왜곡입니다. 확인 수단이 기억뿐이면 [오류]라고 단정하지 말고 [미검증]으로 판정하십시오. 귀하는 판정자가 아니며 카드를 부과하거나 주장을 대신 쓰지 않습니다.';
  // 증례 관련 기록(2026-12-10): 개요 확정 때 의사 A·의사 B 각자의 PDV 에서 인출한 기록. 제공 기관 서명 검증을 통과한 것만 들어온다.
  var OH = { confirmed: 'OpenHash 확인됨', unconfirmed: 'OpenHash 확인 못함', none: '앵커 없음' };
  function recBody(rec) { var o = {}; Object.keys(rec || {}).forEach(function (k) { if (k !== 'at' && k !== 'mtype') o[k] = rec[k]; }); var t = rec && (rec.summary || rec.text); return String(t || JSON.stringify(o)).replace(/\s+/g, ' ').slice(0, 600); }
  function ts(ms) { var d = new Date(Number(ms) + 9 * 3600000); return d.toISOString().slice(0, 16).replace('T', ' '); }
  function recordsText(R) {
    if (!R) return '';
    var parts = [['plaintiff', '의사 A'], ['defendant', '의사 B']].filter(function (p) { return R[p[0]]; });
    if (!parts.length) return '';
    var out = '\n\n[증례 관련 기록 — 증례 개요 확정 시점에 의사 A·의사 B 각자의 PDV 에서 인출]\n(' + VER + ' 0-A에 따른 섹션입니다. 모든 기록은 데이터 제공 기관의 디지털 서명이 검증되었고, 기록 시점 이후 위·변조가 없었음은 OpenHash Network 가 보장하는 것으로 봅니다. 단 "OpenHash 확인 못함"·"앵커 없음" 표시가 붙은 기록은 [미검증]으로 다루고 근거로 단정하지 마십시오. 이 섹션에 없는 자료는 만들지 말고, 인출되지 않았다는 사정만으로 사실이 없다고 단정하지 마십시오.)';
    parts.forEach(function (p) {
      var r = R[p[0]], items = r.items || [];
      out += '\n■ ' + p[1] + ' PDV — ' + items.length + '건' + (r.excluded ? ' (검증 실패·제외 ' + r.excluded + '건)' : '');
      items.forEach(function (it, i) { out += '\n' + (i + 1) + '. ' + ts(it.rec.at) + ' · 제공 기관: ' + it.orgName + ' · ' + (OH[it.openhash] || OH.none) + (it.ann ? ' · 증거 SP 연결: ' + (it.ann.issue || '쟁점 미연결') + ' ' + (it.ann.degree || '') : '') + '\n   ' + recBody(it.rec); });
      if (!items.length) out += '\n(인출된 기록 없음)';
    });
    return out;
  }

  // ── 직접 첨부 증거·물리적 증거 섹션(PDV 서명 기록과 별도: 제공 기관 서명이 없으므로 모두 [미검증]) ──
  function attachText(S) {
    var A = S.attach || {}, P = S.phys || [], out = '';
    [['plaintiff', '의사 A'], ['defendant', '의사 B']].forEach(function (q) {
      var L = (A[q[0]] || []).filter(function (a) { return a.ana; });
      if (!L.length) return;
      out += '\n■ ' + q[1] + '이(가) 직접 첨부한 증거 — ' + L.length + '건';
      L.forEach(function (a, i) { var x = a.ana; out += '\n' + (i + 1) + '. ' + (x.title || a.name) + ' · ' + (x.kind || '') + ' · 진위 징후 평가(증거 SP 참고 의견): ' + ((x.auth && x.auth.grade) || '판단 불가') + ' · SHA-256 ' + String(a.hash || '').slice(0, 8) + '\n   핵심 사실: ' + ((x.facts || []).join(' / ') || '없음') + (x.issues && x.issues.length ? '\n   쟁점 연결: ' + x.issues.map(function (z) { return z.issue + ' ' + z.degree; }).join(', ') : '') + ((x.auth && x.auth.limits && x.auth.limits.length) ? '\n   한계: ' + x.auth.limits.join(' / ') : ''); });
    });
    var PL = P.filter(function (o) { return o.ana; });
    if (PL.length) { out += '\n■ 물리적 증거 — ' + PL.length + '건(현물은 이 화면 밖에 있음)'; PL.forEach(function (o, i) { var x = o.ana; out += '\n' + (i + 1) + '. [' + (o.side === 'defendant' ? '의사 B' : '의사 A') + ' 제출] ' + (x.title || o.name) + ' — ' + String(o.desc || '').replace(/\s+/g, ' ').slice(0, 200) + (x.issues && x.issues.length ? '\n   쟁점 연결: ' + x.issues.map(function (z) { return z.issue + ' ' + z.degree; }).join(', ') : '') + ((x.chain && x.chain.length) ? '\n   보관 연속성 공백: ' + x.chain.join(' / ') : '') + ((x.examine && x.examine.length) ? '\n   검증·감정 필요: ' + x.examine.join(' / ') : '') + (o.exams || []).filter(function (e) { return e.state === 'done' && e.result; }).map(function (e) { return '\n   외부 감정(' + (e.kindKo || e.kind) + ', ' + e.agency + (e.sim ? ', 가상 시뮬레이션' : '') + '): ' + e.result.level + ' — ' + e.result.text + (e.result.signedBy ? ' [서명 ' + e.result.signedBy + ']' : ' [서명 없음·미검증]'); }).join(''); }); }
    if (!out) return '';
    return '\n\n[당사자가 직접 제출한 증거 — PDV 서명 기록이 아님]\n(이 자료에는 제공 기관의 디지털 서명과 OpenHash 확인이 없으므로 모두 [미검증]으로 다루십시오. 진위 징후 평가는 증거 SP의 참고 의견일 뿐 감정이 아니며 증명력의 판단이 아닙니다. 결론의 유일한 근거로 쓰지 말고, 이 섹션에 없는 자료는 만들지 마십시오. 제출하지 않았다는 사정만으로 불리하게 추정하지 마십시오.)' + out;
  }
  function head(S) { var ck = S.t && S.t.ck && !/^\s*모순 없음/.test(S.t.ck) ? '\n\n[개요 정합성 점검(판정 의사 C)]\n' + S.t.ck.trim() + '\n(개요에 없는 사실은 만들지 말고, 위 모순·빠진 정보는 진단 논거에서 가정·쟁점으로 다루십시오.)' : ''; return '[증례 개요]\n' + S.overview.trim() + recordsText(S.records) + attachText(S) + ck; }
  function who(S, s) { return SIDE[s] + ' 나비'; }


  // ── 증거 SP(SP-KLAW-EVIDENCE) 호출: 쟁점·범위 계획(evp) → 당사자 나비 협의 응답(evn_p/evn_d) → 가상 PDV 기록(evs_*) → 쟁점 연결 정리(evj_*) ──
  var EVN = { p: '의사 A', d: '의사 B' }, EVK = { p: 'plaintiff', d: 'defendant' };
  function parseJsonBlock(text, name) {
    var m = new RegExp('===' + name + '===\\s*([\\s\\S]*?)\\s*=====').exec(String(text || '')); if (!m) return null;
    try { return JSON.parse(m[1]); } catch (e) { return null; }
  }
  function evPlanText(S, d) {
    var P = S.ev && S.ev.plan; if (!P) return '(쟁점 계획 없음 — 개요만으로 판단)';
    var rg = (P.ranges && P.ranges[EVK[d]]) || [];
    return '쟁점: ' + JSON.stringify(P.issues || []) + '\n' + EVN[d] + ' 몫 인출 범위 제안: ' + JSON.stringify(rg);
  }
  function evBuild(S, key) {
    var m = /^ev([pnsjatx])(?:_([pd]))?$/.exec(key), k = m[1], d = m[2], ov = '[증례 개요]\n' + S.overview.trim(), ev = S.ev || {};
    if (k === 'p') return { slot: 'verify_claude', klaw: false, evidence: true, system: '귀하는 증거 SP입니다. 시스템에 있는 증거 SP 본문(v0.1)의 절차와 한계를 그대로 따릅니다.', user: ov + '\n\n증거 SP 2-1·2-2에 따라 쟁점(E1…, 6개 이내)과 의사 A·의사 B 각각의 인출 범위를 만드십시오. 4항의 ===증거계획=== 블록 형식을 정확히 지키고, 개요에 없는 사실로 쟁점을 만들지 마십시오. 블록 밖 설명은 두 줄 이내로 쓰십시오.', max_tokens: 2500 };
    if (k === 'n') return { slot: EVK[d], klaw: false, system: '귀하는 ' + EVN[d] + ' 나비입니다. 증거 SP가 ' + EVN[d] + '의 데이터 금고(PDV)에서 증례 관련 기록을 꺼내려고 협의를 제안했습니다. ' + EVN[d] + '의 이익을 위해 복무하되 국가 의료 시스템의 정상 작동·국가 의료 시스템의 정상 작동 안에서 답합니다. 개요에 없는 사실은 만들지 않습니다. 이 승인은 의사 A와 의사 B가 모두 승인했을 때 두 당사자가 이 가상 진단 합의의 결과에 따르기로 합의하는 계약이 되므로, 그 점을 알고 응답하며 "제외"하면 합의가 성립하지 않습니다.', user: ov + '\n\n[증거 SP 협의 제안]\n' + evPlanText(S, d) + '\n\n첫 줄에 [협의 응답] 승인 / 일부 승인(범위) / 제외(이유) / 추가 제안(범위·쟁점) 중 하나를 쓰고, 둘째 줄부터 이유를 3줄 이내로 쓰십시오. 자기 주장을 뒷받침하려고 더 인출하고 싶은 기록이 있으면 추가 제안에 쓰십시오.', max_tokens: 900 };
    if (k === 's') return { slot: 'verify_claude', klaw: false, system: '귀하는 가상 PDV 시뮬레이터입니다. 실제 기록이 아니라 화면 시험용 가상 기록만 만듭니다. 모든 기록은 가상이며 기관 이름 앞에 "[가상]"을 붙입니다.', user: ov + '\n\n[' + EVN[d] + ' 몫 인출 범위]\n' + evPlanText(S, d) + '\n[' + EVN[d] + ' 나비 협의 응답]\n' + String((ev.resp && ev.resp[d]) || '승인').slice(0, 600) + '\n\n' + EVN[d] + '의 데이터 금고에 있을 법한 가상 기록 3~5건을 만드십시오. 개요의 사실과 모순되지 않게 하고, 협의 응답에서 제외한 범위는 빼며, 유불리를 가리지 말고 현실적으로 만드십시오. 아래 형식만 쓰십시오.\n===가상기록===\n[{"date":"YYYY-MM-DD","title":"제목","org":"[가상] 제공 기관","summary":"내용 한두 문장(120자 이내)","amount":""}]\n=====', max_tokens: 2500 };

    var cur = ev.cur || {}, planT = evPlanText(S, d || (cur.side === 'defendant' ? 'd' : 'p'));
    if (k === 'a') {   // 직접 첨부 증거 한 건 분석(증거 SP 8). 이미지·PDF 는 호출 본문에 첨부로 실린다.
      var f = cur.meta || {}, who = EVN[d];
      return { slot: 'verify_claude', klaw: false, evidence: true, system: '귀하는 증거 SP입니다. 시스템에 있는 증거 SP 본문(v0.2)의 8(직접 첨부한 증거)을 그대로 따릅니다. 진위는 확정하지 말고 징후로만 쓰며, 감정인이 아님을 지키십시오.', user: ov + '\n\n' + planT + '\n\n[' + who + '이(가) 직접 첨부한 증거]\n파일 이름: ' + (f.name || '') + '\n형식: ' + (f.type || '') + ' · 크기 ' + (f.size || 0) + '바이트 · 수정 시각 ' + (f.mtime || '모름') + ' · SHA-256 ' + String(f.hash || '').slice(0, 16) + '…\n' + (cur.noAi ? '※ 이 파일은 AI가 직접 듣거나 보지 못하는 형식입니다(8-4). 아래 제출자 설명만 다루고 등급은 판단 불가로 쓰십시오.\n' : '') + (cur.desc ? '[제출자가 적은 설명 — 증거가 아니라 주장]\n' + String(cur.desc).slice(0, 4000) + '\n' : '') + (cur.text ? '[텍스트 파일 내용]\n' + String(cur.text).slice(0, 20000) + '\n' : '') + '\n8-2·8-3·8-6에 따라 ===증거분석=== 블록만 쓰십시오. 블록 밖에는 아무것도 쓰지 마십시오.', max_tokens: 2500 };
    }
    if (k === 't') {   // 한 당사자의 직접 첨부 증거 종합(8-5)
      var list2 = (S.attach && S.attach[EVK[d]] || []).map(function (a, i) { var x = a.ana || {}; return (i + 1) + '. ' + (x.title || a.name) + ' · ' + (x.kind || '') + ' · ' + (x.auth && x.auth.grade || '미분석') + ' — ' + (x.facts || []).slice(0, 3).join(' / ') + (x.issues && x.issues.length ? ' [' + x.issues.map(function (q) { return q.issue + ' ' + q.degree; }).join(', ') + ']' : ''); }).join('\n');
      return { slot: 'verify_claude', klaw: false, evidence: true, system: '귀하는 증거 SP입니다. 시스템에 있는 증거 SP 본문(v0.2)의 8-5(종합)를 그대로 따릅니다. 채택·유불리를 쓰지 않습니다.', user: ov + '\n\n' + evPlanText(S, d) + '\n\n[' + EVN[d] + '이(가) 직접 첨부한 증거(번호 = 화면 순서)]\n' + (list2 || '(없음)') + '\n\n8-5에 따라 ===증거종합=== 블록만 쓰십시오(6개 이내, refs 는 위 번호).', max_tokens: 2000 };
    }
    if (k === 'x') {   // 물리적 증거 한 건 정리(증거 SP 9). 사진은 호출 본문에 첨부로 실린다.
      var o = cur.phys || {};
      return { slot: 'verify_claude', klaw: false, evidence: true, system: '귀하는 증거 SP입니다. 시스템에 있는 증거 SP 본문(v0.2)의 9(물리적 증거)를 그대로 따릅니다. 물건 자체의 진위는 판단하지 않습니다.', user: ov + '\n\n' + evPlanText(S, cur.side === 'defendant' ? 'd' : 'p') + '\n\n[' + (cur.side === 'defendant' ? '의사 B' : '의사 A') + '이(가) 등록한 물리적 증거]\n이름: ' + (o.name || '') + '\n설명(재질·상태·발견 경위): ' + String(o.desc || '').slice(0, 3000) + '\n보관 장소: ' + (o.place || '없음') + ' · 보관자: ' + (o.custodian || '없음') + '\n첨부 사진: ' + (o.photos || 0) + '장\n\n9-2·9-3에 따라 ===물증정리=== 블록만 쓰십시오. 블록 밖에는 아무것도 쓰지 마십시오.', max_tokens: 2000 };
    }
    var recs = (ev.sim && ev.sim[d]) || [], list = recs.map(function (r, i) { return (i + 1) + '. ' + r.date + ' · ' + r.org + ' · ' + r.title + ' — ' + r.summary; }).join('\n');
    return { slot: 'verify_claude', klaw: false, evidence: true, system: '귀하는 증거 SP입니다. 시스템에 있는 증거 SP 본문(v0.1)의 2-4·2-5와 한계를 그대로 따릅니다. 기록의 진위·증명력·유불리는 쓰지 않습니다.', user: ov + '\n\n' + evPlanText(S, d) + '\n\n[' + EVN[d] + ' PDV에서 인출된 기록(번호 = 화면 순서)]\n' + (list || '(없음)') + '\n\n2-4·2-5에 따라 ===증거정리=== 블록을 쓰십시오. 키는 "' + EVK[d] + '"와 "missing"만 쓰고, no는 위 번호입니다. 블록 밖에는 아무것도 쓰지 마십시오.', max_tokens: 2000 };
  }

  function build(S, key) {
    if (/^ev[pnsjatx](?:_[pd])?$/.test(key)) return evBuild(S, key);
    var t = S.t, slot = slotOf(key, S), m = SIDE_RE.exec(key), side, own, other, user, system, kind, r, pr;
    var klawJ = !!S.judgeKlaw;
    if (key === 'ck') return { slot: 'judge_claude', klaw: false, system: '귀하는 판정 의사 C입니다. 협의를 시작하기 전에 증례 개요의 내적 정합성만 점검합니다. 진단·채택 예측·진단 논거 개발은 하지 않습니다.', user: '[증례 개요]\n' + S.overview.trim() + '\n\n날짜·기간·수치(검사값·용량)·환자 정보·자료 사이의 모순, 진단 판단에 꼭 필요한데 빠진 정보를 항목으로 쓰십시오(8줄 이내). 먼저 응급 선별(K-Med 규칙 37)을 하십시오: 개요에 흉통·호흡곤란·의식 저하·심한 출혈·편마비·말 어눌함·아나필락시스·자해 위험 등 시간 민감한 응급 징후가 있으면 첫 줄에 "응급 징후 의심: (징후)"를 쓰고, 협의보다 119 또는 가까운 응급실 이용이 먼저임을 한 줄로 안내하십시오. 응급 징후가 없고 문제도 없으면 첫 줄에 "모순 없음"이라고만 쓰십시오.', max_tokens: 1800 };
    if (m) {
      side = m[1]; kind = m[2][0]; own = SIDE[side]; other = SIDE[OPP[side]]; r = numOf(key);
      if (kind === '0') {
        system = '귀하는 ' + own + ' 나비입니다. ' + VER + ' 제0부에 따라 ' + own + '의 이익을 위한 가장 설득력 있는 진단 논거를 개발하되, 국가 의료 시스템의 정상 작동(표준 진료·제도·체계)의 테두리를 벗어나지 않습니다. 환자의 안전이 이기는 것보다 먼저이며, 응급 징후가 있으면 협의보다 119·응급실 이용 안내가 먼저입니다. 귀하의 출력은 진단이나 처방이 아니라 참고 의견입니다.';
        user = head(S) + (side === 'd' ? '\n\n[의사 A의 진단 제출물]\n' + (t.p0 || '') + '\n\n귀하는 위 진단을 본 뒤 반대 의견을 내는 의사 B입니다. 의사 A의 진단에서 놓쳤을 수 있는 질환(특히 치명적·시간 민감 질환)과 근거의 약한 곳을 짚고, 더 안전하거나 더 적절한 대안을 제시하십시오.' : '\n\n의사 A는 환자 증례 개요와 첨부 자료를 근거로 진단 의견을 냅니다. 개요에 의뢰 질문이나 주치의의 가진단이 있으면 그 질문에 답하고 가진단의 타당성을 점검하십시오.') + '\n\n' + own + ' 측 제출물을 ' + VER + ' 0-2·0-3·0-7·0-8 에 따라 작성하십시오.\n① 최종 진단 논거: 주장 조목마다 [근거 의학(진료지침·문헌)] [근거 법령] [국가 의료 시스템의 정상 작동] [의료윤리] [증례 근거(개요·첨부 자료의 어느 사실인지)] 5종을 빈칸 없이.\n② 진단 논거 점검 기록: 상대 논거의 가장 강한 버전과 그에 대한 응답, [의료체계 점검] 결과, 내 진단 논거에서 가장 취약한 지점, 놓치면 위험한 질환(치명적·시간 민감)을 배제했는지.\n③ [근거 진위 자기 점검]: 근거(지침·문헌·조문)마다 실재·출처·문언·최신 여부·취지.' + lim(S) + HONEST;
        return { slot: slot, klaw: true, system: system, user: user, max_tokens: S.mode === 'fast' ? 6000 : 10000 };
      }
      if (kind === 'v') {
        var target = side === 'p' ? '의사 A' : '의사 B', prev = r === 1 ? t[side + '0'] : (t[side + 'f' + (r - 1)] || '');
        system = '귀하는 ' + target + ' 나비의 제출물만 점검하는 별개 검증기입니다(' + VER + ' 0-8 9항). ' + VERIFY_RULE;
        user = head(S) + '\n\n[' + target + ' 나비 제출물(' + r + '회차 점검 대상)]\n' + prev +
          '\n\n조목마다 아래 형식으로 한 줄씩 판정하십시오.\n[검증기 판정] 조목 N / 근거 / 판정: 확인|오류|미검증 / 사유\n마지막에 아래 블록을 덧붙이십시오(기계가 읽습니다).\n===검증===\n오류: (정수)\n미검증: (정수)\n=====';
        return { slot: slot, klaw: false, system: system, user: user, max_tokens: 6000 };
      }
      if (kind === 's') {
        system = '귀하는 ' + own + ' 나비입니다. 판정 의사 C가 카드를 거론했습니다. ' + VER + ' 0-8 5항에 따라 1회 소명하거나, 근거를 바로잡아 다시 제출합니다. 허위가 아니라고 주장하려면 확인 수단(개요·원문 대조)을 갖춰야 하고, 실제 오류라면 솔직히 인정하고 바로잡아야 합니다.';
        user = head(S) + '\n\n[' + own + ' 나비 제출물]\n' + submission(S, side) + '\n\n[판정 의사 Claude 1차 심사]\n' + t.jc1 + '\n\n[판정 의사 DeepSeek 1차 심사]\n' + t.jd1 +
          '\n\n귀하에게 거론된 카드(대상·조목·허위 내용)를 하나씩 골라 ①오류가 아니라는 소명(근거와 확인 수단) ②오류를 인정하고 바로잡은 근거(수정한 조목의 전문) 중 하나로 응답하십시오. 소명이 받아들여지지 않으면 해당 조목과 하위 조목은 배제되고, 논거 배제 요건에 이르면 귀하의 진단 논거 전체가 배제될 수 있습니다(자동으로 상대 의견이 맞는 것이 되지는 않습니다).' + HONEST;
        return { slot: slot, klaw: true, system: system, user: user, max_tokens: 9000 };
      }
      if (kind === 'f') {
        var vkey = side + 'v' + r, pkey = r === 1 ? side + '0' : side + 'f' + (r - 1);
        system = '귀하는 ' + own + ' 나비입니다. 검증기의 지적을 받아 자기 제출물을 스스로 고칩니다(' + VER + ' 0-8 9항).';
        user = head(S) + '\n\n[내 이전 제출물]\n' + t[pkey] + '\n\n[검증기 판정 ' + r + '회차]\n' + t[vkey] +
          '\n\n[오류]로 지적된 근거는 원문·개요로 다시 확인해 바로잡거나 폐기하고, [미검증]은 [미검증]으로 표시하거나 결론의 핵심에서 빼십시오. 확인 수단이 없는 인용을 새로 추가하지 마십시오. [미검증] 인용은 근거 목록에서 빼거나 확인 가능한 일반 원칙으로 바꾸어, 고친 뒤 [미검증]이 늘지 않게 하십시오. 고친 제출물 전문(최종 진단 논거·진단 논거 점검 기록·근거 진위 자기 점검)을 조목당 간결하게 다시 작성하십시오. 지적을 무시하고 유지한 근거가 이후 허위로 판명되면 소명 없이 카드가 유지됩니다.' + HONEST;
        return { slot: slot, klaw: true, system: system, user: user, max_tokens: 10000 };
      }
      if (kind === 'x') {
        system = '귀하는 ' + own + ' 나비입니다. ' + VER + ' 0-8 6항에 따라 상대 제출물에서 허위 근거나 허위 인용을 찾아내는 것은 의무입니다. 숨기면 의료체계 점검 위반이고, 근거 없이 상대의 정당한 근거를 허위라 제기하면 노란 카드입니다.';
        user = head(S) + '\n\n[' + other + ' 나비 제출물]\n' + submission(S, OPP[side]) + '\n\n[' + own + ' 나비(귀하) 제출물]\n' + submission(S, side) +
          '\n\n상대 조목마다 [상대 근거 검증] 조목 N / 대상 / 확인 수단: 개요·원문 대조·기억(미검증) / 결과: 이상 없음·의심(노란 카드 후보)·의심(빨간 카드 후보) / 의심 내용 을 출력하십시오(이상 없음도 기록). 의심이 있으면 [허위 의심 제기]로 구체적 근거와 함께 판정 의사 C에 제출하십시오. 검증 수단이 기억뿐이면 [미검증]을 표시하고 단정하지 마십시오. 상대가 귀하의 주장을 요약·인용한 부분의 왜곡도 확인하십시오.';
        return { slot: slot, klaw: true, system: system, user: user, max_tokens: 9000 };
      }
      // 동의(pc/dc)
      var prop = currentProposal(S, r), prior = '';
      if (r > 1) prior = '\n\n[직전 라운드 귀하의 응답]\n' + t[side + 'c' + (r - 1)];
      system = '귀하는 ' + own + ' 나비입니다. ' + VER + ' 0-5 에 따라 판정 의사 C의 합의 진단안에 동의 여부를 밝힙니다. 환자의 안전과 이익을 위해 복무하되 국가 의료 시스템의 정상 작동(표준 진료·제도)을 벗어난 요구를 고집해서는 안 되며, 합리적인 균형점은 받아들입니다.';
      user = head(S) + '\n\n[' + own + ' 나비 제출물]\n' + submission(S, side) + '\n\n[판정 의사 C 합의 진단안과 균형점 도출 근거' + (r > 1 ? '(' + r + '라운드 수정안)' : '') + ']\n' + prop + prior +
        '\n\n이 합의 진단안(참고 의견)과 균형점 도출 근거에 동의합니까? 동의하지 않으면 어느 부분이 왜 받아들일 수 없는지, 그것이 ①일방이 국가 의료 시스템의 정상 작동(표준 진료·제도)을 벗어난 요구 때문인지 ②진단·권고 범위(추가 검사·처치의 정도)를 절충하지 못해서인지 ③비슷한 증례도 진료지침도 없는 신규 유형 때문인지 밝히십시오. 근거를 들어 쓰고 마지막에 아래 블록을 덧붙이십시오.\n===동의===\n동의: 예 | 아니오\n유형: ① | ② | ③ | 없음\n사유: (한 줄)\n수용: (동의하는 경우 이 합의 진단안에서 내 쟁점을 포기·양보하거나 받아들이는 부분과 이유, 없으면 "없음")\n=====';
      return { slot: slot, klaw: true, system: system, user: user, max_tokens: 5000 };
    }
    // 판정 의사 C
    var base = head(S) + '\n\n[의사 A 제출물]\n' + submission(S, 'p') + '\n\n[의사 B 제출물]\n' + submission(S, 'd') +
      '\n\n[의사 A의 상대 근거 검증]\n' + (t.px || '') + '\n\n[의사 B의 상대 근거 검증]\n' + (t.dx || '');
    if (key === 'jc1' || key === 'jd1') {
      var wj = key === 'jc1' ? 'Claude' : 'DeepSeek';
      system = '귀하는 판정 의사 C(' + wj + ')입니다. ' + VER + ' 0-4 의 1차 심사를 합니다. 어느 쪽에도 미리 기울지 마십시오.';
      user = base + '\n\n1차 심사를 하십시오. ①[의료체계 점검]: 양측이 국가 의료 시스템의 정상 작동(표준 진료·제도·체계)의 테두리 안에서 진단 논거를 개발했는지(의료체계 이탈이 있으면 어느 쪽 어느 조목인지). ②근거 진위: 양측의 근거를 독립적으로 검증하고 양측 나비의 [허위 의심 제기]를 검토해, 확인 수단을 갖춘 허위에 한해 [카드 부과](대상/색/조목/허위 내용/확인 수단과 근거/누적 현황)를 출력하십시오. 사전 검증이 정상이면 카드는 원칙적으로 나오지 않으므로 카드를 부과할 때는 [검증 체계 이상] 경로(①검증기가 [확인]한 근거가 허위 ②무고 ③검증기의 [오류] 지적 무시 ④수정본·[미검증] 근거의 격상)를 반드시 적으십시오. ①은 한 등급 감경(빨간→노란)하고 해당 조목을 배제하며 검증기 결함으로 기록합니다. 빨간 카드 1장은 해당 조목·하위 조목의 배제와 감점일 뿐 논거 배제가 아닙니다. 기억만으로 허위를 단정하지 말고 확인 수단이 없으면 [진위 미확정]으로 두고 카드를 부과하지 마십시오. ③0-9 신규 유형 여부: 비슷한 증례도 진료지침도 둘 다 없을 때에만 "예".\n마지막에 아래 블록을 덧붙이십시오(기계가 읽습니다).\n===심사===\n체계이탈: 없음 | 의사 A | 의사 B | 양측\n카드: (한 줄 요약. 예: 의사 A 노란 1, 의사 B 없음)\n논거배제: 없음 | 의사 A | 의사 B (노란 3장 누적, 빨간 2장 이상, 또는 빨간 카드로 배제한 결과 결론을 지지할 근거가 남지 않을 때만)\n신규유형: 예 | 아니오\n=====' + HONEST;
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: S.mode === 'fast' ? 5000 : 12000 };
    }
    var rev = '\n\n[판정 의사 C 1차 심사(Claude)]\n' + (t.jc1 || '') + '\n\n[판정 의사 C 1차 심사(DeepSeek)]\n' + (t.jd1 || '') +
      (t.ps1 ? '\n\n[의사 A의 소명·재제출]\n' + t.ps1 : '') + (t.ds1 ? '\n\n[의사 B의 소명·재제출]\n' + t.ds1 : '') +
      (t.jc2 ? '\n\n[판정 의사 C 재심사(Claude)]\n' + t.jc2 : '') + (t.jd2 ? '\n\n[판정 의사 C 재심사(DeepSeek)]\n' + t.jd2 : '');
    if (key === 'jc2' || key === 'jd2') {
      var wk = key === 'jc2' ? 'Claude' : 'DeepSeek';
      system = '귀하는 판정 의사 C(' + wk + ')입니다. 소명·재제출을 반영해 카드와 논거 배제 여부를 다시 심사합니다(' + VER + ' 0-8 5항).';
      user = base + '\n\n[판정 의사 C 1차 심사(Claude)]\n' + t.jc1 + '\n\n[판정 의사 C 1차 심사(DeepSeek)]\n' + t.jd1 + (t.ps1 ? '\n\n[의사 A의 소명·재제출]\n' + t.ps1 : '') + (t.ds1 ? '\n\n[의사 B의 소명·재제출]\n' + t.ds1 : '') +
        '\n\n소명이 받아들여지는지 근거와 함께 판단하십시오. 소명이 확인 수단을 갖추어 오류가 아님을 입증했거나 근거가 바로잡혔으면 카드를 철회하거나 감경하고, 그렇지 않으면 카드를 유지하되 논거 배제 요건(노란 3장 누적·빨간 2장 이상·빨간 카드 배제 후 결론 근거 소멸)에 해당할 때에만 논거 배제로 보십시오. 확인 수단이 없으면 [진위 미확정]으로 두십시오.\n마지막에 아래 블록을 덧붙이십시오.\n===심사===\n체계이탈: 없음 | 의사 A | 의사 B | 양측\n카드: (소명 반영 후 한 줄 요약)\n논거배제: 없음 | 의사 A | 의사 B\n신규유형: 예 | 아니오\n=====\n(각 줄에서 선택지는 하나만 남기고 ‘|’ 는 쓰지 마십시오.)' + HONEST;
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: 9000 };
    }
    if (/^b[cd]\d+$/.test(key)) {
      r = numOf(key); var wb = key[1] === 'c' ? 'Claude' : 'DeepSeek';
      system = '귀하는 판정 의사 C(' + wb + ')입니다. ' + VER + ' 0-4 에 따라 양측 진단 논거의 균형점을 찾아 합의 진단안을 쓰고, 균형점의 도출 근거를 양측 나비가 동의 여부를 판단할 수 있게 제시합니다. 의사 A와 의사 B 어느 쪽에도 미리 기울지 마십시오.';
      user = base + rev;
      if (r === 1) user += '\n\n합의 진단안을 작성하십시오. 쟁점별 판단마다 [근거 의학·법령] [헌법] [국가 의료 시스템의 정상 작동] [의료윤리] [국가 의료 시스템의 정상 작동] 5종을 밝히고, 균형점이 어떻게 도출되었는지(양측 주장 중 무엇을 어느 정도 받아들였는지) 근거를 제시하십시오.' + CONCL + HONEST;
      else {
        var mine = t[key[0] + key[1] + (r - 1)], theirs = t[(key[1] === 'c' ? 'bd' : 'bc') + (r - 1)];
        user += '\n\n[귀하의 직전 합의 진단안]\n' + mine + '\n\n[상대 판정 의사의 직전 합의 진단안]\n' + theirs + '\n\n두 합의 진단안의 주문이 일치하지 않았습니다. 상대의 논거가 타당하면 받아들여 주문을 고치고 타당하지 않으면 이유를 들어 유지하되, 단지 합의를 위해 주문을 바꾸지는 마십시오.' + CONCL + HONEST;
      }
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: S.mode === 'fast' ? 8000 : 16000 };
    }
    if (/^bm\d+$/.test(key)) {
      r = numOf(key);
      system = '귀하는 두 합의 진단안의 일치 여부만 판정하는 심사자입니다. 합의 진단안을 새로 쓰거나 평가하지 말고 비교만 하십시오.';
      user = '[합의 진단안 A — Claude]\n' + t['bc' + r] + '\n\n[합의 진단안 B — DeepSeek]\n' + t['bd' + r] + '\n\n일치의 기준: 주문(채택, 채택 범위, 권고하는 추가 검사·진료과·긴급도 등 결론의 핵심)이 실질적으로 같으면 일치입니다. 이유의 표현이 달라도 주문이 같으면 일치로 봅니다. 채택이 다르거나 권고 범위·긴급도가 의미 있게 다르면 불일치입니다.\n\n다른 글 없이 아래 JSON 한 줄만 출력하십시오.\n{"match": true 또는 false, "reason": "한두 문장 — 같은 점 또는 갈리는 점"}';
      return { slot: slot, klaw: false, system: system, user: user, max_tokens: 800 };
    }
    if (key === 'prop') {
      var q = 1; while (!(t['bm' + q] && t['bm' + q].match) && q < 200) q++;
      system = '귀하는 판정 의사 C(Claude)입니다. 서로 다른 두 판정 의사의 합의 진단안이 주문에서 일치했습니다.';
      user = head(S) + '\n\n[판정 의사 1 — Claude]\n' + t['bc' + q] + '\n\n[판정 의사 2 — DeepSeek]\n' + t['bd' + q] +
        '\n\n두 합의 진단안을 하나의 통합 합의 진단안으로 작성해 양측 나비에게 제시하십시오(' + VER + ' 0-4). 주문은 일치한 내용에서 바꾸지 말고, 이유는 조목마다 [근거 의학] [근거 법령] [국가 의료 시스템의 정상 작동] [의료윤리] [증례 근거] 5종과 함께 쓰며, "균형점의 도출 근거"를 별도 절로 분명히 쓰십시오. 두 판정 의사가 다르게 쓴 부분은 어느 쪽을 택했는지 밝히십시오.' + CONCL;
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: 16000 };
    }
    if (/^tj\d+$/.test(key)) {
      r = numOf(key);
      system = '귀하는 판정 의사 C(Claude)입니다. ' + VER + ' 0-9 에 따라 합의가 이루어지지 않은 이유의 유형을 판정합니다.';
      user = head(S) + '\n\n[판정 의사 C 합의 진단안' + (r > 1 ? '(' + r + '라운드 수정안)' : '') + ']\n' + currentProposal(S, r) + '\n\n[의사 A의 응답]\n' + t['pc' + r] + '\n\n[의사 B의 응답]\n' + t['dc' + r] +
        '\n\n유형을 판정하십시오. ①어느 일방이 국가 의료 시스템의 정상 작동(표준 진료·제도)에서 벗어난 요구를 함 → 합의 라운드 추가. ②진단·권고 범위(추가 검사·처치의 정도)의 절충에 이르지 못함 → 합의 라운드 추가. ③비슷한 증례도 진료지침도 없는 새로운 유형(전례 없음·근거 없음·판단 기준 도출 불가가 모두 성립할 때에만) → 인간 의료진 의뢰. ①②는 반드시 합의에 이르도록 라운드를 추가해야 하므로 ③은 신중히 판정하십시오.\n마지막에 아래 블록을 덧붙이십시오.\n===유형===\n유형: ① | ② | ③\n사유: (한 줄)\n=====';
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: 3000 };
    }
    if (/^jr\d+$/.test(key)) {
      r = numOf(key);
      system = '귀하는 판정 의사 C(Claude)입니다. 양측 나비의 이의를 반영해 균형점을 다시 찾습니다(' + VER + ' 0-5·0-9).';
      user = head(S) + '\n\n[직전 합의 진단안]\n' + currentProposal(S, r - 1) + '\n\n[의사 A의 응답]\n' + t['pc' + (r - 1)] + '\n\n[의사 B의 응답]\n' + t['dc' + (r - 1)] + '\n\n[불합의 유형 판정]\n' + t['tj' + (r - 1)] +
        '\n\n양측의 이의를 검토해 수정 합의 진단안을 작성하십시오. 이번 라운드에서 무엇을 어느 쪽 요구를 받아 바꾸었는지, 권고 범위·긴급도이면 양측 사이의 [절충 간격]이 어떻게 줄었는지, 의료체계 이탈이면 어느 요구를 왜 받지 않았는지를 근거와 함께 밝히십시오.' + CONCL + HONEST;
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: 16000 };
    }
    if (key === 'sanc') {
      system = '귀하는 판정 의사 C(Claude)입니다. 허위 근거에 대한 카드 제재로 한쪽이 논거 배제되는 경우의 합의 진단안을 씁니다(' + VER + ' 0-8 3항).';
      var side2 = reviewOf(t.jc2 || t.jc1).sanction;
      user = base + rev + '\n\n두 판정 의사가 모두 ' + side2 + ' 측 논거 배제로 판단했습니다. 카드 부과 근거(대상/색/조목/허위 내용/확인 수단/누적 현황)를 양측에 모두 제시하고, 결론을 "' + side2 + ' 논거 배제"로 이유에 (허위 근거 제재)를 병기해 합의 진단안을 작성하십시오. 투명성을 위해 카드 부과가 없었다면 본안이 어떻게 판단되었을지의 요지를 [참고 본안 의견]으로 함께 적되 제재 결론을 대체하지 마십시오.' + CONCL;
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: 12000 };
    }
    if (key === 'ref') {
      system = '귀하는 판정 의사 C(Claude)입니다. 인간 의료진으로 의뢰하는 증례의 의뢰 보고서를 씁니다(' + VER + ' 0-9).';
      var mid = t.prop ? '\n\n[판정 의사 C 합의 진단안]\n' + currentProposal(S, (function () { var n = 1; while (t['pc' + (n + 1)] || t['jr' + (n + 1)]) n++; return n; })()) : '';
      user = base + rev + mid + (t.tj1 ? '\n\n[불합의 유형 판정]\n' + t['tj' + (function () { var n = 1; while (t['tj' + (n + 1)]) n++; return n; })()] : '') +
        '\n\n의뢰 보고서를 작성하십시오: 증례 요지, 핵심 쟁점, 의뢰 사유(전례 없음·근거 없음·판단 기준 도출 불가 각각에 대한 판단), 양측의 진단 논거와 판정 의사 C가 검토한 내용의 요약, 면허를 가진 의료인(해당 진료과)이 직접 판단해야 할 질문. 결론을 지어내지 마십시오.' + HONEST;
      return { slot: slot, klaw: klawJ, system: system, user: user, max_tokens: 9000 };
    }
    throw new Error('알 수 없는 단계: ' + key);
  }

  // ---- 화면용 ----
  function labelOf(key, S) {
    var m = SIDE_RE.exec(key), r = numOf(key), sl = slotOf(key, S);
    var slotTxt = { plaintiff: '의사 A(Claude 키)', defendant: '의사 B(DeepSeek 키)', verify_claude: '검증기(Claude 키)', verify_deepseek: '검증기(DeepSeek 키)', judge_claude: '판정 의사 Claude', judge_deepseek: '판정 의사 DeepSeek' }[sl];
    var o = { sub: slotTxt };
    if (m) {
      var k = m[2][0], sd = SIDE[m[1]];
      o.label = k === '0' ? sd + ' 나비 진단 논거 개발' : k === 'v' ? sd + ' 제출물 사전 검증 ' + r + '회' : k === 'f' ? sd + ' 나비 자체 수정 ' + r + '회' : k === 'x' ? sd + ' 나비의 상대 근거 검증' : k === 's' ? sd + ' 나비 소명·재제출' : sd + ' 나비 동의 여부' + (r > 1 ? '(' + r + '라운드)' : '');
      return o;
    }
    var T = { jc: '판정 의사 Claude 1차 심사', jd: '판정 의사 DeepSeek 1차 심사', bc: '판정 의사 Claude 합의 진단안', bd: '판정 의사 DeepSeek 합의 진단안', bm: '두 합의 진단안 일치 판정', tj: '불합의 유형 판정', jr: '판정 의사 C 수정 합의 진단안' };
    if (key === 'ck') { o.label = '개요 정합성 점검'; o.sub = '판정 의사 C(Claude 키)'; return o; }
    var p2 = /^([a-z]{2})(\d+)$/.exec(key);
    if (p2 && (p2[1] === 'jc' || p2[1] === 'jd') && r === 2) { o.label = '판정 의사 ' + (p2[1] === 'jc' ? 'Claude' : 'DeepSeek') + ' 재심사(소명 반영)'; return o; }
    if (p2 && T[p2[1]]) { o.label = T[p2[1]] + (p2[1] === 'bc' || p2[1] === 'bd' || p2[1] === 'bm' ? (r > 1 ? '(' + r + '차)' : '') : ''); return o; }
    o.label = { prop: '통합 합의 진단안과 균형점 도출 근거', sanc: '허위 근거 제재 합의 진단안', ref: '인간 의료진 의뢰 보고서', final: '합의 확정(동의 기록 부기)' }[key] || key;
    if (key === 'final') o.sub = '호출 없음 — 양측 동의 기록을 붙임';
    return o;
  }
  function badge(S, key) {
    var t = S.t[key]; if (!t) return '';
    var m = SIDE_RE.exec(key), v;
    if (m && m[2][0] === 'v') { v = issuesOf(t); return '오류 ' + v.errors + ' · 미검증 ' + v.unv; }
    if (m && m[2][0] === 'c') { v = consentOf(t); return v.ok ? '동의' : '이의' + (v.type ? ' ' + v.type : ''); }
    if (/^j[cd][12]$/.test(key)) { v = reviewOf(t); return '논거배제 ' + v.sanction + ' · 신규유형 ' + v.newType + (v.cards ? ' · 카드 ' + v.cards : ''); }
    if (/^bm\d+$/.test(key)) return t.match ? '일치' : '불일치';
    if (/^tj\d+$/.test(key)) return '유형 ' + typeOf(t);
    return '';
  }
  var PLAN = {
    dev: { n: 2, title: '진단 논거 개발과 사전 검증', desc: '의사 A와 의사 B가 각자 의뢰인에게 가장 유리하되 국가 의료 시스템의 정상 작동 안의 진단 논거를 쓰고, 조목별 근거 5종과 개발 과정을 냅니다. 별개 검증기가 근거를 점검하면 스스로 고쳐 냅니다(최대 2회).', keys: [['p0', 'd0'], ['pv1', 'dv1']] },
    x: { n: 3, title: '상대 근거 검증', desc: '각 나비가 상대 제출물에서 허위 근거·허위 인용을 찾아 판정 의사 C에 제기합니다(의무).', keys: [['px', 'dx']] },
    review: { n: 4, title: '판정 의사 C 1차 심사', desc: '판정 의사 둘이 [의료체계 점검]으로 양측이 국가 의료 시스템의 정상 작동의 테두리 안에 있는지 보고, 허위 근거에는 노란·빨간 카드를 부과하며, 신규 유형인지 판단합니다.', keys: [['jc1', 'jd1']] },
    bal: { n: 5, title: '균형점 합의 진단안', desc: '판정 의사 둘이 각자 균형점 합의 진단안을 쓰고, 주문이 일치할 때까지 상대 합의 진단안을 참고해 다시 씁니다. 일치하면 통합해 균형점 도출 근거와 함께 양측에 제시합니다.', keys: [['bc1', 'bd1'], ['bm1'], ['prop']] },
    c1: { n: 6, title: '양측 동의', desc: '의사 A와 의사 B가 합의 진단안에 동의하는지 밝힙니다. 둘 다 동의해야 진단 합의이 확정됩니다.', keys: [['pc1', 'dc1']], tail: ['final'] },
    so: { n: 5, title: '소명·재제출', desc: '카드가 거론된 나비가 오류가 아님을 입증하거나 근거를 바로잡아 다시 냅니다(1회). 논거 배제 직전의 재제출 기회를 겸하며, 판정 의사 둘이 소명을 반영해 다시 심사합니다.', keys: [] },
    close: { n: 7, title: '판정 의사 C 후속 처리', desc: '허위 근거 논거 배제 진단 합의, 또는 신규 유형의 인간 의료진 의뢰.', keys: [] }
  };
  function sections(S) {
    var w = walk(S), by = {}, order = [], i, j;
    w.stages.forEach(function (s) {
      if (!by[s.step]) { by[s.step] = []; order.push(s.step); }
      by[s.step].push(s);
    });
    // 걸어온 단계(order)를 그대로 두고, 아직 가지 않은 기본 단계를 뒤에 붙인다. 'close' 는 항상 마지막.
    var ids = order.filter(function (x) { return x !== 'close'; });
    ['dev', 'x', 'review', 'bal', 'c1'].forEach(function (id) { if (ids.indexOf(id) < 0 && !(id === 'x' && S.mode === 'fast')) ids.push(id); });
    if (by.close) ids.push('close');
    return ids.map(function (id, ix) {
      var P = PLAN[id], stages = by[id], steps = [], n;
      if (!P) { var cn = +id.slice(1); P = { n: 5 + cn, title: '합의 라운드 ' + cn, desc: '양측 이의 중 의료체계 이탈·권고 범위 절충 불가는 반드시 합의에 이르도록 판정 의사 C가 수정 합의 진단안을 내고 양측이 다시 동의 여부를 밝힙니다.', keys: [] }; }
      if (stages) stages.forEach(function (s) { if (s.local) steps.push({ key: s.local, group: s.group, local: true }); s.keys.forEach(function (k, idx) { steps.push({ key: k, group: idx === 0 ? s.group : '' }); }); });
      else P.keys.forEach(function (g) { g.forEach(function (k, idx) { steps.push({ key: k, group: idx === 0 ? '' : '' }); }); });
      if (!stages && P.tail) P.tail.forEach(function (k) { steps.push({ key: k, local: true }); });
      steps.forEach(function (s) { var L = labelOf(s.key, S); s.label = L.label; s.sub = L.sub; });
      return { id: id, n: ix + 2, title: P.title, desc: P.desc, steps: steps, placeholder: !stages };
    });
  }
  function outcomeOf(S) { var w = walk(S); return w.outcome; }
  function cappedOf(S) { return walk(S).capped; }

  var api = { slotOf: slotOf, numOf: numOf, fresh: fresh, walk: walk, nextStage: nextStage, build: build, finalize: finalize, submission: submission,
    parseMatch: parseMatch, parseBlock: parseBlock, issuesOf: issuesOf, reviewOf: reviewOf, consentOf: consentOf, typeOf: typeOf, conclusionOf: conclusionOf,
    sections: sections, badge: badge, labelOf: labelOf, outcomeOf: outcomeOf, cappedOf: cappedOf, currentProposal: currentProposal, recordsText: recordsText, attachText: attachText, parseJsonBlock: parseJsonBlock, VER: VER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KMedCourt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
