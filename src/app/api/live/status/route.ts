/**
 * 멀티 플랫폼 통합 실시간 라이브 상태 조회 API
 *
 * 여러 플랫폼(치지직, SOOP, 씨미)의 채널 목록을 한 번에 받아
 * 플랫폼별 어댑터에 병렬 조회(Promise.allSettled)하고 `platform:channelId` 키 맵으로 반환한다.
 */
import { type NextRequest, NextResponse } from "next/server"
import { isSupportedPlatform } from "@/config/platforms"
import { getPlatformAdapter } from "@/services/platforms"
import type { LiveChannelTarget, SupportedPlatform } from "@/types/live"

export const dynamic = "force-dynamic"

const MAX_TARGETS = 100

function normalizeTargets(rawTargets: unknown): LiveChannelTarget[] {
  if (!Array.isArray(rawTargets)) return []

  const dedup = new Map<string, LiveChannelTarget>()
  for (const item of rawTargets) {
    if (!item || typeof item !== "object") continue
    const obj = item as {
      platform?: unknown
      channelId?: unknown
      channelHandle?: unknown
    }
    const platform: SupportedPlatform = isSupportedPlatform(obj.platform)
      ? obj.platform
      : "chzzk"
    const channelId =
      typeof obj.channelId === "string" ? obj.channelId.trim() : ""
    if (!channelId) continue

    const key = `${platform}:${channelId}`
    if (!dedup.has(key)) {
      dedup.set(key, {
        platform,
        channelId,
        channelHandle:
          typeof obj.channelHandle === "string" ? obj.channelHandle.trim() : null,
      })
    }

    if (dedup.size >= MAX_TARGETS) break
  }

  return Array.from(dedup.values())
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const targets = normalizeTargets(body?.targets)

    const grouped = new Map<SupportedPlatform, LiveChannelTarget[]>()
    for (const target of targets) {
      const list = grouped.get(target.platform) ?? []
      list.push(target)
      grouped.set(target.platform, list)
    }

    const entries = Array.from(grouped.entries())
    const settled = await Promise.allSettled(
      entries.map(async ([platform, platformTargets]) => {
        const adapter = getPlatformAdapter(platform)
        return adapter.fetchLiveStatuses(platformTargets)
      })
    )

    const liveMap: Record<string, boolean> = {}
    const failedPlatforms: SupportedPlatform[] = []

    settled.forEach((result, idx) => {
      const platform = entries[idx][0]
      if (result.status === "fulfilled") {
        Object.assign(liveMap, result.value)
      } else {
        failedPlatforms.push(platform)
        console.error(`[api/live/status] ${platform} 조회 실패:`, result.reason)
      }
    })

    const liveKeys = Object.entries(liveMap)
      .filter(([, isLive]) => isLive)
      .map(([key]) => key)

    return NextResponse.json(
      {
        liveKeys,
        liveMap,
        failedPlatforms,
        updatedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  } catch (error) {
    console.error("통합 라이브 상태 조회 실패:", error)
    return NextResponse.json(
      {
        error: "라이브 상태를 조회하지 못했습니다.",
        liveKeys: [],
        liveMap: {},
        failedPlatforms: [],
      },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }
}
