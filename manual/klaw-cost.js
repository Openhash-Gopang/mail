/* klaw-cost.js — K-Law 예상 비용(2026-12-10)
   사용자가 고른 모델 묶음(tier)과 시간대(혼잡/할인)로 사건 1건의 LLM 원가와 GDC 차감 예정액을 어림한다.
   · 차감 예정액 = LLM 원가 × 배수(최저가 20 · 표준 12 · 고성능 10) + 부가세 10% (2026-12-10 지시: 원가와 매출의 차이는 나비웹 사용자 전용 LLM 비용). hondi-proxy 의 전역 GDC_COST_MULTIPLIER(2.2)와 별개이므로, 실제 차감을 연결할 때 K-Law 전용 배수로 넣어야 한다
   · 원가는 토큰 수 가정 × 모델 단가 × 환율이다. 실제 차감은 사건이 끝난 뒤 실사용량 기준이다.
   · 캐시가 따뜻한 상태(K-Law 본문이 캐시에서 읽힘)를 기준으로 한다. 캐시 첫 기록 비용은 사용자 차감액에 넣지 않는다.
   · 방법론 압축 같은 절감책을 적용하면 SP_TOKENS 만 줄이면 된다. */
(function (root, factory) {
  var m = factory(); if (typeof module === 'object' && module.exports) module.exports = m; else root.KlawCost = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MULTS = { low: 20, std: 12, high: 10 }, VAT = 1.1, FX = 1400;   // 모델 묶음별 공급가액 배수(2026-12-10: 최저가 20, 표준 12, 고성능 10), 부가세 10%(차감액에 더한다), 1달러당 원
  var SP_TOKENS = 47200, SP_PARTY = 39200;               // K-Law 방법론 본문 토큰(추정, 글자 수 70,500 × 0.67; 양측 나비는 재판부 전용 부분을 뺀 58,500자 × 0.67). 압축하면 이 값을 줄인다
  // 단가: 100만 토큰당 달러. DeepSeek 은 혼잡(peak)·할인(off) 두 가지
  var TIERS = {
    low:  { name: '최저가', claude: { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', i: 0.10, o: 0.50, cr: 0.01 }, ds: { id: 'deepseek-flash', label: 'DeepSeek V4.1 Flash', off: { i: 0.15, o: 0.60, c: 0.003 }, peak: { i: 0.30, o: 1.20, c: 0.006 } } },
    std:  { name: '표준',   claude: { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', i: 2, o: 10, cr: 0.10 }, ds: { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', off: { i: 0.66, o: 1.98, c: 0.022 }, peak: { i: 1.32, o: 3.96, c: 0.044 } } },
    high: { name: '고성능', claude: { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', i: 4, o: 20, cr: 0.20 }, ds: { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', off: { i: 0.66, o: 1.98, c: 0.022 }, peak: { i: 1.32, o: 3.96, c: 0.044 } } }
  };
  // 호출 목록: [제공자(C=Claude, D=DeepSeek), K-Law 본문 포함(1/0), 사건 문맥 입력 토큰, 출력 토큰]
  var MODES = {
    solo: { label: '가상 판결문 생성(조정·중재안까지)', calls: [['C', 1, 2500, 3500], ['D', 1, 2500, 3500], ['C', 1, 7500, 1500], ['D', 1, 7500, 1500], ['C', 1, 10000, 1500], ['D', 1, 10000, 1500], ['C', 1, 14500, 3000]] },   // 1라운드(동시) + 합의 2라운드(보통) + 조정·중재안
    fast: { label: '가상 AI 재판 · 빠른 판결', calls: [['C', 1, 3000, 4000], ['D', 1, 3000, 4000], ['C', 0, 5000, 1500], ['D', 0, 5000, 1500], ['C', 1, 12000, 4000], ['C', 1, 14000, 5000], ['C', 1, 10000, 1500], ['D', 1, 10000, 1500]] },
    std:  { label: '가상 AI 재판 · 표준', calls: (function () {
      var c = [['C', 0, 5000, 1000], ['C', 1, 3000, 4500], ['D', 1, 3000, 4500]], k;
      for (k = 0; k < 2; k++) c.push(['C', 0, 6000, 1500], ['D', 0, 6000, 1500]);
      c.push(['C', 1, 12000, 4500], ['D', 1, 12000, 4500], ['C', 1, 16000, 3000], ['D', 1, 16000, 3000], ['C', 1, 22000, 4000], ['D', 1, 22000, 4000]);
      for (k = 0; k < 2; k++) c.push(['C', 1, 26000, 5000], ['D', 1, 26000, 5000], ['C', 0, 12000, 800]);
      c.push(['C', 1, 30000, 5000], ['C', 1, 16000, 1500], ['D', 1, 16000, 1500]);
      return c;
    })() }
  };
  // DeepSeek 혼잡 시간: UTC 01~04시, 06~10시, 월~금(중국 공휴일 제외는 반영하지 않는다) = 한국 시간 평일 10~13시, 15~19시
  function isPeak(d) {
    d = d || new Date(); var wd = d.getUTCDay(), h = d.getUTCHours();
    return wd >= 1 && wd <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
  }
  // 지금 이후 처음 오는 할인 시간 시작 시각(이미 할인이면 지금)
  function nextOffPeak(d) {
    d = d || new Date(); var t = new Date(d.getTime()); t.setUTCMinutes(0, 0, 0);
    for (var i = 0; i < 24 * 8 && isPeak(t); i++) t = new Date(t.getTime() + 3600e3);
    return isPeak(d) ? t : d;
  }
  // 원가(원): 사건 1건. peak 는 true/false
  function costKRW(tier, mode, peak) {
    var T = TIERS[tier], M = MODES[mode]; if (!T || !M) return NaN;
    var D = peak ? T.ds.peak : T.ds.off, usd = 0;
    M.calls.forEach(function (c) {
      var sp = c[1] === 2 ? SP_PARTY : c[1] ? SP_TOKENS : 0, ci = c[2], co = c[3];
      if (c[0] === 'C') usd += (sp * T.claude.cr + ci * T.claude.i + co * T.claude.o) / 1e6;
      else usd += (sp * D.c + ci * D.i + co * D.o) / 1e6;
    });
    return usd * FX;
  }
  function chargeKRW(tier, mode, peak) { return costKRW(tier, mode, peak) * (MULTS[tier] || MULTS.low) * VAT; }   // 원가 × 묶음별 배수(20·12·10) + 부가세 10%
  function won(n) { return n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString('ko-KR'); }
  return { MULTS: MULTS, VAT: VAT, FX: FX, TIERS: TIERS, MODES: MODES, isPeak: isPeak, nextOffPeak: nextOffPeak, costKRW: costKRW, chargeKRW: chargeKRW, won: won,
    setSpTokens: function (n) { if (n > 0) SP_TOKENS = n; }, spTokens: function () { return SP_TOKENS; },
    tier: function () { var t = 'low'; try { t = (typeof localStorage !== 'undefined' && localStorage.getItem('klaw-tier')) || 'low'; } catch (e) { /* 기본값 */ } return TIERS[t] ? t : 'low'; } };
});
