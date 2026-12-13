import type { Metadata } from "next";
import Link from "next/link";
import { logout } from "./actions";
import { getMe } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "공정한 퀴즈 대회",
  description: "출제자가 대회를 열고 응시자가 5분 안에 푸는 퀴즈 대회",
};

const SUBMITTER = process.env.NEXT_PUBLIC_SUBMITTER ?? "1933 김지유";
const SHA = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7);

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const me = await getMe().catch(() => null);
  return (
    <html lang="ko">
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <header className="border-b bg-white">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="font-bold">
              공정한 퀴즈 대회
            </Link>
            {me ? (
              <div className="flex items-center gap-3 text-sm">
                <span>
                  {me.profile ? `${me.profile.display_name} (${me.profile.role === "setter" ? "출제자" : "응시자"})` : "역할 미정"}
                </span>
                <form action={logout}>
                  <button data-testid="logout" className="rounded border px-2 py-1 hover:bg-slate-100">
                    로그아웃
                  </button>
                </form>
              </div>
            ) : (
              <Link href="/login" className="text-sm underline">
                로그인
              </Link>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
        <footer className="mx-auto flex max-w-4xl gap-4 px-4 py-6 text-xs text-slate-500">
          <span>
            커밋 <span data-testid="build-sha">{SHA}</span>
          </span>
          <span data-testid="submitter">{SUBMITTER}</span>
        </footer>
      </body>
    </html>
  );
}
