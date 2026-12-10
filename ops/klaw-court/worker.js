// naviweb-klaw-court — K-Law 가상 재판(원고·피고 법리 공방 → 판사 AI 판결)의 모델 호출 중계.
// 화면(manual/naviweb-klaw.html)은 라운드 진행을 맡고, 여기서는 "한 번의 모델 호출"만 한다.
// API 키는 Worker 비밀값에만 둔다. 화면·저장소·로그에는 절대 넣지 않는다.
//
// 접속 확인: 나비웹 로그인(X-Navi-Token) → AUTH_VERIFY_URL 로 사용자 식별자를 얻고, KLAW_OPERATORS(쉼표 구분 식별자)에 있는 사용자만 쓸 수 있다.
//            KLAW_TOKEN(Bearer)은 로그인 없이 쓰는 예비 수단이며, 비워 두면 꺼진다.
// 비밀값: KLAW_OPERATORS, KLAW_TOKEN(선택), KLAW_KEY_PLAINTIFF(Claude, 원고 나비), KLAW_KEY_DEFENDANT(DeepSeek, 피고 나비), KLAW_KEY_JUDGE(Claude, 재판관), DEEPSEEK_API_KEY(DeepSeek, 재판관), CLAUDE_VERIFY_KEY·DEEPSEEK_VERIFY_KEY(근거 검증기)
// 변수:   AUTH_VERIFY_URL, 서비스 바인딩 HONDI_PROXY(로그인 확인 때 hondi-proxy 를 부른다)
// 변수:   KLAW_MODEL, DEEPSEEK_MODEL, DEEPSEEK_MAX_TOKENS, KLAW_SP_URL, KMED_SP_URL, KMED_EVIDENCE_URL, ALLOWED_ORIGINS, CALL_TIMEOUT_MS

export const SLOTS = {
  plaintiff: { secret: 'KLAW_KEY_PLAINTIFF', provider: 'claude' },
  defendant: { secret: 'KLAW_KEY_DEFENDANT', provider: 'deepseek' },   // 피고 = DeepSeek (원고 = Claude)
  judge_claude: { secret: 'KLAW_KEY_JUDGE', provider: 'claude' },
  judge_deepseek: { secret: 'DEEPSEEK_API_KEY', provider: 'deepseek' },
  verify_claude: { secret: 'CLAUDE_VERIFY_KEY', provider: 'claude' },        // 제출 전 근거 검증기(K-Law v18.2 0-8 9항) — 본 재판 키와 따로 써서 비용을 따로 센다
  verify_deepseek: { secret: 'DEEPSEEK_VERIFY_KEY', provider: 'deepseek' },
};
const MAX_ATTACH = 5, MAX_ATTACH_B64 = 14e6, IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const MAX_USER = 400000, MAX_SYSTEM = 20000, MAX_OUT = 32000;
const DEFAULT_EVIDENCE_SP_URL = 'https://raw.githubusercontent.com/Openhash-Gopang/mail/main/ops/klaw-court/klaw_evidence_sp_v0_2.md';
const DEFAULT_KMED_SP_URL = 'https://raw.githubusercontent.com/Openhash-Gopang/mail/main/ops/klaw-court/kmed_v1_0.md';
const DEFAULT_KMED_EVIDENCE_URL = 'https://raw.githubusercontent.com/Openhash-Gopang/mail/main/ops/klaw-court/kmed_evidence_addendum_v0_1.md';
const DEFAULT_SP_URL = 'https://raw.githubusercontent.com/Openhash-Gopang/mail/main/ops/klaw-court/klaw_v18_2.md';

const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

