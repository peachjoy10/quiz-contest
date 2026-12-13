-- 공정한 온라인 퀴즈 대회 — DB 정의(테이블, 제약, 트리거, 접근 제한)
-- 근거: docs/DESIGN.md 2절, 공고 2.7.2~2.7.3항
-- 여러 번 실행해도 되게 작성함(처음 적용·재적용 모두 가능)

-- ───────── 테이블 ─────────
create table if not exists public.qz_profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  role         text not null check (role in ('setter', 'player')),
  created_at   timestamptz not null default now()
);

create table if not exists public.qz_contests (
  id          bigint generated always as identity primary key,
  setter_id   uuid not null references public.qz_profiles(user_id),
  title       text not null check (char_length(btrim(title)) between 1 and 100),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  source_text text not null default '' check (char_length(source_text) <= 20000),
  created_at  timestamptz not null default now(),
  constraint qz_contests_length check (ends_at - starts_at between interval '6 minutes' and interval '24 hours')
);

create table if not exists public.qz_questions (
  id              bigint generated always as identity primary key,
  contest_id      bigint not null references public.qz_contests(id) on delete cascade,
  body            text not null check (char_length(btrim(body)) between 1 and 1000),
  choices         text[] not null check (array_length(choices, 1) = 4),
  correct_choice  smallint not null check (correct_choice between 1 and 4),
  approved        boolean not null default false,
  criterion       text not null default '' check (char_length(criterion) <= 500),
  evidence        text not null default '' check (char_length(evidence) <= 2000),
  evidence_source text not null default '' check (char_length(evidence_source) <= 500),
  origin          text not null default 'manual' check (origin in ('manual', 'ai')),
  created_at      timestamptz not null default now()
);
create index if not exists qz_questions_contest on public.qz_questions(contest_id);

create table if not exists public.qz_attempts (
  id             bigint generated always as identity primary key,
  contest_id     bigint not null references public.qz_contests(id) on delete cascade,
  player_id      uuid not null references public.qz_profiles(user_id),
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  score          integer check (score >= 0),
  is_late        boolean,
  leave_count    integer not null default 0 check (leave_count >= 0),
  question_order bigint[] not null,
  choice_orders  jsonb not null,
  constraint qz_attempts_once unique (contest_id, player_id)
);

create table if not exists public.qz_responses (
  attempt_id  bigint not null references public.qz_attempts(id) on delete cascade,
  question_id bigint not null references public.qz_questions(id) on delete cascade,
  choice      smallint not null check (choice between 1 and 4),
  primary key (attempt_id, question_id)
);

-- ───────── 트리거: 서버 코드에 버그가 있어도 DB가 규칙을 지키게 함 ─────────

-- 역할·이름은 처음 정한 뒤 바꿀 수 없음. 지우고 다시 고르는 것도 막음(공고 2.1, 2.3-5)
create or replace function public.qz_profiles_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception '막힘: 프로필(역할)은 바꾸거나 지울 수 없음';
end $$;
drop trigger if exists qz_profiles_guard on public.qz_profiles;
create trigger qz_profiles_guard before update or delete on public.qz_profiles
  for each row execute function public.qz_profiles_guard();

-- 대회: 시작 뒤 수정·삭제 금지, 출제자 변경 금지(공고 2.2-3)
create or replace function public.qz_contests_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if now() >= old.starts_at then
      raise exception '막힘: 시작한 대회는 지울 수 없음';
    end if;
    return old;
  end if;
  if new.setter_id <> old.setter_id or new.id <> old.id then
    raise exception '막힘: 대회의 출제자는 바꿀 수 없음';
  end if;
  if now() >= old.starts_at then
    raise exception '막힘: 시작한 대회는 고칠 수 없음';
  end if;
  return new;
end $$;
drop trigger if exists qz_contests_guard on public.qz_contests;
create trigger qz_contests_guard before update or delete on public.qz_contests
  for each row execute function public.qz_contests_guard();

-- 문항: 그 대회 시작 뒤 추가·수정·삭제·승인 금지(공고 2.2-3)
create or replace function public.qz_questions_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  s timestamptz;
begin
  if tg_op = 'UPDATE' and new.contest_id <> old.contest_id then
    raise exception '막힘: 문항의 대회는 바꿀 수 없음';
  end if;
  select starts_at into s from public.qz_contests
    where id = case when tg_op = 'DELETE' then old.contest_id else new.contest_id end;
  if s is not null and now() >= s then
    raise exception '막힘: 시작한 대회의 문항은 바꿀 수 없음';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists qz_questions_guard on public.qz_questions;
