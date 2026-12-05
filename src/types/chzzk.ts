/**
 * 치지직 Open API 관련 타입 정의
 */

/** 치지직 라이브 목록 API 응답의 개별 라이브 항목 */
export interface ChzzkLiveItem {
  liveId: number
  liveTitle: string
  liveThumbnailImageUrl: string | null
  concurrentUserCount: number
  openDate: string
  adult: boolean
  tags: string[]
  categoryType: string
  liveCategory: string
  liveCategoryValue: string
  channelId: string
  channelName: string
  channelImageUrl: string | null
}

/** 치지직 라이브 목록 API 전체 응답 */
export interface ChzzkLivesResponse {
  code: number
  message: string | null
  content: {
    data: ChzzkLiveItem[]
    page: {
      next: string | null
    }
  }
}

/** 일정 상세 드로어용 치지직 라이브 상세 도메인 모델 */
export interface ChzzkLiveDetail {
  channelId: string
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

