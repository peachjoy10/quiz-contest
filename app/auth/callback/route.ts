import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// 깃허브 인증 뒤 돌아오는 곳. 코드를 세션으로 바꾸고 첫 화면으로 보낸다(역할이 없으면 첫 화면이 역할 고르기로 보냄).
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await supabaseServer();
    await supabase.auth.exchangeCodeForSession(code);
  }
  return NextResponse.redirect(new URL("/", url.origin));
}
