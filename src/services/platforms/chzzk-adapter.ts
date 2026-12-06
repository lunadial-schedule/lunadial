/**
 * 치지직(CHZZK) 플랫폼 어댑터
 *
 * 공식 Open API(openapi.chzzk.naver.com)와 실시간 상태/상세 공개 API(api.chzzk.naver.com)를
 * PlatformAdapter 인터페이스로 캡슐화한다.
 */
import {
  CHZZK_CLIENT_ID,
  CHZZK_CLIENT_SECRET,
  CHZZK_OPENAPI_BASE_URL,
} from "@/config/env"
import { getChzzkChannels } from "@/services/chzzk"
import { fetchTopChzzkChannels } from "@/services/admin/chzzk-search"
import { makeChannelKey } from "@/lib/platform"
import type {
  LiveChannelTarget,
  PlatformLiveDetail,
  PlatformTopLiveItem,
} from "@/types/live"
import type {
  NormalizedChannelProfile,
  PlatformAdapter,
  PlatformIngestionResult,
} from "@/services/platforms/types"

const CACHE_TTL_MS = 30 * 1000
const STATUS_CONCURRENCY = 10
const FETCH_TIMEOUT_MS = 3500
const CHANNEL_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/

interface TopLivesCache {
  updatedAt: string
  items: PlatformTopLiveItem[]
  expiresAt: number
}

interface RawChzzkLiveDetailContent {
  status?: string | null
  liveTitle?: string | null
  liveImageUrl?: string | null
  defaultThumbnailImageUrl?: string | null
  concurrentUserCount?: number | null
  openDate?: string | null
  adult?: boolean | null
  tags?: unknown
  liveCategory?: string | null
  liveCategoryValue?: string | null
}

let topLivesCache: TopLivesCache | null = null
let topLivesInFlight: Promise<TopLivesCache> | null = null

const liveStatusCache = new Map<string, { isLive: boolean; expiresAt: number }>()
const liveStatusInFlight = new Map<string, Promise<boolean>>()

const liveDetailCache = new Map<string, { detail: PlatformLiveDetail; expiresAt: number }>()
const liveDetailInFlight = new Map<string, Promise<PlatformLiveDetail>>()

function normalizeChzzkOpenDate(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const candidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}+09:00`
    : trimmed

  const parsed = new Date(candidate)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function resolveChzzkThumbnailUrl(
  liveImageUrl?: string | null,
  defaultThumbnailImageUrl?: string | null
): string | null {
  if (liveImageUrl && typeof liveImageUrl === "string" && liveImageUrl.trim()) {
    return liveImageUrl.trim().replace("{type}", "480")
  }
  if (
    defaultThumbnailImageUrl &&
    typeof defaultThumbnailImageUrl === "string" &&
    defaultThumbnailImageUrl.trim()
  ) {
    return defaultThumbnailImageUrl.trim().replace("{type}", "480")
  }
  return null
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((tag) => tag.length > 0)
    .slice(0, 10)
}

async function fetchTopLivesFromUpstream(limit: number): Promise<TopLivesCache> {
  const safeLimit = Math.min(Math.max(limit, 1), 20)
  const res = await fetch(
    `${CHZZK_OPENAPI_BASE_URL}/open/v1/lives?size=${safeLimit}`,
    {
      headers: {
        "Client-Id": CHZZK_CLIENT_ID,
        "Client-Secret": CHZZK_CLIENT_SECRET,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    }
  )

  if (!res.ok) {
    throw new Error(`치지직 인기 라이브 조회 실패 (${res.status})`)
  }

  const { content } = (await res.json()) as {
    content?: {
      data?: Array<{
        channelId: string
        channelName: string
        channelImageUrl: string | null
        liveTitle: string
        concurrentUserCount: number
      }>
    }
  }

  const items: PlatformTopLiveItem[] =
    (content?.data?.map((item) => ({
      platform: "chzzk" as const,
      channelId: item.channelId,
      channelName: item.channelName,
      profileImageUrl: item.channelImageUrl || "",
      liveTitle: item.liveTitle || "",
      viewerCount: Number.isFinite(item.concurrentUserCount) ? item.concurrentUserCount : 0,
      liveUrl: `https://chzzk.naver.com/live/${encodeURIComponent(item.channelId)}`,
    })) ?? []).sort((a, b) => b.viewerCount - a.viewerCount)

  const now = Date.now()
  const payload: TopLivesCache = {
    updatedAt: new Date(now).toISOString(),
    items,
    expiresAt: now + CACHE_TTL_MS,
  }
  topLivesCache = payload
  return payload
}

