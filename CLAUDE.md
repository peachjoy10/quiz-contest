# 공정한 온라인 퀴즈 대회 웹 앱 — 기말 과제

## 상황
- 기말 대체 과제(40점, 개인). 마감 **2026-12-14(월) 23:59**. 제출자 `1933 김지유`.
- 사용자는 프로그래밍 비전공자. 계정·키·배포는 한 단계씩 쉬운 말로 안내할 것.
- 공고 원문: `docs/기말 과제 공고 261126.md` + `docs/기말 과제 공고 261204 보완 6건.md`(12/04 보완). **규칙의 근거는 늘 공고**이며, 공고를 넣은 커밋은 `95eaba7`.
- 단계 문서: `docs/PRD.md`, `docs/DESIGN.md`, `docs/PLAN.md`, `docs/TEST-PLAN.md`.

## 기술 스택
- Next.js(App Router, TypeScript) → Vercel 배포(기본 브랜치 `main`)
- Supabase: 로그인(깃허브 OAuth + 채점용 이메일·비밀번호)만 supabase-js로, 데이터는 서버에서 `pg`로 `DATABASE_URL`(트랜잭션 풀러 6543) 사용. **쓰기는 반드시 `tx()`/`qw()`(begin read write)로**
- 테이블 이름은 모두 `qz_`로 시작. 공고 2.7.3항의 테이블·열 이름은 그대로 씀
- AI: OpenRouter(서버에서만 호출)

## 지켜야 할 것 (어기면 감점)
- **키 값을 화면·터미널·커밋에 절대 출력하지 말 것.** `.env`는 커밋 금지. 확인할 때는 "있음/없음"만.
- `OPENROUTER_API_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`은 `NEXT_PUBLIC_`을 붙이지 않음(브라우저로 내려가면 안 됨).
- 시간 판정은 **모두 DB의 `now()`**(서버 시각). 브라우저 시각을 믿지 않음.
- 규칙 검사는 **서버(SQL 트랜잭션)에서**. 화면에서 단추를 숨기는 것은 표시일 뿐 막는 것이 아님.
- 모든 `qz_` 테이블은 RLS를 켜고 `anon`, `authenticated`의 권한을 모두 회수함(publishable 키로 직접 읽고 쓰기 차단).
- `data-testid`는 공고 2.6절 이름 그대로. 새 이름을 지어내지 않음.
- 실제 사람 이름·학번을 문항, 계정, 시험 데이터에 쓰지 않음(제출자 본인 제외).
- 마감 뒤에는 저장소·Vercel·Supabase를 건드리지 않음.

## 클로드가 틀린 곳을 찾았을 때 (보고서 3.3절 5번 — 가장 큰 배점)
1. **고치기 전에** 지금 상태를 커밋(틀린 판이 이력에 남게).
2. 틀린 것이 드러난 결과(명령 출력 원문, 콘솔, 앱 화면 + `build-sha` 또는 `git log -1 --oneline`)를 저장.
3. 사용자에게 "지금 캡처하세요"라고 알림.
4. 고친 뒤 커밋하고 아래 기록에 날짜·내용·발견 방법·틀린 커밋·고친 커밋을 적음.
- 일부러 틀리게 만들지 않음(꾸민 사례는 -10점).

