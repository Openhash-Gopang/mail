# 초안 SP (검수 전)

SP 작성 SP(SP-AUTHOR) 절차로 일괄 생성한 기관·부서 전용 SP 초안입니다. 목록(`ai-directory.json`)에 **자동 등록**되어 바로 쓰이지만, 사람이 검수하기 전에는 이름에 〔검수 전〕이 붙고 SP 첫머리에 "초안이며, 검수 전" 문구가 들어갑니다.

## 검수 절차
1. 파일(`SP-DRAFT-*.md`)의 머리글 `review: before` 를 확인한다.
2. 아래를 공식 자료(국가법령정보센터·해당 기관 누리집)로 확인해 본문을 고친다.
   - §LEGAL-BASIS: 법령 이름·조항 번호·개정 여부 → `legal_basis_last_verified: YYYY-MM-DD` 로 바꾼다.
   - §2 소관 업무, §3 받는 것·내는 것: 사실과 다른 것·빠진 것.
   - §6 특기사항의 "확인 필요" 항목(수수료·서식·기한·관할).
3. 머리글을 `review: done`, `reviewer: 이름`, `reviewed: YYYY-MM-DD` 로 바꾼다.
4. `node scripts/gen-ai-directory.mjs <hondi 경로>` 로 목록을 다시 만들고 PR 을 연다. `review: done` 이면 생성기가 "초안·검수 전" 안내 블록(`NOTICE`)과 〔검수 전〕 표시를 뺀다.
5. hondi 저장소에 같은 이름의 정식 SP 가 생기면 이 초안은 빼 달라는 경고가 나온다(`정식 SP 가 생겼습니다`).

## 다시 만들기
`node scripts/sp-draft/build-drafts.mjs` — 이미 있는 파일은 덮어쓰지 않는다(`--force` 는 검수 내용을 지운다). 새 기관은 `scripts/sp-draft/universe.mjs`(범위)와 `data.mjs`(재료)에 더한다.
