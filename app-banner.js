/* app-banner.js — 나비웹 화면 맨 위 "앱 설치" 배너 (2026-12-06, 주피터 지시)
 *   · 데스크톱 앱·안드로이드 앱을 아직 설치하지 않았으면 naviweb.kr 을 열 때마다(새로 열 때마다) 보인다. 닫기(×)는 이번에 연 화면에서만 가린다 — 다음에 열면 다시 보인다.
 *   · 설치했으면 그 앱의 단추를 거두고, 둘 다 설치했으면 배너를 없앤다.
 *   · 설치 판별: ① 이 화면이 데스크톱 앱 안이다(사용자 에이전트 NaviwebDesktop/) ② 계정에 등록된 기기에 그 앱이 있다(chat-sync presence 의 app) ③ 이 브라우저가 전에 확인한 결과(localStorage 캐시)
 *   · 로그인 전에는 계정 기기를 알 수 없으므로 캐시만 본다. 순수 함수(_pure)는 Node 에서 시험한다. */
(function (root) {
  'use strict';
  var DESKTOP_URL = 'https://github.com/Openhash-Gopang/hondi/releases/download/desktop-latest/NaviwebDesktop-Setup.exe';
  var ANDROID_URL = '/install.html';
  var KD = 'navi_app_desktop', KA = 'navi_app_android';

  function inDesktopApp(ua) { return /NaviwebDesktop\//.test(String(ua || '')); }
  function isWindows(ua) { return /Windows NT/.test(String(ua || '')); }
  function isMobile(ua) { return /Android|iPhone|iPad|Mobile/i.test(String(ua || '')); }
  /** 설치 여부 판정. s = { ua, flags: { desktop, android }, devices: [{ app }] } → { desktop, android } (true = 설치됨) */
  function installed(s) {
    s = s || {}; var f = s.flags || {}, d = Array.isArray(s.devices) ? s.devices : [];
    return {
      desktop: inDesktopApp(s.ua) || !!f.desktop || d.some(function (x) { return x && x.app === 'desktop'; }),
      android: !!f.android || d.some(function (x) { return x && x.app === 'android'; }),
    };
  }
  /** 보일 단추. 데스크톱 설치 파일은 Windows 만 있으므로 다른 운영체제에서는 데스크톱 단추를 두지 않는다. */
  function plan(inst, ua) {
    return { desktop: !inst.desktop && isWindows(ua) && !isMobile(ua), android: !inst.android };
  }

  function ls() { try { return root.localStorage; } catch (e) { return null; } }
  function readFlags() { var s = ls(); try { return { desktop: s && s.getItem(KD) === '1', android: s && s.getItem(KA) === '1' }; } catch (e) { return {}; } }
  function saveFlags(inst) { var s = ls(); try { if (s) { if (inst.desktop) s.setItem(KD, '1'); if (inst.android) s.setItem(KA, '1'); } } catch (e) { /* 저장 불가 */ } }

  var S = { el: null, closed: false, devices: [], ua: '' };
  var CSS = '#app-banner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:8px 16px 8px 64px;background:#E8F0FE;color:#1b2733;border-bottom:1px solid #C5D7F5;font-size:14px;line-height:1.4}'
    + '#app-banner .ab-txt{flex:1 1 320px;min-width:0}#app-banner .ab-txt b{font-weight:700}#app-banner .ab-txt span{color:#3b4a5c}'
    + '#app-banner .ab-btns{display:flex;gap:8px;flex-wrap:wrap}'
    + '#app-banner .ab-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:4px;background:#1a73e8;color:#fff;text-decoration:none;font-weight:600;font-size:13.5px;border:0;cursor:pointer;font-family:inherit}'
    + '#app-banner .ab-btn:hover{background:#1765cc}#app-banner .ab-btn.alt{background:#fff;color:#1a73e8;border:1px solid #1a73e8}#app-banner .ab-btn.alt:hover{background:#f1f6fe}'
    + '#app-banner .ab-x{border:0;background:transparent;color:#3b4a5c;font-size:22px;line-height:1;width:32px;height:32px;border-radius:50%;cursor:pointer}#app-banner .ab-x:hover{background:rgba(0,0,0,.08)}'
    + '@media print{#app-banner{display:none}}';
  function ensure() {
    var D = root.document; if (!D || !D.body) return null;
    if (!D.getElementById('app-banner-style')) { var st = D.createElement('style'); st.id = 'app-banner-style'; st.textContent = CSS; D.head.appendChild(st); }
    if (S.el && S.el.isConnected) return S.el;
    var el = D.createElement('div'); el.id = 'app-banner'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', '나비웹 앱 설치 안내');
    el.innerHTML = '<div class="ab-txt"><b>나비웹을 앱으로 쓰세요.</b> <span class="ab-why"></span></div><div class="ab-btns"></div><button type="button" class="ab-x" aria-label="배너 닫기" title="닫기 — 다음에 열면 다시 보입니다">×</button>';
    el.querySelector('.ab-x').addEventListener('click', function () { S.closed = true; el.hidden = true; });
    var pull = D.getElementById('hd-pull'); D.body.insertBefore(el, pull ? pull.nextSibling : D.body.firstChild);
    S.el = el; return el;
  }
  function link(text, href, alt, dl) {
    var a = root.document.createElement('a'); a.className = 'ab-btn' + (alt ? ' alt' : ''); a.href = href; a.textContent = text;
    if (dl) a.setAttribute('download', ''); else { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }
  function render() {
    var ua = S.ua, inst = installed({ ua: ua, flags: readFlags(), devices: S.devices }); saveFlags(inst);
    var p = plan(inst, ua), el = ensure(); if (!el) return p;
    if (!p.desktop && !p.android) { el.remove(); S.el = null; return p; }   // 둘 다 설치했거나 설치할 수 없는 환경 — 배너를 없앤다
    var why = []; if (p.desktop) why.push('PC 앱: 폰과 실시간 연동, 자동 갱신'); if (p.android) why.push('안드로이드 앱: 지문으로 로그인·결제 승인');
    el.querySelector('.ab-why').textContent = why.join(' · ');
    var box = el.querySelector('.ab-btns'); box.textContent = '';
    if (p.desktop) box.appendChild(link('데스크톱 앱 설치 (Windows)', DESKTOP_URL, false, true));
    if (p.android) box.appendChild(link('안드로이드 앱 설치', ANDROID_URL, !!p.desktop, false));
    el.hidden = S.closed; return p;
  }
  /** 로그인한 계정의 기기 목록을 받아 설치 여부를 갱신한다(chat-sync 의 fetchDevices). 실패하면 캐시 판정을 그대로 쓴다. */
  function refreshDevices() {
    var C = root.ChatSync; if (!C || typeof C.fetchDevices !== 'function') return Promise.resolve();
    return C.fetchDevices().then(function (list) { S.devices = list || []; render(); }, function () { /* 로그인 전 등 */ });
  }
  function start() {
    S.ua = (root.navigator && root.navigator.userAgent) || '';
    render();
    refreshDevices();
    root.addEventListener('focus', function () { refreshDevices(); });
    // 로그인이 끝나는 순간(토큰이 생김)에도 한 번 더 본다
    var n = 0, t = setInterval(function () { n++; if (n > 20) { clearInterval(t); return; } if (root.KAuth && root.KAuth.getToken && root.KAuth.getToken()) { clearInterval(t); refreshDevices(); } }, 3000);
  }
  var API = { start: start, render: render, refresh: refreshDevices, DESKTOP_URL: DESKTOP_URL, ANDROID_URL: ANDROID_URL, _pure: { inDesktopApp: inDesktopApp, isWindows: isWindows, isMobile: isMobile, installed: installed, plan: plan } };
  root.NaviAppBanner = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else if (root.document) { if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start); else start(); }
})(typeof window !== 'undefined' ? window : globalThis);
