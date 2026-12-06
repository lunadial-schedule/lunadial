/**
 * SOOP 플랫폼 어댑터
 *
 * - 라이브 목록, 인기 TOP 10, 실시간 상태/상세, 카테고리 사전:
 *   100% 공식 Public Open API (`https://openapi.sooplive.com/broad/list`, `/broad/category/list`)
 * - 애청자 수(favorite_cnt) 및 오프라인 채널 단건 조회:
 *   공식 Public API에 타인 채널 애청자 조회 엔드포인트가 없어,
 *   공개 방송국 JSON API(`https://chapi.sooplive.co.kr/api/{userId}/station`)를
 *   이 어댑터 내부 함수(`fetchSoopStationMeta`)에 격리해 병행한다.
 */
import { SOOP_CLIENT_ID, SOOP_OPENAPI_BASE_URL } from "@/config/env"
import { makeChannelKey, normalizeProtocolUrl } from "@/lib/platform"
import type {
  LiveChannelTarget,
  PlatformTopLiveItem,
} from "@/types/live"
import type {
  NormalizedChannelProfile,
  PlatformAdapter,
  PlatformIngestionResult,
} from "@/services/platforms/types"

const LIVE_SNAPSHOT_TTL_MS = 30 * 1000
const CATEGORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MAX_LIVE_SNAPSHOT_PAGES = 15 // 페이지당 60개 × 15 = 최대 900개 동시 라이브 인덱싱
const FETCH_TIMEOUT_MS = 4500
const STATION_CONCURRENCY = 5
const SOOP_USER_ID_REGEX = /^[a-zA-Z0-9_.-]{2,64}$/

interface RawSoopBroadItem {
  broad_title?: string | null
  visit_broad_type?: string | null
  is_password?: string | null
  broad_cate_no?: string | null
  broad_no?: string | number | null
  user_id?: string | null
  user_nick?: string | null
  profile_img?: string | null
  broad_thumb?: string | null
  broad_start?: string | null
  broad_grade?: string | number | null
  total_view_cnt?: string | number | null
  paid_promotion?: number | null
}

interface RawSoopBroadListResponse {
  total_cnt?: number
  page_no?: number
  page_block?: number
  broad?: RawSoopBroadItem[]
  time?: number
}

interface RawSoopCategoryNode {
  cate_name?: string
  cate_no?: string
  child?: RawSoopCategoryNode[]
}

interface SoopLiveSnapshot {
  updatedAt: string
  expiresAt: number
  orderedItems: RawSoopBroadItem[]
  byUserId: Map<string, RawSoopBroadItem>
}

interface SoopCategoryCache {
  expiresAt: number
  map: Map<string, string>
}

interface SoopStationMeta {
  userId: string
  userNick: string
  profileImageUrl: string | null
  favoriteCount: number | null
}

let liveSnapshotCache: SoopLiveSnapshot | null = null
let liveSnapshotInFlight: Promise<SoopLiveSnapshot> | null = null

let topLivesCache: {
  updatedAt: string
  expiresAt: number
  items: PlatformTopLiveItem[]
} | null = null
let topLivesInFlight: Promise<{
  updatedAt: string
  expiresAt: number
  items: PlatformTopLiveItem[]
}> | null = null

let categoryCache: SoopCategoryCache | null = null
let categoryInFlight: Promise<Map<string, string>> | null = null

