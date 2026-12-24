/**
 * connected_accounts 쓰기 전용 저장소 (서버 전용)
 *
 * 브라우저 공개 키로 연동 행을 위조하지 못하도록 anon/authenticated의 쓰기 권한을 회수했기 때문에
 * 저장과 삭제는 service_role로만 처리한다. service_role은 RLS를 우회하므로
 * userId에는 반드시 supabase.auth.getUser()로 검증한 세션의 사용자 ID만 넘긴다.
 */
import "server-only"
import { createAdminClient } from "@/lib/supabase/admin"
import type { SupportedPlatform } from "@/types/live"

const UNIQUE_VIOLATION = "23505"

export interface ConnectedAccountInput {
  providerUserId: string
  providerUsername: string | null
  accessTokenEncrypted: string
  refreshTokenEncrypted: string | null
  tokenExpiresAt: string | null
}

export type SaveConnectedAccountResult = "saved" | "already_linked" | "db_error"

export async function saveConnectedAccount(
  userId: string,
  provider: SupportedPlatform,
  account: ConnectedAccountInput
): Promise<SaveConnectedAccountResult> {
  const supabase = createAdminClient()
  const values = {
    provider_username: account.providerUsername,
    access_token_encrypted: account.accessTokenEncrypted,
    refresh_token_encrypted: account.refreshTokenEncrypted,
    token_expires_at: account.tokenExpiresAt,
    updated_at: new Date().toISOString(),
  }

  // upsert를 쓰면 RLS가 없는 service_role이 다른 사용자의 행을 user_id까지 덮어쓴다.
  // 그래서 INSERT가 충돌하면 본인 행일 때만 UPDATE한다.
  const { error: insertError } = await supabase.from("connected_accounts").insert({
    user_id: userId,
    provider,
    provider_user_id: account.providerUserId,
    ...values,
  })

  if (!insertError) return "saved"
  if (insertError.code !== UNIQUE_VIOLATION) {
    console.error(`[connected-accounts:${provider}] 저장 에러 코드:`, insertError.code)
    return "db_error"
  }

  const { data: updated, error: updateError } = await supabase
    .from("connected_accounts")
    .update(values)
    .eq("user_id", userId)
    .eq("provider", provider)
    .eq("provider_user_id", account.providerUserId)
    .select("id")

  if (updateError) {
    console.error(`[connected-accounts:${provider}] 갱신 에러 코드:`, updateError.code)
    return "db_error"
  }

  // 0건이면 채널이 다른 사용자에게 연동됐거나, 본인이 같은 플랫폼의 다른 채널을 이미 연동한 상태다.
  return updated.length > 0 ? "saved" : "already_linked"
}

export async function deleteConnectedAccount(userId: string, provider: SupportedPlatform) {
  const { error } = await createAdminClient()
    .from("connected_accounts")
    .delete()
    .eq("user_id", userId)
    .eq("provider", provider)

  return { error }
}
