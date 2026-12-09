/* K-Law 가상 재판 — 라운드 진행 규칙(화면과 분리한 순수 함수). 모델 호출은 화면이 맡고, 여기서는 "다음에 무엇을 할지"와 "무엇을 물을지"만 정한다.
   1라운드 법리 작성(원고·피고) → 2라운드 상대 법리 반영 수정 → 3라운드 최종 법리 → 4라운드 판사 둘(Claude·DeepSeek)이 각자 판결문
   → 5라운드부터: 두 판결문이 일치하면 최종 판결문, 불일치하면 서로 상대 판결문을 참고해 새 판결문 — 일치할 때까지 라운드를 늘린다(상한 있음). */
(function (root) {
  'use strict';
  var KEY_SLOT = function (k) { return k[0] === 'p' ? 'plaintiff' : (k === 'final' || k[0] === 'm' || k.slice(0, 2) === 'jc') ? 'judge_claude' : k.slice(0, 2) === 'jd' ? 'judge_deepseek' : 'defendant'; };
  // 키 이름: p1~p3 원고 법리, d1~d3 피고 법리, jc<r>/jd<r> 판사 Claude/DeepSeek 판결문(r≥4), m<r> r라운드의 일치 판정(r≥5), final 최종 판결문
  function slotOf(key) { return KEY_SLOT(key); }
  function roundOf(key) { var m = /^(?:p|d|jc|jd|m)(\d+)$/.exec(key); return m ? +m[1] : null; }

  function fresh() { return { overview: '', maxRounds: 10, judgeKlaw: true, t: {}, u: {}, status: 'idle', err: '', note: '' }; }

  // 다음에 (병렬로) 실행할 일. 없으면 null. 상한에 닿으면 { capped: true }.
  function nextStage(S) {
    var t = S.t, miss = function (ks) { return ks.filter(function (k) { return !t[k]; }); }, m;
    for (var r = 1; r <= 3; r++) { m = miss(['p' + r, 'd' + r]); if (m.length) return { round: r, keys: m }; }
    m = miss(['jc4', 'jd4']); if (m.length) return { round: 4, keys: m };
    for (r = 5; ; r++) {
      if (t.final) return null;
      if (!t['m' + r]) return { round: r, keys: ['m' + r] };
      if (t['m' + r].match) return { round: r, keys: ['final'] };
      if (r >= S.maxRounds) return { capped: true, round: r };
      m = miss(['jc' + r, 'jd' + r]); if (m.length) return { round: r, keys: m };
    }
  }
  // 일치 판정(m<r>)이 가리키는 판결문 쌍 = 직전 라운드의 쌍
  function pairOf(r) { return { c: 'jc' + (r - 1), d: 'jd' + (r - 1) }; }

  var CONCL = '\n\n판결문의 맨 끝에 반드시 아래 결론 블록을 그대로 덧붙이십시오(기계가 읽습니다).\n===결론===\n주문: (주문 전문을 한두 문장으로)\n승패: 원고승 | 원고일부승 | 원고패 | 각하 | 기타 중 하나\n인용범위: (금액·범위·비용부담 등 핵심 수치. 없으면 없음)\n==========';
  var HONEST = '\n\n유의: 확실하지 않은 판례·조문은 인용하지 말고 "확인 필요"로 표시하십시오. 존재하지 않는 판례·조문을 만들어 내는 것은 금지입니다.';
  var SIDE = { p: '원고', d: '피고' };
  var OPP = { p: 'd', d: 'p' };

  function head(S) { return '[사건 개요]\n' + S.overview.trim(); }
  // 한 번의 호출에 보낼 내용. { slot, klaw, system, user, max_tokens }
  function build(S, key) {
    var t = S.t, slot = slotOf(key), r = roundOf(key), side = key[0], user, system, klaw = true, max = 12000;
    if (key === 'final') {
      var rr = 5; while (!(t['m' + rr] && t['m' + rr].match) && rr < 200) rr++;
      var pr = pairOf(rr);
      system = '귀하는 판사 AI(Claude)입니다. 서로 다른 두 판사 AI가 독립적으로 작성한 판결문이 주문에서 일치했습니다.';
      user = head(S) + '\n\n[원고 최종 법리]\n' + t.p3 + '\n\n[피고 최종 법리]\n' + t.d3 +
        '\n\n[판결문 1 — Claude]\n' + t[pr.c] + '\n\n[판결문 2 — DeepSeek]\n' + t[pr.d] +
        '\n\n두 판결문을 하나의 최종 판결문으로 통합해 작성하십시오. 주문은 두 판결문이 일치한 내용에서 바꾸지 말고, 이유는 두 판결문의 타당한 논거를 정리해 하나로 쓰십시오. 두 판결문이 다르게 쓴 이유 부분은 어느 쪽을 택했는지 밝히십시오.' + CONCL + HONEST;
      return { slot: slot, klaw: !!S.judgeKlaw, system: system, user: user, max_tokens: 16000 };
    }
    if (key[0] === 'm') {
      var pp = pairOf(r);
      system = '귀하는 두 판결문의 일치 여부만 판정하는 심사자입니다. 판결문을 새로 쓰거나 평가하지 말고 비교만 하십시오.';
      user = '[판결문 A — Claude]\n' + t[pp.c] + '\n\n[판결문 B — DeepSeek]\n' + t[pp.d] +
        '\n\n일치의 기준: 주문(승패, 인용 범위·금액, 비용부담 등 결론의 핵심)이 실질적으로 같으면 일치입니다. 이유의 표현·논거 순서가 달라도 주문이 같으면 일치로 봅니다. 승패가 다르거나, 인용 금액·범위·비용부담이 의미 있게 다르면 불일치입니다.' +
        '\n\n다른 글 없이 아래 JSON 한 줄만 출력하십시오.\n{"match": true 또는 false, "reason": "한두 문장 — 같은 점 또는 갈리는 점"}';
      return { slot: slot, klaw: false, system: system, user: user, max_tokens: 800 };
    }
    if (r <= 3) {
      var own = SIDE[side], other = SIDE[OPP[side]];
      system = '귀하는 ' + own + '의 소송대리 AI입니다. K-Law v17.1 방법론에 따라 ' + own + '에게 가장 유리하면서 법적으로 가장 견고한 법리를 작성합니다.';
      if (r === 1) {
        user = head(S) + '\n\n' + own + ' 측 "최고 최강 법리"를 작성하십시오. 쟁점 정리, 청구원인(또는 항변), 법적 근거, 예상되는 ' + other + ' 측 반론과 재반박, 입증 계획을 포함하십시오.' + HONEST;
      } else if (r === 2) {
        user = head(S) + '\n\n[' + own + ' 측 1차 법리(귀하가 작성)]\n' + t[side + '1'] + '\n\n[' + other + ' 측 1차 법리]\n' + t[OPP[side] + '1'] +
          '\n\n' + other + ' 측 법리를 반영해 ' + own + ' 측 1차 법리를 수정하십시오. 상대의 타당한 지적은 받아들여 약점을 보완하고, 받아들일 수 없는 주장은 근거를 들어 반박을 보강하십시오. 수정한 법리 전문을 작성하십시오.' + HONEST;
      } else {
        user = head(S) + '\n\n[' + own + ' 측 수정 법리(귀하가 작성)]\n' + t[side + '2'] + '\n\n[' + other + ' 측 수정 법리]\n' + t[OPP[side] + '2'] +
          '\n\n' + other + ' 측 수정 법리를 참고해 재판부에 제출할 ' + own + ' 측 최종 법리를 작성하십시오. 이 글이 마지막 제출본입니다. 쟁점별 결론과 근거, 상대 주장에 대한 최종 반박을 분명히 하십시오.' + HONEST;
      }
      return { slot: slot, klaw: klaw, system: system, user: user, max_tokens: max };
    }
    // 판사 판결문(jc/jd, r>=4)
    var who = key.slice(0, 2) === 'jc' ? 'Claude' : 'DeepSeek';
    system = '귀하는 판사 AI(' + who + ')입니다. K-Law v17.1 방법론에 따라 공정하게 판결합니다. 원고와 피고 어느 쪽의 입장에도 미리 기울지 마십시오.';
    var base = head(S) + '\n\n[원고 최종 법리]\n' + t.p3 + '\n\n[피고 최종 법리]\n' + t.d3;
    if (r === 4) {
      user = base + '\n\n양측의 최종 법리를 모두 듣고 판결문을 작성하십시오. 쟁점별로 어느 주장을 받아들이는지와 그 이유를 밝히십시오.' + CONCL + HONEST;
    } else {
      var pq = pairOf(r), mine = key.slice(0, 2) === 'jc' ? pq.c : pq.d, theirs = key.slice(0, 2) === 'jc' ? pq.d : pq.c;
      user = base + '\n\n[귀하의 직전 판결문]\n' + t[mine] + '\n\n[상대 판사 AI(' + (who === 'Claude' ? 'DeepSeek' : 'Claude') + ')의 직전 판결문]\n' + t[theirs] +
        '\n\n두 판결문의 주문이 일치하지 않았습니다. 상대 판결문을 참고해 새 판결문을 작성하십시오. 상대의 논거가 타당하면 받아들여 주문을 고치고, 타당하지 않으면 그 이유를 들어 유지하십시오. 단지 합의를 위해 주문을 바꾸지는 마십시오.' + CONCL + HONEST;
    }
    return { slot: slot, klaw: !!S.judgeKlaw, system: system, user: user, max_tokens: 16000 };
  }

  // 일치 판정 응답(JSON 한 줄)을 읽는다. 읽지 못하면 불일치로 둔다(안전한 쪽: 판결을 더 다듬는다).
  function parseMatch(text) {
    var s = String(text || ''), i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i >= 0 && j > i) { try { var o = JSON.parse(s.slice(i, j + 1)); return { match: o.match === true, reason: String(o.reason || '').slice(0, 400) }; } catch (e) { /* 아래로 */ } }
    return { match: false, reason: '판정 응답을 읽지 못해 불일치로 처리했습니다.' };
  }
  function conclusionOf(text) {
    var m = /===결론===([\s\S]*?)={5,}/.exec(String(text || '')); return m ? m[1].trim() : '';
  }

  // 화면용: 라운드별 단계 목록. 각 단계 { key, label, sub, group }
  var STEP = {
    p: ['원고 법리 작성', '원고 법리 수정', '원고 최종 법리 제출'], d: ['피고 법리 작성', '피고 법리 수정', '피고 최종 법리 제출']
  };
  var TITLE = { 1: ['최강 법리 작성', '원고(Claude)와 피고(DeepSeek)가 각자 K-Law v17.1로 자기 쪽에 가장 유리한 법리를 씁니다.'], 2: ['상대 법리 반영·수정', '각자 상대방의 법리를 읽고 자기 1차 법리를 고칩니다.'], 3: ['최종 법리 제출', '각자 상대방의 수정 법리를 참고해 최종 법리를 제출합니다.'], 4: ['판사 AI의 판결문', '새 Claude 키와 DeepSeek 키가 양측 최종 법리를 듣고 각자 판결문을 씁니다.'] };
  function rounds(S) {
    var t = S.t, R = [], r, steps;
    for (r = 1; r <= 3; r++) R.push({ n: r, title: TITLE[r][0], desc: TITLE[r][1], steps: [
      { key: 'p' + r, label: STEP.p[r - 1], sub: 'Claude 키 A · K-Law v17.1' }, { key: 'd' + r, label: STEP.d[r - 1], sub: 'DeepSeek 키 · K-Law v17.1' }] });
    R.push({ n: 4, title: TITLE[4][0], desc: TITLE[4][1], steps: [
      { key: 'jc4', label: 'Claude 판사 판결문 작성', sub: 'Claude 키 C' }, { key: 'jd4', label: 'DeepSeek 판사 판결문 작성', sub: 'DeepSeek 키' }] });
    for (r = 5; ; r++) {
      var prev = r === 5 ? t.jc4 && t.jd4 : t['m' + (r - 1)] && !t['m' + (r - 1)].match;
      if (!prev && r > 5) break;
      steps = [{ key: 'm' + r, group: '두 판결문이 일치하는지 확인', label: (r - 1) + '라운드 두 판결문 일치 판정', sub: 'Claude 키 C' }];
      var m = t['m' + r];
      if (m && m.match) steps.push({ key: 'final', group: '최종 판결문', label: '최종 판결문 도출', sub: 'Claude 키 C' });
      else if (m) { steps.push({ key: 'jc' + r, group: '불일치 — 상대 판결문을 참고해 다시 작성', label: 'Claude 판사 새 판결문', sub: 'Claude 키 C · 참고: DeepSeek ' + (r - 1) + '라운드 판결문' }, { key: 'jd' + r, label: 'DeepSeek 판사 새 판결문', sub: 'DeepSeek 키 · 참고: Claude ' + (r - 1) + '라운드 판결문' }); }
      R.push({ n: r, title: r === 5 ? '일치 확인과 최종 판결' : '재작성과 재확인', desc: r === 5 ? '4라운드 두 판결문이 일치하면 최종 판결문을 내고, 다르면 서로 상대 판결문을 참고해 새 판결문을 씁니다.' : '직전 라운드 판결문이 또 다르면 서로 상대 판결문을 참고해 다시 씁니다. 일치할 때까지 라운드가 늘어납니다.', steps: steps });
      if (!m || m.match || r >= S.maxRounds) break;
    }
    return R;
  }

  var api = { slotOf: slotOf, roundOf: roundOf, fresh: fresh, nextStage: nextStage, pairOf: pairOf, build: build, parseMatch: parseMatch, conclusionOf: conclusionOf, rounds: rounds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KlawCourt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
