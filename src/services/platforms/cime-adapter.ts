/**
 * 씨미(CI.ME) 플랫폼 어댑터
 *
 * 100% 공식 Open API (`https://ci.me/api/openapi`) 기반:
 * - 라이브 목록: `GET /open/v1/lives?size=20&next=...` (Client-Id/Secret)
 * - 채널 정보: `GET /open/v1/channels?channelIds=id1,id2` (쉼표 구분, 최대 20개, Client-Id/Secret)
 * - 라이브 상태 폴백: `GET /v1/{channelId}/live-status` (인증 불필요)
 *
 * 주의:
 * - 씨미 에러 응답은 `{ statusCode, message, error }` 형식이므로 반드시 HTTP 상태(`res.ok`)로 판별한다.
 * - 공식 채널 API에 파트너/개국공신 배지 필드가 없으므로 자동 수집 시 `preserveExistingBadge: true`를 설정해
 *   관리자가 수동 지정한 `CIME_PARTNER` / `CIME_BETA` 배지를 보호한다.
 */
import {
  CIME_CLIENT_ID,
  CIME_CLIENT_SECRET,
  CIME_OPENAPI_BASE_URL,
} from "@/config/env"
import { makeChannelKey } from "@/lib/platform"
import type {
  LiveChannelTarget,
  PlatformTopLiveItem,
} from "@/types/live"
import type {
  NormalizedChannelProfile,
  PlatformAdapter,
  PlatformIngestionResult,
} from "@/services/platforms/types"

const CACHE_TTL_MS = 30 * 1000
const MAX_LIVE_PAGES = 50 // 페이지당 20개 × 50 = 최대 1,000개 라이브
const STATUS_CONCURRENCY = 10
const FETCH_TIMEOUT_MS = 4000
const CIME_CHANNEL_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/

interface RawCimeLiveItem {
  liveId: string
  liveTitle: string
  liveThumbnailImageUrl: string | null
  concurrentUserCount: number
  openedDate: string | null
  adult: boolean
  tags: string[]
  categoryType: string | null
  liveCategory: string | null
  liveCategoryValue: string | null
  channelId: string
  channelName: string
  channelHandle: string
  channelImageUrl: string | null
}

interface RawCimeLivesResponse {
  code: number
  message: string | null
  content?: {
    data?: RawCimeLiveItem[]
    page?: {
      next?: string | null
    }
  }
}

interface RawCimeChannelItem {
  channelId: string
  channelName: string
  channelHandle: string
  channelImageUrl: string | null
  channelDescription?: string | null
  followerCount: number
}

interface RawCimeChannelsResponse {
  code: number
  message: string | null
  content?: {
    data?: RawCimeChannelItem[]
  }
}

interface RawCimeLiveStatusResponse {
  code: number
  message: string | null
  content?: {
    isLive?: boolean
    title?: string | null
    openedAt?: string | null
  }
}

interface CimeLiveSnapshot {
  updatedAt: string
  expiresAt: number
  items: RawCimeLiveItem[]
  byChannelId: Map<string, RawCimeLiveItem>
  byHandle: Map<string, RawCimeLiveItem>
}

let liveSnapshotCache: CimeLiveSnapshot | null = null
let liveSnapshotInFlight: Promise<CimeLiveSnapshot> | null = null

const liveStatusFallbackCache = new Map<
  string,
  {
    isLive: boolean
    title: string | null
    openedAt: string | null
    expiresAt: number
  }
>()
const liveStatusFallbackInFlight = new Map<
  string,
  Promise<{ isLive: boolean; title: string | null; openedAt: string | null }>
>()

function getCimeClientHeaders(): HeadersInit {
  return {
    "Client-Id": CIME_CLIENT_ID,
    "Client-Secret": CIME_CLIENT_SECRET,
    "Content-Type": "application/json",
  }
}

function buildCimeChannelUrl(channelHandle?: string | null, channelId?: string | null): string {
  const cleanHandle = channelHandle?.trim().replace(/^@/, "")
  if (cleanHandle) {
    return `https://ci.me/@${encodeURIComponent(cleanHandle)}`
  }
  if (channelId) {
    return `https://ci.me/channels/${encodeURIComponent(channelId)}`
  }
  return "https://ci.me"
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((tag) => tag.length > 0)
    .slice(0, 10)
}

