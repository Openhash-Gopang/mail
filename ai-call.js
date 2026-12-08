/* ai-call.js — SP 가 다른 SP 를 부르는 두 길을 화면에 잇는다 (2026-12-09, 주피터 지시)
 *  ① 자문: SP 의 답변 끝 ~~~consult 블록 → "자문 요청" 카드 → [자문 받기]를 누르면 그 SP 에게 묻고(HondiChat.consult) 결과를 원래 SP 에 이어 준다.
 *  ② 항목 호출: 일머리 계획서의 항목을 열고 "○○ AI에게 맡기기"를 누르면 그 항목의 사이트 칸에 적힌 AI(세무사 AI·변리사 AI·경영 지원 AI·시청 AI …)를 부른다.
 * 목록·이름 풀이는 모두 ai-directory.js 에서 한다. 이 파일은 데스크톱 화면의 전역(_org, _orgActivate, _orgMd, _cmpAppendBubble, InfraHost …)을 호출 시점에만 쓴다.
 * 전역: window.AICall = { spMsg, fromReply, consult, calls, callItem, _pure }
 */
(function (root) {
  'use strict';
  var lastQ = '';
  function AD() { return root.AIDirectory; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /** 대상 → hondi-embed-sp 메시지(대화창이 부를 SP). 인프라는 인라인 SP, 전문직·정부는 SP id(정부 트리는 파일 경로). */
  /** hondi 의 SP-Author 가 만든 기관 SP 초안(있으면 그것이 먼저, 없으면 이 저장소의 초안). 첫 호출 때 한 번 읽어 둔다. */
  var HONDI = 'https://hondi-proxy.tensor-city.workers.dev', AUTH = {};
  function authored(j) {
    var head = j.reviewed ? '' : '<!--NOTICE-->\n⚠ 이 SP는 **초안이며, 검수 전**입니다. SP 작성 SP가 만들었고 사람이 검토하지 않았습니다. 사용자에게 처음 답할 때 "이 SP는 초안이며 검수 전이라 정확하지 않을 수 있습니다"라고 한 번 밝히고, 법령 조항·수수료·서식·기한은 공식 누리집에서 확인하도록 안내한다. 확인되지 않은 것은 지어내지 말고 "확인 필요"라고 말한다.\n<!--/NOTICE-->\n\n';
    return (head + String(j.generated_content)).slice(0, 8000);
  }
  function warm(t) {
    if (!t || t.kind !== 'gov' || !t.draft || t.instance || AUTH[t.name] !== undefined || typeof root.fetch !== 'function') return Promise.resolve();
    AUTH[t.name] = null;
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, to = ctl && setTimeout(function () { ctl.abort(); }, 4000);
    return root.fetch(HONDI + '/sp-author/gov-draft/lookup?institution=' + encodeURIComponent(t.name), ctl ? { signal: ctl.signal } : undefined).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.found && j.generated_content) AUTH[t.name] = { text: authored(j), reviewed: !!j.reviewed };
    }).catch(function () {}).then(function () { if (to) clearTimeout(to); });
  }
  function spMsg(t) {
    if (!t) return null;
    if (t.kind === 'infra') { var c = root.InfraSP && root.InfraSP.has(t.id) ? root.InfraSP.cfg(t.id) : null; return c ? { type: 'hondi-embed-sp', sp: c.sp, spText: c.spText || undefined, label: c.label || t.name, greeting: '', role: '', context: '' } : null; }
    if (t.kind === 'expert') return { type: 'hondi-embed-sp', sp: t.id, label: t.label || t.name, greeting: '', role: 'expert', context: '' };
    if (t.kind === 'author') return { type: 'hondi-embed-sp', sp: t.id, label: t.name, greeting: '', role: '', context: '' };
    if (t.kind === 'gov' && t.draft) {
      var au = !t.instance && AUTH[t.name], tx = au ? au.text : AD() && AD().draftText(t.id, t.instance), rv = au ? au.reviewed : t.review === 'done';
      return tx ? { type: 'hondi-embed-sp', sp: 'inline:draft:' + t.id, spText: tx, label: t.name + (rv ? '' : '(초안·검수 전)'), greeting: '', role: '', context: '' } : null;
    }
    if (t.kind === 'gov' && t.sp) return { type: 'hondi-embed-sp', sp: t.sp, label: t.name, greeting: '', role: '', context: '' };
    return null;
  }
  function nameOf(t) { var n = String(t.label || t.name).replace(/\s*AI$/, ''); return n + (t.kind === 'web' ? '' : ' AI') + (t.draft && t.review !== 'done' ? '〔검수 전〕' : ''); }

  /** SP 답변에서 ~~~consult 를 떼어 낸다. 요청이 있으면 말풍선 아래에 카드를 붙이는 함수를 돌려준다. {text, attach(el)} */
  function fromReply(reply, origQ) {
    var cs = AD() ? AD().parseConsult(reply) : null;
    if (!cs || !cs.requests.length) return { text: reply, attach: null };
    var q0 = origQ || lastQ;
    return {
      text: cs.rest || '다른 SP 의 자문이 필요합니다.',
      attach: function (host) {
        cs.requests.forEach(function (r) {
          var box = host.ownerDocument.createElement('div'); box.className = 'cs-card'; box.setAttribute('role', 'group');
          var ok = !!(r.target && spMsg(r.target));
          box.innerHTML = '<div class="cs-t"><b>자문 요청</b> · ' + (r.target ? esc(nameOf(r.target)) : esc(r.to) + ' (목록에 없음)') + '</div><div class="cs-q">' + esc(r.q) + '</div>' +
            '<div class="cs-b">' + (ok ? '<button type="button" class="btn btn-sm btn-primary" data-cs="go">자문 받기</button>' : '') + '<button type="button" class="btn btn-sm btn-outline" data-cs="skip">건너뛰기</button></div><div class="cs-r" role="status"></div>';
          box.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-cs]'); if (!b) return;
            if (b.getAttribute('data-cs') === 'skip') { box.remove(); return; }
            b.disabled = true; var rs = box.querySelector('.cs-r'); rs.textContent = nameOf(r.target) + '에게 묻는 중입니다…';
            consult(r, q0).then(function (ans) { rs.innerHTML = '<details open><summary>' + esc(nameOf(r.target)) + '의 자문</summary><div>' + (root._orgMd ? root._orgMd(ans) : esc(ans)) + '</div></details>'; box.querySelector('.cs-b').remove(); }).catch(function (err) { rs.textContent = '자문을 받지 못했습니다: ' + (err && err.message || err); b.disabled = false; });
          });
          host.parentNode.insertBefore(box, host.nextSibling);
        });
      }
    };
  }
  /** r = {to, q, target}: 대상 SP 에게 묻고 답(글)을 돌려준다. 원래 SP 에게 이어 주는 것은 호출한 쪽이 consultAsk 로 한다(사용자가 결과를 보고 정한다). */
  function consult(r, origQ) {
    if (!root.HondiChat || !root.HondiChat.consult) return Promise.reject(new Error('대화창을 쓸 수 없습니다'));
    var m = spMsg(r.target); if (!m) return Promise.reject(new Error('부를 수 없는 대상입니다'));
    return root.HondiChat.consult(m, r.q + (origQ ? '\n\n(이 자문은 다음 용무를 맡은 다른 SP 의 요청이다: ' + String(origQ).slice(0, 300).replace(/\s+/g, ' ') + ')' : ''), 90000);
  }

  /** 계획서 항목의 사이트 칸 → 부를 수 있는 곳들. [{label, target, kind}] — kind: ai | web */
  function calls(item) {
    var out = [], d = AD(); if (!d || !item) return out;
    var site = (item.d && item.d['사이트']) || '';
    d.resolve(site).forEach(function (h) {
      var t = d.target(h); if (!t) return;
      if (t.kind === 'web') out.push({ kind: 'web', label: t.name + ' 열기', target: t });
      else if (t.kind === 'doc') out.push({ kind: 'doc', label: t.name + '에서 열기', target: t });
      else if (h.substitute) {   // 전용 SP 가 없는 곳 — 가까운 SP 는 임시로만 부르고, 전용 SP 작성도 요청할 수 있게 한다
        out.push({ kind: 'ai', label: h.wanted + ' — 전용 SP 없음, ' + nameOf(t) + '로 임시 연결', target: t, temp: h.wanted });
        out.push({ kind: 'author', label: h.wanted + ' 전용 SP 만들기', wanted: h.wanted, target: (d.resolve('SP 작성')[0] || null) });
      } else out.push({ kind: 'ai', label: nameOf(t) + '에게 맡기기' + (h.instance && !(d.myInstances().some(function (x) { return x.name === h.instance.name; })) ? ' (처음이면 전용 SP를 새로 만듭니다)' : ''), target: t, site: t.site || (h.kind === 'web' ? h : null) });
    });
    d.unresolved(site).forEach(function (n) { out.push({ kind: 'author', label: n + ' 전용 SP 만들기', wanted: n, target: d.resolve('SP 작성')[0] || null }); });
    return out;
  }
  function briefing(plan, item, c) {
    var d = item.d || {}, lines = ['[일머리 계획서에서 부른 용무]', '과제: ' + (plan.title || ''), plan.goal ? '목적: ' + plan.goal : '', '항목: ' + item.name + (item.due ? ' (기한 ' + item.due + ')' : ''), d['내용'] && '내용: ' + d['내용'], d['입력'] && '받는 것: ' + d['입력'], d['산출'] && '내야 할 것: ' + d['산출'], d['선행'] && d['선행'] !== '없음' && '먼저 끝난 일: ' + d['선행'], d['승인'] && '승인: ' + d['승인'], c.site ? '사용 사이트: ' + c.site.name : ''];
    return lines.filter(Boolean).join('\n') + '\n\n이 항목을 진행해 주세요. 사용자 승인이 필요한 단계는 먼저 묻고, 제출·납부·서명은 사용자가 합니다.';
  }
  /** 항목 상세의 "맡기기" 단추: 그 AI 의 대화로 들어간다(짝이 되는 화면 코드는 desktop.html). */
  function authorAsk(plan, item, c) {
    return '[SP 작성 요청]\n대상: ' + c.wanted + '\n요청 배경: 일머리 계획서 「' + (plan.title || '') + '」의 “' + item.name + '” 항목이 이 기관·부서(또는 직역)의 전용 SP 를 필요로 하나 나비웹 AI 목록에 없다.\n해야 할 일: 지침(SP 작성 절차)에 따라 근거 법령·소관·민원 업무를 조사해 전용 SP 초안을 작성한다. 모르는 사실은 지어내지 말고 확인 필요로 표시한다. 완성되면 사용자가 검수해 hondi 저장소에 등록해야 목록에 올라간다는 점을 마지막에 안내한다.';
  }
  /** 개별 기관이면 첫 호출 때 전용 SP 를 만들고(목록에 올림), 공용 등록 요청을 제보 창구로 한 번 보낸다. 새로 만들었으면 true. */
  function prepare(t) {
    if (!t || !t.instance || !AD()) return false;
    var r = AD().ensureInstance(t.instance);
    if (r.isNew && root.NaviFeedback && root.NaviFeedback.send) { try { root.NaviFeedback.send('spnew', { label: t.instance.name, sp: 'gov:' + t.instance.type, type: 'idea', text: '첫 호출로 개인 전용 SP 생성 — 공용 SP 등록 요청' }, { screen: 'sp-first-call' }); } catch (e) {} }
    return r.isNew;
  }
  function callItem(plan, item, c) {
    var t = c.target; if (c.kind === 'web') { root.open(t.url, '_blank', 'noopener'); return true; }
    if (c.kind === 'doc') return typeof root._guideOpenDoc === 'function' ? root._guideOpenDoc(plan, item, briefing(plan, item, c)) : false;
    if (c.kind === 'ai' && t && t.kind === 'gov' && t.draft && !t.instance && AUTH[t.name] === undefined) { warm(t).then(function () { callItem(plan, item, c); }); return true; }
    var first = c.kind === 'ai' ? prepare(t) : false;
    var text = c.kind === 'author' ? authorAsk(plan, item, c) : briefing(plan, item, c);
    if (c.kind === 'author' && !t) return false;
    if (t.kind === 'infra') { if (!root.InfraSP || !root.InfraHost) return false; var cfg = root.InfraSP.cfg(t.id); if (!cfg) return false; root.InfraHost.enter(cfg); root.InfraHost.ask(text); return true; }
    var m = spMsg(t); if (!m || typeof root._orgActivate !== 'function') return false;
    var o = { key: (t.kind === 'gov' ? 'gov:' : t.kind === 'author' ? 'author:' : 'exp:') + t.id, label: t.label || t.name, sp: m.sp, spText: m.spText, expert: t.kind === 'expert', group: t.kind === 'gov' ? 'gov' : '', context: '' };
    root._orgActivate(o, c.kind === 'author' ? c.wanted + ' 전용 SP를 새로 작성하겠습니다. 근거를 조사해 초안을 만듭니다.' : (t.label || t.name) + ' AI입니다.' + (first ? ' 처음 부르셔서 「' + t.name + '」 전용 SP를 새로 만들었습니다.' : '') + (t.draft && t.review !== 'done' ? ' (이 SP는 초안이며 검수 전이라 정확하지 않을 수 있습니다.)' : '') + (c.temp ? ' (' + c.temp + ' 전용 SP가 아직 없어 임시로 연결되었습니다. 정식 안내가 아닐 수 있습니다.)' : '') + ' 「' + (plan.title || '과제') + '」의 “' + item.name + '” 항목으로 불러 주셨습니다. 계획서의 내용을 받아 진행하겠습니다.');
    if (typeof root._orgAskHidden === 'function') root._orgAskHidden(text);
    return true;
  }
  function setLastQ(t) { lastQ = String(t || ''); }

  var css = '.cs-card{margin:8px 0;padding:10px 14px;border:1px solid #c4c7c5;border-radius:12px;background:#f8fafd;font-size:14px;line-height:1.55}.cs-t{margin-bottom:4px}.cs-q{color:#444746;white-space:pre-wrap}.cs-b{display:flex;gap:8px;margin-top:8px}.cs-r{margin-top:6px}.cs-r details>div{margin-top:4px}';
  if (typeof document !== 'undefined') { var st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st); }

  root.AICall = { spMsg: spMsg, fromReply: fromReply, consult: consult, calls: calls, callItem: callItem, prepare: prepare, warm: warm, _auth: AUTH, briefing: briefing, setLastQ: setLastQ, _pure: { nameOf: nameOf } };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AICall;
})(typeof window !== 'undefined' ? window : globalThis);
