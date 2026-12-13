import { redirect } from "next/navigation";
import { LoginBox } from "@/components/login-box";
import { getMe } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getMe()) redirect("/");
  return <LoginBox />;
}