async function fetchCimeLivesPage(
  size: number,
  nextCursor?: string | null
): Promise<RawCimeLivesResponse> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const url = new URL(`${CIME_OPENAPI_BASE_URL}/open/v1/lives`)
    url.searchParams.set("size", String(Math.min(Math.max(size, 1), 20)))
    if (nextCursor) {
      url.searchParams.set("next", nextCursor)
    }

    const res = await fetch(url.toString(), {
      method: "GET",
      headers: getCimeClientHeaders(),
      cache: "no-store",
      signal: controller.signal,
    })

    if (!res.ok) {
      throw new Error(`씨미 라이브 목록 조회 실패 (${res.status})`)
    }

    return (await res.json()) as RawCimeLivesResponse
  } finally {
    clearTimeout(timeout)
  }
}

async function fetchCimeLiveSnapshot(
  maxPages = MAX_LIVE_PAGES,
  forceRefresh = false
): Promise<CimeLiveSnapshot> {
  const now = Date.now()
  if (!forceRefresh && liveSnapshotCache && liveSnapshotCache.expiresAt > now) {
    return liveSnapshotCache
  }
  if (!forceRefresh && liveSnapshotInFlight) {
    return liveSnapshotInFlight
  }

  const promise = (async () => {
    const items: RawCimeLiveItem[] = []
    const byChannelId = new Map<string, RawCimeLiveItem>()
    const byHandle = new Map<string, RawCimeLiveItem>()
    let nextCursor: string | null = null

    for (let page = 0; page < maxPages; page++) {
      const json = await fetchCimeLivesPage(20, nextCursor)
      const list = json.content?.data ?? []
      if (list.length === 0) break

      for (const item of list) {
        const cid = String(item.channelId || "").trim()
        if (!cid || byChannelId.has(cid)) continue
        byChannelId.set(cid, item)
        if (item.channelHandle) {
          byHandle.set(item.channelHandle.trim().toLowerCase(), item)
        }
        items.push(item)
      }

      nextCursor = json.content?.page?.next ?? null
      if (!nextCursor) break
    }

    const snapshot: CimeLiveSnapshot = {
      updatedAt: new Date().toISOString(),
      expiresAt: Date.now() + CACHE_TTL_MS,
      items,
      byChannelId,
      byHandle,
    }
    liveSnapshotCache = snapshot
    return snapshot
  })()

  if (!forceRefresh) liveSnapshotInFlight = promise
  try {
    return await promise
  } finally {
    if (liveSnapshotInFlight === promise) liveSnapshotInFlight = null
  }
}

/**
 * 씨미 공개 라이브 상태 API (`GET /api/openapi/v1/{channelId}/live-status`)
 * 인증이 필요 없는 공식 엔드포인트로, 라이브 목록 스냅샷에 누락된 채널 폴백에 사용한다.
 */
async function fetchCimeSingleLiveStatus(channelId: string): Promise<{
  isLive: boolean
  title: string | null
  openedAt: string | null
}> {
  const now = Date.now()
  const cached = liveStatusFallbackCache.get(channelId)
  if (cached && cached.expiresAt > now) {
    return {
      isLive: cached.isLive,
      title: cached.title,
      openedAt: cached.openedAt,
    }
  }

  const inFlight = liveStatusFallbackInFlight.get(channelId)
  if (inFlight) return inFlight

  const promise = (async () => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 3000)

    try {
      const res = await fetch(
        `${CIME_OPENAPI_BASE_URL}/v1/${encodeURIComponent(channelId)}/live-status`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        }
      )

      if (!res.ok) {
        return { isLive: false, title: null, openedAt: null }
      }

      const json = (await res.json()) as RawCimeLiveStatusResponse
      const result = {
        isLive: Boolean(json?.content?.isLive),
        title: json?.content?.title ?? null,
        openedAt: json?.content?.openedAt ?? null,
      }

      liveStatusFallbackCache.set(channelId, {
        ...result,
        expiresAt: Date.now() + CACHE_TTL_MS,
      })

      return result
    } catch {
      return { isLive: false, title: null, openedAt: null }
    } finally {
      clearTimeout(timeout)
      liveStatusFallbackInFlight.delete(channelId)
    }
  })()

  liveStatusFallbackInFlight.set(channelId, promise)
  return promise
}

