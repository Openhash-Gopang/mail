/* ═════════════════════════════════════════════════════════════════
   butterfly-landing.js — 첫 화면 제목("나만의 AI, 나비")의 '나비' 글자 위에 나비가 날아와 앉는 애니메이션 (2026-11-11 신설)
   · 나비 로고(icons/nb-*.png: 앞 날개·뒤 날개·몸통)를 조각으로 나눠, 두 날개가 몸통 쪽 한 점을 축으로 팔랑입니다.
   · 상단의 임의 지점에서 작고 흐릿하게 나타나 → 다가오며 앉은 크기로 커지고 → 아무 곳에나 앉습니다('나'만의 AI, 글자 위 · '나비' 글자 위 · 입력 필드 윗선 중 임의, 2026-12-12). 앉은 뒤에는 날개를 천천히 젓습니다.
   · 페이지를 연 뒤 이 화면이 처음 보일 때 한 번 날아오고, 이후 화면을 오가면 이미 앉은 모습으로 보입니다.
   · 문구가 다른 모드(캠페인·판결 등)로 바뀌거나 화면이 안 보이면 숨기고 멈춥니다(CPU 사용 없음).
   · 움직임 줄이기(prefers-reduced-motion)를 켠 기기에서는 날갯짓 없이 앉은 모습만 보여 줍니다.
   ═════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var TITLE_TEXTS = ['나만의 AI, 나비', '무엇을 도와드릴까요?'];   // 기본 화면 · 기관 선택 화면
  var TOTAL = 6200, S0 = 100, raf = 0, bf = null, lb = null, lf = null, started = false, running = false;
  var landT = Math.random(), startR = { x: Math.random(), y: Math.random() };
  var facing = 1, flipS = 1, fromRight = false, phase = 0, rot = 0, el = 0, last = 0, px = null, py = null, fo = null, pts = null, S = 70;
  var wb = null, wbOn = false;   // '나비란?' 버튼(2026-12-12)
  var mq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeIO(t) { return 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1)); }

  function titleEl() { return document.querySelector('#cmp-landing .chat-landing-title'); }
  function active() {
    var t = titleEl();
    if (!t || document.hidden) return false;
    if (TITLE_TEXTS.indexOf(String(t.textContent).trim()) < 0) return false;
    var tab = document.getElementById('tab-compose');
    if (!tab || !tab.classList.contains('active')) return false;
    var r = t.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && t.offsetParent !== null;
  }
  function build() {
    if (bf) return;
    var st = document.createElement('style');
    st.textContent = '#nb-bf{position:fixed;left:0;top:0;z-index:30;pointer-events:none;opacity:0;will-change:transform;filter:drop-shadow(0 3px 3px rgba(0,0,0,.16))}' +
      '#nb-bf img{position:absolute;inset:0;width:100%;height:100%;display:block;will-change:transform;transform-origin:61% 65%}';
    document.head.appendChild(st);
    bf = document.createElement('div'); bf.id = 'nb-bf'; bf.setAttribute('aria-hidden', 'true');
    bf.innerHTML = '<img id="nb-lb" alt="" src="icons/nb-wing-back.png"><img id="nb-lf" alt="" src="icons/nb-wing-front.png"><img alt="" src="icons/nb-body.png">';
    document.body.appendChild(bf);
    lb = document.getElementById('nb-lb'); lf = document.getElementById('nb-lf');
    buildWhat();
  }

  // ── '나비란?' 버튼(2026-12-12, 주피터 지시) ──
  // 날아오는 동안은 나비 바로 위를 따라오는 아주 작은 사각형, 나비가 자리에 앉으면 반짝이는 효과와 함께 버튼으로 커진다. 누르면 '나비에게 지시하세요' 안내 페이지.
  function buildWhat() {
    if (wb) return;
    var st = document.createElement('style');
    st.textContent =
      '#nb-what{position:fixed;left:0;top:0;z-index:31;pointer-events:none;visibility:hidden;will-change:transform}' +
      '#nb-what.vis{visibility:visible}#nb-what.on{pointer-events:auto}' +
      '#nb-what button{--sx:.1;--sy:.2;position:relative;display:flex;align-items:center;justify-content:center;width:84px;height:42px;margin:0;padding:0;border:2px solid #4285f4;border-radius:12px;' +
        'background:#fff;color:#1f1f1f;font:inherit;font-size:14px;font-weight:700;line-height:1;white-space:nowrap;cursor:pointer;transform-origin:50% 100%;transform:scale(var(--sx),var(--sy));top:0;box-shadow:0 6px 10px -2px rgba(20,40,90,.28),0 2px 3px rgba(20,40,90,.18),inset 0 -3px 4px -1px rgba(66,133,244,.22),inset 0 2px 2px #fff;transition:box-shadow .15s,top .12s}' +
      '#nb-what.on button{animation:nbPop .64s cubic-bezier(.2,1.3,.4,1) both}' +
      '#nb-what.on button:hover{top:-1px;box-shadow:0 9px 14px -3px rgba(20,40,90,.32),0 3px 5px rgba(20,40,90,.2),0 0 0 4px rgba(66,133,244,.2),inset 0 -3px 4px -1px rgba(66,133,244,.22),inset 0 2px 2px #fff}' +
      '#nb-what.on button:active{top:1px;box-shadow:0 2px 4px -1px rgba(20,40,90,.3),inset 0 2px 4px rgba(20,40,90,.16)}' +
      '#nb-what button:focus-visible{outline:2px solid #0b57d0;outline-offset:3px}' +
      '#nb-what .bd{position:absolute;top:-9px;right:-9px;width:22px;height:22px;border-radius:50%;background:#1a73e8;box-shadow:0 2px 4px rgba(20,40,90,.35),inset 0 1px 1px rgba(255,255,255,.45);display:flex;align-items:center;justify-content:center}#nb-what .bd svg{width:14px;height:14px;fill:#fff}' +
      '#nb-what .nb-sp{position:absolute;width:var(--z);height:var(--z);margin:calc(var(--z) / -2) 0 0 calc(var(--z) / -2);pointer-events:none;opacity:0;' +
        'background:linear-gradient(135deg,#fffbe0,#fbbc04);clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%);animation:nbSp .85s ease-out var(--d) both}' +
      '@keyframes nbPop{0%{transform:scale(var(--sx),var(--sy))}55%{transform:scale(1.1,1.1)}100%{transform:scale(1,1)}}' +
      '@keyframes nbSp{0%{opacity:0;transform:scale(.2) rotate(0)}35%{opacity:1;transform:scale(1.15) rotate(45deg)}100%{opacity:0;transform:scale(.4) rotate(120deg) translate(var(--tx),var(--ty))}}' +
      '@media (prefers-reduced-motion:reduce){#nb-what.on button{animation:none;transform:none}#nb-what .nb-sp{display:none}}';
    document.head.appendChild(st);
    wb = document.createElement('div'); wb.id = 'nb-what';
    wb.innerHTML = '<button type="button" title="나비란? — 나비에게 지시하세요 안내 보기" aria-label="나비란? 나비에게 지시하세요 안내 열기">나비란?<span class="bd"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v2h6.59L4 18.59 5.41 20 17 8.41V15h2V5z"/></svg></span></button>';
    document.body.appendChild(wb);
    var b = wb.firstChild, bw = b.offsetWidth || 100, bh = b.offsetHeight || 34;
    b.style.setProperty('--sx', (8 / bw).toFixed(3)); b.style.setProperty('--sy', (8 / bh).toFixed(3));   // 비행 중에는 8×8 사각형
    b.addEventListener('click', function () {
      if (typeof window._naviGuideOpen === 'function') window._naviGuideOpen();
      else if (typeof window._switchTab === 'function') window._switchTab('naviguide');
    });
  }
  function placeWhat(x, y, sc) {
    if (!wb) return;
    var bw = wb.offsetWidth, bh = wb.offsetHeight, W = window.innerWidth;
    var lx = clamp(x - bw / 2, 6, W - bw - 6), ty = y - S * sc * 0.52 - bh - (wbOn ? 4 : 2);
    wb.style.transform = 'translate3d(' + lx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0)';
  }
  function sparkle() {
    var bw = wb.offsetWidth, bh = wb.offsetHeight, made = [];
    for (var i = 0; i < 9; i++) {
      var sp = document.createElement('i'); sp.className = 'nb-sp';
      sp.style.left = (Math.random() * (bw + 24) - 12).toFixed(0) + 'px'; sp.style.top = (Math.random() * (bh + 16) - 10).toFixed(0) + 'px';
      sp.style.setProperty('--z', (8 + Math.random() * 8).toFixed(0) + 'px'); sp.style.setProperty('--d', (0.18 + Math.random() * 0.4).toFixed(2) + 's');
      sp.style.setProperty('--tx', ((Math.random() - 0.5) * 16).toFixed(0) + 'px'); sp.style.setProperty('--ty', (-4 - Math.random() * 12).toFixed(0) + 'px');
      wb.appendChild(sp); made.push(sp);
    }
    setTimeout(function () { made.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); }, 1700);
  }
  function land() { wbOn = true; wb.classList.add('on'); if (!(mq && mq.matches)) sparkle(); }

  // 앉을 곳: 페이지를 열 때마다 아무 곳이나 — '나'만의 AI 글자 · 'AI,' 글자 · '나비' 글자 · 입력 필드 윗선 (기본 화면이 아닐 때는 문구 위 임의 자리)
  var KINDS = ['navi', 'first', 'input'], kind = KINDS[Math.floor(Math.random() * KINDS.length)];
  function inputBox() {
    var ta = document.getElementById('cmp-input'), e = ta;
    for (var i = 0; e && i < 8; i++, e = e.parentElement) { var br = parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, w = e.getBoundingClientRect().width; if (br >= 16 && w > 300) return e; }
    return ta;
  }
  // 앉을 자리의 현재 위치(화면 기준)
  function geom() {
    var t = titleEl(), cs = getComputedStyle(t), fs = parseFloat(cs.fontSize) || 30;
    var lh = parseFloat(cs.lineHeight); if (!isFinite(lh)) lh = fs * 1.35;
    S = S0 * fs / 30;
    if (kind === 'input') {
      var ib = inputBox(), ir = ib && ib.getBoundingClientRect();
      if (ir && ir.width > 0 && ir.height > 0 && ir.top > 0) { var at = 0.1 + 0.8 * landT; return { x: ir.left + ir.width * at, y: ir.top + 2 - 0.361 * S * 0.72, top: ir.top + 2 }; }
    }
    var word = t.querySelector('.lt-navi');                                // 기본 화면
    if (word && kind === 'first') word = t.querySelector('.lt-term') || word;   // '나만의 AI,' 글자 위
    var rg = document.createRange(); rg.selectNodeContents(word || t);
    var tr = rg.getBoundingClientRect(), r = t.getBoundingClientRect();
    var left = tr.width > 0 ? tr.left : r.left, width = tr.width > 0 ? tr.width : r.width;
    var top = r.top + (lh - fs) / 2 - 1;                                  // 글자 윗선 근처
    if (word) top = tr.top > 0 || tr.height > 0 ? tr.top + (tr.height - fs) / 2 - 1 : top;
    var at01 = word ? 0.2 + 0.6 * landT : 0.08 + 0.84 * landT;
    return { x: left + width * at01, y: top - 0.361 * S * 0.72, top: top };
  }
  function buildPath(g) {
    tbl = null;
    var W = window.innerWidth, topMin = 64, avail = Math.max(g.top - topMin - 30, 60);
    var sx = W * (0.12 + 0.76 * startR.x), sy = topMin + avail * (0.05 + 0.2 * startR.y);
    var dir = sx < g.x ? -1 : 1; fromRight = dir > 0; var  ex = g.x + dir * 130 * (S / S0), fr = [0.2, 0.13, 0.22, 0.14];
    pts = [{ x: sx, y: sy }];
    for (var i = 1; i <= 4; i++) pts.push({ x: lerp(sx, ex, i / 5), y: topMin + avail * fr[i - 1] });
    pts.push({ x: g.x + dir * 90 * (S / S0), y: g.y - 105 * (S / S0) });
    pts.push({ x: g.x + dir * 30 * (S / S0), y: g.y - 48 * (S / S0) });
    pts.push({ x: g.x, y: g.y });
  }
  function cr(p0, p1, p2, p3, t) { var t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }
  function atRaw(u) {
    var n = pts.length - 1, f = clamp(u, 0, 0.99999) * n, i = Math.floor(f), t = f - i;
    var a = pts[Math.max(i - 1, 0)], b = pts[i], c = pts[i + 1], d = pts[Math.min(i + 2, n)];
    return { x: cr(a.x, b.x, c.x, d.x, t), y: cr(a.y, b.y, c.y, d.y, t) };
  }
  // 곡선 위를 '일정한 거리 간격'으로 가도록(길이 기준) 표를 만든다 — 점 사이 거리가 달라 속도가 끊기던 것을 없앤다
  var tbl = null;
  function mkTable() {
    tbl = [{ u: 0, l: 0 }]; var N = 300, prev = atRaw(0), L = 0;
    for (var i = 1; i <= N; i++) { var u = i / N, q = atRaw(u); L += Math.hypot(q.x - prev.x, q.y - prev.y); tbl.push({ u: u, l: L }); prev = q; }
  }
  function at(u) {
    if (!tbl) mkTable();
    var tot = tbl[tbl.length - 1].l, want = clamp(u, 0, 1) * tot, lo = 0, hi = tbl.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (tbl[m].l < want) lo = m; else hi = m; }
    var span = tbl[hi].l - tbl[lo].l, k = span > 0 ? (want - tbl[lo].l) / span : 0;
    return atRaw(lerp(tbl[lo].u, tbl[hi].u, k));
  }
  function pose(x, y, rotDeg, sc, o, sx, wide) {
    sx = sx == null ? 1 : sx;
    var fo2 = clamp(o, 0, 1), kw = 1 + (wide || 0);   // kw: 날갯짓 폭 배율. 날아오는 동안 최대 2배(2026-12-12), 앉으면 1배(원래 폭)
    lf.style.transform = 'rotate(' + (8 + (lerp(15, 1, fo2) - 8) * kw).toFixed(2) + 'deg)';
    lb.style.transform = 'scaleX(' + clamp(0.76 + (lerp(0.62, 0.9, fo2) - 0.76) * kw, 0.3, 1).toFixed(3) + ')';   // 뒷날개: 돌리지 않고 폭만 접었다 편다(그림의 잘린 가장자리가 앞날개 뒤에 계속 가려지도록)
    bf.style.width = bf.style.height = S + 'px';
    bf.style.transform = 'translate3d(' + (x - S / 2).toFixed(2) + 'px,' + (y - S / 2).toFixed(2) + 'px,0) rotate(' + rotDeg.toFixed(2) + 'deg) scale(' + (sc * sx).toFixed(3) + ',' + sc.toFixed(3) + ')';
  }

  function frame(now) {
    if (!active()) { running = false; if (bf) bf.style.opacity = 0; if (wb) wb.classList.remove('vis'); return; }       // 안 보이면 멈춤(다시 보이면 이어서)
    var dt = Math.min(now - last, 40); last = now; el += dt;
    var g = geom(); if (!pts) buildPath(g); else { var le = pts[pts.length - 1]; if (Math.abs(le.x - g.x) > 2 || Math.abs(le.y - g.y) > 2) tbl = null; pts[pts.length - 1] = { x: g.x, y: g.y }; }
    var u = easeIO(el / TOTAL), p = at(u);
    var near = smooth((el / TOTAL - 0.66) / 0.34), fl = 1 - near, sec = el / 1000;
    var sc = lerp(0.14, 0.72, Math.pow(clamp(el / TOTAL, 0, 1), 0.85)), k = sc / 0.72;
    var x = p.x + Math.sin(sec * 2.3) * 9 * fl * k;
    var y = p.y + Math.sin(sec * 3.1 + 1) * 3 * fl * k + Math.sin(phase) * 1.5 * fl * k;
    var vx = px == null ? 0 : (x - px) / Math.max(dt, 1) * 1000, vy = py == null ? 0 : (y - py) / Math.max(dt, 1) * 1000;
    px = x; py = y;
    var target = clamp(vx * 0.035, -22, 22) + clamp(vy * 0.02, -12, 12) * 0.5 + Math.sin(sec * 1.7) * 4 * fl - 4 * near;
    rot += (target - rot) * (1 - Math.exp(-dt / 140));
    var hz = lerp(2.6, 0.495, smooth(near * 1.1)), amp = lerp(1, 0.5, smooth(near * 1.1)), mean = lerp(0.48, 0.62, smooth(near));
    phase += dt / 1000 * hz * Math.PI * 2;
    var o = clamp(mean + 0.5 * amp * (Math.sin(phase) - 0.12 * Math.sin(2 * phase)), 0, 1);
    fo = fo == null ? o : fo + (o - fo) * (1 - Math.exp(-dt / 45));
    // 나비는 그림이 늘 오른쪽을 보므로, 진행 방향이 왼쪽이면 좌우를 뒤집어 갈 쪽을 보게 한다(속도 방향을 따라 부드럽게 돌아선다). 다 앉은 뒤에는 원래 오른쪽 모습.
    var face = el / TOTAL > 0.97 ? 1 : (vx > 30 ? 1 : vx < -30 ? -1 : facing);
    facing = face; flipS += (face - flipS) * (1 - Math.exp(-dt / 130));
    var flip = flipS;
    pose(x, y, rot, sc, fo, flip, fl);
    bf.style.opacity = smooth(el / 900).toFixed(2);
    if (!wbOn) {   // 날아오는 동안 사각형이 점점 커진다(8px → 버튼의 70%), 앉으면 land() 의 팝(살짝 커졌다 제 크기로)
      var gp = Math.pow(clamp(el / TOTAL / 0.985, 0, 1), 1.3), wbtn = wb.firstChild;
      wbtn.style.setProperty('--sx', lerp(8 / wb.offsetWidth, 0.7, gp).toFixed(3)); wbtn.style.setProperty('--sy', lerp(8 / wb.offsetHeight, 0.7, gp).toFixed(3));
    }
    if (!wbOn && el / TOTAL >= 0.985) land();
    placeWhat(x, y, sc); wb.style.opacity = bf.style.opacity; wb.classList.add('vis');
    raf = requestAnimationFrame(frame);
  }
  function resume() {
    if (running || !active()) return;
    build();
    if (mq && mq.matches) {                                  // 움직임 줄이기: 앉은 모습만
      var g = geom(); pose(g.x, g.y, -4, 0.72, 0.6); bf.style.opacity = 1; wbOn = true; wb.classList.add('on', 'vis'); wb.style.opacity = 1; placeWhat(g.x, g.y, 0.72); return;
    }
    running = true; last = performance.now();
    if (!started) { started = true; el = 0; phase = 0; rot = 0; px = py = null; fo = null; pts = null; bf.style.opacity = 0; }
    raf = requestAnimationFrame(frame);
  }
  function watch() {
    var t = titleEl();
    if (t) new MutationObserver(resume).observe(t, { childList: true, characterData: true, subtree: true });
    var tab = document.getElementById('tab-compose');
    if (tab) new MutationObserver(resume).observe(tab, { attributes: true, attributeFilter: ['class', 'data-mode'] });
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('resize', function () { pts = null; });
    window.addEventListener('hashchange', function () { setTimeout(resume, 50); });
    setInterval(resume, 1000);                               // 탭 전환 등 놓친 변화를 느슨하게 확인(멈춰 있을 때만 일을 한다)
    resume();
  }
  function init() { (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { setTimeout(watch, 400); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
