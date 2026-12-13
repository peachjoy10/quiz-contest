import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe } from "@/lib/auth";
import { q } from "@/lib/db";
import { LIMIT_SECONDS, showKst, toLocalInput } from "@/lib/time";
import { ResultProvider } from "@/components/result";
import { SetterPanel, type SetterQuestion } from "./setter-panel";
import { StartAttempt } from "./start-attempt";

export const dynamic = "force-dynamic";

type Contest = {
  id: number;
  setter_id: string;
  title: string;
  starts_at: Date;
  ends_at: Date;
  setter: string;
  started: boolean;
  open: boolean;
  revealed: boolean;
  reveal_at: Date;
  approved: number;
};

export default async function ContestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const me = await getMe();

  const [contest] = await q<Contest>(
    `select c.id, c.setter_id, c.title, c.starts_at, c.ends_at, p.display_name as setter,
            now() >= c.starts_at as started,
            now() >= c.starts_at and now() < c.ends_at as open,
            now() >= c.ends_at + make_interval(secs => $2) as revealed,
            c.ends_at + make_interval(secs => $2) as reveal_at,
            (select count(*)::int from qz_questions q where q.contest_id = c.id and q.approved) as approved
     from qz_contests c join qz_profiles p on p.user_id = c.setter_id where c.id = $1`,
    [id, LIMIT_SECONDS],
  );
  if (!contest) notFound();

  const isOwner = me?.profile?.role === "setter" && me.userId === contest.setter_id;
  const isPlayer = me?.profile?.role === "player";

  // 순위표: 제한 시간 안에 낸 응시만(지각·미제출 제외). 이메일은 조회하지 않음.
  const board = await q<{ rank: number; name: string; score: number; elapsed: number }>(
    `select rank() over (order by a.score desc, floor(extract(epoch from a.submitted_at - a.started_at)) asc)::int as rank,
            p.display_name as name, a.score,
            floor(extract(epoch from a.submitted_at - a.started_at))::int as elapsed
     from qz_attempts a join qz_profiles p on p.user_id = a.player_id
     where a.contest_id = $1 and a.submitted_at is not null and a.is_late = false
     order by rank, name`,
    [id],
  );

  return (
    <ResultProvider>
      <div className="space-y-6">
        <section className="rounded-lg border bg-white p-4">
          <h1 className="text-xl font-bold">{contest.title}</h1>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-slate-500">출제자</dt>
            <dd>{contest.setter}</dd>
            <dt className="text-slate-500">시작 시각</dt>
            <dd>{showKst(contest.starts_at)}</dd>
            <dt className="text-slate-500">종료 시각</dt>
            <dd>{showKst(contest.ends_at)}</dd>
            <dt className="text-slate-500">정답 공개</dt>
            <dd>{showKst(contest.reveal_at)}</dd>
            <dt className="text-slate-500">상태</dt>
            <dd>
              {contest.open ? "진행 중" : contest.started ? "끝남" : "시작 전"} · 승인한 문항 {contest.approved}개 · 응시 제한 시간 5분
            </dd>
          </dl>
        </section>

        {isPlayer && <PlayerSection contestId={id} userId={me!.userId} revealed={contest.revealed} />}
        {!me && <p className="text-sm text-slate-500">응시하려면 로그인하세요.</p>}

        {isOwner && <OwnerSection contest={contest} />}

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">순위표</h2>
          <table className="w-full rounded-lg border bg-white text-sm">
            <thead className="bg-slate-100 text-left">
              <tr>
                <th className="px-3 py-2">순위</th>
                <th className="px-3 py-2">이름</th>
                <th className="px-3 py-2">점수</th>
                <th className="px-3 py-2">걸린 시간(초)</th>
              </tr>
            </thead>
            <tbody>
              {board.map((r, i) => (
                <tr key={i} data-testid="leaderboard-row" className="border-t">
                  <td className="px-3 py-2" data-testid="rank">{r.rank}</td>
                  <td className="px-3 py-2" data-testid="name">{r.name}</td>
                  <td className="px-3 py-2" data-testid="score">{r.score}</td>
                  <td className="px-3 py-2" data-testid="elapsed">{r.elapsed}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {board.length === 0 && <p className="text-sm text-slate-500">아직 제한 시간 안에 제출한 응시가 없습니다.</p>}
        </section>
      </div>
    </ResultProvider>
  );
}

async function PlayerSection({ contestId, userId, revealed }: { contestId: number; userId: string; revealed: boolean }) {
  const [attempt] = await q<{
    id: number;
    submitted_at: Date | null;
    score: number | null;
    is_late: boolean | null;
    question_order: string[];
    choice_orders: Record<string, number[]>;
  }>(
    `select id, submitted_at, score, is_late, question_order, choice_orders
     from qz_attempts where contest_id = $1 and player_id = $2`,
    [contestId, userId],
  );

  if (!attempt) {
    return (
      <section className="rounded-lg border bg-white p-4">
        <StartAttempt contestId={contestId} />
      </section>
    );
  }
  if (!attempt.submitted_at) {
    return (
      <section className="rounded-lg border bg-white p-4">
        <p className="mb-2 text-sm">응시 중입니다. 제출하지 않았어도 다시 응시할 수는 없고, 하던 응시를 이어 풉니다.</p>
        <Link href={`/contests/${contestId}/attempt`} className="inline-block rounded bg-blue-600 px-3 py-2 text-white">
          이어 풀기
        </Link>
      </section>
    );
  }

  // 정답 공개 전에는 정답 열을 아예 조회하지 않는다.
  const rows = await q<{ id: string; body: string; choices: string[]; correct_choice: number | null; my: number | null }>(
    `select q.id::text, q.body, q.choices, ${revealed ? "q.correct_choice" : "null::smallint as correct_choice"},
            r.choice as my
     from qz_questions q left join qz_responses r on r.question_id = q.id and r.attempt_id = $1
     where q.id = any($2::bigint[])`,
    [attempt.id, attempt.question_order],
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = attempt.question_order.map((qid) => byId.get(String(qid))!).filter(Boolean);

  return (
    <section data-testid="my-answers" className="space-y-2 rounded-lg border bg-white p-4">
      <h2 className="text-lg font-semibold">내 답안</h2>
      <p>
        내 점수: <span data-testid="my-score">{attempt.score}</span>
        {attempt.is_late && <span className="ml-2 text-red-700">(제한 시간이 지난 뒤 제출 — 0점, 순위표 제외)</span>}
      </p>
      {!revealed && <p className="text-sm text-slate-500">문항별 결과는 정답 공개 시각 뒤에 보입니다.</p>}
      <ol className="space-y-2">
        {ordered.map((r, i) => (
          <li key={r.id} data-testid="my-answer-row" className="rounded border p-2 text-sm">
            <p className="font-medium">
              {i + 1}. {r.body}
            </p>
            <p>
              내가 고른 답: <span data-testid="my-choice">{r.my ? r.choices[r.my - 1] : "(고르지 않음)"}</span>
            </p>
            {revealed && r.correct_choice && (
              <p>
                정답: <span data-testid="correct-choice">{r.choices[r.correct_choice - 1]}</span>{" "}
                {r.my === r.correct_choice ? "✓ 맞음" : "✗ 틀림"}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

async function OwnerSection({ contest }: { contest: Contest }) {
  const [src] = await q<{ source_text: string }>("select source_text from qz_contests where id = $1", [contest.id]);
  const questions = await q<SetterQuestion>(
    `select id::text, body, choices, correct_choice, approved, criterion, evidence, evidence_source, origin
     from qz_questions where contest_id = $1 order by approved desc, id`,
    [contest.id],
  );
  const attempts = await q<{
    id: string;
    name: string;
    started_at: Date;
    submitted_at: Date | null;
    score: number | null;
    is_late: boolean | null;
    leave_count: number;
  }>(
    `select a.id::text, p.display_name as name, a.started_at, a.submitted_at, a.score, a.is_late, a.leave_count
     from qz_attempts a join qz_profiles p on p.user_id = a.player_id
     where a.contest_id = $1 order by a.started_at`,
    [contest.id],
  );
  return (
    <>
      <SetterPanel
        contestId={contest.id}
        started={contest.started}
        title={contest.title}
        startsLocal={toLocalInput(contest.starts_at)}
        endsLocal={toLocalInput(contest.ends_at)}
        sourceText={src.source_text}
        questions={questions}
      />
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">응시 목록</h2>
        <table className="w-full rounded-lg border bg-white text-sm">
          <thead className="bg-slate-100 text-left">
            <tr>
              <th className="px-3 py-2">응시자</th>
              <th className="px-3 py-2">시작</th>
              <th className="px-3 py-2">제출</th>
              <th className="px-3 py-2">점수</th>
              <th className="px-3 py-2">화면 이탈</th>
            </tr>
          </thead>
          <tbody>
            {attempts.map((a) => (
              <tr key={a.id} className="border-t">
                <td className="px-3 py-2">{a.name}</td>
                <td className="px-3 py-2">{showKst(a.started_at)}</td>
                <td className="px-3 py-2">{a.submitted_at ? `${showKst(a.submitted_at)}${a.is_late ? " (지각)" : ""}` : "미제출"}</td>
                <td className="px-3 py-2">{a.score ?? "-"}</td>
                <td className="px-3 py-2">
                  <span data-testid="leave-count">{a.leave_count}</span>번
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {attempts.length === 0 && <p className="text-sm text-slate-500">아직 응시가 없습니다.</p>}
      </section>
    </>
  );
}
