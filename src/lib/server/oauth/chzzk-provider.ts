/**
 * 치지직 OAuth 연동 프로바이더
 */
import {
  authorizeChzzkToken,
  getChzzkProfile,
  refreshChzzkToken,
  revokeChzzkToken,
} from "@/lib/server/chzzk"
import type { PlatformOAuthProvider } from "@/lib/server/oauth/types"

export const chzzkOAuthProvider: PlatformOAuthProvider = {
  provider: "chzzk",
  supportsStateParam: true,

  isConfigured() {
    return Boolean(
      process.env.CHZZK_CLIENT_ID &&
        process.env.CHZZK_CLIENT_SECRET &&
        process.env.CHZZK_REDIRECT_URI
    )
  },

  buildAuthUrl(state: string) {
    const clientId = process.env.CHZZK_CLIENT_ID
    const redirectUri = process.env.CHZZK_REDIRECT_URI
    const authBaseUrl =
      process.env.CHZZK_AUTH_URL || "https://chzzk.naver.com/account-interlock"

    if (!clientId || !redirectUri) {
      throw new Error("Missing Chzzk OAuth environment variables")
    }

    const params = new URLSearchParams()
    params.set("clientId", clientId)
    params.set("redirectUri", redirectUri)
    params.set("state", state)
    return `${authBaseUrl}?${params.toString()}`
  },

  async exchangeCode(code: string, state?: string) {
    const token = await authorizeChzzkToken(code, state || "")
    return {
      accessToken: token.accessToken,
      refreshToken: token.refreshToken || null,
      expiresIn: typeof token.expiresIn === "number" ? token.expiresIn : null,
      tokenType: token.tokenType || "Bearer",
    }
  },

  async refreshToken(refreshToken: string) {
    const token = await refreshChzzkToken(refreshToken)
    return {
      accessToken: token.accessToken,
      refreshToken: token.refreshToken || refreshToken,
      expiresIn: typeof token.expiresIn === "number" ? token.expiresIn : null,
      tokenType: token.tokenType || "Bearer",
    }
  },

  async fetchUserProfile(accessToken: string) {
    const profile = await getChzzkProfile(accessToken)
    return {
      providerUserId: profile.channelId,
      providerUsername: profile.channelName,
    }
  },

  async revokeToken(accessToken: string) {
    await revokeChzzkToken(accessToken)
  },
}
