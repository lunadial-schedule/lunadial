/**
 * 멀티 플랫폼 통합 인기 라이브 TOP 10 API
 *
 * - platform=all: 설정 완료된 모든 플랫폼의 상위 라이브를 병렬 조회 후 동시 시청자 수 내림차순 병합
 * - platform=chzzk|soop|cime: 해당 플랫폼 단독 상위 10개 조회
 */
import { type NextRequest, NextResponse } from "next/server"
import { isSupportedPlatform } from "@/config/platforms"
import { getAllPlatformAdapters, getPlatformAdapter } from "@/services/platforms"
import type { PlatformTopLiveItem, SupportedPlatform } from "@/types/live"

export const dynamic = "force-dynamic"

const TOP_LIMIT = 10

export async function GET(req: NextRequest) {
  const rawPlatform = (req.nextUrl.searchParams.get("platform") || "all").toLowerCase()
  const forceRefresh = req.nextUrl.searchParams.get("refresh") === "1"

  if (rawPlatform !== "all" && !isSupportedPlatform(rawPlatform)) {
    return NextResponse.json(
      { error: "지원하지 않는 플랫폼 파라미터입니다." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }

  try {
    if (rawPlatform !== "all") {
      const adapter = getPlatformAdapter(rawPlatform)
      if (!adapter.isConfigured()) {
        return NextResponse.json(
          {
            platform: rawPlatform,
            updatedAt: new Date().toISOString(),
            items: [],
            unconfiguredPlatforms: [rawPlatform],
            failedPlatforms: [],
          },
          { headers: { "Cache-Control": "no-store, max-age=0" } }
        )
      }

      const result = await adapter.fetchTopLives(TOP_LIMIT, forceRefresh)
      return NextResponse.json(
        {
          platform: rawPlatform,
          updatedAt: result.updatedAt,
          items: result.items.slice(0, TOP_LIMIT),
          unconfiguredPlatforms: [],
          failedPlatforms: [],
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      )
    }

    const adapters = getAllPlatformAdapters()
    const configured = adapters.filter((a) => a.isConfigured())
    const unconfiguredPlatforms = adapters
      .filter((a) => !a.isConfigured())
      .map((a) => a.platform)

    if (configured.length === 0) {
      return NextResponse.json(
        {
          platform: "all",
          updatedAt: new Date().toISOString(),
          items: [],
          unconfiguredPlatforms,
          failedPlatforms: [],
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      )
    }

    const settled = await Promise.allSettled(
      configured.map((adapter) => adapter.fetchTopLives(TOP_LIMIT, forceRefresh))
    )

    const mergedItems: PlatformTopLiveItem[] = []
    const failedPlatforms: SupportedPlatform[] = []
    let latestUpdatedAt = new Date().toISOString()

    settled.forEach((result, idx) => {
      const platform = configured[idx].platform
      if (result.status === "fulfilled") {
        mergedItems.push(...result.value.items)
        if (result.value.updatedAt) {
          latestUpdatedAt = result.value.updatedAt
        }
      } else {
        failedPlatforms.push(platform)
        console.error(`[api/live/top] ${platform} 조회 실패:`, result.reason)
      }
    })

    // 모든 설정된 플랫폼이 전부 실패했을 때만 에러 상태 반환
    if (mergedItems.length === 0 && failedPlatforms.length === configured.length) {
      return NextResponse.json(
        { error: "라이브 스트림을 불러오지 못했습니다.", failedPlatforms },
        { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } }
      )
    }

    mergedItems.sort((a, b) => b.viewerCount - a.viewerCount)

    return NextResponse.json(
      {
        platform: "all",
        updatedAt: latestUpdatedAt,
        items: mergedItems.slice(0, TOP_LIMIT),
        unconfiguredPlatforms,
        failedPlatforms,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  } catch (error) {
    console.error("인기 라이브 조회 실패:", error)
    return NextResponse.json(
      { error: "라이브 스트림 조회 실패" },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }
}
