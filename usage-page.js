/* 간단한 소개(나비웹 사용법) — iframe 없이 일반 HTML 문서로 그린다.
 *  - manual/naviweb-usage.html 은 그대로 독립 문서로도 열린다(이 파일이 애니메이션 자리를 채운다).
 *  - desktop.html 의 #tab-usage 에서는 NaviUsage.mount(host) 가 문서의 .nu 를 가져와 화면에 바로 넣는다.
 *  - 애니메이션 5종(manual/*-animation.html)은 탭을 누를 때 한 개만 화면에 올린다.
 *    CSS 는 .an-<이름> 안으로 가두고(@keyframes 이름도 바꾼다), 스크립트는 그 영역 안의 document·타이머만 쓰도록 가둔다.
 *    다른 탭으로 가면 타이머·이벤트를 모두 치워서 뒤에서 계속 돌지 않게 한다. */
(function (root) {
  'use strict';
  if (root.NaviUsage) return;
  var doc0 = root.document;

  function fetchDoc(url) {
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.text();
    }).then(function (t) { return new DOMParser().parseFromString(t, 'text/html'); });
  }

  /* ── CSS 가두기: 규칙마다 선택자 앞에 영역 이름을 붙인다 ───────────────── */
  function scopeSelector(sel, scope) {
    return sel.split(',').map(function (s) {
      s = s.trim();
      if (!s) return s;
      if (s === '*') return scope + ',' + scope + ' *';
      var m = /^(html|body|:root)(?![\w-])(.*)$/.exec(s);
      if (m) return scope + m[2];
      return scope + ' ' + s;
    }).join(',');
  }
  function scopeCss(text, scope, prefix) {
    var sheet = new CSSStyleSheet(); sheet.replaceSync(text);
    var names = {};
    (function collect(rules) { for (var i = 0; i < rules.length; i++) { var r = rules[i]; if (r.type === 7) names[r.name] = prefix + r.name; else if (r.cssRules) collect(r.cssRules); } })(sheet.cssRules);
    function renameAnim(v) { return String(v || '').replace(/[\w-]+/g, function (w) { return names[w] || w; }); }
    function out(rules) {
      var s = '';
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.type === 1) {
          var st = r.style, body = '';
          for (var k = 0; k < st.length; k++) {
            var p = st[k], v = st.getPropertyValue(p);
            if (p === 'animation' || p === 'animation-name') v = renameAnim(v);
            body += p + ':' + v + (st.getPropertyPriority(p) ? ' !important' : '') + ';';
          }
          s += scopeSelector(r.selectorText, scope) + '{' + body + '}';
        } else if (r.type === 7) {
          s += '@keyframes ' + names[r.name] + '{';
          for (var j = 0; j < r.cssRules.length; j++) s += r.cssRules[j].cssText;
          s += '}';
        } else if (r.type === 4) {
          s += '@media ' + r.media.mediaText + '{' + out(r.cssRules) + '}';
        } else { s += r.cssText; }
      }
      return s;
    }
    return out(sheet.cssRules);
  }

  /* ── 스크립트 가두기 ──────────────────────────────────────────────── */
  function makeBox(rootEl, opts) {
    opts = opts || {};
    var timers = [], rafs = [], offs = [], dead = false;
    var bind = function (o, k) { var v = o[k]; return typeof v === 'function' ? v.bind(o) : v; };
    var sdoc = new Proxy(doc0, {
      get: function (t, k) {
        switch (k) {
          case 'getElementById': return function (id) { return rootEl.querySelector('#' + (root.CSS && CSS.escape ? CSS.escape(id) : id)); };
          case 'querySelector': return function (s) { return rootEl.querySelector(s); };
          case 'querySelectorAll': return function (s) { return rootEl.querySelectorAll(s); };
          case 'body': case 'documentElement': return rootEl;
          case 'addEventListener': return function (type, fn, o) {
            if (type === 'DOMContentLoaded' || type === 'readystatechange') { var id = setTimeout(function () { if (!dead) fn({ type: type }); }, 0); timers.push(id); return; }
            t.addEventListener(type, fn, o); offs.push(function () { t.removeEventListener(type, fn, o); });
          };
          case 'removeEventListener': return function (type, fn, o) { t.removeEventListener(type, fn, o); };
          case 'readyState': return 'complete';
          default: return bind(t, k);
        }
      }
    });
    var stub = { postMessage: function () {} };
    var swin = new Proxy(root, {
      get: function (t, k) {
        switch (k) {
          case 'parent': case 'top': return stub;
          case 'document': return sdoc;
          case 'addEventListener': return function (type, fn, o) {
            if (type === 'load') { var id = setTimeout(function () { if (!dead) fn({ type: 'load' }); }, 0); timers.push(id); return; }
            t.addEventListener(type, fn, o); offs.push(function () { t.removeEventListener(type, fn, o); });
          };
          case 'removeEventListener': return function (type, fn, o) { t.removeEventListener(type, fn, o); };
          default: return bind(t, k);
        }
      },
      set: function (t, k, v) { t[k] = v; return true; }
    });
    var sloc = opts.hash === false ? { hash: '', href: '', pathname: '', search: '' } : root.location;
    var shist = opts.hash === false ? { replaceState: function () {}, pushState: function () {} } : root.history;
    var box = {
      document: sdoc, window: swin, parent: stub, top: stub, self: swin, location: sloc, history: shist,
      setTimeout: function (f, ms) { var a = [].slice.call(arguments, 2), id = root.setTimeout(function () { if (!dead) f.apply(null, a); }, ms); timers.push(id); return id; },
      clearTimeout: function (id) { root.clearTimeout(id); },
      setInterval: function (f, ms) { var a = [].slice.call(arguments, 2), id = root.setInterval(function () { if (!dead) f.apply(null, a); }, ms); timers.push(id); return id; },
      clearInterval: function (id) { root.clearInterval(id); },
      requestAnimationFrame: function (f) { var id = root.requestAnimationFrame(function (t) { if (!dead) f(t); }); rafs.push(id); return id; },
      cancelAnimationFrame: function (id) { root.cancelAnimationFrame(id); },
      addEventListener: swin.addEventListener, removeEventListener: swin.removeEventListener,
      dispose: function () { dead = true; timers.forEach(function (i) { root.clearTimeout(i); root.clearInterval(i); }); rafs.forEach(function (i) { root.cancelAnimationFrame(i); }); offs.forEach(function (f) { try { f(); } catch (e) {} }); timers = []; rafs = []; offs = []; }
    };
    return box;
  }
  var NAMES = ['document', 'window', 'parent', 'top', 'self', 'location', 'history', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'addEventListener', 'removeEventListener'];
  function run(code, box) {
    try { Function.apply(null, NAMES.concat(['"use strict";\n' + code])).apply(null, NAMES.map(function (n) { return box[n]; })); }
    catch (e) { if (root.console) console.error('[usage-page]', e); }
  }

  /* ── 애니메이션 한 개를 자리(slot)에 올린다 ──────────────────────────── */
  var cur = null;   // { slot, box, style }
  function stop() {
    if (!cur) return;
    cur.box.dispose();
    if (cur.style && cur.style.parentNode) cur.style.parentNode.removeChild(cur.style);
    if (cur.slot) { cur.slot.textContent = ''; cur.slot.removeAttribute('data-on'); }
    cur = null;
  }
  function baseOf(slot) {
    var nu = slot.closest('.nu');
    return (nu && nu.getAttribute('data-base')) || root.location.href;
  }
  function play(slot) {
    if (!slot) return Promise.resolve();
    stop();
    var src = slot.getAttribute('data-an'); if (!src) return Promise.resolve();
    var url = new URL(src, baseOf(slot)).href;
    var token = {}; slot.__tok = token;
    return fetchDoc(url).then(function (d) {
      if (slot.__tok !== token) return;
      var name = (src.split('/').pop().split('?')[0] || 'an').replace(/\.html$/, '').replace(/[^\w-]/g, '');
      var scope = '.an-' + name;
      var css = Array.prototype.map.call(d.querySelectorAll('style:not([data-standalone])'), function (s) { return s.textContent; }).join('\n');
      var style = doc0.createElement('style'); style.setAttribute('data-an-style', name);
      try { style.textContent = scopeCss(css, scope, 'an-' + name + '-'); } catch (e) { style.textContent = ''; }
      doc0.head.appendChild(style);
      var wrap = doc0.createElement('div'); wrap.className = 'an an-' + name + ' emb';
      var scripts = [];
      Array.prototype.forEach.call(d.body.childNodes, function (n) {
        if (n.nodeType === 1 && n.tagName === 'SCRIPT') { if (!n.src) scripts.push(n.textContent); return; }
        wrap.appendChild(doc0.importNode(n, true));
      });
      Array.prototype.forEach.call(wrap.querySelectorAll('script'), function (s) { if (!s.src) scripts.push(s.textContent); s.parentNode.removeChild(s); });
      slot.textContent = ''; slot.appendChild(wrap); slot.setAttribute('data-on', '1');
      var box = makeBox(wrap, { hash: false });
      cur = { slot: slot, box: box, style: style };
      scripts.forEach(function (c) { run(c, box); });
    }).catch(function (e) {
      if (slot.__tok === token) slot.innerHTML = '<p class="an-err">애니메이션을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.</p>';
      if (root.console) console.error('[usage-page]', e);
    });
  }

  /* ── 문서(.nu)를 desktop 화면에 바로 넣는다 ─────────────────────────── */
  function absUrls(el, base) {
    Array.prototype.forEach.call(el.querySelectorAll('img[src],source[src]'), function (n) {
      var v = n.getAttribute('src'); if (v && !/^(data:|https?:|\/)/.test(v)) n.setAttribute('src', new URL(v, base).href);
    });
  }
  var pageBox = null;
  function mount(host, url) {
    url = new URL(url || 'manual/naviweb-usage.html', root.location.href).href;
    return fetchDoc(url).then(function (d) {
      if (pageBox) { pageBox.dispose(); pageBox = null; }
      stop();
      var old = doc0.getElementById('nu-style'); if (old) old.parentNode.removeChild(old);
      var css = Array.prototype.map.call(d.querySelectorAll('style:not([data-standalone])'), function (s) { return s.textContent; }).join('\n');
      var st = doc0.createElement('style'); st.id = 'nu-style'; st.textContent = css; doc0.head.appendChild(st);
      var nu = doc0.importNode(d.querySelector('.nu'), true);
      nu.setAttribute('data-base', url); nu.classList.add('nu-emb');
      var scripts = [], panelAt = -1;
      Array.prototype.forEach.call(nu.querySelectorAll('script'), function (s) {
        if (s.src) { if (/naviweb-panel\.js/.test(s.getAttribute('src'))) panelAt = scripts.length; }
        else scripts.push(s.textContent);
        s.parentNode.removeChild(s);
      });
      /* 공통 안내 패널(naviweb-panel.css·js): 문서 안에 직접 넣는 방식이라 외부 파일을 따로 불러온다. 설정(앞)·패널 코드·초기화(뒤)는 한 덩어리로 실행한다 */
      var pcss = d.querySelector('link[href*="naviweb-panel.css"]');
      if (pcss && !doc0.getElementById('nv-panel-css')) { var lk = doc0.createElement('link'); lk.id = 'nv-panel-css'; lk.rel = 'stylesheet'; lk.href = new URL(pcss.getAttribute('href'), url).href; doc0.head.appendChild(lk); }
      absUrls(nu, url);
      host.textContent = ''; host.appendChild(nu);
      pageBox = makeBox(nu, { hash: false });
      var go = function (pjs) {
        if (pjs && panelAt >= 1) { scripts.splice(panelAt - 1, 2, scripts[panelAt - 1] + '\n' + pjs + '\n' + (scripts[panelAt] || '')); }
        scripts.forEach(function (c) { run(c, pageBox); });
      };
      if (panelAt >= 1) {
        var psrc = new URL(nu.ownerDocument && d.querySelector('script[src*="naviweb-panel.js"]') ? d.querySelector('script[src*="naviweb-panel.js"]').getAttribute('src') : 'naviweb-panel.js', url).href;
        return root.fetch(psrc).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }).then(function (t) { go(t); return nu; });
      }
      go('');
      return nu;
    });
  }
  function unmount() { if (pageBox) { pageBox.dispose(); pageBox = null; } stop(); }

  root.NaviUsage = { mount: mount, unmount: unmount, play: play, stop: stop, _scopeCss: scopeCss };
})(window);
