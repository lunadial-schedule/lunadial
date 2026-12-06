/**
 * 멀티 플랫폼 통합 단건 라이브 상세 조회 API
 *
 * 일정 상세 드로어의 라이브 방송 섹션에서 사용한다.
 */
import { type NextRequest, NextResponse } from "next/server"
import { isSupportedPlatform } from "@/config/platforms"
import { getPlatformAdapter } from "@/services/platforms"
import type { SupportedPlatform } from "@/types/live"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const rawPlatform = req.nextUrl.searchParams.get("platform") || "chzzk"
  const channelId = (req.nextUrl.searchParams.get("channelId") || "").trim()
  const channelHandle = (req.nextUrl.searchParams.get("channelHandle") || "").trim() || null
  const forceRefresh = req.nextUrl.searchParams.get("refresh") === "1"

  if (!isSupportedPlatform(rawPlatform)) {
    return NextResponse.json(
      { error: "지원하지 않는 방송 플랫폼입니다." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }

  if (!channelId || channelId.length > 64) {
    return NextResponse.json(
      { error: "유효하지 않은 채널 ID입니다." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }

  const platform: SupportedPlatform = rawPlatform
  const adapter = getPlatformAdapter(platform)

  try {
    const detail = await adapter.fetchLiveDetail(
      { platform, channelId, channelHandle },
      forceRefresh
    )

    return NextResponse.json(
      { data: detail },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  } catch (error) {
    console.error(`[api/live/detail] ${platform} 조회 실패:`, error)
    return NextResponse.json(
      { error: "라이브 방송 정보를 불러오지 못했습니다." },
      { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }
}
