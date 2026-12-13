import { redirect } from "next/navigation";
import { chooseRole } from "@/app/actions";
import { ActionForm, ResultProvider } from "@/components/result";
import { getMe } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Onboarding() {
  const me = await getMe();
  if (!me) redirect("/login");
  if (me.profile) redirect("/");
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h1 className="text-lg font-bold">처음 오셨군요 — 이름과 역할을 정하세요</h1>
      <p className="text-sm text-red-700">역할은 한 번 정하면 바꿀 수 없습니다.</p>
      <ResultProvider>
        <ActionForm action={chooseRole} className="space-y-3">
          <label className="block">
            표시 이름(순위표에 보임)
            <input name="display_name" required maxLength={40} className="mt-1 block w-full rounded border px-2 py-1" />
          </label>
          <fieldset className="flex gap-4">
            <label>
              <input type="radio" name="role" value="player" required /> 응시자
            </label>
            <label>
              <input type="radio" name="role" value="setter" /> 출제자
            </label>
          </fieldset>
          <button className="rounded bg-blue-600 px-3 py-2 text-white">정하기</button>
        </ActionForm>
      </ResultProvider>
    </section>
  );
}
