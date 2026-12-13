import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { q } from "@/lib/db";
import { LIMIT_SECONDS } from "@/lib/time";
import { ResultProvider } from "@/components/result";
import { AttemptForm, type ShownQuestion } from "./attempt-form";

export const dynamic = "force-dynamic";

export default async function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const contestId = Number(raw);
  if (!Number.isSafeInteger(contestId) || contestId <= 0) notFound();
  const me = await getMe();
  if (!me) redirect("/login");

  // 자기 응시만 연다(남의 응시는 주소를 알아도 볼 수 없음).
  const [a] = await q<{
    id: string;
    title: string;
    submitted_at: Date | null;
    question_order: string[];
    choice_orders: Record<string, number[]>;
    leave_count: number;
    seconds_left: number;
  }>(
    `select a.id::text, c.title, a.submitted_at, a.question_order, a.choice_orders, a.leave_count,
            floor(extract(epoch from (a.started_at + make_interval(secs => $3)) - now()))::int as seconds_left
     from qz_attempts a join qz_contests c on c.id = a.contest_id
     where a.contest_id = $1 and a.player_id = $2`,
    [contestId, me.userId, LIMIT_SECONDS],
  );

  if (!a) {
    return (
      <ResultProvider initial="막힘: 이 대회에서 시작한 응시가 없음">
        <Link href={`/contests/${contestId}`} className="underline">
          대회 화면으로
        </Link>
      </ResultProvider>
    );
  }
  if (a.submitted_at) {
    return (
      <ResultProvider initial="막힘: 이미 제출했음(제출한 답안은 고칠 수 없음)">
        <Link href={`/contests/${contestId}`} className="underline">
          대회 화면에서 내 답안 보기
        </Link>
      </ResultProvider>
    );
  }

  // 정답 번호는 조회하지 않는다. 선택지는 이 응시에 정해 둔 순서로 섞어서 보낸다.
  const rows = await q<{ id: string; body: string; choices: string[] }>(
    "select id::text, body, choices from qz_questions where id = any($1::bigint[])",
    [a.question_order],
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const questions: ShownQuestion[] = a.question_order.map((qid) => {
    const r = byId.get(String(qid))!;
    return { id: r.id, body: r.body, choices: a.choice_orders[r.id].map((n) => r.choices[n - 1]) };
  });

  return (
    <ResultProvider>
      <AttemptForm
        attemptId={a.id}
        contestId={contestId}
        title={a.title}
        questions={questions}
        secondsLeft={a.seconds_left}
        leaveCount={a.leave_count}
      />
    </ResultProvider>
  );
}
