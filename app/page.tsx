import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginBox } from "@/components/login-box";
import { getMe } from "@/lib/auth";
import { q } from "@/lib/db";
import { showKst } from "@/lib/time";

export const dynamic = "force-dynamic";

type Row = { id: number; title: string; starts_at: Date; ends_at: Date; setter: string; status: string };

export default async function Home({ searchParams }: { searchParams: Promise<{ login_error?: string }> }) {
  const { login_error } = await searchParams;
  const me = await getMe();
  if (me && !me.profile) redirect("/onboarding");
  // 시작 전·진행 중·끝난 대회를 모두, 개수 제한 없이 보인다(공고 2.6.1 보완).
  const contests = await q<Row>(
    `select c.id, c.title, c.starts_at, c.ends_at, p.display_name as setter,
            case when now() < c.starts_at then '시작 전' when now() < c.ends_at then '진행 중' else '끝남' end as status
     from qz_contests c join qz_profiles p on p.user_id = c.setter_id
     order by c.starts_at desc, c.id desc`,
  );
  return (
    <div className="space-y-6">
      {!me && <LoginBox error={typeof login_error === "string" ? login_error.slice(0, 200) : undefined} />}
      {me?.profile?.role === "setter" && (
        <Link data-testid="contest-new" href="/contests/new" className="inline-block rounded bg-blue-600 px-3 py-2 text-white hover:bg-blue-500">
          대회 개최하기
        </Link>
      )}
      <section className="space-y-2">
        <h1 className="text-xl font-bold">대회 목록 ({contests.length}개)</h1>
        {contests.length === 0 && <p className="text-slate-500">아직 대회가 없습니다.</p>}
        <ul className="divide-y rounded-lg border bg-white">
          {contests.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <Link data-testid="contest-link" href={`/contests/${c.id}`} className="font-medium text-blue-700 underline">
                {c.title}
              </Link>
              <span className="text-xs text-slate-500">
                [{c.status}] {showKst(c.starts_at)} ~ {showKst(c.ends_at)} · 출제자 {c.setter}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
