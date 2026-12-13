import { redirect } from "next/navigation";
import { createContest } from "@/app/actions";
import { ActionForm, ResultProvider } from "@/components/result";
import { getMe } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function NewContest() {
  const me = await getMe();
  if (!me) redirect("/login");
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h1 className="text-lg font-bold">대회 개최</h1>
      <p className="text-sm text-slate-600">
        시각은 한국 시각입니다. 시작은 지금 이후, 길이는 6분 이상 24시간 이하. 응시 제한 시간은 5분입니다.
      </p>
      <ResultProvider>
        <ActionForm action={createContest} className="space-y-3">
          <label className="block">
            대회 이름
            <input data-testid="contest-title" name="title" required maxLength={100} className="mt-1 block w-full rounded border px-2 py-1" />
          </label>
          <label className="block">
            시작 시각
            <input data-testid="contest-starts" name="starts_at" type="datetime-local" required className="mt-1 block rounded border px-2 py-1" />
          </label>
          <label className="block">
            종료 시각
            <input data-testid="contest-ends" name="ends_at" type="datetime-local" required className="mt-1 block rounded border px-2 py-1" />
          </label>
          <button data-testid="contest-save" className="rounded bg-blue-600 px-3 py-2 text-white">
            저장
          </button>
        </ActionForm>
      </ResultProvider>
    </section>
  );
}
