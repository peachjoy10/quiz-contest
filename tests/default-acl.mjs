// 기본 권한(ALTER DEFAULT PRIVILEGES) 확인: public 스키마에 앞으로 만들 객체에 anon/authenticated 권한이 붙는지
// 사용: node --env-file=.env tests/default-acl.mjs   (조회만 함)
import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin read only');
const { rows } = await c.query(`
  select pg_get_userbyid(d.defaclrole) as creator,
         case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions' else d.defaclobjtype::text end as kind,
         array_to_string(array(select a::text from unnest(d.defaclacl) a where a::text ~ '^(anon|authenticated)='), ' ') as browser_roles
  from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace
  where n.nspname = 'public' order by 1, 2`);
await c.query('rollback');
console.table(rows);
const open = rows.filter((r) => r.creator === 'postgres' && r.browser_roles);
console.log(open.length ? `!! postgres가 만들 객체에 브라우저 역할 권한이 남음: ${open.map((r) => r.kind).join(', ')}` : 'postgres가 만들 객체에는 anon/authenticated 기본 권한 없음');
await c.end();