create trigger qz_questions_guard before insert or update or delete on public.qz_questions
  for each row execute function public.qz_questions_guard();

-- 응시: 누가·언제 시작했는지와 섞은 순서는 고정, 제출 결과는 한 번만, 지우기 금지(공고 2.2-4·5, 2.3-5)
-- 제출할 때는 제출 시각 = 지금, 지각 여부 = 5분 초과 여부, 점수 = 맞힌 답안 수(지각이면 0)여야 함
create or replace function public.qz_attempts_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  right_count integer;
  late boolean;
begin
  if tg_op = 'DELETE' then
    raise exception '막힘: 응시 기록은 지울 수 없음';
  end if;
  if new.contest_id <> old.contest_id or new.player_id <> old.player_id
     or new.started_at <> old.started_at
     or new.question_order <> old.question_order or new.choice_orders <> old.choice_orders then
    raise exception '막힘: 응시 정보는 바꿀 수 없음';
  end if;
  if old.submitted_at is not null and (
       new.submitted_at is distinct from old.submitted_at
       or new.score is distinct from old.score
       or new.is_late is distinct from old.is_late
       or new.leave_count <> old.leave_count) then
    raise exception '막힘: 제출한 응시는 바꿀 수 없음';
  end if;
  if old.submitted_at is null and new.submitted_at is null
     and (new.score is not null or new.is_late is not null) then
    raise exception '막힘: 점수는 제출할 때만 정해짐';
  end if;
  if old.submitted_at is null and new.submitted_at is not null then
    late := now() > old.started_at + interval '300 seconds';
    select count(*) into right_count
      from public.qz_responses r join public.qz_questions q on q.id = r.question_id
      where r.attempt_id = old.id and r.choice = q.correct_choice;
    if new.submitted_at <> now() or new.is_late is distinct from late
       or new.score is distinct from (case when late then 0 else right_count end) then
      raise exception '막힘: 제출 결과가 서버 시각·답안과 맞지 않음';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists qz_attempts_guard on public.qz_attempts;
create trigger qz_attempts_guard before update or delete on public.qz_attempts
  for each row execute function public.qz_attempts_guard();

-- 답안: 제출한 응시의 답안은 추가·수정·삭제 금지(공고 2.2-4, 2.3-5)
create or replace function public.qz_responses_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  sub timestamptz;
begin
  select submitted_at into sub from public.qz_attempts
    where id = case when tg_op = 'DELETE' then old.attempt_id else new.attempt_id end;
  if sub is not null then
    raise exception '막힘: 제출한 답안은 바꿀 수 없음';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists qz_responses_guard on public.qz_responses;
create trigger qz_responses_guard before insert or update or delete on public.qz_responses
  for each row execute function public.qz_responses_guard();

-- ───────── 접근 제한(강의 8장 방식): publishable 키로 직접 읽고 쓰기 차단 ─────────
-- 앱은 서버에서만 DB에 접속함. 브라우저(anon/authenticated)는 qz_ 테이블에 아무 권한이 없음.
alter table public.qz_profiles  enable row level security;
alter table public.qz_contests  enable row level security;
alter table public.qz_questions enable row level security;
alter table public.qz_attempts  enable row level security;
alter table public.qz_responses enable row level security;

revoke all on public.qz_profiles, public.qz_contests, public.qz_questions,
              public.qz_attempts, public.qz_responses from anon, authenticated;

-- 번호 생성기(시퀀스) 권한도 회수(리뷰어 지적 B1, 2026-12-13 확인)
revoke all on sequence public.qz_contests_id_seq, public.qz_questions_id_seq,
                       public.qz_attempts_id_seq from anon, authenticated;

revoke all on function public.qz_profiles_guard(), public.qz_contests_guard(),
                       public.qz_questions_guard(), public.qz_attempts_guard(),
                       public.qz_responses_guard() from public, anon, authenticated;
-- 앞으로 public 스키마에 만들 테이블·시퀀스·함수에도 브라우저 역할이 권한을 자동으로 받지 않게 함
-- (리뷰어 지적 B1의 「앞으로의 위험」, 2026-12-13 Supabase MCP로 적용)
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

-- 정책(policy)은 일부러 두지 않음: RLS가 켜진 채 정책이 없으면 anon/authenticated는 행을 하나도 볼 수 없음.
