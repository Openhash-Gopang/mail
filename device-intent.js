/* device-intent.js — "폰으로 사진 찍어 줘"·"폰 연동 꺼 줘"처럼 이 기기들(폰·PC) 자체를 다루는 말을 알아본다(2026-12-06).
 *   이런 말은 모델(AC)이 알 수 없는 로컬 사실(연동 상태·폰 접속)과 화면 동작에 대한 것이므로 모델에 묻지 않고 호스트가 바로 처리한다.
 *   규칙은 정밀해야 한다: 질문·방법·부정·취소·남에게 시키는 말은 잡지 않는다(그런 말은 AC 가 답한다). 상태 확인만 질문 모양도 허용한다(답이 로컬 사실이므로).
 *   반환: { kind: 'photo' | 'link-on' | 'link-off' | 'status' } 또는 null */
(function (root) {
  'use strict';
  var PHONE = /(휴대\s*폰|핸드폰|스마트\s*폰|모바일|폰)/;
  var DOUBT = /[?？]|방법|어떻게|주의|왜\s|알려|되나요|될까|가능|할\s*수|줄\s*수|하지\s*(?:마|말)|지\s*말|말고|취소|안\s*(?:해|할|돼|되)|싫|궁금|찍은|촬영한|찍었|찍힌/;
  var END = /(?:해\s*줘|해줘|해\s*주세요|해\s*주십시오|줘|주세요|주십시오|줄래|할래|부탁(?:드립니다|드려요|해요|해)?|부탁합니다|보내|해|하자|[아어]\s*줘)[\s.!~]*$/;
  var SHOOT = /(찍어|촬영해|촬영하|찍자|찍고)/;
  function plain(s) { return !DOUBT.test(s) && END.test(s) && s.indexOf('\n') < 0 && s.length <= 80; }
  function parse(text) {
    var s = String(text == null ? '' : text).trim(); if (!s) return null;
    if (/(폰|휴대\s*폰|핸드폰|스마트\s*폰)\s*연동/.test(s) || /(?:폰|PC|피씨)\s*(?:와|과|랑)?\s*(?:연결|연동)\s*(?:상태|돼|됐|되어|되었)/.test(s)) {
      if (/(상태|돼\s*있|됐|되어\s*있|되었|켜져|꺼져)/.test(s) && !/(켜|꺼|끄|끌)\s*(?:줘|주세요|라|봐)/.test(s)) return { kind: 'status' };
      if (!DOUBT.test(s) || /^[^?？]*$/.test(s)) {
        if (/(꺼|끄|끌|(?:해제|중지|중단)(?:해)?)\s*(?:줘|주세요|주십시오|줄래|라|봐|자|[ ,.!~]*$)/.test(s) && !/하지\s*(?:마|말)|말고/.test(s)) return { kind: 'link-off' };
        if (/(켜|켤|(?:연결|시작)(?:해)?)\s*(?:줘|주세요|주십시오|줄래|라|봐|자|[ ,.!~]*$)/.test(s) && !/하지\s*(?:마|말)|말고/.test(s)) return { kind: 'link-on' };
      }
      return null;
    }
    if (/(폰|PC|피씨)\s*(?:이|가)?\s*(?:켜져|연결되어|연결돼|접속)\s*(?:있|해)/.test(s) || /(폰|휴대폰|핸드폰)\s*(?:켜져|연결)\s*있/.test(s)) return { kind: 'status' };
    if (PHONE.test(s) && SHOOT.test(s) && plain(s)) return { kind: 'photo' };
    return null;
  }
  var API = { parse: parse };
  root.NaviDevice = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