export function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  return { ok, headers: ok ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {} };
}
// 시간이 일정하게 걸리는 비교(토큰 추측 방지)
export function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// ── 재판부 서명 키(2026-12-10) ─────────────────────────────────────────────
// 사건 개요 확정 때 당사자 PDV 에 사건 자료를 요청하는 요청서에 재판부가 서명한다. 당사자는 PDV 에서 이 재판부의 공개키를 승인(역할: 재판부)해 두고,
// PDV 는 요청마다 서명·승인·5분 이내 시각·일회용 번호를 검증한다(병원 인출과 같은 과정). 개인키는 비밀값 KLAW_COURT_KEY(JWK JSON)에만 둔다.
export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
function courtJwk(env) { try { const j = JSON.parse(env.KLAW_COURT_KEY || ''); return j && j.d && j.x && j.y ? j : null; } catch { return null; } }
export async function courtPublic(env) {
  const j = courtJwk(env); if (!j) return null;
  const pub = { kty: 'EC', crv: 'P-256', x: j.x, y: j.y };
  const id = toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(pub)))).slice(0, 16);
  return { id, name: String(env.KLAW_COURT_NAME || 'K-Law 재판부'), publicKey: pub };
}
export async function signEvidenceRequest(env, q, now) {
  const j = courtJwk(env), cp = await courtPublic(env);
  if (!j || !cp) return { error: 'court_key_missing' };
  const side = q && q.side;
  if (side !== 'plaintiff' && side !== 'defendant') return { error: 'bad_side' };
  const caseId = String((q && q.case) || '').trim().slice(0, 60); if (!caseId) return { error: 'bad_case' };
  const sc = (q && q.scope) || {};
  const scope = { keywords: (Array.isArray(sc.keywords) ? sc.keywords : []).map((k) => String(k).trim().slice(0, 40)).filter(Boolean).slice(0, 20),
    from: Number(sc.from) > 0 ? Number(sc.from) : undefined, to: Number(sc.to) > 0 ? Number(sc.to) : undefined };
  const nonceBytes = crypto.getRandomValues(new Uint8Array(12));
  const r = { org: cp.id, case: caseId, side, scope, ts: now || Date.now(), nonce: toHex(nonceBytes) };
  const key = await crypto.subtle.importKey('jwk', j, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  r.sig = toHex(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(canonical({ org: r.org, case: r.case, side: r.side, scope: r.scope, ts: r.ts, nonce: r.nonce }))));
  return { request: r };
}
export function operatorList(env) { return String(env.KLAW_OPERATORS || '').split(',').map((s) => s.trim()).filter(Boolean); }
// 누가 부르는가. { sub, operator } — 로그인이 확인되지 않으면 null. operator 가 거짓이면 로그인은 했지만 사용 권한이 없는 사용자다.
export async function whoIs(request, env) {
  const m = /^Bearer (.+)$/.exec(request.headers.get('authorization') || '');
  if (m && env.KLAW_TOKEN && safeEqual(m[1], env.KLAW_TOKEN)) return { sub: 'operator-token', operator: true };   // 예비 수단(토큰이 없으면 꺼짐)
  const enc = request.headers.get('x-navi-token') || '';
  if (!enc || enc.length > 6000) return null;
  let tok; try { tok = decodeURIComponent(enc); } catch { return null; }
  try {
    // 나비웹 로그인 토큰은 한글이 섞여 있어 헤더에 그대로 못 싣는다 — 화면이 encodeURIComponent 한 값을 보내고 여기서 풀어 인증 서버에 쿼리로 넘긴다
    const u = new URL(env.AUTH_VERIFY_URL || 'https://hondi-proxy.tensor-city.workers.dev/kmail/settings'); u.searchParams.set(env.AUTH_VERIFY_PARAM || 'phone_verify_token', tok);
    const r = env.HONDI_PROXY && typeof env.HONDI_PROXY.fetch === 'function' ? await env.HONDI_PROXY.fetch(u.toString()) : await fetch(u.toString());   // 서비스 바인딩이 있으면 그것으로(공개 주소 호출이 막히는 경우 대비)
    if (!r.ok) return null;
    const j = await r.json().catch(() => ({}));
    const sub = j.id || j.guid || j.user_id || j.sub || j.mail_id || j.kmail_address || (j.user && (j.user.id || j.user.guid));
    if (!sub) return null;
    return { sub: String(sub).slice(0, 80), operator: operatorList(env).includes(String(sub)) };
  } catch { return null; }
}

