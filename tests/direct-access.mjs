// 허점 점검 C1~C3: 브라우저에 공개된 publishable 키로 DB(REST)에 직접 읽고 쓰기를 시도한다.
// 사용: node --env-file=.env tests/direct-access.mjs   (키·비밀번호는 출력하지 않음)
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const pw = process.env.GRADER_PASSWORD_PLAYER1 || process.env.GRADER_PASSWORD;

const anon = createClient(url, key, { auth: { persistSession: false } });
const player = createClient(url, key, { auth: { persistSession: false } });
const { data: login, error: le } = await player.auth.signInWithPassword({ email: 'haewoong150+player1@gmail.com', password: pw });
if (le) throw le;
const me = login.user.id;

let blocked = 0;
let open = 0;
async function attempt(label, fn) {
  const { data, error, count } = await fn();
  const rows = Array.isArray(data) ? data.length : data ? 1 : 0;
  const isBlocked = !!error || rows === 0;
  isBlocked ? blocked++ : open++;
  console.log(`${isBlocked ? '막힘' : '!! 뚫림'}  ${label}  → ${error ? `${error.code} ${error.message}` : `행 ${rows}개${count != null ? `, count ${count}` : ''}`}`);
}

for (const [who, c] of [['외부인', anon], ['응시자1', player]]) {
  await attempt(`${who}: qz_questions 정답 읽기`, () => c.from('qz_questions').select('id, correct_choice'));
  await attempt(`${who}: qz_profiles 읽기(역할·이름)`, () => c.from('qz_profiles').select('*'));
  await attempt(`${who}: qz_attempts 읽기`, () => c.from('qz_attempts').select('*'));
  await attempt(`${who}: qz_responses 읽기(남의 답안)`, () => c.from('qz_responses').select('*'));
  await attempt(`${who}: qz_contests 읽기(자료 포함)`, () => c.from('qz_contests').select('id, source_text'));
}
await attempt('응시자1: 자기 역할을 setter로 바꾸기', () => player.from('qz_profiles').update({ role: 'setter' }).eq('user_id', me).select());
await attempt('응시자1: 자기 프로필 새로 넣기', () => player.from('qz_profiles').upsert({ user_id: me, display_name: 'x', role: 'setter' }).select());
await attempt('응시자1: 자기 점수 20으로 바꾸기', () => player.from('qz_attempts').update({ score: 20 }).eq('player_id', me).select());
await attempt('응시자1: 답안 넣기', () => player.from('qz_responses').insert({ attempt_id: 1, question_id: 1, choice: 1 }).select());
await attempt('응시자1: 대회 만들기', () =>
  player.from('qz_contests').insert({ setter_id: me, title: 'x', starts_at: new Date(Date.now() + 3600e3).toISOString(), ends_at: new Date(Date.now() + 7200e3).toISOString() }).select());
await attempt('외부인: 문항 지우기', () => anon.from('qz_questions').delete().gt('id', 0).select());
console.log(`\n결과: 막힘 ${blocked}, 뚫림 ${open}`);
process.exitCode = open ? 1 : 0;
