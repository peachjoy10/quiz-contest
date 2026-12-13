"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { PoolClient } from "pg";
import { generateDrafts } from "@/lib/ai";
import { getMe, type Me } from "@/lib/auth";
import { qw, tx } from "@/lib/db";
import { approvalProblems } from "@/lib/rules";
import { shuffle } from "@/lib/shuffle";
import { supabaseServer } from "@/lib/supabase/server";
import { LIMIT_SECONDS, parseKst } from "@/lib/time";

export type ActionResult = { result: string; redirectTo?: string };

// 서버 액션은 누구나 직접 호출할 수 있는 POST 요청이다.
// 그러므로 모든 인자를 다시 검사하고, 사용자 id는 검증된 로그인에서만 가져온다.

const blocked = (why: string): ActionResult => ({ result: `막힘: ${why}` });
const str = (v: FormDataEntryValue | null, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const toId = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** DB 트리거·제약이 막은 오류를 「막힘」으로 바꾼다 */
function dbBlocked(e: unknown): ActionResult {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.startsWith("막힘")) return { result: msg };
  if (msg.includes("qz_attempts_once")) return blocked("이 대회에는 이미 응시했음");
  if (msg.includes("qz_contests_length")) return blocked("대회 길이는 6분 이상 24시간 이하여야 함");
  if (msg.includes("check constraint")) return blocked("입력 값이 규칙에 맞지 않음");
  console.error(e);
  return blocked("처리하지 못함");
}

async function requireRole(role: "setter" | "player"): Promise<Me | ActionResult> {
  const me = await getMe();
  if (!me) return blocked("로그인이 필요함");
  if (!me.profile) return blocked("역할을 먼저 정해야 함");
  if (me.profile.role !== role) {
    return blocked(role === "setter" ? "출제자만 할 수 있음" : "응시자만 할 수 있음");
  }
  return me;
}
const isResult = (x: unknown): x is ActionResult =>
  typeof x === "object" && x !== null && "result" in x;

// ───────── 로그인 ─────────

export async function loginWithPassword(fd: FormData): Promise<ActionResult> {
  const email = str(fd.get("email"), 200);
  const password = typeof fd.get("password") === "string" ? String(fd.get("password")) : "";
  if (!email || !password) return blocked("이메일과 비밀번호를 넣어야 함");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return blocked("이메일 또는 비밀번호가 맞지 않음");
  revalidatePath("/", "layout"); // 머리줄(레이아웃)의 로그인 정보도 새로 그리게
  return { result: "로그인함", redirectTo: "/" };
}

export async function loginWithGithub(): Promise<void> {
  // 배포에서는 Vercel이 주는 고정 주소로 돌아오게 한다(요청 헤더는 위조될 수 있음). 로컬에서만 헤더를 쓴다.
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  let base: string;
  if (prod) {
    base = `https://${prod}`;
  } else {
    const h = await headers();
    const host = h.get("host") ?? "localhost:3000";
    base = `${host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https"}://${host}`;
  }
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: `${base}/auth/callback` },
  });
  if (error || !data.url) redirect("/?login=failed");
  redirect(data.url);
}

export async function logout(): Promise<void> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/");
}

export async function chooseRole(fd: FormData): Promise<ActionResult> {
  const me = await getMe();
  if (!me) return blocked("로그인이 필요함");
  if (me.profile) return blocked("역할은 이미 정했으며 바꿀 수 없음");
  const name = str(fd.get("display_name"), 40);
  const role = fd.get("role");
  if (!name) return blocked("표시 이름을 넣어야 함");
  if (role !== "setter" && role !== "player") return blocked("역할을 골라야 함");
  const rows = await qw(
    `insert into qz_profiles (user_id, display_name, role) values ($1, $2, $3)
     on conflict (user_id) do nothing returning user_id`,
    [me.userId, name, role],
  );
  if (rows.length === 0) return blocked("역할은 이미 정했으며 바꿀 수 없음");
  revalidatePath("/", "layout"); // 머리줄의 「역할 미정」이 남지 않게
  return { result: "역할을 정함", redirectTo: "/" };
}

