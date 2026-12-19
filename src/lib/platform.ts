import type { SupportedPlatform } from "@/types/live"
import { isSupportedPlatform } from "@/config/platforms"

export type PlatformType = SupportedPlatform | "youtube" | "twitch"

/**
 * 호스트가 도메인 자체이거나 그 하위 도메인인지 확인한다.
 * 단순 문자열 포함 검사는 `chzzk.naver.com.evil.example` 같은 주소도 통과시키기 때문이다.
 */
function isHostOf(host: string, domains: readonly string[]): boolean {
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

function extractHostname(rawUrl: string): string | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  try {
    const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^\/\//, "")}`
    return new URL(withProtocol).hostname.toLowerCase()
  } catch {
    return null
  }
}

const CHZZK_DOMAINS = ["chzzk.naver.com"] as const
const SOOP_DOMAINS = ["sooplive.co.kr", "sooplive.com", "afreecatv.com"] as const
const CIME_DOMAINS = ["ci.me"] as const
const YOUTUBE_DOMAINS = ["youtube.com", "youtu.be"] as const
const TWITCH_DOMAINS = ["twitch.tv"] as const

/**
 * 프로토콜 생략 URL(`//...`)을 HTTPS URL로 정규화한다.
 * SOOP API의 `profile_img`, `broad_thumb`, `link` 등에서 프로토콜 없는 경로가 반환된다.
 */
export function normalizeProtocolUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null
  const trimmed = url.trim()
  if (!trimmed) return null
  if (trimmed.startsWith("//")) return `https:${trimmed}`
  if (trimmed.startsWith("http://")) return `https://${trimmed.slice("http://".length)}`
  return trimmed
}

/**
 * 플랫폼과 채널 ID를 결합한 복합 캐시/맵 키를 반환한다.
 * 서로 다른 플랫폼에서 동일한 channel_id 문자열이 충돌하는 것을 방지한다.
 */
export function makeChannelKey(platform: SupportedPlatform, channelId: string): string {
  return `${platform}:${channelId.trim()}`
}

/**
 * 스트리머의 명시적 platform 값, 채널 URL 또는 채널 ID로 방송 플랫폼을 판별한다.
 */
export function detectPlatform(
  channelUrl?: string | null,
  channelId?: string | null,
  explicitPlatform?: string | null
): PlatformType | null {
  if (explicitPlatform) {
    const normalized = explicitPlatform.trim().toLowerCase()
    if (
      normalized === "chzzk" ||
      normalized === "soop" ||
      normalized === "cime" ||
      normalized === "youtube" ||
      normalized === "twitch"
    ) {
      return normalized
    }
  }

  const host = extractHostname(channelUrl || "")

  if (host) {
    if (isHostOf(host, CHZZK_DOMAINS)) return "chzzk"
    if (isHostOf(host, SOOP_DOMAINS)) return "soop"
    if (isHostOf(host, CIME_DOMAINS)) return "cime"
    if (isHostOf(host, YOUTUBE_DOMAINS)) return "youtube"
    if (isHostOf(host, TWITCH_DOMAINS)) return "twitch"
  }

  // 레거시 호환: URL과 explicitPlatform이 모두 없고 channel_id만 존재하면 치지직으로 간주
  if (channelId) return "chzzk"

  return null
}

/**
 * 스트리머 방송국(채널 홈) URL을 반환한다.
 */
export function getStreamerChannelUrl(
  channelUrl?: string | null,
  channelId?: string | null,
  explicitPlatform?: string | null,
  channelHandle?: string | null
): string | null {
  if (channelUrl && channelUrl.trim().length > 0) {
    return normalizeProtocolUrl(channelUrl)
  }

  const platform = detectPlatform(channelUrl, channelId, explicitPlatform)

  if (platform === "chzzk" && channelId) {
    return `https://chzzk.naver.com/${channelId}`
  }
  if (platform === "soop" && channelId) {
    return `https://www.sooplive.com/station/${channelId}`
  }
  if (platform === "cime") {
    if (channelHandle && channelHandle.trim().length > 0) {
      const cleanHandle = channelHandle.trim().replace(/^@/, "")
      return `https://ci.me/@${cleanHandle}`
    }
  }

  return null
}

/**
 * 스트리머 실시간 라이브 URL을 반환한다.
 */
