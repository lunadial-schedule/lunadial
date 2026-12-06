/**
 * 멀티 플랫폼 통합 라이브 도메인 모델
 *
 * 치지직, SOOP, 씨미 등 개별 플랫폼 API 응답(DTO)을 정규화하여
 * UI 및 API 라우트가 플랫폼에 독립적으로 사용할 수 있도록 정의한다.
 */

export type SupportedPlatform = "chzzk" | "soop" | "cime"

/** 라이브 상태/상세 조회 대상 채널 식별자 */
export interface LiveChannelTarget {
  platform: SupportedPlatform
  channelId: string
  channelHandle?: string | null
}

/** 일정 상세 드로어용 플랫폼 공통 라이브 상세 도메인 모델 */
export interface PlatformLiveDetail {
  platform: SupportedPlatform
  channelId: string
  channelHandle?: string | null
  status: "OPEN" | "CLOSE"
  liveTitle: string
  liveCategory: string | null
  liveCategoryValue: string | null
  concurrentUserCount: number
  thumbnailUrl: string | null
  openDate: string | null
  tags: string[]
  adult: boolean
  liveUrl: string
  fetchedAt: string
}

/** 대시보드 "지금 방송 중" 카드용 플랫폼 공통 인기 라이브 항목 */
export interface PlatformTopLiveItem {
  platform: SupportedPlatform
  channelId: string
  channelHandle?: string | null
  channelName: string
  profileImageUrl: string
  liveTitle: string
  viewerCount: number
  liveUrl: string
}
