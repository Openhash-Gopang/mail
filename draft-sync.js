/* ═════════════════════════════════════════════════
   draft-sync.js — 작성 중인 서류·편지 동기화(2026-11-30)
   - 맞추는 것: PDV 의 작성 중 항목(kind doc·letter·campaign, status draft) — 입력한 글·대화·작성본 파일·첨부 파일. 이 화면 계정의 것만.
     작성한 서류(done)·양식·재사용 첨부 보관함·이력은 맞추지 않는다.
   - 서버에는 판(版)마다 새 객체를 올리고 부모 판을 지운다. 판 번호는 내용의 해시다.
   - 덮어쓰는 것은 이 브라우저의 내용이 마지막으로 맞춘 판 그대로일 때뿐이다. 두 곳에서 고쳤으면 이 브라우저의 것을 '겹친 사본'으로 따로 남긴다.
   - 지우기는 사용자가 지우거나 작성 완료·발송한 기록이 있을 때만 전한다. 목록에 없다는 이유로는 지우지 않는다. 지운 것과 고친 것이 겹치면 고친 것이 남는다.
   - 이 화면에 열어 둔 초안은 서버 내용으로 덮지 않는다(올리기는 한다).
   - 과제 동기화(task-sync.js)가 켜져 있고 계정이 맞을 때, 그 뒤에 이어서 돈다.
   - 의존: DraftSyncHost(desktop.html: call(op, payload), openId(), changed()), TaskAccount, TaskLinks
   ═════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var SKEY = 'navi_draft_sync_v1', CHUNK = 1500000, MAX_FILE = 8 * 1024 * 1024;
  var KINDS = { doc: 1, letter: 1, campaign: 1 }, TEXTS = ['kind', 'title', 'site', 'text', 'subject', 'body', 'campaignId'];

  function st() { return root.TaskAccount ? root.TaskAccount.store : root.localStorage; }
  function load() { var v = null; try { v = JSON.parse(st().getItem(SKEY) || 'null'); } catch (e) {} v = v || {}; return { base: v.base || {}, gone: v.gone || {}, cache: v.cache || {} }; }
  function save(v) { try { st().setItem(SKEY, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function sha(data) {
    var u8 = typeof data === 'string' ? new root.TextEncoder().encode(data) : new Uint8Array(data);
    return root.crypto.subtle.digest('SHA-256', u8).then(function (b) { return Array.prototype.map.call(new Uint8Array(b).slice(0, 16), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  }
  function toB64(u8) { var s = '', i; for (i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return root.btoa(s); }
  function fromB64(s) { var bin = root.atob(s), u8 = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; }
  function each(list, fn) { return list.reduce(function (p, x, i) { return p.then(function () { return fn(x, i); }); }, Promise.resolve()); }
  function size(d) { return d ? d.byteLength : 0; }

  /** PDV 항목 → { m: 판 정보, rev, data: {파일해시: ArrayBuffer} } */
  function pack(it) {
    var item = {}, files = [], data = {};
    TEXTS.forEach(function (k) { item[k] = String(it[k] || ''); });
    item.messages = (it.messages || []).map(function (m) { return { role: m.role, content: String(m.content || '') }; });
    var raw = [];
    if (size(it.fileData) && size(it.fileData) <= MAX_FILE) raw.push({ slot: 'main', label: '', name: String(it.fileName || ''), mime: String(it.fileMime || ''), data: it.fileData });
    (it.extras || []).forEach(function (x) { if (size(x.data) && size(x.data) <= MAX_FILE) raw.push({ slot: 'extra', label: String(x.label || ''), name: String(x.name || ''), mime: String(x.mime || ''), data: x.data }); });
    return each(raw, function (f) {
      return sha(f.data).then(function (h) { data[h] = f.data; files.push({ slot: f.slot, label: f.label, name: f.name, mime: f.mime, size: size(f.data), sha: h, chunks: Math.max(1, Math.ceil(size(f.data) / CHUNK)) }); });
    }).then(function () {
      var m = { v: 1, id: String(it.id), item: item, files: files };
      return sha(stable(m)).then(function (rev) { return { m: m, rev: rev, data: data }; });
    });
  }
  function tombstone(id, parent) { var m = { v: 1, id: id, deleted: true, after: parent || '' }; return sha(stable(m)).then(function (rev) { return { m: m, rev: rev, data: {} }; }); }

  /** api(op, body) → 서버 응답(JSON). 실패하면 code·missing 을 가진 오류 */
  function run(api, account) {
    var host = root.DraftSyncHost;
    if (!host) return Promise.resolve({ failed: 0, changed: false });
    var S = load(), local = {}, H = {}, heads = {}, out = { failed: 0, changed: false, kept: 0, again: false, why: '' };
    function mine(id) { return !root.TaskAccount || root.TaskAccount.mine(id); }
    function alive() { return !root.TaskAccount || (!!root.TaskAccount.bound && root.TaskAccount.check()); }
    function hashOf(id) { return sha(id).then(function (h) { H[h] = id; return h; }); }
    function full(id) { return host.call('get', { id: id }).then(function (r) { return r.item; }, function (e) { if (String(e && e.message) === 'NOT_FOUND') return null; throw e; }); }
    function isOpen(id) { return host.openId && host.openId() === id; }

    function upload(h, p, parents) {
      var body = { h: h, rev: p.rev, manifest: p.m, parents: parents || [], account: account };
      return api('dput', body).catch(function (e) {
        if (e.code !== 'MISSING_BLOB') throw e;
        return each(e.missing || [], function (x) {
          var d = p.data[x.sha]; if (!d) throw new Error('보낼 파일을 찾지 못했습니다.');
          return api('bput', { h: h, sha: x.sha, i: x.i, data: toB64(new Uint8Array(d, x.i * CHUNK, Math.min(CHUNK, d.byteLength - x.i * CHUNK))) });
        }).then(function () { return api('dput', body); });
      });
    }
    /** 서버의 판을 PDV 항목으로 만든다. 파일은 해시가 맞아야 받아들인다. */
    function download(h, m, id) {
      var item = Object.assign({}, m.item, { id: id, status: 'draft', extras: [] });
      if (!KINDS[item.kind]) return Promise.reject(new Error('알 수 없는 초안 종류'));
      var main = false;
      return each(m.files || [], function (f) {
        var parts = [], total = 0, i, idx = []; for (i = 0; i < f.chunks; i++) idx.push(i);
        return each(idx, function (n) { return api('bget', { h: h, sha: f.sha, i: n }).then(function (r) { var u = fromB64(r.data); parts.push(u); total += u.length; }); }).then(function () {
          var all = new Uint8Array(total), at = 0; parts.forEach(function (u) { all.set(u, at); at += u.length; });
          return sha(all.buffer).then(function (got) {
            if (got !== f.sha) throw new Error('받은 파일이 올린 것과 다릅니다.');
            if (f.slot === 'main') { main = true; item.fileData = all.buffer; item.fileName = f.name; item.fileMime = f.mime; }
            else item.extras.push({ label: f.label, name: f.name, mime: f.mime, data: all.buffer });
          });
        });
      }).then(function () { if (!main) item.dropFile = true; return item; });
    }
    function store(item) { out.changed = true; delete S.cache[item.id]; return host.call('put', { item: item }); }
    function linkCopy(from, to, kind) {
      var L = root.TaskLinks; if (!L) return;
      var pre = kind === 'doc' ? 'doc:' : 'ldraft:', rec = L.get(pre + from);
      if (rec && !L.get(pre + to)) L.set(pre + to, rec.task, Object.assign({}, rec));
    }
    /** 내용 m 을 '겹친 사본'(새 번호)으로 만든다 — 어느 브라우저에서 해도 같은 번호·같은 내용이 된다 */
    function copyOf(h, m, rev, data) {
      var id = m.id + '-c' + rev.slice(0, 8);
      var get = data ? Promise.resolve(Object.assign({}, m.item, { id: id, status: 'draft', extras: [] })).then(function (item) {
        (m.files || []).forEach(function (f) { if (f.slot === 'main') { item.fileData = data[f.sha]; item.fileName = f.name; item.fileMime = f.mime; } else item.extras.push({ label: f.label, name: f.name, mime: f.mime, data: data[f.sha] }); });
        return item;
      }) : download(h, m, id);
      return get.then(function (item) {
        if (item.kind !== 'doc') item.title = String(item.title).slice(0, 100) + ' (겹친 사본)';   // 서류의 제목은 서류를 다시 여는 데 쓰므로 바꾸지 않는다
        return full(id).then(function (have) {
          if (have) return null;   // 이미 만든 사본 — 보통의 초안처럼 맞춰진다
          return store(item).then(function () {
            linkCopy(m.id, id, item.kind); out.kept++;
            return full(id).then(pack).then(function (p) { return hashOf(id).then(function (ch) { return upload(ch, p).then(function () { S.base[id] = p.rev; }); }); });
          });
        });
      });
    }
    function manifest(h, rev) { return api('dget', { h: h, rev: rev }).then(function (r) { return r.manifest; }); }
    /** 판이 여럿이면 하나로 줄인다. 반환: 남긴 판 번호 */
    function settle(h, revs) {
      var got = [];
      return each(revs.slice().sort(), function (r) { return manifest(h, r).then(function (m) { got.push({ rev: r, m: m }); }); }).then(function () {
        var live = got.filter(function (x) { return !x.m.deleted; }), keep = live[0] || got[0];
        return each(live.slice(1), function (x) { return copyOf(h, x.m, x.rev); }).then(function () {
          // 남기는 판은 서버에 이미 파일 조각까지 있다 — 같은 판을 다시 올리며 나머지를 부모로 적어 지운다
          return upload(h, { m: keep.m, rev: keep.rev, data: {} }, revs.filter(function (r) { return r !== keep.rev; })).then(function () { return keep.rev; });
        });
      });
    }

    function one(h) {
      var id = H[h], L = id ? local[id] : null, revs = heads[h] || [];
      var pre = revs.length > 1 ? settle(h, revs) : Promise.resolve(revs[0] || '');
      return pre.then(function (r) {
        var gone = id && S.gone[id];
        function push(parents) { return upload(h, L, parents).then(function () { S.base[id] = L.rev; delete S.gone[id]; }); }
        function take(m) {
          if (!mine(m.id)) return null;
          return download(h, m, m.id).then(function (item) {
            if (load().gone[m.id] && !seenGone[m.id]) return null;   // 받는 사이에 사용자가 지웠다
            return store(item).then(function () { return full(m.id).then(pack).then(function (p) { S.base[m.id] = p.rev; delete S.gone[m.id]; if (p.rev !== r) out.again = true; }); });
          });
        }
        if (!r) { if (L) return push([]); if (id) { delete S.base[id]; delete S.gone[id]; } return null; }
        if (L && L.rev === r) { S.base[id] = r; delete S.gone[id]; return null; }
        if (L && S.base[id] === r) return push([r]);   // 서버는 그대로, 여기서 고쳤다
        return manifest(h, r).then(function (m) {
          id = id || m.id; H[h] = id;
          if (!L && local[id]) L = local[id];
          gone = S.gone[id];
          if (!L) {
            if (m.deleted) { S.base[id] = r; delete S.gone[id]; return null; }
            if (gone && S.base[id] === r) return tombstone(id, r).then(function (t) { return upload(h, t, [r]).then(function () { S.base[id] = t.rev; delete S.gone[id]; }); });
            return full(id).then(function (have) {
              // 여기서 이미 작성 완료한 서류는 초안으로 되돌리지 않는다
              if (have && have.status === 'done') return tombstone(id, r).then(function (t) { return upload(h, t, [r]).then(function () { S.base[id] = t.rev; }); });
              return take(m);
            });
          }
          if (m.deleted) {
            if (S.base[id] && L.rev === S.base[id]) { if (isOpen(id)) return null; out.changed = true; return host.call('delete', { id: id, fromSync: true }).then(function () { S.base[id] = r; delete S.cache[id]; }); }
            return push([r]);   // 지운 것과 고친 것이 겹치면 고친 것이 남는다
          }
          if (isOpen(id)) return null;   // 열어 둔 초안은 닫은 뒤에 맞춘다
          if (S.base[id] && L.rev === S.base[id]) return take(m);   // 여기는 그대로, 서버가 바뀌었다
          return copyOf(h, L.m, L.rev, L.data).then(function () { return take(m); });
        });
      }).catch(function (e) { if (e.code === 'ACCOUNT_MISMATCH' || e.code === 'LOGIN_REQUIRED' || e.code === 'TOKEN_EXPIRED') throw e; out.failed++; out.why = String(e.message || e).slice(0, 60); });
    }

    return host.call('list', { status: 'draft' }).then(function (r) {
      var items = (r.items || []).filter(function (it) { return KINDS[it.kind] && mine(it.id); });
      return each(items, function (it) {
        var c = S.cache[it.id];
        return full(it.id).then(function (f) {
          if (!f) return null;
          if (c && c.updated === f.updated) { local[it.id] = { rev: c.rev, lazy: f }; return null; }
          return pack(f).then(function (p) { local[it.id] = p; S.cache[it.id] = { updated: f.updated, rev: p.rev }; });
        });
      });
    }).then(function () { return api('dlist', {}); }).then(function (r) {
      if (!alive() || (account && r.account !== account)) throw Object.assign(new Error('다른 계정'), { code: 'ACCOUNT_MISMATCH' });
      account = r.account;
      (r.drafts || []).forEach(function (d) { (heads[d.h] || (heads[d.h] = [])).push(d.rev); });
      // 바뀐 것이 없는 초안은 파일 해시를 다시 계산하지 않는다 — 올리거나 비교할 때만 계산한다
      return each(Object.keys(local), function (id) {
        var L = local[id];
        return hashOf(id).then(function (h) {
          if (!L.lazy) return null;
          if ((heads[h] || []).length === 1 && heads[h][0] === L.rev) return null;
          return pack(L.lazy).then(function (p) { local[id] = p; S.cache[id] = { updated: L.lazy.updated, rev: p.rev }; });
        });
      });
    }).then(function () {
      return each(Object.keys(S.base).concat(Object.keys(S.gone)), hashOf);
    }).then(function () {
      var all = {}; Object.keys(H).concat(Object.keys(heads)).forEach(function (h) { all[h] = 1; });
      return each(Object.keys(all).sort(), function (h) { return alive() ? one(h) : null; });
    }).then(function () {
      // 도는 동안 새로 적힌 '지운 기록'을 덮어쓰지 않는다
      var now = load();
      Object.keys(now.gone).forEach(function (id) { if (!S.gone[id] && !seenGone[id]) S.gone[id] = now.gone[id]; });
      save(S);
      if (out.changed && host.changed) host.changed();
      return out;
    }, function (e) { save(S); throw e; });
  }
  var seenGone = {};
  /** 사용자가 초안을 지우거나 작성 완료·발송했을 때 부른다 */
  function noteGone(id) {
    var s = load(); s.gone[String(id)] = Date.now(); delete s.cache[id]; save(s);
    delete seenGone[String(id)];
    if (root.TaskSync) root.TaskSync.soon();
  }
  function exclusive(api, account) {
    var s = load(); seenGone = {}; Object.keys(s.gone).forEach(function (id) { seenGone[id] = 1; });
    return run(api, account);
  }

  var api_ = { run: exclusive, noteGone: noteGone, pack: pack };
  root.DraftSync = api_;
  if (typeof module !== 'undefined' && module.exports) module.exports = api_;
})(typeof window !== 'undefined' ? window : globalThis);
