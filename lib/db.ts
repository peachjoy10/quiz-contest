import "server-only";
import pg from "pg";

// 서버에서만 DB에 접속한다. DATABASE_URL은 브라우저로 내려가지 않는다.
const globalForPool = globalThis as unknown as { qzPool?: pg.Pool };

function makePool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 설정되지 않음");
  return new pg.Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 10_000,
  });
}

export function pool(): pg.Pool {
  if (!globalForPool.qzPool) globalForPool.qzPool = makePool();
  return globalForPool.qzPool;
}

export async function q<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

// 규칙 검사와 쓰기를 한 트랜잭션으로 묶는다.
// 트랜잭션 풀러는 DB 연결을 여러 손님이 나눠 쓰므로, 앞 손님이 남긴 읽기 전용 설정이 섞일 수 있다.
// 그래서 늘 「읽고 쓰기」 트랜잭션으로 명시해 시작한다(2026-12-13 자동 시험에서 발견, report/evidence/e2e-local-1*.txt).
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin read write");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** 쓰기 한 문장(읽고 쓰기 트랜잭션으로 실행) */
export async function qw<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  return tx(async (c) => (await c.query<T>(text, params)).rows);
}