// ───────── 대회 ─────────

function checkTimes(starts: Date | null, ends: Date | null): string | null {
  if (!starts || !ends) return "시작·종료 시각 형식이 맞지 않음";
  const min = (ends.getTime() - starts.getTime()) / 60_000;
  if (min < 6 || min > 24 * 60) return "대회 길이는 6분 이상 24시간 이하여야 함";
  return null;
}

export async function createContest(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const title = str(fd.get("title"), 100);
  if (!title) return blocked("대회 이름을 넣어야 함");
  const starts = parseKst(fd.get("starts_at"));
  const ends = parseKst(fd.get("ends_at"));
  const bad = checkTimes(starts, ends);
  if (bad) return blocked(bad);
  try {
    // 시작 시각은 지금 이후(분 단위 입력을 고려해 1분 여유). 판정은 DB 시각으로.
    const rows = await qw<{ id: number }>(
      `insert into qz_contests (setter_id, title, starts_at, ends_at)
       select $1, $2, $3, $4 where $3::timestamptz >= now() - interval '1 minute'
       returning id`,
      [me.userId, title, starts!.toISOString(), ends!.toISOString()],
    );
    if (rows.length === 0) return blocked("시작 시각은 지금 이후여야 함");
    return { result: "저장함", redirectTo: `/contests/${rows[0].id}` };
  } catch (e) {
    return dbBlocked(e);
  }
}

export async function updateContest(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const id = toId(fd.get("contest_id"));
  const title = str(fd.get("title"), 100);
  const starts = parseKst(fd.get("starts_at"));
  const ends = parseKst(fd.get("ends_at"));
  if (!id || !title) return blocked("입력 값이 맞지 않음");
  const bad = checkTimes(starts, ends);
  if (bad) return blocked(bad);
  try {
    const rows = await qw(
      `update qz_contests set title = $3, starts_at = $4, ends_at = $5
       where id = $1 and setter_id = $2 and now() < starts_at
         and $4::timestamptz >= now() - interval '1 minute'
       returning id`,
      [id, me.userId, title, starts!.toISOString(), ends!.toISOString()],
    );
    if (rows.length === 0) return blocked("자기 대회를 시작 전에만, 시작 시각을 지금 이후로 고칠 수 있음");
    return { result: "저장함: 대회 정보를 고침" };
  } catch (e) {
    return dbBlocked(e);
  }
}

/** 출제자 본인의, 아직 시작하지 않은 대회인지 잠그고 확인 */
async function lockOwnContest(c: PoolClient, contestId: number, userId: string) {
  const r = await c.query<{ setter_id: string; started: boolean; source_text: string }>(
    `select setter_id, now() >= starts_at as started, source_text
     from qz_contests where id = $1 for update`,
    [contestId],
  );
  const row = r.rows[0];
  if (!row) return "대회가 없음";
  if (row.setter_id !== userId) return "자기가 만든 대회만 고칠 수 있음";
  if (row.started) return "시작한 대회는 고칠 수 없음";
  return row;
}

export async function saveSource(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const id = toId(fd.get("contest_id"));
  const text = typeof fd.get("source_text") === "string" ? String(fd.get("source_text")).slice(0, 20000) : "";
  if (!id) return blocked("대회가 없음");
  try {
    return await tx(async (c) => {
      const own = await lockOwnContest(c, id, me.userId);
      if (typeof own === "string") return blocked(own);
      await c.query("update qz_contests set source_text = $2 where id = $1", [id, text]);
      return { result: "저장함: 자료를 저장함" };
    });
  } catch (e) {
    return dbBlocked(e);
  }
}

// ───────── 문항 ─────────