// 방법론 본문: 법(K-Law v18.2)과 의료(K-Med v1.0)를 domain 으로 가른다. 요청의 domain 이 'med' 일 때만 K-Med 를 쓴다.
const spCache = { law: { text: '', at: 0 }, med: { text: '', at: 0 } };
async function klawText(env, domain) {
  const d = domain === 'med' ? 'med' : 'law', c = spCache[d];
  if (c.text && Date.now() - c.at < 3600e3) return c.text;
  const url = d === 'med' ? (env.KMED_SP_URL || DEFAULT_KMED_SP_URL) : (env.KLAW_SP_URL || DEFAULT_SP_URL), name = d === 'med' ? 'K-Med v1.0' : 'K-Law v18.2';
  const r = await fetch(url, { cf: { cacheTtl: 3600 } });
  if (!r.ok) throw Object.assign(new Error(name + ' 본문을 읽지 못했습니다(' + r.status + ')'), { status: 502, code: 'klaw_unavailable' });
  const text = await r.text();
  if (text.length < (d === 'med' ? 15000 : 20000)) throw Object.assign(new Error(name + ' 본문이 비정상적으로 짧습니다'), { status: 502, code: 'klaw_unavailable' });
  spCache[d] = { text, at: Date.now() };
  return text;
}

// 증거 SP: 공통 본문 + (의료일 때) K-Med 적용 부록
const evCache = { law: { text: '', at: 0 }, med: { text: '', at: 0 } };
async function fetchSp(url, minLen, name) {
  const r = await fetch(url, { cf: { cacheTtl: 3600 } });
  if (!r.ok) throw Object.assign(new Error(name + ' 본문을 읽지 못했습니다(' + r.status + ')'), { status: 502, code: 'evidence_sp_unavailable' });
  const text = await r.text();
  if (text.length < minLen) throw Object.assign(new Error(name + ' 본문이 비정상적으로 짧습니다'), { status: 502, code: 'evidence_sp_unavailable' });
  return text;
}
async function evidenceText(env, domain) {
  const d = domain === 'med' ? 'med' : 'law', c = evCache[d];
  if (c.text && Date.now() - c.at < 3600e3) return c.text;
  let text = await fetchSp(env.EVIDENCE_SP_URL || DEFAULT_EVIDENCE_SP_URL, 3000, '증거 SP');
  if (d === 'med') text += '\n\n' + await fetchSp(env.KMED_EVIDENCE_URL || DEFAULT_KMED_EVIDENCE_URL, 1500, '증거 SP K-Med 부록');
  evCache[d] = { text, at: Date.now() };
  return text;
}

