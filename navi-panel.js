/* ═════════════════════════════════════════════════════════════════
   navi-panel.js — 홈 입력창의 대화를 우하단 대화 아이콘의 대화창(HondiChat 패널)에 보이는 "단일 대화 표면" (2026-12-06, 주피터 지시)
   배경: 대화 표면이 둘(메인 화면 대화·우하단 패널)이라 기능이 표면마다 따로 구현됐다(사진 첨부·폰 동기화·내부 표식 걸러내기가 한쪽에만 있었다).
   원칙
     · 홈 입력창은 입구일 뿐이다. 입력하면 메인 화면에 대화창을 그리지 않고 패널을 열어 거기서 대화한다.
     · 처리(마스킹·/kmail/assist·확인 카드·서류·도우미)는 지금 desktop.html 의 함수들이 그대로 한다. 그 함수들이 #cmp-thread 에 만드는 말풍선·선택지 카드를
       이 모듈이 패널에 "비춰" 보낸다(숨은 #cmp-thread 는 처리 상태·폰 동기화의 원본으로 남는다). 선택지는 패널에서 누르면 숨은 단추를 대신 누른다.
     · 사용자에게 보이는 모든 글은 cleanDisplay 한 곳을 지난다 — [NEXT_STEP: …] 같은 내부 표식은 어느 경로의 답이든 보이지 않는다.
     · 서류·K-Mail 캠페인처럼 작업 화면이 따로 있는 모드로 가면 비춤을 끝내고 그 화면이 평소처럼 대화를 보인다.
   패널(webapp)과의 규약(host→page / page→host)
     { type:'hondi-embed-bubble', key, role:'user'|'assistant', text }   말풍선을 만들거나(같은 key 면) 내용을 바꾼다
     { type:'hondi-embed-choices', key, question, labels:[…] }           선택지 카드        ← { type:'hondi-embed-choice', key, index }
     { type:'hondi-embed-choices-done', key }                             선택지를 거둔다(눌렀거나 사라짐)
   순수 함수(_pure)는 DOM 없이 Node 에서 시험한다.
   ═════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  // ── 순수 함수 ──────────────────────────────
  /** 서버(kmail-assist.js tagSpans)가 쓰는 내부 태그 이름. 사용자에게 보이면 안 된다. */
  var TAG_RE = /\[(?:NEXT_STEP|INTERNAL|ASK|EXPERT|AGENT_TASK|DOC_EDIT|GWP|KMAIL|DOC|CALL_[A-Z_]+|HANDOFF_TO_[A-Z_]+)(?=[\s:\]])/g;
  /** 내부 표식(대괄호 깊이로 끝을 찾는다)을 지우고 빈 줄을 정리한다. 끝나지 않은 표식은 거기부터 끝까지 지운다. */
  function cleanDisplay(text) {
    var s = String(text == null ? '' : text), out = '', i = 0, m;
    TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(s))) {
      out += s.slice(i, m.index);
      var depth = 0, j = m.index;
      for (; j < s.length; j++) {
        var c = s.charAt(j);
        if (c === '[') depth++;
        else if (c === ']') { depth--; if (depth === 0) { j++; break; } }
      }
      i = Math.min(j, s.length); TAG_RE.lastIndex = i;
    }
    out += s.slice(i);
    return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  /** 같은 글의 말풍선을 두 번 보이지 않으려고 쓰는 비교용 정규형. */
  function norm(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  /** 글자 한 줄 요약(말풍선이 아닌 카드·진행 표시를 패널에 글로 비출 때). */
  function plainText(t, max) { var s = cleanDisplay(String(t == null ? '' : t).replace(/\u00a0/g, ' ')); return s.length > (max || 1500) ? s.slice(0, (max || 1500) - 1) + '…' : s; }
  /** 패널에서 온 선택 메시지를 검증한다. 올바르면 { key, index }, 아니면 null. */
  function parseChoice(d, count) {
    if (!d || d.type !== 'hondi-embed-choice') return null;
    var key = String(d.key || ''), index = d.index | 0;
    if (!/^k[0-9]{1,6}$/.test(key) || index < 0 || index >= (count == null ? 8 : count)) return null;
    return { key: key, index: index };
  }

  // ── 비춤(DOM) ──────────────────────────────
  var S = { active: false, mo: null, n: 0, keys: null, els: {}, btns: {}, skip: [], timers: {}, sent: {}, attached: null, used: false, opts: {}, panelOrigins: ['https://naviweb.kr', 'https://www.naviweb.kr', 'https://hondi.net'] };
  function hc() { return root.HondiChat && typeof root.HondiChat.send === 'function' ? root.HondiChat : null; }
  function available() { return !!hc() && !!(root.HondiChat._state && root.HondiChat._state.mounted); }
  function keyOf(el) {
    if (!S.keys) S.keys = new WeakMap();
    var k = S.keys.get(el); if (!k) { k = 'k' + (++S.n); S.keys.set(el, k); S.els[k] = el; }
    return k;
  }
  function post(msg) { var h = hc(); return h ? h.send(msg) : false; }

  function rowText(el) {
    var b = el.querySelector('.chat-bubble') || el, c = b.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('.chat-bubble-badge, .chat-bubble-tag, button'), function (x) { x.remove(); });
    return c.innerText != null ? c.innerText : c.textContent;
  }
  /** 패널에서 다룰 수 없는 작업 UI(입력칸·표·그림·내장 화면)가 들어 있는가 — 있으면 메인 화면 대화로 되돌린다. */
  function unsupported(el) { return !!el.querySelector('input,textarea,select,iframe,canvas,table,video,svg[data-keep]'); }
  function cardText(el, max) {
    var c = el.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('button'), function (x) { x.remove(); });
    return plainText(c.innerText != null ? c.innerText : c.textContent, max || 700);
  }
  function project(el) {
    if (!S.active || !el || el.nodeType !== 1) return;
    var cl = el.classList, k = keyOf(el);
    if (S.sent[k] === 'skip') return;
    if (cl.contains('chat-bubble-row')) {
      var role = cl.contains('user') ? 'user' : 'assistant', text = plainText(rowText(el));
      if (role === 'user') {
        var tag = el.querySelector('.chat-bubble-tag'); if (tag && tag.textContent) text = tag.textContent.trim() + ' ' + text;
        var at = S.skip.indexOf(norm(text.replace(/^📱 폰에서 지시 /, '')));
        if (at >= 0) { S.skip.splice(at, 1); S.sent[k] = 'skip'; return; }   // 패널에서 이미 보인 사용자 말풍선
      }
      if (!text || S.sent[k] === text) return;
      S.sent[k] = text; post({ type: 'hondi-embed-bubble', key: k, role: role, text: text });
      return;
    }
    if (unsupported(el)) { if (S.opts.onUnsupported) S.opts.onUnsupported(el); return; }
    var btns = Array.prototype.filter.call(el.querySelectorAll('button'), function (b) { return !b.disabled && plainText(b.textContent, 60); });
    if (btns.length) {   // 선택지·승인 카드 — 패널의 단추로 비추고, 누르면 이 단추를 대신 누른다
      var labels = btns.map(function (b) { return plainText(b.textContent, 60); }), sig = 'c:' + labels.join('|');
      if (S.sent[k] === sig) return;
      S.sent[k] = sig; S.btns[k] = btns;
      post({ type: 'hondi-embed-choices', key: k, question: cardText(el, 300), labels: labels.slice(0, 6) });
      return;
    }
    var t = cardText(el, 700);   // 진행 표시·칩·결과 카드는 글로 비춘다. 단추가 모두 사라졌으면 선택지를 거두고 결과를 글로 남긴다
    if (S.btns[k] && S.sent[k] && String(S.sent[k]).indexOf('c:') === 0) { post({ type: 'hondi-embed-choices-done', key: k }); delete S.btns[k]; S.sent[k] = ''; }
    if (!t || S.sent[k] === t) return;
    S.sent[k] = t; post({ type: 'hondi-embed-bubble', key: k, role: 'assistant', text: t });
  }
  function direct(thread, node) { while (node && node.parentNode !== thread) node = node.parentNode; return node && node.nodeType === 1 ? node : null; }
  function schedule(el) { var k = keyOf(el); clearTimeout(S.timers[k]); S.timers[k] = setTimeout(function () { project(el); }, 140); }
  function observe(thread) {
    if (S.mo) S.mo.disconnect();
    S.mo = new root.MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'childList' && m.target === thread) {
          Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) { project(n); schedule(n); } });
          Array.prototype.forEach.call(m.removedNodes, function (n) {
            if (n.nodeType === 1 && S.keys && S.keys.get(n) && S.btns[S.keys.get(n)]) { post({ type: 'hondi-embed-choices-done', key: S.keys.get(n) }); delete S.btns[S.keys.get(n)]; }
          });
        } else { var d = direct(thread, m.target); if (d) schedule(d); }
      });
    });
    S.mo.observe(thread, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'class'] });
  }
  /** "확인하고 있습니다…" 로딩 줄은 패널 아래 진행 막대로, 오류 상자는 패널 말풍선으로 비춘다. */
  function watchStatus(loading, err) {
    S.watch = S.watch || [];
    S.watch.forEach(function (w) { w.disconnect(); }); S.watch = [];
    if (loading) {
      var f = function () { var h = hc(); if (!h) return; if (loading.style.display === 'flex') h.busy((loading.textContent || '').trim() || '잠시 기다려 주십시오…', 120000); else h.idle(); };
      var mo = new root.MutationObserver(f); mo.observe(loading, { attributes: true, attributeFilter: ['style'], childList: true, subtree: true, characterData: true }); S.watch.push(mo);
    }
    if (err) {
      var g = function () { if (err.style.display === 'none') return; var t = plainText(err.textContent, 300); if (t) post({ type: 'hondi-embed-bubble', key: 'k' + (++S.n), role: 'assistant', text: t }); };
      var mo2 = new root.MutationObserver(g); mo2.observe(err, { attributes: true, attributeFilter: ['style'], childList: true, characterData: true, subtree: true }); S.watch.push(mo2);
    }
  }
  function onMessage(e) {
    var d = e && e.data; if (!d || d.type !== 'hondi-embed-choice') return;
    var h = root.HondiChat; if (!h || e.source !== h.frameWindow() || S.panelOrigins.indexOf(e.origin) < 0) return;
    var key = String(d.key || ''), list = S.btns[key]; if (!list) return;
    var c = parseChoice(d, list.length);
    if (c && list[c.index] && !list[c.index].disabled && list[c.index].isConnected) list[c.index].click();
  }

  /** 홈 입력의 대화를 패널에 비추기 시작한다. opts = { thread, loading, err, onUnsupported }. 패널을 열고 true, 쓸 수 없으면(패널이 없음) false. */
  function begin(opts) {
    opts = opts || {}; var thread = opts.thread;
    if (!thread || !available()) return false;
    if (!S.attached) { root.addEventListener('message', onMessage); S.attached = true; }
    S.opts = opts; S.used = true;
    if (!S.active || S.thread !== thread) { S.thread = thread; S.active = true; observe(thread); watchStatus(opts.loading, opts.err); }
    if (root.document && root.document.body) root.document.body.classList.add('pnl-mode');
    if (!opts.keepClosed) root.HondiChat.open();
    return true;
  }
  /** 비춤을 끝낸다(서류·K-Mail 캠페인 같은 작업 화면으로 갈 때, 새 대화를 시작할 때). 아직 못 비춘 것은 먼저 비춘다. */
  function end() {
    if (!S.active) return false;
    try { if (S.thread) Array.prototype.forEach.call(S.thread.children, function (c) { project(c); }); } catch (e) { /* 비춤 실패는 화면 전환을 막지 않는다 */ }
    S.active = false; if (S.mo) { S.mo.disconnect(); S.mo = null; }
    (S.watch || []).forEach(function (w) { w.disconnect(); }); S.watch = [];
    Object.keys(S.timers).forEach(function (k) { clearTimeout(S.timers[k]); }); S.timers = {};
    var h = hc(); if (h) h.idle();
    if (root.document && root.document.body) root.document.body.classList.remove('pnl-mode');
    return true;
  }
  /** 패널에서 직접 친 글은 패널이 이미 사용자 말풍선으로 보였으니, 숨은 대화에 같은 글이 생겨도 다시 비추지 않는다. */
  function skipUser(text) { var n = norm(text); if (n) S.skip.push(n); if (S.skip.length > 8) S.skip.shift(); }
  function clearSkip() { S.skip = []; }
  /** 이번 요청에서 비춤이 쓰였는가(읽으면 지운다) — 위임 답을 말풍선 대신 빈 신호로 돌려줄지 정할 때. */
  function consumeUsed() { var u = S.used; S.used = false; return u; }
  /** 새 대화 — 비춘 기록을 비운다(key 번호는 이어서 늘려 패널의 옛 말풍선과 겹치지 않게 한다). */
  function reset() { S.sent = {}; S.els = {}; S.btns = {}; S.skip = []; S.keys = null; }

  var API = {
    begin: begin, end: end, active: function () { return S.active; }, available: available, skipUser: skipUser, clearSkip: clearSkip, consumeUsed: consumeUsed, reset: reset, cleanDisplay: cleanDisplay,
    _pure: { cleanDisplay: cleanDisplay, norm: norm, plainText: plainText, parseChoice: parseChoice },
  };
  root.NaviPanel = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
