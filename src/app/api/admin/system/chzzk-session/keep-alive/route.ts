import { NextResponse } from "next/server"
import { assertAdminOpsAuthorized } from "@/lib/admin-auth"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  CHZZK_CLIENT_ID,
  CHZZK_CLIENT_SECRET,
  CHZZK_OPENAPI_BASE_URL,
  CIME_CLIENT_ID,
  CIME_CLIENT_SECRET,
  CIME_OPENAPI_BASE_URL,
  SOOP_CLIENT_ID,
  SOOP_OPENAPI_BASE_URL,
} from "@/config/env"
import { refreshChzzkToken, getChzzkProfile } from "@/lib/server/chzzk"
import { decryptString, encryptString } from "@/lib/server/crypto"
import { getOAuthProvider } from "@/lib/server/oauth/registry"
import type { SupportedPlatform } from "@/types/live"

export const dynamic = "force-dynamic"

interface EndpointPingResult {
  endpoint: string
  ok: boolean
  status: number
  error?: string
}

async function pingEndpoint(
  url: string,
  headers: HeadersInit,
  label: string
): Promise<EndpointPingResult> {
  try {
    const res = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
    })
    return {
      endpoint: label,
      ok: res.ok,
      status: res.status,
      ...(res.ok ? {} : { error: await res.text().catch(() => res.statusText) }),
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Network error"
    return {
      endpoint: label,
      ok: false,
      status: 0,
      error: message,
    }
  }
}

async function refreshPlatformOAuthAccount(
  supabase: ReturnType<typeof createAdminClient>,
  provider: Exclude<SupportedPlatform, "chzzk">
) {
  const oauthProvider = getOAuthProvider(provider)
  if (!oauthProvider.isConfigured()) {
    return { status: "unconfigured" as const }
  }

  const { data: account } = await supabase
    .from("connected_accounts")
    .select("*")
    .eq("provider", provider)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!account) {
    return { status: "not_connected" as const }
  }

  try {
    if (!account.refresh_token_encrypted) {
      throw new Error("FORMAT_ERROR: 저장된 리프레시 토큰이 없습니다.")
    }

    const currentRefreshToken = decryptString(account.refresh_token_encrypted)
    const newTokenData = await oauthProvider.refreshToken(currentRefreshToken)

    // 씨미는 Refresh Token Rotation(1회용)이므로 새 토큰을 즉시 DB에 저장
    const encryptedAccessToken = encryptString(newTokenData.accessToken)
    const encryptedRefreshToken = newTokenData.refreshToken
      ? encryptString(newTokenData.refreshToken)
      : account.refresh_token_encrypted
    const tokenExpiresAt = newTokenData.expiresIn
      ? new Date(Date.now() + newTokenData.expiresIn * 1000).toISOString()
      : null

    const { error: updateError } = await supabase
      .from("connected_accounts")
      .update({
        access_token_encrypted: encryptedAccessToken,
        refresh_token_encrypted: encryptedRefreshToken,
        token_expires_at: tokenExpiresAt,
        updated_at: new Date().toISOString(),
      })
      .eq("id", account.id)

    if (updateError) throw updateError

    const profile = await oauthProvider.fetchUserProfile(newTokenData.accessToken)
    return {
      status: "success" as const,
      channelName: profile.providerUsername,
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown OAuth error"
    return {
      status: "error" as const,
      error: msg,
    }
  }
}

/**
 * 멀티 플랫폼 Open API Keep-Alive 엔드포인트
 *
 * 1) 치지직 Open API 90일 미사용 자동 삭제 방지 및 OAuth 토큰 주기적 갱신
 * 2) SOOP / 씨미가 설정된 경우 공개 API 핑 및 연동 계정 토큰 갱신 함께 수행
 */