// ---- Claude (스트리밍으로 받아 한 덩어리로 돌려준다) -------------------------------
async function callClaude(env, key, p, signal, slotName) {
  const system = [];
  if (p.klaw) system.push({ type: 'text', text: await klawText(env, p.domain), cache_control: { type: 'ephemeral' } });
  if (p.evidence) system.push({ type: 'text', text: await evidenceText(env, p.domain), cache_control: { type: 'ephemeral' } });
  if (p.system) system.push({ type: 'text', text: p.system });
  // 근거 검증기는 본문을 쓰지 않고 판정만 하므로 더 빠른 모델을 쓴다(KLAW_VERIFY_MODEL 로 바꿀 수 있다).
  const model = slotName === 'verify_claude' ? (env.KLAW_VERIFY_MODEL || 'claude-sonnet-5-5') : (env.KLAW_MODEL || 'claude-opus-5-5');
  // 모델의 추론(생각)도 출력 한도에 포함된다. 본문이 비지 않도록 긴 호출은 요청 한도의 2배(최대 32000)를 준다. 짧은 호출(800 이하)은 요청대로.
  const max = p.max_tokens <= 800 ? p.max_tokens : Math.min(32000, p.max_tokens * 2);
  // 첨부(이미지·PDF)가 있으면 같은 사용자 메시지에 블록으로 붙인다(증거 SP 의 직접 첨부 증거 분석)
  const content = p.attachments && p.attachments.length
    ? [...p.attachments.map((a) => a.kind === 'image' ? { type: 'image', source: { type: 'base64', media_type: a.media_type, data: a.data } } : { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.data } }), { type: 'text', text: p.user }]
    : p.user;
  const body = { model, max_tokens: max, stream: true, messages: [{ role: 'user', content }] };
  if (system.length) body.system = system;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw upstream(r.status, await r.text().catch(() => ''));
  let text = '', stop = '', usage = {};
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
      if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') text += ev.delta.text;
      else if (ev.type === 'message_start' && ev.message && ev.message.usage) usage = { ...usage, ...ev.message.usage };
      else if (ev.type === 'message_delta') { if (ev.usage) usage = { ...usage, ...ev.usage }; if (ev.delta && ev.delta.stop_reason) stop = ev.delta.stop_reason; }
      else if (ev.type === 'error') throw upstream(529, JSON.stringify(ev.error || {}));
    }
  }
  if (!text && stop === 'refusal') throw Object.assign(new Error('모델이 이 요청의 응답을 거절했습니다(중단 사유: refusal, 출력 0토큰)'), { status: 422, code: 'refusal' });
  if (!text) throw upstream(502, '빈 응답(중단 사유: ' + (stop || '알 수 없음') + (stop === 'refusal' ? ' — 모델이 이 요청의 응답을 거절함' : '') + ', 출력 ' + (usage.output_tokens || 0) + '토큰)');
  return { text, model, usage: { in: usage.input_tokens || 0, out: usage.output_tokens || 0, cache_read: usage.cache_read_input_tokens || 0, cache_write: usage.cache_creation_input_tokens || 0 }, truncated: stop === 'max_tokens', klaw_applied: !!p.klaw };
}

// ---- DeepSeek (OpenAI 호환) ---------------------------------------------------------
async function callDeepSeek(env, key, p, signal, slotName) {
  const model = slotName === 'verify_deepseek' ? (env.DEEPSEEK_VERIFY_MODEL || env.DEEPSEEK_MODEL || 'deepseek-v4-pro') : (env.DEEPSEEK_MODEL || 'deepseek-v4-pro');
  // 추론(생각)도 출력 한도에 포함되므로 긴 글은 화면이 요청한 값(16000)보다 넉넉히 준다. 짧은 호출(800 이하)은 요청대로.
  const cap = Number(env.DEEPSEEK_MAX_TOKENS || 32000);
  const max = p.max_tokens <= 800 ? p.max_tokens : cap;
  // 스트리밍으로 받는다: 긴 추론 동안 연결이 끊기지 않고, 본문과 추론을 나눠 셀 수 있다.
  // thinkingOff 는 추론(생각) 단계를 끄는 재시도용 — 추론이 출력 한도를 다 써서 본문이 빈 경우에만 쓴다.
  const run = async (withKlaw, thinkingOff) => {
    const sys = [withKlaw ? await klawText(env, p.domain) : '', p.evidence ? await evidenceText(env, p.domain) : '', p.system || ''].filter(Boolean).join('\n\n');
    const messages = []; if (sys) messages.push({ role: 'system', content: sys }); messages.push({ role: 'user', content: p.user });
    const body = { model, messages, max_tokens: max, stream: true, stream_options: { include_usage: true } };
    if (thinkingOff) body.thinking = { type: 'disabled' };
    return fetch('https://api.deepseek.com/chat/completions', { method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
  };
  const collect = async (r) => {   // SSE → { text, reasoning, finish, usage }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', reasoning = 0, finish = '', usage = {};
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue; const d = line.slice(5).trim(); if (!d || d === '[DONE]') continue;
        let j; try { j = JSON.parse(d); } catch { continue; }
        if (j.usage) usage = j.usage;
        const c = j.choices && j.choices[0]; if (!c) continue;
        if (c.delta) { if (c.delta.content) text += c.delta.content; if (c.delta.reasoning_content) reasoning += c.delta.reasoning_content.length; }
        if (c.finish_reason) finish = c.finish_reason;
      }
    }
    return { text, reasoning, finish, usage };
  };
  let applied = !!p.klaw;
  let r = await run(applied, false);
  if (!r.ok && applied && r.status === 400) { applied = false; r = await run(false, false); }   // 문맥 한도를 넘으면 K-Law 없이 한 번 더 — 화면에 "미적용"으로 표시된다
  if (!r.ok) throw upstream(r.status, await r.text().catch(() => ''));
  let o = await collect(r), thinkingOff = false;
  if (!o.text.trim() && o.reasoning > 0) {   // 추론이 한도를 다 써서 본문이 빈 경우 — 추론 없이 한 번 더
    const r2 = await run(applied, true);
    if (r2.ok) { o = await collect(r2); thinkingOff = true; }
  }
  if (!o.text.trim()) throw upstream(502, '빈 응답' + (o.reasoning ? '(추론이 출력 한도를 모두 사용)' : ''));
  const u = o.usage || {};
  return { text: o.text, model, usage: { in: u.prompt_tokens || 0, out: u.completion_tokens || 0, cache_read: u.prompt_cache_hit_tokens || 0, cache_write: 0 }, truncated: o.finish === 'length', klaw_applied: applied, thinking_off: thinkingOff };
}