/** SOOP KST 방송 시작 시각("YYYY-MM-DD HH:mm:ss")을 ISO 8601로 정규화한다. */
export function normalizeSoopBroadStart(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const candidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}+09:00`
    : trimmed

  const parsed = new Date(candidate)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function parseNumber(value: string | number | null | undefined): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value))
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/,/g, "").trim()
    const num = Number(cleaned)
    if (Number.isFinite(num)) return Math.max(0, Math.floor(num))
  }
  return 0
}

function flattenCategories(
  nodes: RawSoopCategoryNode[] | undefined,
  acc: Map<string, string>
) {
  if (!Array.isArray(nodes)) return
  for (const node of nodes) {
    if (node.cate_no && node.cate_name) {
      acc.set(String(node.cate_no), node.cate_name)
    }
    if (Array.isArray(node.child) && node.child.length > 0) {
      flattenCategories(node.child, acc)
    }
  }
}

async function getSoopCategoryMap(): Promise<Map<string, string>> {
  const now = Date.now()
  if (categoryCache && categoryCache.expiresAt > now) {
    return categoryCache.map
  }
  if (categoryInFlight) return categoryInFlight
  if (!SOOP_CLIENT_ID) return new Map()

  const promise = (async () => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const url = new URL(`${SOOP_OPENAPI_BASE_URL}/broad/category/list`)
      url.searchParams.set("client_id", SOOP_CLIENT_ID)
      url.searchParams.set("locale", "ko_KR")

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      })

      if (!res.ok) return categoryCache?.map ?? new Map()

      const json = (await res.json()) as { broad_category?: RawSoopCategoryNode[] }
      const map = new Map<string, string>()
      flattenCategories(json?.broad_category, map)

      categoryCache = {
        expiresAt: Date.now() + CATEGORY_CACHE_TTL_MS,
        map,
      }
      return map
    } catch {
      return categoryCache?.map ?? new Map()
    } finally {
      clearTimeout(timeout)
      categoryInFlight = null
    }
  })()

  categoryInFlight = promise
  return promise
}

async function fetchSoopBroadListPage(pageNo: number): Promise<RawSoopBroadListResponse> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const url = new URL(`${SOOP_OPENAPI_BASE_URL}/broad/list`)
    url.searchParams.set("client_id", SOOP_CLIENT_ID)
    url.searchParams.set("select_key", "cate")
    url.searchParams.set("select_value", "")
    url.searchParams.set("order_type", "view_cnt")
    url.searchParams.set("page_no", String(pageNo))

    const res = await fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    })

    if (!res.ok) {
      throw new Error(`SOOP 방송 리스트 조회 실패 (${res.status})`)
    }

    return (await res.json()) as RawSoopBroadListResponse
  } finally {
    clearTimeout(timeout)
  }
}

function mapBroadItemToTopLive(item: RawSoopBroadItem): PlatformTopLiveItem | null {
  const userId = item.user_id?.trim()
  if (!userId) return null
  const broadNo = item.broad_no ? String(item.broad_no).trim() : ""

  return {
    platform: "soop",
    channelId: userId,
    channelName: item.user_nick?.trim() || userId,
    profileImageUrl: normalizeProtocolUrl(item.profile_img) || "",
    liveTitle: item.broad_title?.trim() || "",
    viewerCount: parseNumber(item.total_view_cnt),
    liveUrl: broadNo
      ? `https://play.sooplive.com/${encodeURIComponent(userId)}/${encodeURIComponent(broadNo)}`
      : `https://play.sooplive.com/${encodeURIComponent(userId)}`,
  }
}