function readQuestion(fd: FormData) {
  const choices = [1, 2, 3, 4].map((i) => str(fd.get(`choice_${i}`), 200));
  return {
    body: str(fd.get("body"), 1000),
    choices,
    correct: Number(fd.get("correct_choice")),
    criterion: str(fd.get("criterion"), 500),
    evidence: str(fd.get("evidence"), 2000),
    evidence_source: str(fd.get("evidence_source"), 500),
  };
}

export async function saveQuestion(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const contestId = toId(fd.get("contest_id"));
  const questionId = fd.get("question_id") ? toId(fd.get("question_id")) : null;
  const d = readQuestion(fd);
  if (!contestId) return blocked("대회가 없음");
  if (!d.body) return blocked("본문을 넣어야 함");
  if (d.choices.some((c) => !c)) return blocked("선택지 4개를 모두 넣어야 함");
  if (![1, 2, 3, 4].includes(d.correct)) return blocked("정답은 1~4 가운데 하나여야 함");
  try {
    return await tx(async (c) => {
      const own = await lockOwnContest(c, contestId, me.userId);
      if (typeof own === "string") return blocked(own);
      // 자료 칸을 함께 보냈으면 같이 저장(공고 2.6.10: 자료가 비지 않게)
      const src = fd.get("source_text");
      if (typeof src === "string" && src.trim() !== "") {
        await c.query("update qz_contests set source_text = $2 where id = $1", [contestId, src.slice(0, 20000)]);
      }
      const params = [contestId, d.body, d.choices, d.correct, d.criterion, d.evidence, d.evidence_source];
      if (questionId) {
        // 고치면 다시 초안이 됨(다시 승인 검사를 받게)
        const r = await c.query(
          `update qz_questions set body = $2, choices = $3, correct_choice = $4, criterion = $5,
             evidence = $6, evidence_source = $7, approved = false
           where id = $8 and contest_id = $1 returning id`,
          [...params, questionId],
        );
        if (r.rowCount === 0) return blocked("이 대회의 문항이 아님");
        return { result: "저장함: 문항을 고쳐 초안으로 되돌림" };
      }
      await c.query(
        `insert into qz_questions (contest_id, body, choices, correct_choice, criterion, evidence, evidence_source, origin)
         values ($1, $2, $3, $4, $5, $6, $7, 'manual')`,
        params,
      );
      return { result: "저장함: 초안으로 저장함" };
    });
  } catch (e) {
    return dbBlocked(e);
  }
}

/** 문항과 그 대회를 잠그고 소유·시작 전인지 확인 */
async function lockOwnQuestion(c: PoolClient, questionId: number, userId: string) {
  const r = await c.query<{ contest_id: number }>("select contest_id from qz_questions where id = $1", [questionId]);
  if (!r.rows[0]) return "문항이 없음";
  const own = await lockOwnContest(c, r.rows[0].contest_id, userId);
  if (typeof own === "string") return own;
  const qr = await c.query<{
    body: string;
    choices: string[];
    criterion: string;
    evidence: string;
    evidence_source: string;
    approved: boolean;
  }>("select body, choices, criterion, evidence, evidence_source, approved from qz_questions where id = $1 for update", [
    questionId,
  ]);
  return { contest: own, question: qr.rows[0] };
}

export async function approveQuestion(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const id = toId(fd.get("question_id"));
  if (!id) return blocked("문항이 없음");
  try {
    return await tx(async (c) => {
      const got = await lockOwnQuestion(c, id, me.userId);
      if (typeof got === "string") return blocked(got);
      if (got.question.approved) return blocked("이미 승인한 문항임");
      const problems = approvalProblems(got.question, got.contest.source_text);
      if (problems.length > 0) return blocked(problems.join("; "));
      await c.query("update qz_questions set approved = true where id = $1", [id]);
      return { result: "저장함: 승인함" };
    });
  } catch (e) {
    return dbBlocked(e);
  }
}

export async function unapproveQuestion(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const id = toId(fd.get("question_id"));
  if (!id) return blocked("문항이 없음");
  try {
    return await tx(async (c) => {
      const got = await lockOwnQuestion(c, id, me.userId);
      if (typeof got === "string") return blocked(got);
      await c.query("update qz_questions set approved = false where id = $1", [id]);
      return { result: "저장함: 승인을 취소함" };
    });
  } catch (e) {
    return dbBlocked(e);
  }
}

