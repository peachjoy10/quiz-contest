# 설계 — 공정한 온라인 퀴즈 대회 웹 앱

근거: `docs/PRD.md`, 공고(커밋 `95eaba7`)

## 1. 구조

```
브라우저 ──(쿠키: Supabase 로그인 토큰)──▶ Next.js 서버(Vercel)
                                         │  ① supabase.auth.getUser()로 토큰 검증 → user_id
                                         │  ② 규칙 검사 + 쓰기를 SQL 트랜잭션 하나로 (pg, DATABASE_URL)
                                         ▼
                                   Supabase Postgres (qz_ 테이블: RLS 켬, anon/authenticated 권한 회수)
```

- **접근 제한 방식: 2가지를 함께 씀.**
  - 강의 7장 방식: 모든 데이터는 서버 코드가 로그인한 사용자에게 보여도 되는 것만 골라 내려보낸다(정답·남의 답안은 쿼리에서 아예 빼냄).
  - 강의 8장 방식: Supabase 로그인 + 모든 `qz_` 테이블에 RLS를 켜고 정책을 두지 않으며, `anon`, `authenticated` 역할의 테이블 권한을 회수한다. publishable 키로 REST·GraphQL에 직접 요청하면 읽기·쓰기가 모두 막힌다.
  - 추가 방어(DB 트리거): 서버 코드에 버그가 있어도 DB가 규칙을 지키게 한다(역할 변경 금지, 시작 뒤 문항·대회 변경 금지, 제출 뒤 답안·점수 변경 금지).
- 브라우저에는 publishable 키와 Supabase 주소만 간다. `DATABASE_URL`, `SUPABASE_SECRET_KEY`, `OPENROUTER_API_KEY`는 서버 전용.
- 시각: 모든 판정은 DB `now()`. 화면의 시각 입력(`2026-12-15T09:00`)은 서버가 `+09:00`(한국 시각)을 붙여 해석한다.

## 2. DB (ER)

```
auth.users 1─1 qz_profiles(user_id PK, display_name, role[setter|player])
qz_profiles 1─N qz_contests(id, setter_id, title, starts_at, ends_at, source_text)
qz_contests 1─N qz_questions(id, contest_id, body, choices text[4], correct_choice 1~4, approved,
                             criterion, evidence, evidence_source, origin[manual|ai])
qz_contests 1─N qz_attempts(id, contest_id, player_id, started_at, submitted_at, score, is_late,
                            leave_count, question_order bigint[], choice_orders jsonb)
qz_profiles 1─N qz_attempts            UNIQUE(contest_id, player_id)  ← 한 대회 한 번만 응시
qz_attempts 1─N qz_responses(attempt_id, question_id, choice 1~4)  PK(attempt_id, question_id)
```

- 공고 2.7.3항 목록에 **더한 열**: `qz_contests.source_text`(대회 자료), `qz_questions.criterion`·`evidence`·`evidence_source`·`origin`, `qz_attempts.is_late`·`leave_count`·`question_order`·`choice_orders`, 각 테이블의 `created_at`. 목록의 테이블·열 이름은 바꾸지 않음(README에 명시).
- 제약: `role in ('setter','player')`, `choices` 길이 4, `correct_choice`·`choice` 1~4, 대회 길이 `6분 ≤ ends_at - starts_at ≤ 24시간`.
- 트리거:
  - `qz_profiles`: 수정 금지(역할·이름 고정).
  - `qz_contests`: 시작 시각이 지난 뒤 수정 금지, `setter_id` 변경 금지.
  - `qz_questions`: 그 대회 시작 시각이 지난 뒤 추가·수정·삭제 금지.
  - `qz_attempts`: `contest_id`, `player_id`, `started_at`, 섞은 순서 변경 금지. 한 번 정한 `submitted_at`, `score`, `is_late` 변경 금지.
  - `qz_responses`: 제출한 응시의 답안 추가·수정·삭제 금지.

## 3. 규칙을 지키는 위치

