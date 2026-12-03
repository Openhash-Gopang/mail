/**
 * kseries.js — 나비웹 화면의 K-Series(K-Intent → K-Compose → K-Execute) 진입 보조 (2026-12-04, 주피터 지시)
 *
 * 서버(/kmail/assist)가 K-Intent·K-Compose 를 부르고 route { type:'intent', stage:'intent'|'compose', goal } 를 돌려준다.
 * 화면은 목표·계획 카드를 보여 주고 사용자의 승인을 받는다(K-Execute 는 승인 뒤에만). 같은 목표는 K-Intent 를 다시 거치지 않는다(R7, intent_done).
 * 이 파일은 DOM 이 없는 판정·문장 생성만 맡는다.
 * 전역: window.KSeries = { isIntentRoute, cardTitle, approveText, consultPrefill, GOAL_MAX }
 */
(function (root) {
  'use strict';
  var GOAL_MAX = 300, PLAN_MAX = 1200;
  var clean = function (v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); };
  function isIntentRoute(route) { return !!route && route.type === 'intent' && (route.stage === 'intent' || route.stage === 'compose'); }
  /** 카드 제목: 계획까지 만들어졌으면 승인을 받고, 목표만 정리됐으면 확인을 받는다. */
  function cardTitle(route) {
    if (!isIntentRoute(route)) return '';
    return route.stage === 'compose' ? '정리한 목표와 계획입니다. 이대로 진행할까요?' : '목표를 이렇게 이해했습니다. 맞나요?';
  }
  /** "이 계획으로 진행" 을 눌렀을 때 AC 에 보내는 사용자 말. */
  function approveText(route) {
    var g = clean(route && route.goal, GOAL_MAX);
    return g ? '「' + g + '」 위 계획대로 진행해 주세요.' : '위 계획대로 진행해 주세요.';
  }
  /** 새 과제 "일머리 SP와 상의해 만들기": 입력창에 채울 글 = 목표 + K-Intent·K-Compose 가 정리한 내용(사용자가 보고 고쳐 보낸다). */
  function consultPrefill(goal, reply) {
    var g = clean(goal, GOAL_MAX), r = String(reply == null ? '' : reply).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, PLAN_MAX);
    if (!g) return '';
    return r ? g + '\n\n[목표 정리 결과]\n' + r : g;
  }
  var API = { isIntentRoute: isIntentRoute, cardTitle: cardTitle, approveText: approveText, consultPrefill: consultPrefill, GOAL_MAX: GOAL_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.KSeries = API;
})(typeof window !== 'undefined' ? window : globalThis);