export async function deleteQuestion(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const id = toId(fd.get("question_id"));
  if (!id) return blocked("문항이 없음");
  try {
    return await tx(async (c) => {
      const got = await lockOwnQuestion(c, id, me.userId);
      if (typeof got === "string") return blocked(got);
      await c.query("delete from qz_questions where id = $1", [id]);
      return { result: "저장함: 문항을 지움" };
    });
  } catch (e) {
    return dbBlocked(e);
  }
}

export async function aiDraft(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("setter");
  if (isResult(me)) return me;
  const id = toId(fd.get("contest_id"));
  if (!id) return blocked("대회가 없음");
  const typed = typeof fd.get("source_text") === "string" ? String(fd.get("source_text")).slice(0, 20000) : "";
  let source = "";
  try {
    const own = await tx(async (c) => {
      const o = await lockOwnContest(c, id, me.userId);
      if (typeof o === "string") return o;
      if (typed.trim() !== "") {
        await c.query("update qz_contests set source_text = $2 where id = $1", [id, typed]);
        return typed;
      }
      return o.source_text;
    });
    if (own === "대회가 없음" || own === "자기가 만든 대회만 고칠 수 있음" || own === "시작한 대회는 고칠 수 없음") {
      return blocked(own);
    }
    source = own;
  } catch (e) {
    return dbBlocked(e);
  }
  if (source.trim() === "") return blocked("자료 칸에 글을 먼저 넣어야 함");
  const out = await generateDrafts(source);
  if (!out.ok) {
    return { result: `실패: AI 초안을 만들지 못함(${out.reason}). 아래 「문항 넣기」 칸에 직접 입력하세요.` };
  }
  try {
    const n = await tx(async (c) => {
      const o = await lockOwnContest(c, id, me.userId);
      if (typeof o === "string") throw new Error(`막힘: ${o}`);
      for (const d of out.drafts) {
        await c.query(
          `insert into qz_questions (contest_id, body, choices, correct_choice, criterion, evidence, evidence_source, origin)
           values ($1, $2, $3, $4, $5, $6, $7, 'ai')`,
          [id, d.body, d.choices, d.correct_choice, d.criterion, d.evidence, d.evidence_source],
        );
      }
      return out.drafts.length;
    });
    return { result: `저장함: AI 초안 ${n}개를 만듦(${out.model}). 확인한 뒤 승인하세요.` };
  } catch (e) {
    return dbBlocked(e);
  }
}

// ───────── 응시 ─────────

export async function startAttempt(fd: FormData): Promise<ActionResult> {
  const me = await requireRole("player");
  if (isResult(me)) return me;
  const id = toId(fd.get("contest_id"));
  if (!id) return blocked("대회가 없음");
  try {
    return await tx(async (c) => {
      const cr = await c.query<{ setter_id: string; open: boolean; before: boolean }>(
        `select setter_id, now() >= starts_at and now() < ends_at as open, now() < starts_at as before
         from qz_contests where id = $1 for share`,
        [id],
      );
      const contest = cr.rows[0];
      if (!contest) return blocked("대회가 없음");
      if (contest.setter_id === me.userId) return blocked("자기가 만든 대회에는 응시할 수 없음");
      const prev = await c.query("select id from qz_attempts where contest_id = $1 and player_id = $2", [id, me.userId]);
      if (prev.rowCount) return blocked("이 대회에는 이미 응시했음(한 번만 응시할 수 있음)");
      if (!contest.open) return blocked(contest.before ? "아직 시작하지 않은 대회임" : "이미 끝난 대회임");
      const qs = await c.query<{ id: string }>("select id from qz_questions where contest_id = $1 and approved", [id]);
      const n = qs.rowCount ?? 0;
      if (n < 5 || n > 20) return blocked(`승인한 문항이 5~20개일 때만 응시할 수 있음(지금 ${n}개)`);
      const order = shuffle(qs.rows.map((r) => r.id));
      const choiceOrders: Record<string, number[]> = {};
      for (const qid of order) choiceOrders[qid] = shuffle([1, 2, 3, 4]);
      const ins = await c.query(
        `insert into qz_attempts (contest_id, player_id, question_order, choice_orders)
         values ($1, $2, $3, $4) on conflict (contest_id, player_id) do nothing returning id`,
        [id, me.userId, order, JSON.stringify(choiceOrders)],
      );
      if (!ins.rowCount) return blocked("이 대회에는 이미 응시했음(한 번만 응시할 수 있음)");
      return { result: "응시를 시작함", redirectTo: `/contests/${id}/attempt` };
    });
  } catch (e) {
    return dbBlocked(e);
  }
}