| 규칙(공고) | 서버 검사(트랜잭션) | DB 장치 |
|---|---|---|
| 역할 고정(2.1) | 프로필 없을 때만 만들기 | 수정 금지 트리거 |
| 출제자만 개최, 자기 대회만(2.2-1) | role·setter_id 확인 | — |
| 시작은 지금 이후, 길이 6분~24시간(2.2-3) | `now()`와 비교 | 길이 CHECK |
| 시작 뒤 문항·시각 변경 금지(2.2-3) | `now() < starts_at` 확인 | 트리거 |
| 승인 4조건(2.5-3) | 승인 시 검사(근거는 자료 안 부분 문자열) | — |
| 응시는 진행 중·승인 5~20개·한 번(2.2-3,4) | `now()` 범위·개수 확인 | UNIQUE(contest_id, player_id) |
| 출제자는 응시 못 함(2.1) | role = player 확인 | — |
| 이어 풀기(2.2-4) | 있는 응시를 그대로 보여 줌 | — |
| 제한 5분, 지각 0점(2.2-5) | `now() > started_at + 5분`이면 지각 | 제출 뒤 변경 금지 트리거 |
| 섞기(2.2-7) | 응시 시작 때 순서를 정해 저장 | — |
| 이탈 횟수(2.2-8) | 자기 미제출 응시만 +1 | — |
| 정답 공개 = 종료 + 5분(2.3-1) | 그 전에는 정답 열을 조회하지 않음 | 직접 조회 차단(권한 회수) |
| 남의 답안 금지(2.3-3) | `player_id = 나` 조건 | 직접 조회 차단 |
| 순위표(2.3-4) | 지각·미제출 제외, `rank()` | — |
| 점수·역할·답안 변경 금지(2.3-5) | 변경 경로 없음 | 트리거 |

## 4. 화면

| 경로 | 내용 | 주요 표지 |
|---|---|---|
| `/` | 로그인 칸 또는 내 정보·로그아웃, 대회 개최 링크, 모든 대회 목록 | `login-*`, `logout`, `contest-new`, `contest-link` |
| `/login` | `/`와 같은 로그인 칸 | `login-*` |
| `/onboarding` | 깃허브 첫 로그인 뒤 이름·역할 고르기(한 번) | — |
| `/auth/callback` | 깃허브 인증 뒤 복귀 | — |
| `/contests/new` | 대회 개최 양식 | `contest-title`, `contest-starts`, `contest-ends`, `contest-save` |
| `/contests/[id]` | 대회 정보, 순위표, (출제자) 자료·AI 초안·문항 양식·초안 카드·응시 목록, (응시자) 응시 시작·이어 풀기·내 답안 | `source-*`, `ai-draft`, `question-*`, `start-attempt`, `leave-count`, `my-*`, `correct-choice`, `leaderboard-row`, `rank`, `name`, `score`, `elapsed`, `result` |
| `/contests/[id]/attempt` | 응시 화면(문항 전체 한 화면, 남은 시간, 이탈 횟수 안내, 제출) | `attempt-question`, `answer-choice`, `submit-answers`, `result` |
| 모든 화면 아래 | 커밋 번호, 제출자 | `build-sha`, `submitter` |

- `result`는 화면마다 1개만 둔다. 「제출」「지각」「막힘」「실패」로 시작한다.
- 초안 카드 1개 = 본문 글 + 그 초안의 `question-approve`. 다른 초안 본문을 같은 카드에 두지 않는다.
- 응시 화면의 선택지(`answer-choice`)는 그 문항의 `attempt-question` 안에 둔다.

## 5. AI 초안
- 서버에서 OpenRouter 호출. 모델 여러 개를 차례로 시도(모델마다 시간 제한), 응답 JSON을 검사.
- 전체 실패 → `result`에 「실패: … 아래 문항 넣기 칸에 직접 입력하세요」.
- 성공한 초안도 손 입력과 똑같이 `approved = false`로 저장되고 같은 승인 검사를 받는다.
