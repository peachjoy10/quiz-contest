import "server-only";
import { q } from "./db";
import { supabaseServer } from "./supabase/server";

export type Role = "setter" | "player";
export type Me = {
  userId: string;
  email: string | null;
  profile: { display_name: string; role: Role } | null;
};

// 서버가 Supabase에 토큰을 검증받은 사용자만 믿는다(브라우저가 보낸 id는 믿지 않음).
export async function getMe(): Promise<Me | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const rows = await q<{ display_name: string; role: Role }>(
    "select display_name, role from qz_profiles where user_id = $1",
    [data.user.id],
  );
  return { userId: data.user.id, email: data.user.email ?? null, profile: rows[0] ?? null };
}