/**
 * 씨미 채널 정보 일괄 조회 (쉼표 구분, 최대 20개)
 */
export async function getCimeChannels(channelIds: string[]): Promise<RawCimeChannelItem[]> {
  if (!channelIds.length || !CIME_CLIENT_ID || !CIME_CLIENT_SECRET) return []

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const url = new URL(`${CIME_OPENAPI_BASE_URL}/open/v1/channels`)
    url.searchParams.set("channelIds", channelIds.slice(0, 20).join(","))

    const res = await fetch(url.toString(), {
      method: "GET",
      headers: getCimeClientHeaders(),
      cache: "no-store",
      signal: controller.signal,
    })

    if (!res.ok) {
      console.error(`Cime Channels API Error: ${res.status}`)
      return []
    }

    const json = (await res.json()) as RawCimeChannelsResponse
    return json.content?.data ?? []
  } catch (error) {
    console.error("Failed to fetch Cime channels:", error)
    return []
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * 씨미 @handle로 채널 페이지 HTML에서 channelId를 보조 추출한다 (오프라인 수동 등록 지원).
 */
async function resolveCimeChannelIdFromHandle(handle: string): Promise<string | null> {
  const cleanHandle = handle.trim().replace(/^@/, "")
  if (!cleanHandle) return null

  // 1) 현재 라이브 스냅샷에서 먼저 확인 (가장 빠르고 정확)
  if (CIME_CLIENT_ID && CIME_CLIENT_SECRET) {
    const snapshot = await fetchCimeLiveSnapshot().catch(() => null)
    const liveMatch = snapshot?.byHandle.get(cleanHandle.toLowerCase())
    if (liveMatch?.channelId) {
      return String(liveMatch.channelId)
    }
  }

  // 2) 오프라인 채널인 경우 공개 페이지 메타데이터에서 channelId 패턴 탐색
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 3500)
  try {
    const res = await fetch(`https://ci.me/@${encodeURIComponent(cleanHandle)}`, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      cache: "no-store",
      signal: controller.signal,
    })

    if (!res.ok) return null
    const html = await res.text()
    const match = html.match(/"channelId"\s*:\s*"?([a-zA-Z0-9_-]{1,64})"?/)
    return match?.[1] ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

export const cimeAdapter: PlatformAdapter = {
  platform: "cime",

  isConfigured() {
    return Boolean(CIME_CLIENT_ID && CIME_CLIENT_SECRET)
  },

  async fetchTopLives(limit = 10, forceRefresh = false) {
    if (!this.isConfigured()) {
      throw new Error("CIME_CLIENT_ID 또는 CIME_CLIENT_SECRET 환경변수가 설정되지 않았습니다.")
    }

    // 씨미 /open/v1/lives는 시청자 수 내림차순 정렬을 보장하지 않으므로
    // 30초 캐시된 전체 라이브 스냅샷을 수집한 뒤 동시 시청자 수 내림차순으로 정렬해 상위 N건을 반환한다.
    const snapshot = await fetchCimeLiveSnapshot(MAX_LIVE_PAGES, forceRefresh)
    const sortedItems: PlatformTopLiveItem[] = snapshot.items
      .map((item) => ({
        platform: "cime" as const,
        channelId: String(item.channelId),
        channelHandle: item.channelHandle || null,
        channelName: item.channelName,
        profileImageUrl: item.channelImageUrl || "",
        liveTitle: item.liveTitle || "",
        viewerCount: Number.isFinite(item.concurrentUserCount)
          ? Math.max(0, Math.floor(item.concurrentUserCount))
          : 0,
        liveUrl: buildCimeChannelUrl(item.channelHandle, item.channelId),
      }))
      .sort((a, b) => b.viewerCount - a.viewerCount)

    return {
      updatedAt: snapshot.updatedAt,
      items: sortedItems.slice(0, limit),
    }
  },

  async fetchLiveStatuses(targets: LiveChannelTarget[]) {
    const uniqueIds = Array.from(
      new Set(
        targets
          .map((t) => t.channelId.trim())
          .filter((id) => CIME_CHANNEL_ID_REGEX.test(id))
      )
    )
    if (uniqueIds.length === 0) return {}

    const liveMap: Record<string, boolean> = {}
    const uncachedIds: string[] = []

    // 1) Client API가 설정되어 있으면 전체 라이브 스냅샷에서 먼저 매칭
    if (this.isConfigured()) {
      const snapshot = await fetchCimeLiveSnapshot().catch(() => null)
      for (const id of uniqueIds) {
        if (snapshot?.byChannelId.has(id)) {
          liveMap[makeChannelKey("cime", id)] = true
        } else if (!snapshot) {
          uncachedIds.push(id)
        } else {
          // 스냅샷에 없으면 오프라인일 가능성이 높지만, 최대 1000개 외 채널일 수 있으므로
          // 스냅샷이 전체 페이지의 끝까지 수집됐다면 즉시 false로 판정
          if (snapshot.items.length < MAX_LIVE_PAGES * 20) {
            liveMap[makeChannelKey("cime", id)] = false
          } else {
            uncachedIds.push(id)
          }
        }
      }
    } else {
      uncachedIds.push(...uniqueIds)
    }

    // 2) 스냅샷 미확정 채널은 공개 live-status API로 폴백 확인
    for (let i = 0; i < uncachedIds.length; i += STATUS_CONCURRENCY) {
      const batch = uncachedIds.slice(i, i + STATUS_CONCURRENCY)
      const results = await Promise.all(
        batch.map(async (id) => ({
          id,
          status: await fetchCimeSingleLiveStatus(id),
        }))
      )
      for (const { id, status } of results) {
        liveMap[makeChannelKey("cime", id)] = status.isLive
      }
    }

    return liveMap
  },

  async fetchLiveDetail(target: LiveChannelTarget, forceRefresh = false) {
    const channelId = target.channelId.trim()
    if (!CIME_CHANNEL_ID_REGEX.test(channelId)) {
      throw new Error("유효하지 않은 씨미 채널 ID입니다.")
    }

    // 1) 공식 라이브 목록 스냅샷에서 풀 메타데이터 조회 (썸네일, 시청자수, 카테고리, 태그, 성인여부)
    if (this.isConfigured()) {
      const snapshot = await fetchCimeLiveSnapshot(MAX_LIVE_PAGES, forceRefresh).catch(
        () => null
      )
      const live = snapshot?.byChannelId.get(channelId)
      if (live) {
        return {
          platform: "cime",
          channelId,
          channelHandle: live.channelHandle || target.channelHandle || null,
          status: "OPEN",
          liveTitle: live.liveTitle?.trim() || "",
          liveCategory: live.liveCategory ?? null,
          liveCategoryValue: live.liveCategoryValue ?? null,
          concurrentUserCount: Number.isFinite(live.concurrentUserCount)
            ? Math.max(0, Math.floor(live.concurrentUserCount))
            : 0,
          thumbnailUrl: live.liveThumbnailImageUrl || null,
          openDate: live.openedDate || null,
          tags: normalizeTags(live.tags),
          adult: Boolean(live.adult),
          liveUrl: buildCimeChannelUrl(
            live.channelHandle || target.channelHandle,
            channelId
          ),
          fetchedAt: new Date().toISOString(),
        }
      }
    }

    // 2) 스냅샷 미매칭 시 인증 불필요 공개 live-status API로 최종 확인
    const status = await fetchCimeSingleLiveStatus(channelId)
    return {
      platform: "cime",
      channelId,
      channelHandle: target.channelHandle || null,
      status: status.isLive ? "OPEN" : "CLOSE",
      liveTitle: status.title?.trim() || "",
      liveCategory: null,
      liveCategoryValue: null,
      concurrentUserCount: 0,
      thumbnailUrl: null,
      openDate: status.openedAt || null,
      tags: [],
      adult: false,
      liveUrl: buildCimeChannelUrl(target.channelHandle, channelId),
      fetchedAt: new Date().toISOString(),
    }
  },

  async fetchTopChannelsForIngestion(
    limit: number,
    _minFollowers: number
  ): Promise<PlatformIngestionResult> {
    if (!this.isConfigured()) {
      return {
        platform: "cime",
        providerMode: "unconfigured",
        channels: [],
        note: "CIME_CLIENT_ID 또는 CIME_CLIENT_SECRET 환경변수가 설정되지 않았습니다.",
        stats: {
          seedCount: 0,
          detailSuccessCount: 0,
          followerCountSuccess: 0,
          followerCountUnknown: 0,
        },
      }
    }

    const snapshot = await fetchCimeLiveSnapshot(MAX_LIVE_PAGES, true)
    const seeds = snapshot.items.slice(0, Math.min(limit * 2, 1000))
    const seedMap = new Map<string, RawCimeLiveItem>()
    const orderedIds: string[] = []

    for (const s of seeds) {
      const cid = String(s.channelId || "").trim()
      if (!cid || seedMap.has(cid)) continue
      seedMap.set(cid, s)
      orderedIds.push(cid)
    }

    const stats = {
      seedCount: orderedIds.length,
      detailSuccessCount: 0,
      followerCountSuccess: 0,
      followerCountUnknown: 0,
    }

    const channels: NormalizedChannelProfile[] = []

    // 씨미 공식 /open/v1/channels는 최대 20개씩 쉼표 구분 조회
    for (let i = 0; i < orderedIds.length; i += 20) {
      if (channels.length >= limit) break

      const chunkIds = orderedIds.slice(i, i + 20)
      const details = await getCimeChannels(chunkIds)
      const detailMap = new Map(details.map((d) => [String(d.channelId), d]))

      for (const cid of chunkIds) {
        if (channels.length >= limit) break
        const seed = seedMap.get(cid)!
        const detail = detailMap.get(cid)

        if (detail) {
          stats.detailSuccessCount++
        }

        const hasFollowerCount =
          detail !== undefined && typeof detail.followerCount === "number"
        if (hasFollowerCount) {
          stats.followerCountSuccess++
        } else {
          stats.followerCountUnknown++
        }

        const handle = detail?.channelHandle || seed.channelHandle || null
        channels.push({
          platform: "cime",
          channelId: cid,
          channelHandle: handle,
          channelName: detail?.channelName || seed.channelName || cid,
          channelImageUrl: detail?.channelImageUrl ?? seed.channelImageUrl ?? null,
          channelUrl: buildCimeChannelUrl(handle, cid),
          followerCount: hasFollowerCount ? detail!.followerCount : 0,
          followerCountSource: hasFollowerCount ? "official_api" : "unknown",
          // 공식 API에 배지 필드가 없으므로 기존 수동 지정 배지(CIME_PARTNER/CIME_BETA)를 유지
          verifiedMark: false,
          verifiedMarkType: null,
          profileHydrated: Boolean(detail),
          preserveExistingBadge: true,
        })
      }

      if (i + 20 < orderedIds.length && channels.length < limit) {
        await new Promise((r) => setTimeout(r, 120))
      }
    }

    return {
      platform: "cime",
      providerMode: "real",
      channels,
      stats,
      note: `씨미 공식 라이브 시드 ${stats.seedCount}건 중 ${channels.length}건 채널 조회 완료 (성공: ${stats.detailSuccessCount}건)`,
    }
  },

  async fetchChannelByIdentifier(identifier) {
    if (!this.isConfigured()) return null

    let targetChannelId = identifier.channelId?.trim() || null
    if (!targetChannelId && identifier.channelHandle) {
      targetChannelId = await resolveCimeChannelIdFromHandle(identifier.channelHandle)
    }
    if (!targetChannelId) return null

    const details = await getCimeChannels([targetChannelId])
    const found = details.find((d) => String(d.channelId) === targetChannelId)
    if (!found) return null

    return {
      platform: "cime",
      channelId: String(found.channelId),
      channelHandle: found.channelHandle || identifier.channelHandle || null,
      channelName: found.channelName,
      channelImageUrl: found.channelImageUrl || null,
      channelUrl: buildCimeChannelUrl(found.channelHandle, found.channelId),
      followerCount: typeof found.followerCount === "number" ? found.followerCount : 0,
      followerCountSource: "official_api",
      verifiedMark: false,
      verifiedMarkType: null,
      profileHydrated: true,
      preserveExistingBadge: true,
    }
  },
}
