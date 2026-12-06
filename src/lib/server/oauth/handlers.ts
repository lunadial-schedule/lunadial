/**
 * 멀티 플랫폼 OAuth 시작 · 콜백 · 해제 공통 Route Handler 구현 (서버 전용)
 */
import crypto from "crypto"
import { cookies } from "next/headers"
import { type NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { decryptString, encryptString } from "@/lib/server/crypto"
import { getOAuthProvider } from "@/lib/server/oauth/registry"
import type { SupportedPlatform } from "@/types/live"

function getStateCookieName(provider: SupportedPlatform): string {
  return `${provider}_oauth_state`
}

export async function handleOAuthStart(provider: SupportedPlatform) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 })
  }

  const oauthProvider = getOAuthProvider(provider)
  if (!oauthProvider.isConfigured()) {
    return NextResponse.json(
      { error: `${provider.toUpperCase()} 연동 환경변수가 설정되지 않았습니다.` },
      { status: 503 }
    )
  }

  try {
    const state = crypto.randomBytes(16).toString("hex")
    const cookieStore = await cookies()
    cookieStore.set(getStateCookieName(provider), state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 10,
    })

    const authUrl = oauthProvider.buildAuthUrl(state)
    return NextResponse.redirect(authUrl)
  } catch (error) {
    console.error(`[oauth:${provider}] OAuth 시작 실패:`, error)
    return NextResponse.json({ error: "연동 초기화에 실패했습니다." }, { status: 500 })
  }
}

export async function handleOAuthCallback(
  request: NextRequest,
  provider: SupportedPlatform
) {
  const searchParams = request.nextUrl.searchParams
  const code = searchParams.get("code")
  const receivedState = searchParams.get("state")
  const errorParam = searchParams.get("error")

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin
  const buildRedirect = (status: "success" | "error", reason?: string) => {
    const target = new URL(`${appUrl}/settings/account`)
    target.searchParams.set("oauth_provider", provider)
    target.searchParams.set("oauth_status", status)
    if (reason) target.searchParams.set("oauth_reason", reason)
    return target
  }

  const oauthProvider = getOAuthProvider(provider)

  if (errorParam || !code || (oauthProvider.supportsStateParam && !receivedState)) {
    return NextResponse.redirect(buildRedirect("error", "canceled"))
  }

  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (!user || userError) {
      return NextResponse.redirect(buildRedirect("error", "unauthorized"))
    }

    // CSRF 방지 검증 (state 미지원 플랫폼은 동일 브라우저 세션의 pending 쿠키 존재 확인)
    const cookieStore = await cookies()
    const cookieName = getStateCookieName(provider)
    const savedState = cookieStore.get(cookieName)?.value
    if (savedState) {
      cookieStore.delete(cookieName)
    }

    const isValidState = oauthProvider.supportsStateParam
      ? Boolean(savedState && savedState === receivedState)
      : Boolean(savedState)

    if (!isValidState) {
      return NextResponse.redirect(buildRedirect("error", "invalid_state"))
    }

    const tokenData = await oauthProvider.exchangeCode(code, receivedState || undefined)
    const profileData = await oauthProvider.fetchUserProfile(tokenData.accessToken)

    const tokenExpiresAt = tokenData.expiresIn
      ? new Date(Date.now() + tokenData.expiresIn * 1000).toISOString()
      : null

    const encryptedAccessToken = encryptString(tokenData.accessToken)
    const encryptedRefreshToken = tokenData.refreshToken
      ? encryptString(tokenData.refreshToken)
      : null

    const { error: dbError } = await supabase.from("connected_accounts").upsert(
      {
        user_id: user.id,
        provider,
        provider_user_id: profileData.providerUserId,
        provider_username: profileData.providerUsername,
        access_token_encrypted: encryptedAccessToken,
        refresh_token_encrypted: encryptedRefreshToken,
        token_expires_at: tokenExpiresAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "provider, provider_user_id" }
    )

    if (dbError) {
      console.error(`[oauth:${provider}] 연동 정보 저장 에러:`, dbError)
      const reason = dbError.code === "23505" ? "already_linked" : "db_error"
      return NextResponse.redirect(buildRedirect("error", reason))
    }

    return NextResponse.redirect(buildRedirect("success"))
  } catch (err: unknown) {
    console.error(`[oauth:${provider}] 콜백 에러:`, err)
    return NextResponse.redirect(buildRedirect("error", "server_error"))
  }
}

export async function handleOAuthDisconnect(provider: SupportedPlatform) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (!user || userError) {
      return NextResponse.json({ error: "인증되지 않은 사용자입니다." }, { status: 401 })
    }

    const { data: existing } = await supabase
      .from("connected_accounts")
      .select("id, access_token_encrypted, refresh_token_encrypted")
      .eq("user_id", user.id)
      .eq("provider", provider)
      .maybeSingle()

    // 지원하는 플랫폼이면 토큰 철회(best-effort) 수행
    const oauthProvider = getOAuthProvider(provider)
    if (existing && oauthProvider.revokeToken) {
      try {
        const accessToken = existing.access_token_encrypted
          ? decryptString(existing.access_token_encrypted)
          : ""
        const refreshToken = existing.refresh_token_encrypted
          ? decryptString(existing.refresh_token_encrypted)
          : null
        if (accessToken || refreshToken) {
          await oauthProvider.revokeToken(accessToken, refreshToken)
        }
      } catch (revokeErr) {
        console.warn(`[oauth:${provider}] 토큰 철회 건너뜀:`, revokeErr)
      }
    }

    const { error: dbError } = await supabase
      .from("connected_accounts")
      .delete()
      .eq("user_id", user.id)
      .eq("provider", provider)

    if (dbError) {
      console.error(`[oauth:${provider}] 연동 해제 에러:`, dbError)
      return NextResponse.json({ error: "연동 해제 실패" }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error(`[oauth:${provider}] 연동 해제 예외:`, err)
    return NextResponse.json({ error: "서버 에러" }, { status: 500 })
  }
}