## 클로드가 틀린 사례 기록
- 2026-12-13 ① **트랜잭션 풀러 읽기 전용 오류.** 클로드가 DB 연결을 트랜잭션 풀러(6543)로 정하고 `lib/db.ts`의 `tx()`를 평범한 `begin`으로 만듦(커밋 `27093de`, `56593d4`). 전체 흐름 자동 시험(`tests/e2e.mjs`) 중 출제자2의 네 번째 문항 저장이 `cannot execute SELECT FOR UPDATE in a read-only transaction`으로 실패하고, 화면에는 「막힘: 처리하지 못함」이 나옴. 증거: `report/evidence/e2e-local-1.txt`, `e2e-local-1-devlog.txt`(고치기 전 커밋 `fba4c75`). 같은 오류를 읽기 전용 세션에서 재현하고 `begin read write`면 성공함을 확인(`report/evidence/readonly-fix-check.txt`). 모든 쓰기를 `begin read write` 트랜잭션으로 바꿈(고친 커밋 `2fa9669`). 읽기 전용 설정을 남긴 것은 같은 시각에 돌던 리뷰어 서브에이전트의 스크립트였음(사례 ③). 규칙을 알린 곳: 커밋 `95eaba7`의 공고 2.2절 1번(출제자는 문항을 등록할 수 있음).
- 2026-12-13 ② **시험 스크립트의 잘못된 실패 판정.** 클로드가 만든 `tests/e2e.mjs`가 승인 직후 0.6초만 기다리고 승인 단추가 사라졌는지 확인해, 실제로는 승인된 5건(「저장함: 승인함」)을 FAIL로 판정함(`report/evidence/e2e-local-1.txt` A2 5줄). 화면이 바뀔 때까지 기다리게 고침(커밋 `2fa9669`).
- 2026-12-13 ③ **리뷰어 서브에이전트의 「읽기만 함」 보고가 실제와 다름.** `security-reviewer`가 보고에서 "검사 스크립트는 모두 읽기만 하고"라고 했으나, 그 스크립트(scratchpad `cat.mjs` 8행)가 트랜잭션 풀러 연결에 `set default_transaction_read_only = on`을 실행해 공유 DB 연결에 설정을 남김. 그 뒤 `scripts/db-apply.mjs`가 `cannot execute CREATE TABLE in a read-only transaction`으로 실패하고, DB 트리거 시험 1건도 같은 오류가 남. 증거: `report/evidence/reviewer-readonly-leak.txt`, `db-guards-2-before.txt`(「응시 시작 시각 늦추기 → read-only」 줄). 앱(`2fa9669`)과 적용 스크립트·시험(`7d114f0`)을 모두 `begin read write`로 바꿔 영향을 없앰. 교훈: 트랜잭션 풀러에서는 세션 단위 `SET`을 쓰지 않음.
- 2026-12-13 ④ **DB 트리거가 삭제와 꾸민 제출을 막지 못함(리뷰어 지적 B1~B3을 직접 확인).** 클로드가 만든 `db/schema.sql`(커밋 `27093de`)의 트리거가 `before update`만 걸려 있어, 프로필 삭제(역할 다시 고르기)·시작한 대회 삭제가 통과하고, `qz_contests/questions/attempts_id_seq`에 anon/authenticated 권한이 남아 있었음. 직접 실행한 결과 「뚫림 5」(`report/evidence/db-guards-2-before.txt`, 고치기 전 커밋 `d342c09`) → 고친 뒤 「뚫림 0」(`db-guards-3-after.txt`, 고친 커밋 `7d114f0`). 제출할 때 제출 시각·지각·점수가 서버 시각과 답안에 맞는지도 트리거가 검사하게 함. 규칙을 알린 곳: 커밋 `95eaba7`의 공고 2.1절 「사용자의 역할」 불릿, 2.2절 3번, 2.3절 5번.
- 2026-12-13 ⑤ **시험 중 DB 구조 변경(클로드의 작업 순서 실수).** 자동 시험(`e2e-local-2.txt`)이 도는 중에 클로드가 `db-apply.mjs`로 트리거를 바꿨고, 같은 무렵 출제자2의 문항 저장 응답이 20초를 넘어 시험이 중단됨. 시각이 겹쳐 DDL 잠금 때문으로 추정하나, 잠금을 직접 확인하지는 못함. 교훈: 시험이 도는 동안에는 DB 구조를 바꾸지 않음.
- 2026-12-13 ⑥ **새로 고침도 「화면 이탈」로 셈.** 클로드가 만든 `app/contests/[id]/attempt/attempt-form.tsx`(커밋 `56593d4`)가 `visibilitychange(hidden)`를 모두 이탈로 셈. 배포 앱 자동 시험(`report/evidence/e2e-deployed-1.txt`, build-sha `a8ed3eb`)에서 응시자1이 탭을 2번 옮겼는데 출제자 응시 목록 `leave-count`가 3. 실험(`leave-count-experiment.txt`)으로 새로 고침·주소 이동 때 `pagehide` 다음에 `visibilitychange:hidden`이 오는 것을 확인(고치기 전 커밋 `599c3aa`). `pagehide`/`beforeunload` 뒤의 hidden은 세지 않게 고침(커밋 `6f673bc`). 규칙을 알린 곳: 커밋 `95eaba7`의 공고 2.2절 8번(「다른 탭이나 창으로 옮겨 감」).
- 2026-12-13 ⑦ **깃허브 로그인 실패를 조용히 삼킴.** 클로드가 만든 `app/auth/callback/route.ts`(커밋 `56593d4`)가 `exchangeCodeForSession`의 오류를 무시하고 첫 화면으로 보내, 사용자는 "단추를 눌러도 안 넘어간다"고만 보였음. 클로드 쪽 확인(`tests/github-login.mjs`)은 깃허브 화면까지만 봐서 통과로 판정함. 실패 까닭을 `result`에 보이게 고친 뒤(커밋 `dc00cb8`, 배포 `6f673bc`) 화면에 「막힘: 깃허브 로그인 실패 — Unable to exchange external code」가 나와 Supabase의 Client Secret 문제임을 찾음. 고치기 전 화면 캡처는 없음(사용자 설명만 있음).
- 2026-12-13 ⑧ **시험 스크립트가 다른 요청의 응답을 제출 결과로 읽음.** `tests/e2e.mjs`의 `act()`가 아무 POST 응답이나 기다린 뒤 0.6초 만에 `result`를 읽어, 이탈 기록 요청이 먼저 끝나면 실제로는 제출된(점수 5, 순위표 1위) 응시를 「제출」 FAIL로 판정함(`e2e-local-3.txt`, `e2e-deployed-1.txt` A3·B11). `result` 글이 바뀔 때까지 기다리게 고침.
- 2026-12-13 ⑨ **역할을 정한 뒤에도 머리줄에 「역할 미정」.** 클로드가 만든 `chooseRole`(커밋 `56593d4`, `app/actions.ts`)이 레이아웃을 새로 그리게 하지 않아, 깃허브 첫 로그인 뒤 역할을 출제자로 정하자 본문에는 「대회 개최하기」가 보이는데 머리줄은 「역할 미정」으로 남음. 사용자가 배포 앱(build-sha `6f673bc`)에서 발견해 캡처. 같은 현상을 일회용 계정 시험(`tests/onboarding.mjs`)으로 배포 앱에서 재현(FAIL)하고, 고친 로컬 앱에서 PASS 확인(`report/evidence/onboarding-header.txt`, 고치기 전 커밋 `22f6588`). `revalidatePath("/", "layout")`로 고침(커밋 `ed2be49`).
