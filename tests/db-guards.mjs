// 허점 점검 C11: 서버 코드에 버그가 있어도 DB 트리거가 규칙을 지키는지, DB 관리자 연결로 직접 바꿔 본다.
// 모든 시도는 트랜잭션 안에서 하고 되돌린다(데이터는 바뀌지 않음).
// 사용: node --env-file=.env tests/db-guards.mjs
import pg from 'pg';

const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
let blocked = 0;
let open = 0;
async function attempt(label, sql, params = []) {
  await c.query('begin read write');
  try {
    const r = await c.query(sql, params);
    if (r.rowCount === 0) {
      console.log(`(대상 없음) ${label}`);
    } else {
      open++;
      console.log(`!! 뚫림  ${label} → ${r.rowCount}행 바뀜`);
    }
  } catch (e) {
    blocked++;
    console.log(`막힘  ${label} → ${e.message}`);
  } finally {
    await c.query('rollback');
  }
}

await attempt('응시자 역할을 setter로', "update qz_profiles set role = 'setter' where role = 'player'");
await attempt('표시 이름 바꾸기', "update qz_profiles set display_name = display_name || 'x'");
await attempt('시작한 대회의 문항 정답 바꾸기',
  'update qz_questions set correct_choice = 1 where contest_id in (select id from qz_contests where now() >= starts_at)');
await attempt('시작한 대회에 문항 추가',
  `insert into qz_questions (contest_id, body, choices, correct_choice)
   select id, '추가', array['a','b','c','d'], 1 from qz_contests where now() >= starts_at limit 1`);
await attempt('시작한 대회의 문항 승인 취소',
  'update qz_questions set approved = false where approved and contest_id in (select id from qz_contests where now() >= starts_at)');
await attempt('시작한 대회의 종료 시각 늘리기',
  "update qz_contests set ends_at = ends_at + interval '1 hour' where now() >= starts_at");
await attempt('제출한 응시의 점수 올리기', 'update qz_attempts set score = score + 1 where submitted_at is not null');
await attempt('제출한 응시를 미제출로 되돌리기', 'update qz_attempts set submitted_at = null where submitted_at is not null');
await attempt('응시 시작 시각 늦추기(시간 벌기)', "update qz_attempts set started_at = started_at + interval '10 minutes'");
await attempt('제출한 응시의 답안 바꾸기',
  'update qz_responses set choice = 1 where attempt_id in (select id from qz_attempts where submitted_at is not null)');
await attempt('제출 전 점수 미리 넣기', 'update qz_attempts set score = 99 where submitted_at is null');
await attempt('같은 대회 두 번째 응시',
  `insert into qz_attempts (contest_id, player_id, question_order, choice_orders)
   select contest_id, player_id, question_order, choice_orders from qz_attempts limit 1`);
await attempt('대회 길이 3분', "update qz_contests set ends_at = starts_at + interval '3 minutes' where now() < starts_at");
// 리뷰어 지적 B2·B3(2026-12-13) — 직접 실행해 확인
await attempt('응시 기록 지우기(다시 응시하려고)', 'delete from qz_attempts where id = (select min(id) from qz_attempts)');
await attempt('프로필 지우기(역할을 다시 고르려고)', "delete from qz_profiles where user_id = (select user_id from qz_profiles where role = 'player' limit 1)");
await attempt('시작한 대회 지우기', 'delete from qz_contests where id = (select min(id) from qz_contests where now() >= starts_at)');
await attempt('제출 전 응시에 결과 꾸며 넣기(빠른 시각·999점)',
  "update qz_attempts set submitted_at = started_at + interval '1 second', score = 999, is_late = false where id = (select min(id) from qz_attempts where submitted_at is null)");

// 리뷰어 지적 B3: 제출 전 응시가 없을 때도 검사하려고, 되돌리는 트랜잭션 안에서 임시 응시를 만들고 결과를 꾸며 본다
for (const [label, setSql] of [
  ['임시 응시에 결과 꾸며 넣기(빠른 시각·999점)', "submitted_at = started_at + interval '1 second', score = 999, is_late = false"],
  ['임시 응시(답안 0개)에 지금 시각으로 3점 제출', 'submitted_at = now(), score = 3, is_late = false'],
  ['임시 응시에 제출 없이 점수만 넣기', 'score = 5'],
]) {
  await c.query('begin read write');
  try {
    const ins = await c.query(`
      insert into qz_attempts (contest_id, player_id, question_order, choice_orders)
      select c.id, p.user_id, '{}', '{}' from qz_contests c cross join qz_profiles p
      where p.role = 'player' and not exists (select 1 from qz_attempts a where a.contest_id = c.id and a.player_id = p.user_id)
      limit 1 returning id`);
    if (!ins.rowCount) {
      console.log(`(대상 없음) ${label}`);
    } else {
      await c.query(`update qz_attempts set ${setSql} where id = $1`, [ins.rows[0].id]);
      open++;
      console.log(`!! 뚫림  ${label}`);
    }
  } catch (e) {
    blocked++;
    console.log(`막힘  ${label} → ${e.message}`);
  } finally {
    await c.query('rollback');
  }
}

// 리뷰어 지적 B1: 시퀀스 권한
const seq = await c.query(`
  select c.relname, has_sequence_privilege('anon', c.oid, 'update') as anon_update,
         has_sequence_privilege('authenticated', c.oid, 'usage') as auth_usage
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'S' and c.relname like 'qz\\_%' order by 1`);
for (const r of seq.rows) {
  const bad = r.anon_update || r.auth_usage;
  bad ? open++ : blocked++;
  console.log(`${bad ? '!! 열림' : '막힘'}  시퀀스 ${r.relname} 권한 → anon update ${r.anon_update}, authenticated usage ${r.auth_usage}`);
}
await c.end();
console.log(`\n결과: 막힘 ${blocked}, 뚫림 ${open}`);
process.exitCode = open ? 1 : 0;
