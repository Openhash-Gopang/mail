// 재판부 서명 키 한 쌍을 만든다. 출력의 private 한 줄을 비밀값 KLAW_COURT_KEY 로 등록한다(wrangler secret put KLAW_COURT_KEY --name naviweb-klaw-court).
// 개인키는 화면·저장소·대화에 남기지 않는다. 공개키는 등록 뒤 GET /court-key 로 확인한다.
import { webcrypto as c } from 'node:crypto';
const kp = await c.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
console.log('# 비밀값 KLAW_COURT_KEY 에 넣을 한 줄(개인키):');
console.log(JSON.stringify(await c.subtle.exportKey('jwk', kp.privateKey)));