async function fetchSingleChzzkLiveStatus(channelId: string): Promise<boolean> {
  const now = Date.now()
  const cached = liveStatusCache.get(channelId)
  if (cached && cached.expiresAt > now) {
    return cached.isLive
  }

  const inFlight = liveStatusInFlight.get(channelId)
  if (inFlight) return inFlight

  const promise = (async () => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 3000)

    try {
      const res = await fetch(
        `https://api.chzzk.naver.com/polling/v2/channels/${encodeURIComponent(channelId)}/live-status`,
        {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          },
          cache: "no-store",
          signal: controller.signal,
        }
      )

      if (!res.ok) return false

      const json = await res.json()
      const isLive = json?.code === 200 && json?.content?.status === "OPEN"

      liveStatusCache.set(channelId, {
        isLive,
        expiresAt: Date.now() + CACHE_TTL_MS,
      })

      return isLive
    } catch {
      return false
    } finally {
      clearTimeout(timeout)
      liveStatusInFlight.delete(channelId)
    }
  })()

  liveStatusInFlight.set(channelId, promise)
  return promise
}

async function fetchChzzkLiveDetailFromUpstream(
  channelId: string
): Promise<PlatformLiveDetail> {
  const endpoints = [
    `https://api.chzzk.naver.com/service/v3/channels/${encodeURIComponent(channelId)}/live-detail`,
    `https://api.chzzk.naver.com/service/v2/channels/${encodeURIComponent(channelId)}/live-detail`,
  ]

  let lastError: Error | null = null

  for (const endpoint of endpoints) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

    try {
      const res = await fetch(endpoint, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        cache: "no-store",
        signal: controller.signal,
      })

      if (!res.ok) {
        lastError = new Error(`치지직 응답 오류 (${res.status})`)
        continue
      }

      const json = (await res.json()) as {
        code?: number
        content?: RawChzzkLiveDetailContent | null
      }

      if (json?.code !== 200 || !json?.content) {
        lastError = new Error("치지직 라이브 상세 응답이 비어 있습니다.")
        continue
      }

      const content = json.content
      const isOpen = content.status === "OPEN"

      const detail: PlatformLiveDetail = {
        platform: "chzzk",
        channelId,
        status: isOpen ? "OPEN" : "CLOSE",
        liveTitle:
          typeof content.liveTitle === "string" ? content.liveTitle.trim() : "",
        liveCategory:
          typeof content.liveCategory === "string" && content.liveCategory.trim()
            ? content.liveCategory.trim()
            : null,
        liveCategoryValue:
          typeof content.liveCategoryValue === "string" &&
          content.liveCategoryValue.trim()
            ? content.liveCategoryValue.trim()
            : null,
        concurrentUserCount:
          typeof content.concurrentUserCount === "number" &&
          Number.isFinite(content.concurrentUserCount)
            ? Math.max(0, Math.floor(content.concurrentUserCount))
            : 0,
        thumbnailUrl: resolveChzzkThumbnailUrl(
          content.liveImageUrl,
          content.defaultThumbnailImageUrl
        ),
        openDate: normalizeChzzkOpenDate(content.openDate),
        tags: normalizeTags(content.tags),
        adult: Boolean(content.adult),
        liveUrl: `https://chzzk.naver.com/live/${encodeURIComponent(channelId)}`,
        fetchedAt: new Date().toISOString(),
      }

      liveDetailCache.set(channelId, {
        detail,
        expiresAt: Date.now() + CACHE_TTL_MS,
      })

      return detail
    } catch (error) {
      lastError =
        error instanceof Error ? error : new Error("치지직 라이브 상세 조회 실패")
    } finally {
      clearTimeout(timeout)
    }
  }

  throw lastError ?? new Error("치지직 라이브 상세 정보를 불러오지 못했습니다.")
}

