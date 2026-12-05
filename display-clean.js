/* display-clean.js — 사용자에게 보이는 모든 AI 글이 지나는 단 하나의 정화기(2026-12-06)
 *   모델이 답 끝에 붙이는 내부 표식([NEXT_STEP: …]·[AGENT_TASK: …]·[ASK] 등)은 화면·폰·대화 기록 어디에도 보이면 안 된다.
 *   예전에는 곳곳(서류 응답 해석, 서버 어시스트, 패널 비춤)에 제각각 지우는 코드가 있어 빠진 곳에서 새어 나왔다 → 보이는 곳(말풍선을 그리는 곳·폰에 보내는 글)마다 이 한 함수를 지나게 한다.
 *   표식 이름은 대소문자·앞뒤 공백·전각 괄호 변형까지, 그리고 목록에 없는 새 표식도 "대문자_밑줄 이름 + (콜론 …)" 모양이면 지운다. 일반 대괄호 글([1]·[참고])은 남긴다. */
(function (root) {
  'use strict';
  var NAMES = 'NEXT_STEP|INTERNAL|ASK|EXPERT|AGENT_TASK|DOC_EDIT|GWP|KMAIL|DOC|CALL_[A-Z_]+|HANDOFF_TO_[A-Z_]+|DOC_HANDBACK|FEEDBACK';
  // 여는 괄호([ 또는 전각 ［) + 공백 + (알려진 이름 | 대문자_밑줄 이름) + (공백·콜론·닫는 괄호)
  var OPEN = new RegExp('[\\[\\uFF3B]\\s*(?:(?:' + NAMES + ')|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)(?=[\\s:\\uFF1A\\]\\uFF3D])', 'gi');
  function clean(text) {
    var s = String(text == null ? '' : text), out = '', i = 0, m;
    s = s.replace(/[\u200b\u2060\ufeff]/g, '');   // 표식 사이에 끼워 넣은 보이지 않는 글자
    OPEN.lastIndex = 0;
    while ((m = OPEN.exec(s))) {
      var name = m[0].replace(/^[\[\uFF3B]\s*/, '');
      // 소문자로 쓴 "일반 단어" 대괄호([ask])는 남기고, 대문자 표식이거나 밑줄 이름만 지운다
      if (!/_/.test(name) && name !== name.toUpperCase()) { OPEN.lastIndex = m.index + 1; continue; }
      out += s.slice(i, m.index);
      var depth = 0, j = m.index;
      for (; j < s.length; j++) {
        var c = s.charAt(j);
        if (c === '[' || c === '\uFF3B') depth++;
        else if (c === ']' || c === '\uFF3D') { depth--; if (depth === 0) { j++; break; } }
      }
      i = Math.min(j, s.length); OPEN.lastIndex = i;
    }
    out += s.slice(i);
    return out.replace(/\*\*\s*\*\*/g, '').replace(/`\s*`/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  var API = { clean: clean };
  root.NaviClean = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
