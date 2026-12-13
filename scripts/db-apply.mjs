// db/schema.sql을 DATABASE_URL의 DB에 적용한다. 사용: node --env-file=.env scripts/db-apply.mjs
import { readFileSync } from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL 없음');
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  // 트랜잭션 풀러에 남은 읽기 전용 설정을 피하려고 읽고 쓰기 트랜잭션으로 적용
  await client.query('begin read write');
  await client.query(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await client.query('commit');
  const { rows } = await client.query(`
    select c.relname as table, c.relrowsecurity as rls,
           has_table_privilege('anon', c.oid, 'select') as anon_select,
           has_table_privilege('authenticated', c.oid, 'update') as auth_update
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname like 'qz\\_%' and c.relkind = 'r' order by 1`);
  console.table(rows);
} finally {
  await client.end();
}