export function getStreamerLiveUrl(
  channelUrl?: string | null,
  channelId?: string | null,
  explicitPlatform?: string | null,
  channelHandle?: string | null,
  broadNo?: string | number | null
): string | null {
  const platform = detectPlatform(channelUrl, channelId, explicitPlatform)

  if (platform === "chzzk" && channelId) {
    return `https://chzzk.naver.com/live/${channelId}`
  }
  if (platform === "soop" && channelId) {
    if (broadNo) {
      return `https://play.sooplive.com/${channelId}/${broadNo}`
    }
    return `https://play.sooplive.com/${channelId}`
  }
  if (platform === "cime") {
    if (channelHandle && channelHandle.trim().length > 0) {
      const cleanHandle = channelHandle.trim().replace(/^@/, "")
      return `https://ci.me/@${cleanHandle}`
    }
  }

  return getStreamerChannelUrl(channelUrl, channelId, explicitPlatform, channelHandle)
}

/**
 * 플랫폼 한글 표시명을 반환한다.
 */
export function getPlatformLabel(platform: PlatformType): string {
  switch (platform) {
    case "chzzk":
      return "치지직"
    case "soop":
      return "SOOP"
    case "cime":
      return "씨미"
    case "youtube":
      return "유튜브"
    case "twitch":
      return "트위치"
  }
}

/**
 * 플랫폼별 팔로워(애청자) 단위 라벨을 반환한다.
 */
export function getPlatformFollowerLabel(platform?: PlatformType | null): string {
  return platform === "soop" ? "애청자" : "팔로워"
}

export interface ParsedChannelIdentifier {
  platform: SupportedPlatform
  channelId?: string
  channelHandle?: string
}

/**
 * 관리자가 입력한 채널 URL 또는 채널 ID/핸들 문자열에서 플랫폼과 식별자를 파싱한다.
 *
 * 지원 입력 예:
 * - https://chzzk.naver.com/abc123...
 * - https://chzzk.naver.com/live/abc123...
 * - https://www.sooplive.com/station/soop1234
 * - https://ch.sooplive.co.kr/soop1234
 * - https://play.sooplive.com/soop1234/123456
 * - https://ci.me/@my-handle
 * - https://ci.me/channels/12345
 * - 순수 ID/핸들 입력 시 explicitPlatform 사용
 */
export function parsePlatformChannelInput(
  rawInput: string,
  explicitPlatform?: SupportedPlatform | null
): ParsedChannelIdentifier | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /^(www\.|ch\.|play\.|bj\.)?(chzzk\.naver\.com|sooplive\.com|sooplive\.co\.kr|afreecatv\.com|ci\.me)\//i.test(trimmed)

  if (looksLikeUrl) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
      const parsed = new URL(normalizedUrl)
      const host = parsed.hostname.toLowerCase()
      const segments = parsed.pathname.split("/").filter(Boolean)

      if (isHostOf(host, CHZZK_DOMAINS)) {
        const channelId = segments[0] === "live" ? segments[1] : segments[0]
        if (!channelId) return null
        return { platform: "chzzk", channelId }
      }

      if (isHostOf(host, SOOP_DOMAINS)) {
        let userId: string | undefined
        if (segments[0] === "station" && segments[1]) {
          userId = segments[1]
        } else if (segments[0]) {
          userId = segments[0]
        }
        if (!userId) return null
        return { platform: "soop", channelId: userId }
      }

      if (isHostOf(host, CIME_DOMAINS)) {
        const first = segments[0]
        if (!first) return null
        if (first.startsWith("@")) {
          const handle = decodeURIComponent(first.slice(1)).trim()
          return handle ? { platform: "cime", channelHandle: handle } : null
        }
        if ((first === "channels" || first === "channel") && segments[1]) {
          return { platform: "cime", channelId: decodeURIComponent(segments[1]).trim() }
        }
        // 씨미 핸들 또는 숫자 채널 ID 직접 경로
        const decoded = decodeURIComponent(first).trim()
        if (/^\d+$/.test(decoded)) {
          return { platform: "cime", channelId: decoded }
        }
        return { platform: "cime", channelHandle: decoded }
      }
    } catch {
      return null
    }
    return null
  }

  if (!explicitPlatform || !isSupportedPlatform(explicitPlatform)) {
    return null
  }

  if (explicitPlatform === "cime") {
    if (trimmed.startsWith("@")) {
      const handle = trimmed.slice(1).trim()
      return handle ? { platform: "cime", channelHandle: handle } : null
    }
    if (/^\d+$/.test(trimmed)) {
      return { platform: "cime", channelId: trimmed }
    }
    return { platform: "cime", channelHandle: trimmed }
  }

  return { platform: explicitPlatform, channelId: trimmed }
}
