import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// 로그인(세션 쿠키)만 Supabase로 처리한다. publishable 키는 공개되어도 되는 값.
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // 서버 컴포넌트에서는 쿠키를 쓸 수 없음 — proxy가 세션을 갱신한다.
          }
        },
      },
    },
  );
}
