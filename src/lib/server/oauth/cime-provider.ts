/**
 * 씨미(CI.ME) OAuth 연동 프로바이더
 *
 * 공식 API 가이드 기준:
 * - 인증 페이지: https://ci.me/auth/openapi/account-interlock?clientId=...&redirectUri=...&state=...
 * - 토큰 발급/갱신: POST https://ci.me/api/openapi/auth/v1/token (JSON)
 *   - 주의1: expiresIn이 문자열("86400")로 올 수 있어 Number() 파싱
 *   - 주의2: Refresh Token Rotation(1회용)이므로 새 refreshToken을 반드시 저장해야 함
 *   - 주의3: 에러 응답은 { statusCode, message, error } 형식이므로 HTTP 상태로 판별
 * - 사용자 정보: GET https://ci.me/api/openapi/open/v1/users/me (Scope: READ:USER)
 * - 토큰 취소: POST https://ci.me/api/openapi/auth/v1/token/revoke
 */
import {
  CIME_CLIENT_ID,
  CIME_CLIENT_SECRET,
  CIME_OPENAPI_BASE_URL,
  CIME_REDIRECT_URI,
} from "@/config/env"
import type { PlatformOAuthProvider } from "@/lib/server/oauth/types"

export const cimeOAuthProvider: PlatformOAuthProvider = {
  provider: "cime",
  supportsStateParam: true,

  isConfigured() {
    return Boolean(CIME_CLIENT_ID && CIME_CLIENT_SECRET && CIME_REDIRECT_URI)
  },

  buildAuthUrl(state: string) {
    if (!CIME_CLIENT_ID || !CIME_REDIRECT_URI) {
      throw new Error("Missing Cime OAuth environment variables")
    }
    const authBaseUrl =
      process.env.CIME_AUTH_URL || "https://ci.me/auth/openapi/account-interlock"
    const url = new URL(authBaseUrl)
    url.searchParams.set("clientId", CIME_CLIENT_ID)
    url.searchParams.set("redirectUri", CIME_REDIRECT_URI)
    url.searchParams.set("state", state)
    return url.toString()
  },

  async exchangeCode(code: string) {
    if (!CIME_CLIENT_ID || !CIME_CLIENT_SECRET) {
      throw new Error("Missing Cime OAuth environment variables")
    }

    const res = await fetch(`${CIME_OPENAPI_BASE_URL}/auth/v1/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grantType: "authorization_code",
        clientId: CIME_CLIENT_ID,
        clientSecret: CIME_CLIENT_SECRET,
        code,
      }),
    })

    const text = await res.text()
    if (!res.ok) {
      console.error("씨미 토큰 교환 실패:", res.status, text)
      throw new Error(`씨미 토큰 교환 실패 (${res.status})`)
    }

    const json = JSON.parse(text) as {
      content?: {
        accessToken?: string
        refreshToken?: string
        expiresIn?: string | number
        tokenType?: string
        scope?: string
      }
    }

    const content = json.content
    if (!content?.accessToken) {
      throw new Error("씨미 액세스 토큰이 응답에 포함되지 않았습니다.")
    }

    const expiresInNum =
      content.expiresIn !== undefined ? Number(content.expiresIn) : null

    return {
      accessToken: content.accessToken,
      refreshToken: content.refreshToken || null,
      expiresIn:
        expiresInNum !== null && Number.isFinite(expiresInNum) ? expiresInNum : null,
      tokenType: content.tokenType || "Bearer",
      scope: content.scope ?? null,
    }
  },

  async refreshToken(refreshToken: string) {
    if (!CIME_CLIENT_ID || !CIME_CLIENT_SECRET) {
      throw new Error("Missing Cime OAuth environment variables")
    }

    const res = await fetch(`${CIME_OPENAPI_BASE_URL}/auth/v1/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grantType: "refresh_token",
        clientId: CIME_CLIENT_ID,
        clientSecret: CIME_CLIENT_SECRET,
        refreshToken,
      }),
    })

    const text = await res.text()
    if (!res.ok) {
      console.error("씨미 토큰 갱신 실패:", res.status, text)
      throw new Error(`씨미 토큰 갱신 실패 (${res.status})`)
    }

    const json = JSON.parse(text) as {
      content?: {
        accessToken?: string
        refreshToken?: string
        expiresIn?: string | number
        tokenType?: string
        scope?: string
      }
    }

    const content = json.content
    if (!content?.accessToken) {
      throw new Error("씨미 토큰 갱신 응답이 올바르지 않습니다.")
    }

    const expiresInNum =
      content.expiresIn !== undefined ? Number(content.expiresIn) : null

    return {
      accessToken: content.accessToken,
      // Refresh Token Rotation: 반드시 응답의 새 refreshToken으로 교체
      refreshToken: content.refreshToken || null,
      expiresIn:
        expiresInNum !== null && Number.isFinite(expiresInNum) ? expiresInNum : null,
      tokenType: content.tokenType || "Bearer",
      scope: content.scope ?? null,
    }
  },

  async fetchUserProfile(accessToken: string) {
    const res = await fetch(`${CIME_OPENAPI_BASE_URL}/open/v1/users/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => "")
      console.error("씨미 프로필 조회 실패:", res.status, errText)
      throw new Error(`씨미 프로필 조회 실패 (${res.status})`)
    }

    const json = (await res.json()) as {
      content?: {
        channelId?: string
        channelName?: string
        channelHandle?: string
      }
    }

    if (!json.content?.channelId) {
      throw new Error("씨미 사용자 채널 ID를 확인하지 못했습니다.")
    }

    return {
      providerUserId: String(json.content.channelId),
      providerUsername:
        json.content.channelName ||
        json.content.channelHandle ||
        String(json.content.channelId),
    }
  },

  async revokeToken(accessToken: string, refreshToken?: string | null) {
    if (!CIME_CLIENT_ID || !CIME_CLIENT_SECRET) return

    const tokenToRevoke = refreshToken || accessToken
    const tokenTypeHint = refreshToken ? "refresh_token" : "access_token"
    if (!tokenToRevoke) return

    try {
      const res = await fetch(`${CIME_OPENAPI_BASE_URL}/auth/v1/token/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: CIME_CLIENT_ID,
          clientSecret: CIME_CLIENT_SECRET,
          token: tokenToRevoke,
          tokenTypeHint,
        }),
      })
      if (!res.ok) {
        console.warn("씨미 토큰 취소 응답 오류:", res.status)
      }
    } catch (error) {
      console.error("씨미 토큰 취소 중 에러:", error)
    }
  },
}
