/**
 * 플랫폼 OAuth 프로바이더 레지스트리
 */
import type { SupportedPlatform } from "@/types/live"
import type { PlatformOAuthProvider } from "@/lib/server/oauth/types"
import { chzzkOAuthProvider } from "@/lib/server/oauth/chzzk-provider"
import { soopOAuthProvider } from "@/lib/server/oauth/soop-provider"
import { cimeOAuthProvider } from "@/lib/server/oauth/cime-provider"

const OAUTH_PROVIDERS: Record<SupportedPlatform, PlatformOAuthProvider> = {
  chzzk: chzzkOAuthProvider,
  soop: soopOAuthProvider,
  cime: cimeOAuthProvider,
}

export function getOAuthProvider(provider: SupportedPlatform): PlatformOAuthProvider {
  return OAUTH_PROVIDERS[provider]
}
