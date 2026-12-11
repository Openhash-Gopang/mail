/* call-suggest.js — 막힌 순간에 "전화로 확인해 드릴까요?" 한 번 제안(2026-12-11, 주피터 지시: 전화 이용을 북돋우는 첫 방안).
 * 나비의 답이 "확인이 필요합니다·기관마다 다릅니다·담당 부서에 문의하세요"처럼 끝났을 때만, 한 번 권한다.
 * 알림으로 자꾸 권하지 않는다: 거절하면 이 브라우저 탭에서는 다시 묻지 않고, 연달아 두 번 권하지도 않는다. 순수 함수는 Node 에서 시험한다. */
(function (root) {
  'use strict';
  var UNSURE = /(확인(이|은|을)?\s*(꼭\s*)?(필요|해\s*보시|해\s*보셔|하셔야|하시기)|기관(마다|별로)\s*(다를|달라|다릅)|지자체(마다|별로)\s*(다를|달라|다릅)|(담당|해당)\s*(기관|부서|과|청|사무소|센터)[^.\n]{0,12}(문의|확인)|직접\s*(문의|확인|연락)|(문의|연락)해\s*보시|정확한\s*(내용|기준|금액|서류)[^.\n]{0,12}(확인|문의))/;
  var NO = /전화\s*(로|를)?\s*(대신|해서)\s*(걸어|확인|문의)|전화\s*준비/;   // 이미 전화를 권하는·준비하는 글
  var KEY = 'navi_call_suggest_off', GAP = 3;
  function ss() { try { return root.sessionStorage; } catch (e) { return null; } }
  function isOff() { var s = ss(); try { return !!(s && s.getItem(KEY) === '1'); } catch (e) { return false; } }
  function setOff() { var s = ss(); try { if (s) s.setItem(KEY, '1'); } catch (e) { /* 저장 불가 */ } }
  /** st = { callable, turn(지금까지 말 수), lastTurn(마지막으로 권한 때의 turn, 없으면 -∞), off } */
  function shouldSuggest(reply, st) {
    st = st || {}; var t = String(reply || '');
    if (!st.callable || st.off || t.length < 40 || NO.test(t)) return false;
    if (typeof st.lastTurn === 'number' && typeof st.turn === 'number' && st.turn - st.lastTurn < GAP * 2) return false;   // 말 수(사용자+나비) 기준 — 최근 3번의 주고받음 안에서는 다시 권하지 않는다
    return UNSURE.test(t);
  }
  var API = { shouldSuggest: shouldSuggest, isOff: isOff, setOff: setOff, GAP: GAP, _UNSURE: UNSURE };
  root.CallSuggest = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