/** answers: { [문항 id]: 화면에 보인 선택지 위치 1~4 } */
export async function submitAnswers(attemptIdRaw: unknown, answersRaw: unknown): Promise<ActionResult> {
  const me = await requireRole("player");
  if (isResult(me)) return me;
  const attemptId = toId(attemptIdRaw);
  if (!attemptId) return blocked("응시가 없음");
  const answers = typeof answersRaw === "object" && answersRaw !== null ? (answersRaw as Record<string, unknown>) : {};
  try {
    return await tx(async (c) => {
      const ar = await c.query<{
        submitted_at: Date | null;
        question_order: string[];
        choice_orders: Record<string, number[]>;
        late: boolean;
      }>(
        `select submitted_at, question_order, choice_orders,
                now() > started_at + make_interval(secs => $3) as late
         from qz_attempts where id = $1 and player_id = $2 for update`,
        [attemptId, me.userId, LIMIT_SECONDS],
      );
      const a = ar.rows[0];
      if (!a) return blocked("자기 응시가 아님");
      if (a.submitted_at) return blocked("이미 제출했음(제출한 답안은 고칠 수 없음)");
      const valid = new Set(a.question_order.map(String));
      const picks: [string, number][] = [];
      for (const [qid, pos] of Object.entries(answers)) {
        const p = Number(pos);
        if (!valid.has(qid) || !Number.isInteger(p) || p < 1 || p > 4) continue;
        picks.push([qid, a.choice_orders[qid][p - 1]]); // 화면 위치 → 섞기 전 번호
      }
      for (const [qid, choice] of picks) {
        await c.query("insert into qz_responses (attempt_id, question_id, choice) values ($1, $2, $3)", [
          attemptId,
          qid,
          choice,
        ]);
      }
      const sr = await c.query<{ n: number }>(
        `select count(*)::int as n from qz_responses r join qz_questions q on q.id = r.question_id
         where r.attempt_id = $1 and r.choice = q.correct_choice`,
        [attemptId],
      );
      const score = a.late ? 0 : sr.rows[0].n;
      await c.query("update qz_attempts set submitted_at = now(), score = $2, is_late = $3 where id = $1", [
        attemptId,
        score,
        a.late,
      ]);
      return a.late
        ? { result: "지각: 제한 시간(5분)이 지난 뒤 제출해 0점으로 기록함" }
        : { result: `제출: ${a.question_order.length}문항 중 ${score}개 맞힘` };
    });
  } catch (e) {
    return dbBlocked(e);
  }
}

/** 응시 화면을 벗어난 횟수 +1(자기 응시, 제출 전만) */
export async function recordLeave(attemptIdRaw: unknown): Promise<number | null> {
  const me = await getMe();
  const attemptId = toId(attemptIdRaw);
  if (!me || !attemptId) return null;
  const rows = await qw<{ leave_count: number }>(
    `update qz_attempts set leave_count = leave_count + 1
     where id = $1 and player_id = $2 and submitted_at is null returning leave_count`,
    [attemptId, me.userId],
  );
  return rows[0]?.leave_count ?? null;
}
