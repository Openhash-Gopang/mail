/**
 * kseries.js — 나비웹 화면의 K-Series(K-Intent → K-Compose → K-Execute) 진입 보조 (2026-12-04, 주피터 지시)
 *
 * 서버(/kmail/assist)가 K-Intent·K-Compose 를 부르고 route { type:'intent', stage:'intent'|'compose', goal } 를 돌려준다.
 * 화면은 목표·계획 카드를 보여 주고 사용자의 승인을 받는다(K-Execute 는 승인 뒤에만). 같은 목표는 K-Intent 를 다시 거치지 않는다(R7, intent_done).
 * 이 파일은 DOM 이 없는 판정·문장 생성만 맡는다.
 * 전역: window.KSeries = { isIntentRoute, cardTitle, approveText, consultPrefill, hasSteps, nextCardTitle, GOAL_MAX }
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
  /** K-Compose 가 단계(exec_mode 포함)를 정해 보낸 계획인가 — 그러면 승인 뒤 K-Execute 가 단계별로 도우미·CALL_GOVSYS 를 부른다. */
  function hasSteps(route) { return isIntentRoute(route) && route.stage === 'compose' && Array.isArray(route.steps) && route.steps.length > 0; }
  /** 한 단계를 보낸 뒤 다음 단계로 넘어가는 카드의 제목. 도우미 작업은 사용자가 끝난 것을 확인한 뒤 넘긴다. */
  function nextCardTitle(kstep) {
    if (!kstep || !kstep.next) return '';
    return (kstep.index + 1) + '/' + kstep.total + ' 단계를 보냈습니다. ' + (kstep.mode === 'helper' ? '도우미 작업이 끝났으면 다음 단계로 넘어갈까요?' : '다음 단계로 넘어갈까요?');
  }
  var API = { isIntentRoute: isIntentRoute, cardTitle: cardTitle, approveText: approveText, consultPrefill: consultPrefill, hasSteps: hasSteps, nextCardTitle: nextCardTitle, GOAL_MAX: GOAL_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.KSeries = API;
})(typeof window !== 'undefined' ? window : globalThis);
