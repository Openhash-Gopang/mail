/* ═════════════════════════════════════════════════
   task-card.js — 과제 식별 카드(2026-11-29)
   - 과제를 알아보는 값: 유형, 기관·상대, 확인한 메일 주소, 출원·사건·접수번호. 값마다 출처(직접 입력·접수증·통지서)와 적은 때를 남긴다.
   - 사용자가 입력한 값만 저장한다. AI 가 채우거나 계획서에서 뽑아 넣지 않는다 — 나중에 받은 메일의 과제를 판정하는 근거가 되기 때문이다.
     이 값으로 받은 메일을 자동 판정하는 기능은 아직 없다.
   - 보관: 계획서 과제는 계획서에 함께(이 브라우저, PDV 중계가 되면 PDV 의 같은 항목). 업무(Case)는 이 브라우저에만. 계획서 과제의 카드는 과제 동기화를 켠 경우 계획서와 함께 맞춘다.
   - 의존(desktop.html 의 TaskHomeHost): card(계획서 id), saveCard(계획서 id, card), plans()
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var CKEY = 'navi_task_cards_v1', MAX_ITEMS = 50, MAX_LEN = 120;
  function disk() { return root.TaskAccount ? root.TaskAccount.store : root.localStorage; }
  var TYPES = root.TaskKinds ? root.TaskKinds.TYPES.slice() : ['일반', '특허·상표', '소송', '행정·민원', '거래·계약', '세무·회계'];
  /** 값 칸의 예시 — 항목을 고르기 전에는 특정 분야의 예를 보이지 않는다 */
  var HINTS = { appno: '예: 10-2026-0012345', caseno: '예: 2026가단12345', rcptno: '접수증에 적힌 번호', party: '예: ○○시청, ○○ 주식회사', addr: '예: name@example.go.kr' };
  var KINDS = [['appno', '출원번호'], ['caseno', '사건번호'], ['rcptno', '접수번호'], ['party', '기관·상대 이름'], ['addr', '확인한 메일 주소']];
  var SOURCES = [['user', '직접 알고 있음'], ['receipt', '접수증에서 확인'], ['notice', '통지서에서 확인']];
  function labelOf(list, k) { for (var i = 0; i < list.length; i++) if (list[i][0] === k) return list[i][1]; return ''; }
  function isNumber(kind) { return kind === 'appno' || kind === 'caseno' || kind === 'rcptno'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /** 비교용 값: 번호는 빈칸·붙임표·점을 빼고 대문자로, 메일 주소는 소문자로 */
  function norm(kind, value) {
    var v = String(value || '').trim();
    if (isNumber(kind)) return v.replace(/[\s\-‐-―.]/g, '').toUpperCase();
    if (kind === 'addr') return v.toLowerCase();
    return v.replace(/\s+/g, ' ').toLowerCase();
  }
  /** 주민등록번호 꼴(생년월일 6자리 + 1~8로 시작하는 7자리) */
  function looksResidentNo(v) {
    return /(^|\D)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\s*[-‐-―]?\s*[1-8]\d{6}(\D|$)/.test(String(v));
  }
  function empty() { return { type: TYPES[0], items: [] }; }
  /** 저장된 값(객체나 JSON 글)을 정해진 모양으로. 알 수 없는 항목은 버린다. */
  function clean(raw) {
    var c = raw;
    if (typeof raw === 'string') { try { c = JSON.parse(raw); } catch (e) { c = null; } }
    var out = empty();
    if (!c || typeof c !== 'object') return out;
    if (TYPES.indexOf(c.type) >= 0) out.type = c.type;
    (Array.isArray(c.items) ? c.items : []).forEach(function (x) {
      if (!x || !labelOf(KINDS, x.kind) || !labelOf(SOURCES, x.source) || typeof x.value !== 'string' || !x.value.trim() || looksResidentNo(x.value) || out.items.length >= MAX_ITEMS) return;
      out.items.push({ kind: x.kind, value: x.value.slice(0, MAX_LEN), source: x.source, at: Number(x.at) || 0 });
    });
    return out;
  }
  /** 값 하나를 더한다. { card } 또는 { error } — 원래 카드는 바꾸지 않는다. */
  function add(card, kind, value, source, now) {
    var c = clean(card), v = String(value || '').replace(/\s+/g, ' ').trim();
    if (!labelOf(KINDS, kind)) return { error: '항목을 골라 주세요.' };
    if (!v) return { error: '값을 적어 주세요.' };
    if (!labelOf(SOURCES, source)) return { error: '어디에서 확인한 값인지 골라 주세요.' };
    if (v.length > MAX_LEN) return { error: '값은 ' + MAX_LEN + '자까지 적을 수 있습니다.' };
    if (looksResidentNo(v)) return { error: '주민등록번호처럼 보이는 값은 저장하지 않습니다.' };
    if (kind === 'addr') { v = v.toLowerCase(); if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v)) return { error: '메일 주소 하나를 정확히 적어 주세요(예: name@example.go.kr).' }; }
    if (isNumber(kind) && (norm(kind, v).length < 4 || !/\d/.test(v))) return { error: '번호는 숫자가 들어간 4자 이상이어야 합니다.' };
    if (c.items.some(function (x) { return x.kind === kind && norm(kind, x.value) === norm(kind, v); })) return { error: '이미 적은 값입니다.' };
    if (c.items.length >= MAX_ITEMS) return { error: '한 과제에 ' + MAX_ITEMS + '개까지 적을 수 있습니다.' };
    c.items.push({ kind: kind, value: v, source: source, at: now || Date.now() });
    return { card: c };
  }
  function without(card, kind, value) { var c = clean(card); c.items = c.items.filter(function (x) { return !(x.kind === kind && x.value === value); }); return c; }
  /** 같은 번호·주소가 적힌 다른 과제의 키 목록. cards = {과제키: card} */
  function sharedWith(cards, key, item) {
    if (item.kind === 'party') return [];
    var n = norm(item.kind, item.value);
    return Object.keys(cards || {}).filter(function (k) { return k !== key && clean(cards[k]).items.some(function (x) { return (isNumber(item.kind) ? isNumber(x.kind) : x.kind === item.kind) && norm(x.kind, x.value) === n; }); });
  }

  // ── 보관 ─────────────────────────────────────
  function host() { return root.TaskHomeHost; }
  function localCards() { try { return JSON.parse(disk().getItem(CKEY) || '{}') || {}; } catch (e) { return {}; } }
  function get(key) {
    if (key.indexOf('guide:') === 0) { var H = host(), p = H && H.plans()[key.slice(6)]; return clean(p && p.card); }
    return clean(localCards()[key]);
  }
  /** 반환 false = 저장하지 못함 */
  function put(key, card) {
    if (key.indexOf('guide:') === 0) { var H = host(); return !!(H && H.saveCard && H.saveCard(key.slice(6), clean(card))); }
    if (key.indexOf('case:') !== 0) return false;
    var m = localCards(); m[key] = clean(card);
    try { disk().setItem(CKEY, JSON.stringify(m)); return true; } catch (e) { return false; }
  }
  function allCards() {
    var out = {}, H = host(), plans = H ? H.plans() : {}, m = localCards();
    Object.keys(m).forEach(function (k) { out[k] = m[k]; });
    Object.keys(plans || {}).forEach(function (id) { if (plans[id] && plans[id].card) out['guide:' + id] = plans[id].card; });
    return out;
  }

  // ── 화면 ─────────────────────────────────────
  function opts(list, cur) { return list.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === cur ? ' selected' : '') + '>' + x[1] + '</option>'; }).join(''); }
  function day(ms) { return ms ? new Date(ms + 9 * 3600000).toISOString().slice(0, 10) : ''; }
  /** 식별 값 항목: 과제 종류에 맞는 항목(이름·입력 예 포함)만 고르게 한다. 이미 적은 값은 어느 종류에서도 그대로 보인다. */
  function kindOpts(kd) {
    var ids = kd && kd.profile && kd.profile.ids ? kd.profile.ids : KINDS.map(function (k) { return [k[0], k[1], HINTS[k[0]] || '']; });
    return '<option value="">항목 선택</option>' + ids.map(function (x) { return '<option value="' + x[0] + '" data-hint="' + esc(x[2] || HINTS[x[0]] || '') + '">' + esc(x[1]) + '</option>'; }).join('');
  }
  /** 과제 종류 고르기. 고르지 않았으면(일반) 제목 등으로 추정한 종류를 쓴다. */
  function typeRow(card, kd) {
    var auto = !!(kd && kd.auto && card.type === TYPES[0]);
    return '<div class="tk-kindrow"><label>과제 종류 <select data-cardf="type" aria-label="과제 종류">' + TYPES.map(function (t) { return '<option value="' + esc(t) + '"' + (t === card.type ? ' selected' : '') + '>' + esc(t === TYPES[0] && auto ? '자동(제목으로 추정: ' + kd.label + ')' : t) + '</option>'; }).join('') + '</select></label>' +
      '<span class="tk-sub">종류에 따라 식별 값 항목, 추천 할 일·서류, 진행 단계가 달라집니다.</span></div>';
  }
  function html(key) {
    var card = get(key), all = allCards(), kd = root.TaskHome && root.TaskHome.kindOf ? root.TaskHome.kindOf(key) : null;
    var title = function (k) { return (root.TaskHome && root.TaskHome.titleOf(k)) || '다른 과제'; };
    var rows = card.items.map(function (x) {
      var same = sharedWith(all, key, x), names = same.map(function (k) { return '「' + title(k) + '」'; }).join(', ');
      var warn = !same.length ? '' : x.kind === 'addr' ? names + '에도 있는 주소입니다. 주소만으로는 과제를 가릴 수 없습니다.' : names + '에도 같은 번호가 있습니다. 어느 쪽이 맞는지 확인해 주세요.';
      return '<li><span class="tk-tag off">' + labelOf(KINDS, x.kind) + '</span><span class="tk-fname">' + esc(x.value) + '<small>' + labelOf(SOURCES, x.source) + (x.at ? ' · ' + day(x.at) + '에 적음' : '') + '</small>' + (warn ? '<small class="tk-cardwarn">' + esc(warn) + '</small>' : '') + '</span>' +
        '<button type="button" class="tk-link" data-act="card-del" data-kind="' + x.kind + '" data-value="' + esc(x.value) + '">지우기</button></li>';
    }).join('');
    return '<div class="tk-card-edit" data-card="' + esc(key) + '">' + typeRow(card, kd) +
      (rows ? '<ul class="tk-files">' + rows + '</ul>' : '<div class="tk-empty">아직 적은 값이 없습니다. 접수증이나 통지서에 있는 번호, 상대 기관과 확인한 메일 주소를 적어 두세요.</div>') +
      '<div class="tk-cardadd"><select data-cardf="kind" aria-label="항목">' + kindOpts(kd) + '</select><input data-cardf="value" maxlength="' + MAX_LEN + '" aria-label="값" placeholder="값">' +
      '<select data-cardf="source" aria-label="확인한 곳"><option value="">확인한 곳 선택</option>' + opts(SOURCES, '') + '</select><button type="button" class="btn btn-sm btn-primary" data-act="card-add">추가</button></div>' +
      '<div class="tk-cardmsg" data-cardf="msg" role="alert"></div>' +
      '<div class="tk-sub" data-notice="task-card-input">직접 입력한 값만 저장하며, 자동으로 채우지 않습니다. 이 값으로 받은 메일의 과제를 자동으로 판정하는 기능은 아직 없습니다. 주민등록번호·계좌번호는 적지 마세요.<br>' +
      (key.indexOf('guide:') === 0 ? '계획서와 함께 이 브라우저(PDV 포함)에 보관합니다. 과제 동기화를 켜면 나비웹 서버에도 암호화한 사본을 둡니다.' : '이 브라우저에만 보관합니다. 서버로 보내지 않습니다.') + '</div></div>';
  }
  /** 카드의 추가·지우기 단추를 처리한다. 처리했으면 true. 바뀌었으면 repaint 를 부른다. */
  function onAct(t, repaint) {
    var act = t.getAttribute('data-act'); if (act !== 'card-add' && act !== 'card-del') return false;
    var wrap = t.closest('[data-card]'); if (!wrap) return true;
    var key = wrap.getAttribute('data-card'), f = function (n) { return wrap.querySelector('[data-cardf="' + n + '"]'); }, next;
    if (act === 'card-del') next = without(get(key), t.getAttribute('data-kind'), t.getAttribute('data-value'));
    else {
      var r = add(get(key), f('kind').value, f('value').value, f('source').value);
      if (r.error) { f('msg').textContent = r.error; return true; }   // 다시 그리지 않아 적던 값이 남는다
      next = r.card;
    }
    if (!put(key, next)) { f('msg').textContent = '이 브라우저에 저장하지 못했습니다.'; return true; }
    repaint();
    return true;
  }
  /** 항목을 고르면 값 칸의 예시만 바꾼다(다시 그리지 않는다). 처리했으면 true */
  function onKind(el, repaint) {
    if (!el || !el.getAttribute) return false;
    var f = el.getAttribute('data-cardf'), wrap = el.closest && el.closest('[data-card]');
    if (f === 'type') {
      var k = wrap && wrap.getAttribute('data-card');
      if (k && TYPES.indexOf(el.value) >= 0) { var c = get(k); c.type = el.value; put(k, c); }
      if (repaint) repaint();
      return true;
    }
    if (f !== 'kind') return false;
    var v = wrap && wrap.querySelector('[data-cardf="value"]'), o = el.options && el.options[el.selectedIndex];
    if (v) v.placeholder = (o && o.getAttribute('data-hint')) || HINTS[el.value] || '값';
    return true;
  }
  /** 입력 중인지(주기적인 다시 그리기가 적던 값을 지우지 않게) */
  function typing() {
    var d = root.document, i = d && d.querySelector && d.querySelector('.tk-card-edit [data-cardf="value"]');
    return !!(i && (i.value || d.activeElement === i));
  }

  var api = { TYPES: TYPES, KINDS: KINDS, SOURCES: SOURCES, norm: norm, clean: clean, add: add, without: without, sharedWith: sharedWith, looksResidentNo: looksResidentNo,
    get: get, put: put, html: html, onAct: onAct, onKind: onKind, typing: typing, _KEY: CKEY };
  root.TaskCard = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