function upstream(status, body) {
  const msg = String(body || '').replace(/\s+/g, ' ').slice(0, 200);   // 키는 응답 본문에 없다
  return Object.assign(new Error(msg || ('upstream ' + status)), { status, code: 'upstream' });
}
const RETRYABLE = new Set([0, 408, 409, 425, 429, 500, 502, 503, 504, 520, 522, 524, 529]);

export function validate(req) {
  if (!req || typeof req !== 'object') return 'bad_json';
  if (!SLOTS[req.slot]) return 'bad_slot';
  if (typeof req.user !== 'string' || !req.user.trim() || req.user.length > MAX_USER) return 'bad_user';
  if (req.system != null && (typeof req.system !== 'string' || req.system.length > MAX_SYSTEM)) return 'bad_system';
  if (req.domain != null && req.domain !== 'law' && req.domain !== 'med') return 'bad_domain';
  if (req.attachments != null) {
    if (!Array.isArray(req.attachments) || req.attachments.length > MAX_ATTACH) return 'bad_attachments';
    let total = 0;
    for (const a of req.attachments) {
      if (!a || typeof a.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(a.data)) return 'bad_attachments';
      const okType = a.kind === 'image' ? IMAGE_TYPES.has(a.media_type) : (a.kind === 'document' && a.media_type === 'application/pdf');
      if (!okType) return 'bad_attachments';
      total += a.data.length;
    }
    if (total > MAX_ATTACH_B64) return 'attachments_too_large';
  }
  return '';
}

async function health(env) {
  const have = {};
  for (const [slot, s] of Object.entries(SLOTS)) have[slot] = !!env[s.secret];
  // 두 Claude 키(원고·판사)가 서로 다른 키인지(값은 내보내지 않고 해시 앞부분만 비교한다)
  const hs = [];
  for (const s of ['plaintiff', 'judge_claude', 'verify_claude']) {
    const v = env[SLOTS[s].secret]; if (!v) continue;
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
    hs.push([...new Uint8Array(d)].slice(0, 6).map((x) => x.toString(16).padStart(2, '0')).join(''));
  }
  return { ok: true, token_set: !!env.KLAW_TOKEN, operators: operatorList(env).length, keys: have, claude_keys_distinct: new Set(hs).size === hs.length, claude_model: env.KLAW_MODEL || 'claude-opus-5-5', deepseek_model: env.DEEPSEEK_MODEL || 'deepseek-v4-pro' };
}

