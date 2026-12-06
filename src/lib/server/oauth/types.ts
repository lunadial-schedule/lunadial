/**
 * 멀티 플랫폼 OAuth 계정 연동 공통 인터페이스 (서버 전용)
 */
import type { SupportedPlatform } from "@/types/live"

export interface OAuthTokenResult {
  accessToken: string
  refreshToken: string | null
  expiresIn: number | null
  tokenType: string
  scope?: string | null
}

export interface OAuthUserProfile {
  providerUserId: string
  providerUsername: string
}

export interface PlatformOAuthProvider {
  readonly provider: SupportedPlatform
  /** OAuth 인증 페이지가 state 파라미터를 콜백으로 돌려주는지 여부 (SOOP은 false) */
  readonly supportsStateParam: boolean
  isConfigured(): boolean
  buildAuthUrl(state: string): string
  exchangeCode(code: string, state?: string): Promise<OAuthTokenResult>
  refreshToken(refreshToken: string): Promise<OAuthTokenResult>
  fetchUserProfile(accessToken: string): Promise<OAuthUserProfile>
  revokeToken?(accessToken: string, refreshToken?: string | null): Promise<void>
}
