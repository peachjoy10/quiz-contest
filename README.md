# 공정한 온라인 퀴즈 대회 웹 앱

제출자: 1933 김지유 · 기말 과제(공고: `docs/기말 과제 공고 261126.md`, 보완 `docs/기말 과제 공고 261204 보완 6건.md`)

- **앱 주소**: https://quiz-contest-5ff2.vercel.app
- **저장소**: https://github.com/peachjoy10/quiz-contest

## 쓰는 법

**출제자**
1. 깃허브(또는 채점용 이메일)로 로그인하고, 처음이면 역할을 「출제자」로 고릅니다(한 번 정하면 바꿀 수 없음).
2. 첫 화면 「대회 개최하기」에서 이름과 시작·종료 시각(한국 시각, 길이 6분~24시간)을 저장합니다.
3. 대회 화면에서 자료를 저장하고, 문항을 손으로 넣거나 「AI 초안」으로 만든 뒤 초안마다 「승인」합니다(5~20개). 시작 뒤에는 고칠 수 없습니다. 같은 화면 아래 「응시 목록」에서 응시마다 화면 이탈 횟수를 봅니다.

**응시자**
1. 로그인하고 역할을 「응시자」로 고릅니다.
2. 진행 중인 대회의 화면에서 「응시 시작」을 누르면 5분 안에 모든 문항을 풀고 「답안 제출」합니다. 새로 고침하거나 다시 들어와도 같은 응시를 이어 풉니다.
3. 제출 뒤 대회 화면 「내 답안」에서 점수를 보고, 정답 공개 시각(종료 + 5분) 뒤에는 정답도 봅니다.

**외부인**: 로그인하지 않고 첫 화면 → 대회 화면에서 순위표를 봅니다.

## 접근 제한 방식: 2가지 방식을 함께 씀

- **강의 7장 방식**: 모든 데이터는 Next.js 서버가 로그인 토큰을 검증한 뒤(`supabase.auth.getUser()`), 그 사용자에게 보여도 되는 것만 골라 보냅니다. 규칙 검사와 쓰기는 서버의 SQL 트랜잭션 하나로 하고, 시각은 DB `now()`로 판정합니다.
- **강의 8장 방식**: Supabase 로그인(깃허브 OAuth + 이메일·비밀번호)을 쓰고, 모든 `qz_` 테이블에 RLS를 켜고 정책을 두지 않으며 `anon`, `authenticated`의 테이블 권한을 회수했습니다. 그래서 브라우저에 공개된 publishable 키로 REST에 직접 요청하면 모두 `permission denied`가 됩니다.
- **DB 트리거**: 역할 변경, 시작 뒤 문항·대회 변경, 제출 뒤 답안·점수 변경을 DB가 막습니다(`db/schema.sql`).

## DB 구조(공고 2.7.3항 목록에서 바꾼 점)

목록의 테이블·열 이름은 그대로 두고 **열만 더했습니다**. 정의 전체: `db/schema.sql`.

| 테이블 | 더한 열 | 쓰임 |
|---|---|---|
| `qz_profiles` | `created_at` | 만든 시각 |
| `qz_contests` | `source_text`, `created_at` | 대회의 자료(근거 문장 검사에 씀) |
| `qz_questions` | `criterion`, `evidence`, `evidence_source`, `origin`, `created_at` | 판단 기준, 근거 문장, 근거의 출처, 손 입력/AI 구분 |
| `qz_attempts` | `is_late`, `leave_count`, `question_order`, `choice_orders` | 지각 여부, 화면 이탈 횟수, 응시자별 문항 순서·선택지 순서 |

- `qz_attempts`에 `UNIQUE(contest_id, player_id)`: 한 대회에 한 번만 응시
- `qz_responses`의 기본키 `(attempt_id, question_id)`

## 단계별 문서

기본 경로를 따릅니다: `docs/PRD.md`, `docs/DESIGN.md`, `docs/PLAN.md`, `docs/TEST-PLAN.md`, 커스텀 명령어 `.claude/commands/evidence.md`, 서브에이전트 `.claude/agents/security-reviewer.md`, 스킬 `.claude/skills/testid-check/SKILL.md`.

## 개발·시험

```
npm install
npm run dev                                   # .env 필요(.env는 커밋하지 않음)
npm test                                      # 승인 규칙·시각 단위 시험
node --env-file=.env scripts/db-apply.mjs     # db/schema.sql 적용
node --env-file=.env tests/e2e.mjs [주소]     # 전체 흐름 자동 시험(약 15분)
node --env-file=.env tests/direct-access.mjs  # publishable 키 직접 접근 시험
node --env-file=.env tests/db-guards.mjs      # DB 트리거 시험(되돌림)
```
node --env-file=.env tests/onboarding.mjs [주소]   # 첫 로그인 뒤 역할 고르기·머리줄(일회용 @example.test 계정을 만듦)
node --env-file=.env tests/default-acl.mjs    # 앞으로 만들 객체의 기본 권한 조회
node tests/github-login.mjs [주소]            # 깃허브 로그인 단추 → 깃허브 인증 화면
node --env-file=.env scripts/create-grader-accounts.mjs  # 채점용 계정 5개(비밀번호는 .env)
```

## 로그인

- 깃허브 로그인: Supabase Auth의 GitHub provider(깃허브 OAuth 앱의 callback은 Supabase `/auth/v1/callback`). 로그인 뒤 `/auth/callback`에서 세션을 만들고, 처음이면 `/onboarding`에서 표시 이름과 역할을 한 번 고릅니다. 실패하면 첫 화면 `result`에 까닭이 보입니다.
- 채점용 이메일·비밀번호 로그인: 계정 5개는 `scripts/create-grader-accounts.mjs`로 만들었고(가입 확인 메일 없이 바로 로그인), 역할은 DB(`qz_profiles.role`)에 정해 두었습니다.
- 시험용으로 `e2e-new-…@example.test` 계정 몇 개가 있습니다(`tests/onboarding.mjs`가 만듦). 실제 사람의 계정이 아닙니다.

## 시험 결과(증거 원문: `report/evidence/`)

| 시험 | 결과 | 파일 |
|---|---|---|
| 배포 앱 전체 흐름(기본 기능·규칙, 채점용 계정 5개) | PASS 49, FAIL 0 | `e2e-deployed-2.txt` |
| publishable 키로 DB 직접 읽기·쓰기 | 막힘 16 / 16 | `direct-access-2-final.txt` |
| DB 트리거(서버 코드 버그 가정) | 막힘 21 / 21 | `db-guards-4-final.txt` |
| 깃허브 로그인 단추 | 깃허브 인증 화면으로 이어짐 | `github-login-deployed.txt` |

클로드가 틀린 사례와 고친 커밋은 `CLAUDE.md`의 「클로드가 틀린 사례 기록」에 있습니다.