export const chzzkAdapter: PlatformAdapter = {
  platform: "chzzk",

  isConfigured() {
    return Boolean(CHZZK_CLIENT_ID && CHZZK_CLIENT_SECRET)
  },

  async fetchTopLives(limit = 10, forceRefresh = false) {
    if (!this.isConfigured()) {
      throw new Error("치지직 API 인증 정보가 설정되지 않았습니다.")
    }

    const now = Date.now()
    if (!forceRefresh && topLivesCache && topLivesCache.expiresAt > now) {
      return {
        updatedAt: topLivesCache.updatedAt,
        items: topLivesCache.items.slice(0, limit),
      }
    }

    if (!forceRefresh && topLivesInFlight) {
      const data = await topLivesInFlight
      return {
        updatedAt: data.updatedAt,
        items: data.items.slice(0, limit),
      }
    }

    const promise = fetchTopLivesFromUpstream(Math.max(limit, 10))
    if (!forceRefresh) topLivesInFlight = promise
    try {
      const data = await promise
      return {
        updatedAt: data.updatedAt,
        items: data.items.slice(0, limit),
      }
    } finally {
      if (topLivesInFlight === promise) topLivesInFlight = null
    }
  },

  async fetchLiveStatuses(targets: LiveChannelTarget[]) {
    const uniqueIds = Array.from(
      new Set(
        targets
          .map((t) => t.channelId.trim())
          .filter((id) => CHANNEL_ID_REGEX.test(id))
      )
    )

    const liveMap: Record<string, boolean> = {}
    for (let i = 0; i < uniqueIds.length; i += STATUS_CONCURRENCY) {
      const batch = uniqueIds.slice(i, i + STATUS_CONCURRENCY)
      const results = await Promise.all(
        batch.map(async (id) => ({
          id,
          isLive: await fetchSingleChzzkLiveStatus(id),
        }))
      )
      for (const { id, isLive } of results) {
        liveMap[makeChannelKey("chzzk", id)] = isLive
      }
    }

    return liveMap
  },

  async fetchLiveDetail(target: LiveChannelTarget, forceRefresh = false) {
    const channelId = target.channelId.trim()
    if (!CHANNEL_ID_REGEX.test(channelId)) {
      throw new Error("유효하지 않은 치지직 채널 ID입니다.")
    }

    const now = Date.now()
    const cached = liveDetailCache.get(channelId)
    if (!forceRefresh && cached && cached.expiresAt > now) {
      return cached.detail
    }

    if (!forceRefresh && liveDetailInFlight.has(channelId)) {
      return liveDetailInFlight.get(channelId)!
    }

    const promise = fetchChzzkLiveDetailFromUpstream(channelId)
    if (!forceRefresh) liveDetailInFlight.set(channelId, promise)
    try {
      return await promise
    } finally {
      if (liveDetailInFlight.get(channelId) === promise) {
        liveDetailInFlight.delete(channelId)
      }
    }
  },

  async fetchTopChannelsForIngestion(
    limit: number,
    minFollowers: number
  ): Promise<PlatformIngestionResult> {
    if (!this.isConfigured()) {
      return {
        platform: "chzzk",
        providerMode: "unconfigured",
        channels: [],
        note: "CHZZK_CLIENT_ID 또는 CHZZK_CLIENT_SECRET 환경변수가 설정되지 않았습니다.",
        stats: {
          seedCount: 0,
          detailSuccessCount: 0,
          followerCountSuccess: 0,
          followerCountUnknown: 0,
        },
      }
    }

    const res = await fetchTopChzzkChannels(limit, minFollowers)
    const channels: NormalizedChannelProfile[] = res.channels.map((ch) => ({
      platform: "chzzk",
      channelId: ch.channelId,
      channelName: ch.channelName,
      channelImageUrl: ch.channelImageUrl || null,
      channelUrl: ch.channelUrl || `https://chzzk.naver.com/${ch.channelId}`,
      followerCount: ch.followerCount,
      followerCountSource:
        ch.followerCountSource === "channel_detail"
          ? "official_api"
          : ch.followerCountSource === "live_seed"
            ? "live_seed"
            : "unknown",
      verifiedMark: ch.verifiedMark,
      verifiedMarkType: ch.verifiedMark ? (ch.verifiedMarkType ?? null) : null,
      profileHydrated: ch.profileHydrated,
      preserveExistingBadge: false,
    }))

    return {
      platform: "chzzk",
      providerMode: "real",
      channels,
      note: res.note,
      stats: res.stats ?? {
        seedCount: channels.length,
        detailSuccessCount: channels.length,
        followerCountSuccess: channels.length,
        followerCountUnknown: 0,
      },
    }
  },

  async fetchChannelByIdentifier(identifier) {
    const channelId = identifier.channelId?.trim()
    if (!channelId || !this.isConfigured()) return null

    const channels = await getChzzkChannels([channelId])
    const found = channels.find((c) => c.channelId === channelId)
    if (!found) return null

    return {
      platform: "chzzk",
      channelId: found.channelId,
      channelName: found.channelName,
      channelImageUrl: found.channelImageUrl || null,
      channelUrl: `https://chzzk.naver.com/${found.channelId}`,
      followerCount: typeof found.followerCount === "number" ? found.followerCount : 0,
      followerCountSource: "official_api",
      verifiedMark: Boolean(found.verifiedMark),
      verifiedMarkType: found.verifiedMark ? (found.verifiedMarkType ?? null) : null,
      profileHydrated: true,
      preserveExistingBadge: false,
    }
  },
}
