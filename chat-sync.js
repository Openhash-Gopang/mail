/* ═════════════════════════════════════════════════════════════════
   chat-sync.js — 폰↔PC 대화 동기화·원격 실행 (2026-12-05, 주피터 지시: "폰으로 지시한 사항이 PC에서 실행되도록")
   서버: hondi-proxy 의 /chat/sync/* (hondi 저장소 src/worker/chat-sync-handler.js). 계정별 암호화, 전화번호 로그인 필수.
   - 폰(webapp.html): ChatSync.sendToPc(text) 로 지시를 올리고, 진행·승인 요청·결과를 카드로 본다. 로그인·결제·제출 같은 단계의 승인은 폰에서만 한다.
   - PC(desktop.html): 켜져 있는 동안 대기열을 보다가 화면이 한가하면(host.idle) 지시를 가져가 홈 대화창에 입력한 것처럼 실행한다(host.send).
       확인을 묻는 단계(승인 단추)가 나오면 실행을 멈추고 폰에 승인을 요청한다. 폰이 승인하면 이어 가고, 거절·취소하면 멈춘다.
   - PC 가 꺼져 있으면 폰은 지시를 올릴 수 없다(밀어 두었다가 나중에 실행하지 않는다). 가져가지 않은 지시는 10분 뒤 만료된다.
   - 대화 기록: 기기마다 자기 대화를 올리고(logAdd), 다른 기기의 대화를 받아 보여 준다(host.onLog). 합치는 일은 이 파일이 한다.
   host 계약(start 옵션: kind, label, host, getToken — getToken 은 KAuth 가 없는 화면(폰 앱)에서 로그인 토큰을 돌려주는 함수)
     공통  : { kind: 'pc' | 'phone', label }
     PC    : idle() → boolean · send(text) → Promise<{reply, needsApproval}> · approve() → Promise<{reply, needsApproval}> · reject() · toast(text)
     폰    : render(cmds) 지시 목록이 바뀔 때 · onLog(entries) 다른 기기의 새 대화 · onPc(online) PC 켜짐 여부가 바뀔 때 · onReset() PC 가 대화를 새로 시작했을 때(폰 화면의 PC 대화를 비운다)
   순수 함수(_pure)는 DOM 없이 Node 에서 시험한다.
   ═════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var MIN = 60000, DKEY = 'navi_chat_sync_device_v1', QUEUE_TTL = 10 * 60000, MAX_STEPS = 8, APPROVAL_WAIT = 15 * 60000, QUIET_MS = 10 * 60000, MARK = '\u0001session-start';
  var LABEL = { queued: 'PC 가 가져가기를 기다리는 중', running: 'PC 에서 실행 중', waiting_approval: '승인을 기다리는 중', done: 'PC 가 마쳤습니다', failed: '실행하지 못했습니다', cancelled: '중단했습니다', expired: 'PC 가 가져가지 않아 만료되었습니다' };
  var ACTIVE = { queued: 1, running: 1, waiting_approval: 1 };

  // ── 순수 함수 ──────────────────────────────
  function rid(n, rnd) {
    var b = new Uint8Array(n); (rnd || function (a) { return root.crypto.getRandomValues(a); })(b);
    return Array.prototype.map.call(b, function (x) { return (x % 36).toString(36); }).join('');
  }
  /** 화면에 보일 상태: 대기 중인 지시는 10분이 지나면 만료로 본다(서버가 아직 기록하지 않았어도). */
  function viewStatus(c, now) { return c && c.status === 'queued' && now - c.created > QUEUE_TTL ? 'expired' : (c ? c.status : ''); }
  function isActive(c, now) { return !!ACTIVE[viewStatus(c, now)]; }
  /** 서버 응답(바뀐 지시 + 전체 id)을 캐시에 합친다. 새 객체를 돌려준다. */
  function mergeCmds(cache, resp) {
    var out = {}, keep = {}, i;
    (resp.ids || []).forEach(function (id) { keep[id] = 1; });
    Object.keys(cache || {}).forEach(function (id) { if (!resp.ids || keep[id]) out[id] = cache[id]; });
    (resp.cmds || []).forEach(function (c) { out[c.id] = c; });
    return out;
  }
  function sorted(cache) { return Object.keys(cache || {}).map(function (k) { return cache[k]; }).sort(function (a, b) { return b.created - a.created; }); }
  /** 이 PC 가 지금 가져갈 지시: 가장 오래된 대기 중 지시(지정한 PC 가 있으면 그 PC 만). */
  function pickQueued(cache, device, now) {
    var list = sorted(cache).filter(function (c) { return viewStatus(c, now) === 'queued' && (!c.target || c.target === device); });
    return list.length ? list[list.length - 1] : null;
  }
  /** 승인 단계의 종류 — 답의 끝부분 문구로 가늠한다(서버는 login·payment·submit·issue·other 만 받는다). */
  function approvalKind(text) {
    var t = String(text || '').slice(-400);
    if (/결제|납부|입금|송금|수수료|요금/.test(t)) return 'payment';
    if (/로그인|인증서|본인\s*확인|비밀번호/.test(t)) return 'login';
    if (/발급/.test(t)) return 'issue';
    if (/제출|출원|신청|접수|발송|보낼까요|보내/.test(t)) return 'submit';
    return 'other';
  }
  function summary(text, n) { var t = String(text || '').replace(/\s+/g, ' ').trim(); return t.length > (n || 100) ? t.slice(0, (n || 100) - 1) + '…' : t; }
  /** 다른 기기의 대화 중 아직 보여 주지 않은 항목을 시간순으로. devices = log_pull 응답의 devices. 시작 표식(MARK)은 항목이 아니라 건너뛴다. */
  function freshEntries(devices, me, seen, limit) {
    var out = [];
    (devices || []).forEach(function (d) {
      if (d.id === me || !d.entries) return;
      d.entries.forEach(function (e) { if (!seen[e.id] && !isMark(e)) out.push({ id: e.id, ts: e.ts, role: e.role, text: e.text, thread: e.thread, cmd: e.cmd, from: d.id }); });
    });
    out.sort(function (a, b) { return a.ts - b.ts; });
    return limit && out.length > limit ? out.slice(-limit) : out;
  }
  function isMark(e) { return !!e && e.role === 'system' && e.text === MARK; }
  /** PC 가 대화를 새로 시작한 가장 늦은 시각(PC 는 화면을 열 때마다 시작 표식을 올린다). 없으면 0. */
  function epochOf(devices, me) {
    var t = 0;
    (devices || []).forEach(function (d) { if (d.id === me || !d.entries) return; d.entries.forEach(function (e) { if (isMark(e) && e.ts > t) t = e.ts; }); });
    return t;
  }
  /**
   * 이 기기 화면에 보일 항목을 가린다.
   *  - 폰(kind 'phone'): PC 가 대화를 시작한 시각(epoch) 이후의 것만. PC 표식이 없으면(옛 PC 화면) 처음에는 최근 30분만.
   *  - PC(kind 'pc'): 화면을 새로 열 때(first)는 지난 기록을 되살리지 않는다. 그 뒤에는 폰에서 온 것만 보인다(다른 PC 의 대화는 그 PC 의 일).
   */
  function selectShown(all, o) {
    var out;
    if (o.kind === 'pc') {
      if (o.first) return [];
      out = all.filter(function (e) { return o.kindOf(e.from) !== 'pc'; });
    } else {
      out = all.filter(function (e) { return e.ts >= o.epoch; });
      if (o.first && !o.epoch) out = out.filter(function (e) { return o.now - e.ts <= FIRST_WINDOW; });
      if (o.first) out = out.slice(-40);
    }
    return out;
  }
  /** PC 화면이 새 지시를 받아도 되는가 — 대화가 비었거나 한동안 쓰지 않았을 때만(진행 중인 대화를 덮지 않는다). */
  function quietEnough(messageCount, lastActivity, now) { return messageCount === 0 || now - lastActivity >= QUIET_MS; }

  // ── 브라우저 쪽 ────────────────────────────
  var S = { getToken: null, devs: [], kind: '', label: '', host: null, cmds: {}, since: 0, pcOnline: false, account: '', timers: {}, running: false, logQ: [], seen: {}, known: {}, pcMode: false, started: false, busyPoll: false };
  function ls() { try { return root.localStorage; } catch (e) { return null; } }
  function token() { try { if (S.getToken) return S.getToken(); var K = root.KAuth; return K && K.getToken ? K.getToken() : null; } catch (e) { return null; } }
  function device() {
    var st = ls(), d = '';
    try { d = (st && st.getItem(DKEY)) || ''; } catch (e) { d = ''; }
    if (/^[a-z0-9]{12,40}$/.test(d)) return d;
    d = rid(16); try { st && st.setItem(DKEY, d); } catch (e) { /* 저장할 수 없으면 이번 방문에서만 */ }
    return d;
  }
  var DEV = null; function dev() { return DEV || (DEV = device()); }
  function api() { return String(root.TASK_SYNC_API || 'https://hondi-proxy.tensor-city.workers.dev') + '/chat/sync/'; }
  function call(op, body) {
    var t = token();
    if (!t) return Promise.reject(Object.assign(new Error('로그인이 필요합니다.'), { code: 'LOGIN_REQUIRED' }));
    return root.fetch(api() + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, body, { v: 2, phone_verify_token: t })) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j.ok) throw Object.assign(new Error(j.message || 'HTTP ' + r.status), { code: j.code || 'HTTP_' + r.status });
          return j;
        });
      });
  }
  function hostCall(name, a) { try { var h = S.host; if (h && typeof h[name] === 'function') return h[name](a); } catch (e) { /* 화면 쪽 오류가 동기화를 멈추지 않게 */ } }

  function presence() {
    if (!token()) return Promise.resolve();
    return call('presence', { device: dev(), kind: S.kind, label: S.label, app: S.app || '' }).then(function (r) { S.account = r.account || S.account; S.devs = r.devices || S.devs; }).catch(function () {});
  }
  /** 지시 목록을 새로 읽는다(바뀐 것만). 바뀌면 host.render(폰)를 부른다. */
  function refresh() {
    if (!token()) return Promise.resolve(false);
    return call('cmd_list', { since: S.since }).then(function (r) {
      var before = JSON.stringify(S.cmds), pc = !!r.pcOnline;
      S.cmds = mergeCmds(S.cmds, r); if (r.maxTs > S.since) S.since = r.maxTs;
      if (pc !== S.pcOnline) { S.pcOnline = pc; hostCall('onPc', pc); }
      var changed = before !== JSON.stringify(S.cmds);
      if (changed) hostCall('render', sorted(S.cmds));
      return changed;
    }).catch(function () { return false; });
  }

  // ── 폰: 지시 올리기·승인·취소 ───────────────
  function sendToPc(text) {
    return call('cmd_put', { device: dev(), text: text }).then(function (r) {
      S.cmds[r.cmd.id] = r.cmd; hostCall('render', sorted(S.cmds)); poll(1500); return r.cmd;
    });
  }
  function decide(id, approvalId, decision) {
    return call('cmd_decide', { device: dev(), id: id, approval: approvalId, decision: decision }).then(function (r) { S.cmds[id] = r.cmd; hostCall('render', sorted(S.cmds)); poll(1500); return r.cmd; });
  }
  function cancel(id) {
    return call('cmd_cancel', { device: dev(), id: id }).then(function (r) { S.cmds[id] = r.cmd; hostCall('render', sorted(S.cmds)); return r.cmd; });
  }

  // ── PC: 가져가 실행 ────────────────────────
  function report(id, body) { return call('cmd_update', Object.assign({ device: dev(), id: id }, body)); }
  function waitDecision(id, approvalId) {
    var t0 = Date.now();
    return new Promise(function (resolve) {
      (function look() {
        refresh().then(function () {
          var c = S.cmds[id];
          if (!c || c.status === 'cancelled') return resolve('reject');
          if (c.status === 'running' && c.approval && c.approval.id === approvalId && c.approval.decision === 'approve') return resolve('approve');
          if (Date.now() - t0 > APPROVAL_WAIT) return resolve('timeout');
          setTimeout(look, 3000);
        });
      })();
    });
  }
  function execute(cmd) {
    var h = S.host, step = 0;
    hostCall('toast', '📱 폰 지시를 실행합니다: ' + summary(cmd.text, 40));
    function loop(r) {
      if (++step > MAX_STEPS) return report(cmd.id, { status: 'failed', result: '단계가 너무 많아 멈췄습니다.' });
      if (!r.needsApproval) return report(cmd.id, { status: 'done', result: r.reply || '(답이 비어 있습니다)' });
      return report(cmd.id, { status: 'waiting_approval', note: '승인 요청', approval: { kind: approvalKind(r.reply), title: summary(r.reply, 100), detail: String(r.reply || '').slice(-500) } })
        .then(function (u) { return waitDecision(cmd.id, u.cmd.approval.id); })
        .then(function (d) {
          if (d === 'approve') return h.approve().then(loop);
          hostCall('reject');
          return d === 'timeout' ? report(cmd.id, { status: 'failed', result: '승인을 받지 못해 멈췄습니다.' }) : null;
        });
    }
    return Promise.resolve(h.send(cmd.text)).then(loop).catch(function (e) {
      return report(cmd.id, { status: 'failed', result: '실행하지 못했습니다: ' + summary(e && e.message, 120) }).catch(function () {});
    });
  }
  function maybeRun() {
    if (S.kind !== 'pc' || S.running || !S.host || !token()) return;
    var ok = false; try { ok = !!S.host.idle(); } catch (e) { ok = false; }
    if (!ok) return;
    var c = pickQueued(S.cmds, dev(), Date.now()); if (!c) return;
    S.running = true;
    call('cmd_claim', { device: dev(), id: c.id }).then(function (r) { S.cmds[c.id] = r.cmd; return execute(r.cmd); })
      .catch(function () { /* 다른 PC 가 먼저 가져갔거나 만료 — 다음 확인 때 목록이 바뀐다 */ })
      .then(function () { S.running = false; refresh(); });
  }

  // ── 대화 기록 ──────────────────────────────
  var flushT = null;
  function logAdd(role, text, cmdId) {
    if (!S.started || !text) return;
    var e = { id: rid(16), ts: Date.now(), role: role, text: String(text).slice(0, 8000), thread: 'home' };
    if (cmdId) e.cmd = cmdId;
    S.seen[e.id] = 1; S.logQ.push(e);
    if (!flushT) flushT = setTimeout(flush, 1500);
  }
  function flush() {
    flushT = null;
    if (!S.logQ.length || !token()) return;
    var batch = S.logQ.slice(0, 100); S.logQ = S.logQ.slice(100);
    call('log_push', { device: dev(), entries: batch, account: S.account || undefined }).catch(function () { S.logQ = batch.concat(S.logQ).slice(-300); });
    if (S.logQ.length) flushT = setTimeout(flush, 1500);
  }
  var FIRST_WINDOW = 30 * MIN;
  function deviceLabel(id) {
    var d = S.devs.filter(function (x) { return x.id === id; })[0];
    return d ? (d.kind === 'phone' ? '📱 ' : '💻 ') + (d.label || (d.kind === 'phone' ? '폰' : 'PC')) : '다른 기기';
  }
  function pullLog() {
    if (!token()) return Promise.resolve();
    return call('log_pull', { known: S.known }).then(function (r) {
      var me = dev(), first = S.firstPull !== false, now = Date.now(), epoch = epochOf(r.devices, me);
      var all = freshEntries(r.devices, me, S.seen, 0);
      S.firstPull = false;
      (r.devices || []).forEach(function (d) { if (d.entries || d.unchanged) S.known[d.id] = d.ts; });
      all.forEach(function (e) { S.seen[e.id] = 1; });
      // 폰: PC 가 대화를 새로 시작했으면(화면 새로 고침 등) 폰 화면의 PC 대화도 같이 비운다(처음 열 때는 비울 것이 없다)
      if (S.kind === 'phone' && epoch > (S.epoch || 0)) { if (!first) hostCall('onReset', epoch); S.epoch = epoch; }
      var shown = selectShown(all, { kind: S.kind, first: first, epoch: S.epoch || 0, now: now, kindOf: function (id) { var d = S.devs.filter(function (x) { return x.id === id; })[0]; return d ? d.kind : ''; } });
      shown.forEach(function (e) { e.label = deviceLabel(e.from); });
      if (shown.length) hostCall('onLog', shown);
    }).catch(function () {});
  }

  // ── 주기 ───────────────────────────────────
  function anyActive() { return sorted(S.cmds).some(function (c) { return isActive(c, Date.now()); }); }
  var pollT = null;
  function poll(delay) { if (!S.started) return; if (pollT) clearTimeout(pollT); pollT = setTimeout(tick, delay == null ? nextDelay() : delay); }
  function nextDelay() {
    var hidden = !!(root.document && root.document.hidden);
    if (S.wsOpen) {   // 서버가 바뀔 때 바로 깨워 주므로 주기 확인은 안전망일 뿐이다
      if (S.kind === 'pc') return hidden ? 30000 : 10000;
      return anyActive() ? (hidden ? 30000 : 10000) : (hidden ? 60000 : 30000);
    }
    if (S.kind === 'pc') return hidden ? 15000 : 6000;
    return anyActive() ? (hidden ? 15000 : 3000) : (hidden ? 60000 : 15000);
  }

  // ── 즉시 깨우기(WebSocket) ─────────────────
  // hondi-proxy 의 /chat/sync/ws — 지시·승인·답·대화가 바뀌면 서버가 "바뀜" 신호만 보낸다(내용 없음). 받으면 바로 새로 읽는다.
  // 로그인 토큰은 주소가 아니라 Sec-WebSocket-Protocol(pvt.<base64url>)로 보낸다. 끊기면 2초부터 늘려 가며 다시 잇고, 그동안은 주기 확인으로 이어 간다.
  function wsRetry() { if (!S.started) return; var d = Math.min(30000, 2000 * Math.pow(2, S.wsTry || 0)); S.wsTry = (S.wsTry || 0) + 1; setTimeout(connectWs, d); }
  function onWake(op) {
    if (op === 'log_push') { pullLog(); return; }
    if (op === 'photo_req' || op === 'photo_put' || op === 'photo_cancel') { photoCheck(); return; }
    refresh().then(function () { if (S.kind === 'pc') maybeRun(); });
  }
  function connectWs() {
    if (S.ws || !S.started || !root.WebSocket) return;
    var t = token(); if (!t || !/^[\x20-\x7e]+$/.test(t)) { wsRetry(); return; }
    var ws;
    try { ws = new root.WebSocket(api().replace(/^http/, 'ws') + 'ws', ['pvt.' + root.btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')]); } catch (e) { wsRetry(); return; }
    S.ws = ws;
    ws.onopen = function () { S.wsOpen = true; S.wsTry = 0; poll(); };
    ws.onmessage = function (ev) { var m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m && m.t === 'wake' && m.device !== dev()) onWake(m.op); };
    ws.onclose = ws.onerror = function () { if (S.ws !== ws) return; S.ws = null; S.wsOpen = false; wsRetry(); };
  }
  var tickN = 0;
  function tick() {
    pollT = null; if (!S.started) return; tickN++;
    if (S.busyPoll) { poll(); return; }
    S.busyPoll = true;
    refresh().then(function () { if (S.kind === 'pc') maybeRun(); if (tickN % 4 === 0) return pullLog(); })
      .then(function () { S.busyPoll = false; poll(); }, function () { S.busyPoll = false; poll(); });
  }
  function start(opts) {
    if (S.started || !opts || (opts.kind !== 'pc' && opts.kind !== 'phone')) return;
    S.getToken = typeof opts.getToken === 'function' ? opts.getToken : null; S.kind = opts.kind; S.label = String(opts.label || (opts.kind === 'pc' ? '내 PC' : '내 폰')).slice(0, 40); S.app = opts.app === 'desktop' || opts.app === 'android' ? opts.app : ''; S.host = opts.host || null; S.started = true; S.firstPull = true;
    if (S.kind === 'pc') { S.logQ.push({ id: rid(16), ts: Date.now(), role: 'system', text: MARK, thread: 'home' }); flushT = flushT || setTimeout(flush, 300); }   // 이 화면의 대화가 여기서 시작됨 — 폰은 이 시각 이후만 보여 준다
    presence().then(function () { return refresh(); }).then(pullLog).then(function () { poll(); if (S.kind === 'phone') photoCheck(); });
    S.timers.pres = setInterval(presence, 45000);
    connectWs(); S.timers.ping = setInterval(function () { if (S.wsOpen && S.ws) { try { S.ws.send('ping'); } catch (e) { /* 끊기면 onclose 가 다시 잇는다 */ } } }, 40000);
    if (root.document) root.document.addEventListener('visibilitychange', function () { if (!root.document.hidden) { presence(); poll(500); if (S.kind === 'phone') photoCheck(); } });
  }
  // ── 사진 채널(2026-12-06): PC 대화창이 폰 카메라로 찍은 사진을 받는다 ─────────────
  //  PC: photoAsk() → 폰이 올리면 onPhoto 로 {id, mime, data(base64)} 가 온다(서버는 한 번 수령하면 지운다). 폰: onPhotoReq 로 대기 중인 요청 목록을 받아 사용자가 찍으면 photoPut.
  //  폰은 사용자의 촬영 조작 없이는 아무것도 올리지 않는다. 10분이 지난 요청은 서버가 지운다.
  var PH = { pc: null, phone: null, mine: {}, shown: '' };
  function photoCheck() {
    if (!S.started) return Promise.resolve();
    return call('photo_list', {}).then(function (r) {
      var list = r.photos || [];
      if (S.kind === 'phone') {
        var asked = list.filter(function (p) { return p.status === 'asked'; }), key = asked.map(function (p) { return p.id; }).join(',');
        if (key !== PH.shown) { PH.shown = key; if (PH.phone) { try { PH.phone(asked); } catch (e) { /* 화면 오류는 무시 */ } } }
        return;
      }
      list.forEach(function (p) {
        if (!PH.mine[p.id]) return;
        if (p.status === 'cancelled') { delete PH.mine[p.id]; if (PH.pc) PH.pc({ id: p.id, cancelled: true }); return; }
        if (p.status !== 'ready' || PH.mine[p.id] === 'taking') return;
        PH.mine[p.id] = 'taking';
        call('photo_take', { device: dev(), id: p.id }).then(function (g) { delete PH.mine[p.id]; if (PH.pc) PH.pc({ id: g.id, mime: g.mime, data: g.data }); }, function () { delete PH.mine[p.id]; });
      });
      Object.keys(PH.mine).forEach(function (id) { if (!list.some(function (p) { return p.id === id; })) { delete PH.mine[id]; if (PH.pc) PH.pc({ id: id, cancelled: true, expired: true }); } });
    }).catch(function () { /* 다음 확인에서 다시 */ });
  }
  function photoAsk(note) { return call('photo_req', { device: dev(), note: String(note || '').slice(0, 80) }).then(function (r) { PH.mine[r.photo.id] = 'asked'; setTimeout(photoCheck, 4000); S.timers.photo = S.timers.photo || setInterval(function () { if (Object.keys(PH.mine).length) photoCheck(); }, 5000); return r.photo; }); }
  function photoPut(id, mime, data) { return call('photo_put', { device: dev(), id: id, mime: mime, data: data }).then(function (r) { return r.photo; }); }
  function photoCancel(id) { return call('photo_cancel', { device: dev(), id: id }).then(function (r) { return r.photo; }); }
  function phoneOnline() { return S.devs.some(function (d) { return d.kind === 'phone' && d.online; }); }
  function setPcMode(on) { S.pcMode = !!on; }
  /** 폰 연동을 끈다(2026-12-06) — 확인·대화 기록 올리기·깨우기 연결을 모두 멈춘다. 다시 start() 하면 켜진다. 폰은 이 PC 가 2분쯤 뒤 꺼진 것으로 본다. */
  function stop() {
    if (!S.started) return;
    S.started = false;
    Object.keys(S.timers || {}).forEach(function (k) { clearInterval(S.timers[k]); }); S.timers = {};
    if (pollT) { clearTimeout(pollT); pollT = null; }
    if (S.ws) { var w = S.ws; S.ws = null; S.wsOpen = false; try { w.close(); } catch (e) { /* 이미 닫힘 */ } }
  }
  function isOn() { return !!S.started; }
  /** 계정에 등록된 기기 목록(앱 종류 포함) — 시작하지 않아도 로그인만 되어 있으면 읽는다. 앱 설치 배너가 쓴다. */
  function fetchDevices() { return call('devices', { device: dev() }).then(function (r) { return r.devices || []; }); }

  var api2 = {
    start: start, stop: stop, isOn: isOn, fetchDevices: fetchDevices,
    photoAsk: photoAsk, photoPut: photoPut, photoCancel: photoCancel, photoCheck: photoCheck, phoneOnline: phoneOnline,
    onPhoto: function (fn) { PH.pc = fn; }, onPhotoReq: function (fn) { PH.phone = fn; }, sendToPc: sendToPc, decide: decide, cancel: cancel, logAdd: logAdd, refresh: refresh, pullLog: pullLog,
    cmds: function () { return sorted(S.cmds); }, pcOnline: function () { return S.pcOnline; }, pcMode: function () { return S.pcMode; }, setPcMode: setPcMode,
    device: dev, deviceLabel: deviceLabel, labelOf: function (c) { return LABEL[viewStatus(c, Date.now())] || ''; }, isActive: function (c) { return isActive(c, Date.now()); },
    quiet: quietEnough, touch: function () { S.lastAct = Date.now(); }, lastActivity: function () { return S.lastAct || 0; },
    _pure: { rid: rid, viewStatus: viewStatus, isActive: isActive, mergeCmds: mergeCmds, sorted: sorted, pickQueued: pickQueued, approvalKind: approvalKind, summary: summary, freshEntries: freshEntries, epochOf: epochOf, selectShown: selectShown, isMark: isMark, MARK: MARK, quietEnough: quietEnough, LABEL: LABEL }
  };
  root.ChatSync = api2;
  if (typeof module !== 'undefined' && module.exports) module.exports = api2;
})(typeof window !== 'undefined' ? window : globalThis);