export async function POST(req: Request) {
  const authError = await assertAdminOpsAuthorized(req)
  if (authError) return authError

  if (!CHZZK_CLIENT_ID || !CHZZK_CLIENT_SECRET) {
    return NextResponse.json(
      {
        success: false,
        error: "CHZZK_CLIENT_ID 또는 CHZZK_CLIENT_SECRET 환경변수가 설정되지 않았습니다.",
      },
      { status: 500 }
    )
  }

  const supabase = createAdminClient()

  // 1. 치지직 Client 인증 기반 Open API 호출
  const { data: sampleStreamer } = await supabase
    .from("streamers")
    .select("channel_id")
    .eq("platform", "chzzk")
    .not("channel_id", "is", null)
    .limit(1)
    .maybeSingle()

  const chzzkHeaders = {
    "Client-Id": CHZZK_CLIENT_ID,
    "Client-Secret": CHZZK_CLIENT_SECRET,
    "Content-Type": "application/json",
  }

  const clientPings: EndpointPingResult[] = [
    await pingEndpoint(
      `${CHZZK_OPENAPI_BASE_URL}/open/v1/lives?size=1`,
      chzzkHeaders,
      "chzzk:/open/v1/lives?size=1"
    ),
    await pingEndpoint(
      `${CHZZK_OPENAPI_BASE_URL}/open/v1/categories/search?query=talk&size=1`,
      chzzkHeaders,
      "chzzk:/open/v1/categories/search?query=talk&size=1"
    ),
  ]

  if (sampleStreamer?.channel_id) {
    clientPings.push(
      await pingEndpoint(
        `${CHZZK_OPENAPI_BASE_URL}/open/v1/channels?channelIds=${encodeURIComponent(sampleStreamer.channel_id)}`,
        chzzkHeaders,
        `chzzk:/open/v1/channels`
      )
    )
  }

  // 2. 치지직 OAuth Keep-Alive
  let oauthResult: {
    status: "success" | "needs_reconnect" | "not_connected" | "error"
    channelName?: string
    error?: string
  } = { status: "not_connected" }

  const { data: account } = await supabase
    .from("connected_accounts")
    .select("*")
    .eq("provider", "chzzk")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (account) {
    const logData: {
      target_user_id: string
      status: string
      token_refreshed: boolean
      profile_fetched: boolean
      target_channel_id?: string
      target_channel_name?: string
      error_message?: string
    } = {
      target_user_id: account.user_id,
      status: "failure",
      token_refreshed: false,
      profile_fetched: false,
    }

    try {
      if (!account.refresh_token_encrypted) {
        throw new Error("FORMAT_ERROR: 저장된 리프레시 토큰이 없습니다.")
      }

      const refreshToken = decryptString(account.refresh_token_encrypted)
      const newTokenData = await refreshChzzkToken(refreshToken)
      logData.token_refreshed = true

      const encryptedAccessToken = encryptString(newTokenData.accessToken)
      const encryptedRefreshToken = encryptString(newTokenData.refreshToken)
      const tokenExpiresAt = newTokenData.expiresIn
        ? new Date(Date.now() + newTokenData.expiresIn * 1000).toISOString()
        : null

      const { error: updateError } = await supabase
        .from("connected_accounts")
        .update({
          access_token_encrypted: encryptedAccessToken,
          refresh_token_encrypted: encryptedRefreshToken,
          token_expires_at: tokenExpiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", account.id)

      if (updateError) throw updateError

      const profile = await getChzzkProfile(newTokenData.accessToken)
      logData.profile_fetched = true
      logData.target_channel_id = profile.channelId
      logData.target_channel_name = profile.channelName
      logData.status = "success"

      oauthResult = {
        status: "success",
        channelName: profile.channelName,
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unknown OAuth error"
      logData.error_message = msg
      const isReconnectNeeded =
        msg.includes("FORMAT_ERROR") ||
        msg.includes("KEY_MISMATCH") ||
        msg.includes("401") ||
        msg.includes("INVALID_TOKEN") ||
        msg.includes("토큰 갱신 실패")
      oauthResult = {
        status: isReconnectNeeded ? "needs_reconnect" : "error",
        error: msg,
      }
    }

    const { error: logErr } = await supabase
      .from("chzzk_keep_alive_logs")
      .insert(logData)
    if (logErr) {
      console.error("chzzk_keep_alive_logs 기록 실패:", logErr)
    }
  }

  // 3. SOOP / 씨미 선택적 Keep-Alive (환경변수가 설정된 경우에만 수행)
  const additionalPlatforms: Record<string, unknown> = {}

  if (SOOP_CLIENT_ID) {
    const soopPing = await pingEndpoint(
      `${SOOP_OPENAPI_BASE_URL}/broad/list?client_id=${encodeURIComponent(SOOP_CLIENT_ID)}&page_no=1`,
      { Accept: "application/json" },
      "soop:/broad/list"
    )
    const soopOAuth = await refreshPlatformOAuthAccount(supabase, "soop")
    additionalPlatforms.soop = { ping: soopPing, oauth: soopOAuth }
  }

  if (CIME_CLIENT_ID && CIME_CLIENT_SECRET) {
    const cimePing = await pingEndpoint(
      `${CIME_OPENAPI_BASE_URL}/open/v1/lives?size=1`,
      {
        "Client-Id": CIME_CLIENT_ID,
        "Client-Secret": CIME_CLIENT_SECRET,
        "Content-Type": "application/json",
      },
      "cime:/open/v1/lives?size=1"
    )
    const cimeOAuth = await refreshPlatformOAuthAccount(supabase, "cime")
    additionalPlatforms.cime = { ping: cimePing, oauth: cimeOAuth }
  }

  const clientApiSuccessCount = clientPings.filter((p) => p.ok).length

  if (clientApiSuccessCount === 0) {
    return NextResponse.json(
      {
        success: false,
        message: "모든 치지직 Client Open API 호출에 실패했습니다.",
        executedAt: new Date().toISOString(),
        clientApi: {
          successCount: clientApiSuccessCount,
          totalCount: clientPings.length,
          results: clientPings,
        },
        oauth: oauthResult,
        additionalPlatforms,
      },
      { status: 500 }
    )
  }

  return NextResponse.json({
    success: true,
    message: "멀티 플랫폼 API Keep-Alive 호출을 완료했습니다.",
    executedAt: new Date().toISOString(),
    clientApi: {
      successCount: clientApiSuccessCount,
      totalCount: clientPings.length,
      results: clientPings,
    },
    oauth: oauthResult,
    additionalPlatforms,
  })
}
