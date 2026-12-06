/**
 * SOOP OAuth 연동 프로바이더
 *
 * 공식 API 가이드 기준:
 * - 인증 코드: GET https://openapi.sooplive.com/auth/code?client_id=...&scope=...
 *   (state 파라미터 미명시 → 쿠키 기반 세션 검증 보완)
 * - 토큰 발급/갱신: POST https://openapi.sooplive.com/auth/token (application/x-www-form-urlencoded)
 * - 프로필/ID 조회:
 *   - POST /user/stationinfo (Consent Scope: user_stationinfo) → user_nick
 *   - POST /validate/live/status (Consent Scope: validate_live_status) → user_id
 */
import {
  SOOP_CLIENT_ID,
  SOOP_CLIENT_SECRET,
  SOOP_OPENAPI_BASE_URL,
  SOOP_REDIRECT_URI,
} from "@/config/env"
import type { PlatformOAuthProvider } from "@/lib/server/oauth/types"

const DEFAULT_SOOP_OAUTH_SCOPES = "user_stationinfo validate_live_status"

export const soopOAuthProvider: PlatformOAuthProvider = {
  provider: "soop",
  supportsStateParam: false,

  isConfigured() {
    return Boolean(SOOP_CLIENT_ID && SOOP_CLIENT_SECRET)
  },

  buildAuthUrl() {
    if (!SOOP_CLIENT_ID) {
      throw new Error("Missing SOOP_CLIENT_ID environment variable")
    }
    const scopes = process.env.SOOP_OAUTH_SCOPES || DEFAULT_SOOP_OAUTH_SCOPES
    const url = new URL(`${SOOP_OPENAPI_BASE_URL}/auth/code`)
    url.searchParams.set("client_id", SOOP_CLIENT_ID)
    if (scopes.trim()) {
      url.searchParams.set("scope", scopes.trim())
    }
    return url.toString()
  },

  async exchangeCode(code: string) {
    if (!SOOP_CLIENT_ID || !SOOP_CLIENT_SECRET) {
      throw new Error("Missing SOOP OAuth environment variables")
    }

    const body = new URLSearchParams()
    body.set("grant_type", "authorization_code")
    body.set("client_id", SOOP_CLIENT_ID)
    body.set("client_secret", SOOP_CLIENT_SECRET)
    body.set("code", code)
    if (SOOP_REDIRECT_URI) {
      body.set("redirect_uri", SOOP_REDIRECT_URI)
    }

    const res = await fetch(`${SOOP_OPENAPI_BASE_URL}/auth/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "*/*",
      },
      body: body.toString(),
    })

    const text = await res.text()
    if (!res.ok) {
      console.error("SOOP 토큰 교환 실패:", res.status, text)
      throw new Error(`SOOP 토큰 교환 실패 (${res.status})`)
    }

    const data = JSON.parse(text) as {
      access_token?: string
      refresh_token?: string
      expires_in?: number | string
      token_type?: string
      scope?: string | null
    }

    if (!data.access_token) {
      throw new Error("SOOP 액세스 토큰이 응답에 포함되지 않았습니다.")
    }

    const expiresInNum =
      data.expires_in !== undefined ? Number(data.expires_in) : null

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      expiresIn:
        expiresInNum !== null && Number.isFinite(expiresInNum) ? expiresInNum : null,
      tokenType: data.token_type || "Bearer",
      scope: data.scope ?? null,
    }
  },

  async refreshToken(refreshToken: string) {
    if (!SOOP_CLIENT_ID || !SOOP_CLIENT_SECRET) {
      throw new Error("Missing SOOP OAuth environment variables")
    }

    const body = new URLSearchParams()
    body.set("grant_type", "refresh_token")
    body.set("client_id", SOOP_CLIENT_ID)
    body.set("client_secret", SOOP_CLIENT_SECRET)
    body.set("refresh_token", refreshToken)

    const res = await fetch(`${SOOP_OPENAPI_BASE_URL}/auth/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "*/*",
      },
      body: body.toString(),
    })

    const text = await res.text()
    if (!res.ok) {
      console.error("SOOP 토큰 갱신 실패:", res.status, text)
      throw new Error(`SOOP 토큰 갱신 실패 (${res.status})`)
    }

    const data = JSON.parse(text) as {
      access_token?: string
      refresh_token?: string
      expires_in?: number | string
      token_type?: string
      scope?: string | null
    }

    if (!data.access_token) {
      throw new Error("SOOP 토큰 갱신 응답이 올바르지 않습니다.")
    }

    const expiresInNum =
      data.expires_in !== undefined ? Number(data.expires_in) : null

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || refreshToken,
      expiresIn:
        expiresInNum !== null && Number.isFinite(expiresInNum) ? expiresInNum : null,
      tokenType: data.token_type || "Bearer",
      scope: data.scope ?? null,
    }
  },

  async fetchUserProfile(accessToken: string) {
    const formBody = new URLSearchParams({ access_token: accessToken }).toString()
    const headers = {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "*/*",
    }

    // user/stationinfo에서 닉네임, validate/live/status에서 고유 user_id를 조회한다.
    const [stationRes, statusRes] = await Promise.all([
      fetch(`${SOOP_OPENAPI_BASE_URL}/user/stationinfo`, {
        method: "POST",
        headers,
        body: formBody,
      }),
      fetch(`${SOOP_OPENAPI_BASE_URL}/validate/live/status`, {
        method: "POST",
        headers,
        body: formBody,
      }),
    ])

    let userNick = ""
    if (stationRes.ok) {
      const stationJson = (await stationRes.json().catch(() => ({}))) as {
        result?: number
        data?: { user_nick?: string }
      }
      if (stationJson.result === 1 && stationJson.data?.user_nick) {
        userNick = stationJson.data.user_nick.trim()
      }
    }

    let userId = ""
    if (statusRes.ok) {
      const statusJson = (await statusRes.json().catch(() => ({}))) as {
        result?: number
        data?: { user_id?: string }
      }
      if (statusJson.result === 1 && statusJson.data?.user_id) {
        userId = statusJson.data.user_id.trim()
      }
    }

    if (!userId) {
      throw new Error(
        "SOOP 사용자 ID를 확인하지 못했습니다. (validate_live_status / user_stationinfo Scope 승인을 확인해 주세요.)"
      )
    }

    return {
      providerUserId: userId,
      providerUsername: userNick || userId,
    }
  },
}
