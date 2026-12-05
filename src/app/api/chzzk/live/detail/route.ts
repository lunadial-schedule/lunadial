/**
 * 치지직 개별 채널 라이브 상세 조회 API
 *
 * 일정 상세 드로어의 라이브 방송 섹션에서 사용한다.
 * 치지직 live-detail API 응답을 ChzzkLiveDetail 도메인 모델로 정규화하고,
 * 30초 인메모리 TTL 캐시 및 동시 요청 병합(in-flight deduplication)을 적용한다.
 */

import { type NextRequest, NextResponse } from "next/server"
import type { ChzzkLiveDetail } from "@/types/chzzk"

export const dynamic = "force-dynamic"

const CACHE_TTL_MS = 30 * 1000
const FETCH_TIMEOUT_MS = 3500
const CHANNEL_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/

interface CachedLiveDetail {
  detail: ChzzkLiveDetail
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

const detailCache = new Map<string, CachedLiveDetail>()
const inFlightRequests = new Map<string, Promise<ChzzkLiveDetail>>()

/** 치지직 KST 날짜 문자열("YYYY-MM-DD HH:mm:ss")을 ISO 8601로 정규화한다. */
function normalizeChzzkOpenDate(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const candidate =
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
      ? `${trimmed.replace(" ", "T")}+09:00`
      : trimmed

  const parsed = new Date(candidate)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

/** 치지직 썸네일 템플릿 URL의 `{type}`을 480 해상도로 치환한다. */
function resolveThumbnailUrl(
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

async function fetchChzzkLiveDetailFromUpstream(
  channelId: string
): Promise<ChzzkLiveDetail> {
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

      const detail: ChzzkLiveDetail = {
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
        thumbnailUrl: resolveThumbnailUrl(
          content.liveImageUrl,
          content.defaultThumbnailImageUrl
        ),
        openDate: normalizeChzzkOpenDate(content.openDate),
        tags: normalizeTags(content.tags),
        adult: Boolean(content.adult),
        liveUrl: `https://chzzk.naver.com/live/${encodeURIComponent(channelId)}`,
        fetchedAt: new Date().toISOString(),
      }

      detailCache.set(channelId, {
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

export async function GET(req: NextRequest) {
  const channelId = (req.nextUrl.searchParams.get("channelId") || "").trim()
  const forceRefresh = req.nextUrl.searchParams.get("refresh") === "1"

  if (!CHANNEL_ID_REGEX.test(channelId)) {
    return NextResponse.json(
      { error: "유효하지 않은 채널 ID입니다." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }

  const now = Date.now()

  try {
    let detail: ChzzkLiveDetail

    const cached = detailCache.get(channelId)
    if (!forceRefresh && cached && cached.expiresAt > now) {
      detail = cached.detail
    } else if (!forceRefresh && inFlightRequests.has(channelId)) {
      detail = await inFlightRequests.get(channelId)!
    } else {
      const promise = fetchChzzkLiveDetailFromUpstream(channelId)
      if (!forceRefresh) {
        inFlightRequests.set(channelId, promise)
      }
      try {
        detail = await promise
      } finally {
        if (inFlightRequests.get(channelId) === promise) {
          inFlightRequests.delete(channelId)
        }
      }
    }

    return NextResponse.json(
      { data: detail },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  } catch (error) {
    console.error("치지직 라이브 상세 조회 실패:", error)
    return NextResponse.json(
      { error: "라이브 방송 정보를 불러오지 못했습니다." },
      { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }
}