async function fetchSoopLiveSnapshot(
  maxPages = MAX_LIVE_SNAPSHOT_PAGES,
  forceRefresh = false
): Promise<SoopLiveSnapshot> {
  const now = Date.now()
  if (!forceRefresh && liveSnapshotCache && liveSnapshotCache.expiresAt > now) {
    return liveSnapshotCache
  }
  if (!forceRefresh && liveSnapshotInFlight) {
    return liveSnapshotInFlight
  }

  const promise = (async () => {
    const orderedItems: RawSoopBroadItem[] = []
    const byUserId = new Map<string, RawSoopBroadItem>()

    const firstPage = await fetchSoopBroadListPage(1)
    const firstItems = Array.isArray(firstPage.broad) ? firstPage.broad : []
    for (const item of firstItems) {
      const uid = item.user_id?.trim()
      if (!uid || byUserId.has(uid)) continue
      byUserId.set(uid, item)
      orderedItems.push(item)
    }

    const totalCnt = typeof firstPage.total_cnt === "number" ? firstPage.total_cnt : 0
    const pageBlock =
      typeof firstPage.page_block === "number" && firstPage.page_block > 0
        ? firstPage.page_block
        : 60
    const totalPages = Math.min(
      maxPages,
      Math.max(1, Math.ceil(totalCnt / pageBlock))
    )

    // 2페이지 이후는 3개씩 병렬 수집해 응답 지연을 최소화
    for (let page = 2; page <= totalPages; page += 3) {
      const batchPages: number[] = []
      for (let p = page; p < page + 3 && p <= totalPages; p++) {
        batchPages.push(p)
      }

      const settled = await Promise.allSettled(
        batchPages.map((p) => fetchSoopBroadListPage(p))
      )

      let hitEmpty = false
      for (const result of settled) {
        if (result.status !== "fulfilled") continue
        const items = Array.isArray(result.value.broad) ? result.value.broad : []
        if (items.length === 0) {
          hitEmpty = true
          continue
        }
        for (const item of items) {
          const uid = item.user_id?.trim()
          if (!uid || byUserId.has(uid)) continue
          byUserId.set(uid, item)
          orderedItems.push(item)
        }
      }
      if (hitEmpty) break
    }

    const updatedAt = new Date().toISOString()
    const snapshot: SoopLiveSnapshot = {
      updatedAt,
      expiresAt: Date.now() + LIVE_SNAPSHOT_TTL_MS,
      orderedItems,
      byUserId,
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
 * SOOP 공개 방송국 JSON API에서 애청자 수(`fan_cnt`)와 채널 기본 프로필을 조회한다.
 * 공식 Open API에 타인 방송국 애청자 수 조회 기능이 없어 이 함수에만 격리한다.
 * TODO(SOOP 공식 Public API에 타인 방송국 애청자 수 조회 엔드포인트가 추가되면 교체)
 */
async function fetchSoopStationMeta(userId: string): Promise<SoopStationMeta | null> {
  const cleanId = userId.trim()
  if (!SOOP_USER_ID_REGEX.test(cleanId)) return null

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 3500)

  try {
    const res = await fetch(
      `https://chapi.sooplive.co.kr/api/${encodeURIComponent(cleanId)}/station`,
      {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
        cache: "no-store",
        signal: controller.signal,
      }
    )

    if (!res.ok) return null

    const json = (await res.json()) as {
      station?: {
        user_id?: string
        user_nick?: string
        upd?: {
          fan_cnt?: number | string
        }
      }
      profile_image?: string
    }

    if (!json?.station) return null

    const rawFanCnt = json.station.upd?.fan_cnt
    const parsedFanCnt =
      rawFanCnt !== undefined && rawFanCnt !== null ? parseNumber(rawFanCnt) : null

    return {
      userId: json.station.user_id?.trim() || cleanId,
      userNick: json.station.user_nick?.trim() || cleanId,
      profileImageUrl: normalizeProtocolUrl(json.profile_image),
      favoriteCount: parsedFanCnt,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

export const soopAdapter: PlatformAdapter = {
  platform: "soop",

  isConfigured() {
    return Boolean(SOOP_CLIENT_ID)
  },

  async fetchTopLives(limit = 10, forceRefresh = false) {
    if (!this.isConfigured()) {
      throw new Error("SOOP_CLIENT_ID 환경변수가 설정되지 않았습니다.")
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

    const promise = (async () => {
      const firstPage = await fetchSoopBroadListPage(1)
      const items = (firstPage.broad || [])
        .map(mapBroadItemToTopLive)
        .filter((item): item is PlatformTopLiveItem => item !== null)
        .sort((a, b) => b.viewerCount - a.viewerCount)
      const payload = {
        updatedAt: new Date().toISOString(),
        expiresAt: Date.now() + LIVE_SNAPSHOT_TTL_MS,
        items,
      }
      topLivesCache = payload
      return payload
    })()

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
    if (!this.isConfigured() || targets.length === 0) return {}

    const snapshot = await fetchSoopLiveSnapshot()
    const liveMap: Record<string, boolean> = {}

    for (const target of targets) {
      const userId = target.channelId.trim()
      if (!SOOP_USER_ID_REGEX.test(userId)) continue
      liveMap[makeChannelKey("soop", userId)] = snapshot.byUserId.has(userId)
    }

    return liveMap
  },

  async fetchLiveDetail(target: LiveChannelTarget, forceRefresh = false) {
    const userId = target.channelId.trim()
    if (!SOOP_USER_ID_REGEX.test(userId)) {
      throw new Error("유효하지 않은 SOOP 스트리머 ID입니다.")
    }
    if (!this.isConfigured()) {
      throw new Error("SOOP_CLIENT_ID 환경변수가 설정되지 않았습니다.")
    }

    const [snapshot, categoryMap] = await Promise.all([
      fetchSoopLiveSnapshot(MAX_LIVE_SNAPSHOT_PAGES, forceRefresh),
      getSoopCategoryMap(),
    ])

    const live = snapshot.byUserId.get(userId)
    if (!live) {
      return {
        platform: "soop",
        channelId: userId,
        status: "CLOSE",
        liveTitle: "",
        liveCategory: null,
        liveCategoryValue: null,
        concurrentUserCount: 0,
        thumbnailUrl: null,
        openDate: null,
        tags: [],
        adult: false,
        liveUrl: `https://play.sooplive.com/${encodeURIComponent(userId)}`,
        fetchedAt: new Date().toISOString(),
      }
    }

    const broadNo = live.broad_no ? String(live.broad_no).trim() : ""
    const cateNo = live.broad_cate_no ? String(live.broad_cate_no).trim() : null
    const cateName = cateNo ? (categoryMap.get(cateNo) ?? null) : null

    return {
      platform: "soop",
      channelId: userId,
      status: "OPEN",
      liveTitle: live.broad_title?.trim() || "",
      liveCategory: cateNo,
      liveCategoryValue: cateName,
      concurrentUserCount: parseNumber(live.total_view_cnt),
      thumbnailUrl: normalizeProtocolUrl(live.broad_thumb),
      openDate: normalizeSoopBroadStart(live.broad_start),
      tags: [],
      adult: String(live.broad_grade) === "19",
      liveUrl: broadNo
        ? `https://play.sooplive.com/${encodeURIComponent(userId)}/${encodeURIComponent(broadNo)}`
        : `https://play.sooplive.com/${encodeURIComponent(userId)}`,
      fetchedAt: new Date().toISOString(),
    }
  },

  async fetchTopChannelsForIngestion(
    limit: number,
    _minFollowers: number
  ): Promise<PlatformIngestionResult> {
    if (!this.isConfigured()) {
      return {
        platform: "soop",
        providerMode: "unconfigured",
        channels: [],
        note: "SOOP_CLIENT_ID 환경변수가 설정되지 않았습니다.",
        stats: {
          seedCount: 0,
          detailSuccessCount: 0,
          followerCountSuccess: 0,
          followerCountUnknown: 0,
        },
      }
    }

    const maxPages = Math.min(20, Math.max(5, Math.ceil((limit * 2) / 60)))
    const snapshot = await fetchSoopLiveSnapshot(maxPages, true)
    const seeds = snapshot.orderedItems.slice(0, Math.min(limit * 2, 1200))

    const stats = {
      seedCount: seeds.length,
      detailSuccessCount: 0,
      followerCountSuccess: 0,
      followerCountUnknown: 0,
    }

    const channels: NormalizedChannelProfile[] = []

    for (let i = 0; i < seeds.length; i += STATION_CONCURRENCY) {
      if (channels.length >= limit) break

      const batch = seeds.slice(i, i + STATION_CONCURRENCY)
      const hydratedBatch = await Promise.all(
        batch.map(async (seed) => {
          const userId = seed.user_id?.trim()
          if (!userId) return null

          const station = await fetchSoopStationMeta(userId)
          if (station) {
            stats.detailSuccessCount++
          }

          const favoriteCount = station?.favoriteCount ?? 0
          const hasFollowers = station?.favoriteCount !== null && station?.favoriteCount !== undefined
          if (hasFollowers) {
            stats.followerCountSuccess++
          } else {
            stats.followerCountUnknown++
          }

          return {
            platform: "soop" as const,
            channelId: userId,
            channelName: station?.userNick || seed.user_nick?.trim() || userId,
            channelImageUrl:
              station?.profileImageUrl || normalizeProtocolUrl(seed.profile_img),
            channelUrl: `https://www.sooplive.com/station/${encodeURIComponent(userId)}`,
            followerCount: favoriteCount,
            followerCountSource: hasFollowers ? ("public_station" as const) : ("unknown" as const),
            // SOOP은 공식 파트너/베스트 인증 마크 미표시 정책 적용
            verifiedMark: false,
            verifiedMarkType: null,
            profileHydrated: Boolean(station),
            preserveExistingBadge: false,
          }
        })
      )

      for (const ch of hydratedBatch) {
        if (ch && channels.length < limit) {
          channels.push(ch)
        }
      }

      if (i + STATION_CONCURRENCY < seeds.length && channels.length < limit) {
        await new Promise((r) => setTimeout(r, 100))
      }
    }

    return {
      platform: "soop",
      providerMode: "real",
      channels,
      stats,
      note: `SOOP 공식 broad/list 시드 ${stats.seedCount}건 중 ${channels.length}건 조회 (방송국 애청자 조회 성공: ${stats.detailSuccessCount}건)`,
    }
  },

  async fetchChannelByIdentifier(identifier) {
    const userId = identifier.channelId?.trim()
    if (!userId || !SOOP_USER_ID_REGEX.test(userId)) return null

    const station = await fetchSoopStationMeta(userId)
    if (station) {
      return {
        platform: "soop",
        channelId: station.userId,
        channelName: station.userNick,
        channelImageUrl: station.profileImageUrl,
        channelUrl: `https://www.sooplive.com/station/${encodeURIComponent(station.userId)}`,
        followerCount: station.favoriteCount ?? 0,
        followerCountSource:
          station.favoriteCount !== null ? "public_station" : "unknown",
        verifiedMark: false,
        verifiedMarkType: null,
        profileHydrated: true,
        preserveExistingBadge: false,
      }
    }

    // 공개 방송국 조회 실패 시 현재 라이브 스냅샷에서 폴백 조회
    if (this.isConfigured()) {
      const snapshot = await fetchSoopLiveSnapshot().catch(() => null)
      const live = snapshot?.byUserId.get(userId)
      if (live) {
        return {
          platform: "soop",
          channelId: userId,
          channelName: live.user_nick?.trim() || userId,
          channelImageUrl: normalizeProtocolUrl(live.profile_img),
          channelUrl: `https://www.sooplive.com/station/${encodeURIComponent(userId)}`,
          followerCount: 0,
          followerCountSource: "unknown",
          verifiedMark: false,
          verifiedMarkType: null,
          profileHydrated: false,
          preserveExistingBadge: false,
        }
      }
    }

    return null
  },
}
