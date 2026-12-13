import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// 깃허브 인증 뒤 돌아오는 곳. 코드를 세션으로 바꾸고 첫 화면으로 보낸다(역할이 없으면 첫 화면이 역할 고르기로 보냄).
// 실패하면 까닭을 첫 화면의 result에 보이도록 넘긴다(조용히 실패하지 않게).
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const home = new URL("/", url.origin);
  let why = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (code && !why) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) why = error.message;
  } else if (!code && !why) {
    why = "인증 코드가 없음";
  }
  if (why) home.searchParams.set("login_error", why.slice(0, 200));
  return NextResponse.redirect(home);
}
