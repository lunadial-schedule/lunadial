/**
 * 플랫폼 서비스 어댑터 공통 인터페이스
 *
 * 각 플랫폼(치지직, SOOP, 씨미)의 Open API / 공개 API 차이를 어댑터 내부로 캡슐화하고,
 * 상위 레이어(API Route, 배치 수집, 관리자 등록 도구)에는 정규화된 도메인 모델만 노출한다.
 */
import type {
  LiveChannelTarget,
  PlatformLiveDetail,
  PlatformTopLiveItem,
  SupportedPlatform,
} from "@/types/live"
import type { VerifiedMarkType } from "@/types/streamer"

export interface NormalizedChannelProfile {
  platform: SupportedPlatform
  channelId: string
  channelHandle?: string | null
  channelName: string
  channelImageUrl: string | null
  channelUrl: string
  followerCount: number
  followerCountSource: "official_api" | "public_station" | "live_seed" | "unknown"
  verifiedMark: boolean
  verifiedMarkType: VerifiedMarkType | null
  profileHydrated?: boolean
  /**
   * 공식 채널 API 응답에 배지 필드가 없는 플랫폼(예: 씨미)은
   * 자동 수집 배치에서 기존 DB의 수동 배지 정보를 덮어쓰지 않도록 true로 표시한다.
   */
  preserveExistingBadge?: boolean
}

export interface PlatformIngestionResult {
  platform: SupportedPlatform
  providerMode: "real" | "unconfigured"
  channels: NormalizedChannelProfile[]
  note?: string
  stats: {
    seedCount: number
    detailSuccessCount: number
    followerCountSuccess: number
    followerCountUnknown: number
  }
}

export interface PlatformAdapter {
  readonly platform: SupportedPlatform
  isConfigured(): boolean
  fetchTopLives(limit?: number, forceRefresh?: boolean): Promise<{
    updatedAt: string
    items: PlatformTopLiveItem[]
  }>
  fetchLiveStatuses(targets: LiveChannelTarget[]): Promise<Record<string, boolean>>
  fetchLiveDetail(
    target: LiveChannelTarget,
    forceRefresh?: boolean
  ): Promise<PlatformLiveDetail>
  fetchTopChannelsForIngestion(
    limit: number,
    minFollowers: number
  ): Promise<PlatformIngestionResult>
  fetchChannelByIdentifier(identifier: {
    channelId?: string
    channelHandle?: string
  }): Promise<NormalizedChannelProfile | null>
}
