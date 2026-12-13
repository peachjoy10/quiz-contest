// 채점용 계정 5개(공고 4.2절 1번)를 만들고 qz_profiles에 역할을 넣는다.
// 사용: node --env-file=.env scripts/create-grader-accounts.mjs
// 비밀번호는 .env의 GRADER_PASSWORD(5개 공통) 또는 GRADER_PASSWORD_SETTER1 … _PLAYER3(계정별)에서 읽는다. 화면에 출력하지 않는다.
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const ACCOUNTS = [
  { key: 'SETTER1', email: 'haewoong150+setter1@gmail.com', name: '출제자1', role: 'setter' },
  { key: 'SETTER2', email: 'haewoong150+setter2@gmail.com', name: '출제자2', role: 'setter' },
  { key: 'PLAYER1', email: 'haewoong150+player1@gmail.com', name: '응시자1', role: 'player' },
  { key: 'PLAYER2', email: 'haewoong150+player2@gmail.com', name: '응시자2', role: 'player' },
  { key: 'PLAYER3', email: 'haewoong150+player3@gmail.com', name: '응시자3', role: 'player' },
];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error('NEXT_PUBLIC_SUPABASE_URL 또는 SUPABASE_SECRET_KEY 없음');
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const existing = new Map();
for (let page = 1; ; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  data.users.forEach((u) => existing.set(u.email, u.id));
  if (data.users.length < 1000) break;
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  for (const a of ACCOUNTS) {
    const password = process.env[`GRADER_PASSWORD_${a.key}`] || process.env.GRADER_PASSWORD;
    if (!password) throw new Error(`${a.key} 비밀번호 없음`);
    let id = existing.get(a.email);
    if (id) {
      const { error } = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
      if (error) throw error;
    } else {
      const { data, error } = await admin.auth.admin.createUser({ email: a.email, password, email_confirm: true });
      if (error) throw error;
      id = data.user.id;
    }
    await db.query(
      `insert into qz_profiles (user_id, display_name, role) values ($1, $2, $3) on conflict (user_id) do nothing`,
      [id, a.name, a.role],
    );
    const { rows } = await db.query('select display_name, role from qz_profiles where user_id = $1', [id]);
    const ok = rows[0]?.role === a.role && rows[0]?.display_name === a.name;
    console.log(`${a.email} → ${rows[0]?.display_name} / ${rows[0]?.role} ${ok ? '확인' : '!! 다름'}`);
  }
  // 실제 로그인으로 확인(publishable 키)
  const pub = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  for (const a of ACCOUNTS) {
    const password = process.env[`GRADER_PASSWORD_${a.key}`] || process.env.GRADER_PASSWORD;
    const { error } = await pub.auth.signInWithPassword({ email: a.email, password });
    console.log(`로그인 시험 ${a.email}: ${error ? '실패 ' + error.message : '성공'}`);
    await pub.auth.signOut();
  }
} finally {
  await db.end();
}
