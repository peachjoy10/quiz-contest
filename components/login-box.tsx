"use client";

import { loginWithGithub, loginWithPassword } from "@/app/actions";
import { ActionForm, ResultProvider } from "./result";

export function LoginBox({ error }: { error?: string }) {
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="font-semibold">로그인</h2>
      <form action={loginWithGithub}>
        <button data-testid="login-github" className="w-full rounded bg-slate-900 px-3 py-2 text-white hover:bg-slate-700">
          깃허브로 로그인
        </button>
      </form>
      <ResultProvider initial={error ? `막힘: 깃허브 로그인 실패 — ${error}` : ""}>
        <ActionForm action={loginWithPassword} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input data-testid="login-email" name="email" type="email" placeholder="이메일(채점용)" required className="rounded border px-2 py-1" />
          <input data-testid="login-password" name="password" type="password" placeholder="비밀번호" required className="rounded border px-2 py-1" />
          <button data-testid="login-submit" className="rounded border px-3 py-1 hover:bg-slate-100">
            이메일 로그인
          </button>
        </ActionForm>
      </ResultProvider>
    </section>
  );
}