export default {
  async fetch(request, env) {
    const c = cors(request, env);
    const url = new URL(request.url);
    try {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: c.ok ? 204 : 403, headers: { ...c.headers, 'access-control-allow-headers': 'authorization, content-type, x-navi-token', 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-max-age': '86400' } });
      }
      if (!c.ok) return json({ error: 'origin_not_allowed' }, 403);
      // 재판부 공개키는 공개 정보다(개인키는 나가지 않는다). 당사자가 PDV 에서 로그인 없이 가져와 승인할 수 있게 인증보다 앞에 둔다.
      if (url.pathname === '/court-key' && request.method === 'GET') { const cp = await courtPublic(env); return cp ? json({ ok: true, ...cp }, 200, c.headers) : json({ error: 'court_key_missing' }, 503, c.headers); }
      const who = await whoIs(request, env);
      if (!who) return json({ error: 'unauthorized' }, 401, c.headers);   // 로그인이 확인되지 않음
      // 내 식별자 알려 주기: 로그인한 사용자라면 누구나 자기 식별자를 볼 수 있다(사용 권한 등록에 쓴다). 다른 정보는 없다.
      if (url.pathname === '/whoami') return json({ ok: true, sub: who.sub, operator: who.operator, allowlist_set: operatorList(env).length > 0 }, 200, c.headers);
      if (!who.operator) return json({ error: 'not_operator' }, 403, c.headers);
      if (url.pathname === '/health') return json(await health(env), 200, c.headers);
      if (url.pathname === '/evidence-request' && request.method === 'POST') {
        let q; try { q = await request.json(); } catch { return json({ error: 'bad_json' }, 400, c.headers); }
        const r = await signEvidenceRequest(env, q);
        return r.error ? json({ error: r.error }, r.error === 'court_key_missing' ? 503 : 400, c.headers) : json({ ok: true, ...r }, 200, c.headers);
      }
      if (url.pathname !== '/v1/call' || request.method !== 'POST') return json({ error: 'not_found' }, 404, c.headers);
      let req; try { req = await request.json(); } catch { return json({ error: 'bad_json' }, 400, c.headers); }
      const bad = validate(req);
      if (bad) return json({ error: bad }, 400, c.headers);
      const slot = SLOTS[req.slot], key = env[slot.secret];
      if (!key) return json({ error: 'key_missing', slot: req.slot, secret: slot.secret }, 503, c.headers);   // 어떤 비밀값이 비었는지만 알린다
      const p = { system: req.system || '', user: req.user, klaw: !!req.klaw, evidence: !!req.evidence, domain: req.domain === 'med' ? 'med' : 'law', attachments: Array.isArray(req.attachments) ? req.attachments : [], max_tokens: Math.max(256, Math.min(Number(req.max_tokens) || 8000, MAX_OUT)) };
      if (p.attachments.length && slot.provider !== 'claude') return json({ error: 'attachments_unsupported' }, 400, c.headers);   // 이미지·PDF 는 Claude 슬롯만
      const signal = AbortSignal.timeout(Number(env.CALL_TIMEOUT_MS || 540000));
      const out = slot.provider === 'claude' ? await callClaude(env, key, p, signal, req.slot) : await callDeepSeek(env, key, p, signal, req.slot);
      return json({ ok: true, slot: req.slot, ...out }, 200, c.headers);
    } catch (e) {
      const status = Number(e && e.status) || 500;
      return json({ error: (e && e.code) || 'worker_error', status, detail: String((e && e.message) || e).slice(0, 200), retryable: RETRYABLE.has(status) || e.name === 'TimeoutError' }, status >= 400 && status < 600 ? (status === 401 ? 502 : status) : 502, c.headers);
    }
  },
};
