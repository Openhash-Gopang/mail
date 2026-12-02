/* 서류 허브: Play Console "작업 섹션 목록" 방식 — 큰 섹션 제목 · 그림 · 부제 · 설명 · "작업 보기" 칩(누르면 링크 목록이 펼쳐진다).
   각 링크는 기존 허브 동작(data-hub-act)을 그대로 쓴다. */
(function () {
  'use strict';
  var C1 = '#0B57D0', C2 = '#C2E7FF', C3 = '#D3E3FD';
  var ART = {
    write: '<svg viewBox="0 0 160 120" aria-hidden="true"><rect x="38" y="14" width="76" height="96" rx="8" fill="#fff" stroke="' + C1 + '" stroke-width="3"/><rect x="50" y="30" width="40" height="6" rx="3" fill="' + C3 + '"/><rect x="50" y="46" width="52" height="6" rx="3" fill="' + C3 + '"/><rect x="50" y="62" width="30" height="6" rx="3" fill="' + C3 + '"/><path d="M96 98l8-24 20-20 12 12-20 20z" fill="' + C2 + '" stroke="' + C1 + '" stroke-width="3" stroke-linejoin="round"/></svg>',
    form: '<svg viewBox="0 0 160 120" aria-hidden="true"><rect x="22" y="30" width="116" height="76" rx="10" fill="' + C3 + '"/><rect x="34" y="18" width="92" height="76" rx="8" fill="#fff" stroke="' + C1 + '" stroke-width="3"/><path d="M80 18v-4a8 8 0 0 1 16 0v4" fill="none" stroke="' + C1 + '" stroke-width="3"/><circle cx="52" cy="40" r="5" fill="' + C2 + '" stroke="' + C1 + '" stroke-width="2"/><rect x="64" y="37" width="44" height="6" rx="3" fill="' + C3 + '"/><circle cx="52" cy="62" r="5" fill="' + C2 + '" stroke="' + C1 + '" stroke-width="2"/><rect x="64" y="59" width="36" height="6" rx="3" fill="' + C3 + '"/></svg>',
    box: '<svg viewBox="0 0 160 120" aria-hidden="true"><path d="M30 52h100v52a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8z" fill="' + C3 + '" stroke="' + C1 + '" stroke-width="3" stroke-linejoin="round"/><path d="M24 36h112v16H24z" fill="' + C2 + '" stroke="' + C1 + '" stroke-width="3" stroke-linejoin="round"/><rect x="66" y="68" width="28" height="8" rx="4" fill="#fff" stroke="' + C1 + '" stroke-width="2"/></svg>'
  };
  var SECS = [
    { id: 'write', art: 'write', h: '서류 작성', sub: '말로 설명하면 나비가 작성합니다', d: '필요한 서류의 이름이나 상황을 말씀해 주세요. 나비가 서류를 만들고, 작성하는 동안 법령 준수 여부를 함께 확인합니다.',
      links: [['new-doc', '서류 작성하기', '새 서류를 말로 시작합니다'], ['othersite', '다른 사이트에 입력', '종이 서류 사진이나 메모를 다른 사이트 입력 칸에 옮겨 적습니다']] },
    { id: 'forms', art: 'form', h: '양식', sub: '자주 쓰는 양식을 한곳에', d: '자주 쓰는 양식은 이 기기에 보관됩니다. 누르면 바로 열리고, 서류를 쓰는 중에도 "양식함에 담기"로 추가할 수 있습니다.',
      links: [['forms', '양식함 열기', '보관한 양식 목록']] },
    { id: 'mine', art: 'box', h: '내 서류', sub: '작성·제출한 서류 기록', d: '서류는 이 기기에만 보관됩니다. 같은 이름의 작성·제출 이력은 한 줄로 합쳐 보여 줍니다. 아래 목록에서 찾아 열 수 있습니다.',
      links: [['#hub-docs', '내 서류 목록으로 이동', '검색·정렬은 목록 위에서']] }
  ];
  function build() {
    var tab = document.getElementById('tab-docs'); if (!tab || document.getElementById('nw-secs')) return;
    var card = tab.querySelector('.card'); var wrap = document.createElement('div'); wrap.id = 'nw-secs';
    wrap.innerHTML = SECS.map(function (s, i) {
      return '<section class="nw-sec"><div class="nw-sec-art">' + ART[s.art] + '</div><div class="nw-sec-body"><h2>' + s.h + '</h2><div class="nw-sec-sub">' + s.sub + '</div><p>' + s.d + '</p>' +
        '<button type="button" class="nw-chip" aria-expanded="false" aria-controls="nw-l' + i + '">작업 보기<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg></button>' +
        '<ul class="nw-links" id="nw-l' + i + '" hidden>' + s.links.map(function (l) {
          var attr = l[0].charAt(0) === '#' ? 'data-nw-go="' + l[0] + '"' : 'data-hub-act="' + l[0] + '"';
          return '<li><button type="button" class="nw-link" ' + attr + '><span><b>' + l[1] + '</b><i>' + l[2] + '</i></span><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg></button></li>';
        }).join('') + '</ul></div></section>';
    }).join('');
    tab.insertBefore(wrap, card);
    wrap.addEventListener('click', function (e) {
      var c = e.target.closest('.nw-chip');
      if (c) { var ul = document.getElementById(c.getAttribute('aria-controls')), open = ul.hidden; ul.hidden = !open; c.setAttribute('aria-expanded', open ? 'true' : 'false'); return; }
      var g = e.target.closest('[data-nw-go]'); if (g) { var t = document.querySelector(g.getAttribute('data-nw-go')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
