import { createClient } from "@/lib/supabase/server"
import { getServerUser } from "@/lib/auth/server-user"

/**
 * 현재 요청의 로그인 사용자가 관리자인지 확인한다.
 *
 * Server Action은 화면을 거치지 않고 액션 ID로 직접 호출할 수 있어서
 * /admin 경로를 막는 미들웨어만으로는 보호되지 않는다. 관리자 기능은 액션 안에서 다시 확인한다.
 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  const user = await getServerUser()
  if (!user) return false

  const supabase = await createClient()
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle()

  return data?.role === "admin"
}
