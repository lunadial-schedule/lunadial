/**
 * 관리자 스트리머 수동 등록/배지 지정 API
 *
 * - mode: "lookup" -> 채널 URL/ID 파싱 후 플랫폼 어댑터로 프로필 조회 + DB 기존 레코드 확인
 * - mode: "upsert" -> 팔로워 컷라인 미만 스트리머나 씨미 배지(CIME_PARTNER/CIME_BETA) 포함 강제 등록/갱신
 */
import { NextResponse } from "next/server"
import { assertAdminOpsAuthorized } from "@/lib/admin-auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { isSupportedPlatform } from "@/config/platforms"
import { getStreamerChannelUrl, parsePlatformChannelInput } from "@/lib/platform"
import { getPlatformAdapter } from "@/services/platforms"
import { normalizeStreamerName } from "@/lib/utils"
import type { SupportedPlatform } from "@/types/live"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const authError = await assertAdminOpsAuthorized(req)
  if (authError) return authError

  const body = await req.json().catch(() => ({}))
  const mode = body?.mode === "upsert" ? "upsert" : "lookup"
  const rawInput = typeof body?.input === "string" ? body.input.trim() : ""
  const explicitPlatform: SupportedPlatform | null = isSupportedPlatform(body?.platform)
    ? body.platform
    : null

  const supabase = createAdminClient()

  if (mode === "lookup") {
    const parsed = parsePlatformChannelInput(rawInput, explicitPlatform)
    if (!parsed) {
      return NextResponse.json(
        {
          success: false,
          error:
            "플랫폼 채널 URL 또는 ID/핸들을 인식할 수 없습니다. 플랫폼을 선택하거나 전체 URL을 입력해 주세요.",
        },
        { status: 400 }
      )
    }

    const adapter = getPlatformAdapter(parsed.platform)
    const profile = await adapter.fetchChannelByIdentifier({
      channelId: parsed.channelId,
      channelHandle: parsed.channelHandle,
    })

    const resolvedChannelId = profile?.channelId || parsed.channelId || null
    const resolvedHandle = profile?.channelHandle || parsed.channelHandle || null

    let existing = null
    if (resolvedChannelId) {
      const { data } = await supabase
        .from("streamers")
        .select(
          "id, platform, channel_id, channel_handle, name, image_url, channel_url, follower_count, verified_mark, verified_mark_type, is_active"
        )
        .eq("platform", parsed.platform)
        .eq("channel_id", resolvedChannelId)
        .maybeSingle()
      existing = data
    } else if (resolvedHandle) {
      const { data } = await supabase
        .from("streamers")
        .select(
          "id, platform, channel_id, channel_handle, name, image_url, channel_url, follower_count, verified_mark, verified_mark_type, is_active"
        )
        .eq("platform", parsed.platform)
        .eq("channel_handle", resolvedHandle)
        .maybeSingle()
      existing = data
    }

    return NextResponse.json({
      success: true,
      parsed,
      profile,
      existing,
    })
  }

  // mode === "upsert"
  const platform: SupportedPlatform | null = isSupportedPlatform(body?.platform)
    ? body.platform
    : null
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  const channelId =
    typeof body?.channelId === "string" && body.channelId.trim()
      ? body.channelId.trim()
      : null
  const channelHandle =
    typeof body?.channelHandle === "string" && body.channelHandle.trim()
      ? body.channelHandle.trim().replace(/^@/, "")
      : null
  const imageUrl =
    typeof body?.imageUrl === "string" && body.imageUrl.trim()
      ? body.imageUrl.trim()
      : null
  const channelUrlInput =
    typeof body?.channelUrl === "string" && body.channelUrl.trim()
      ? body.channelUrl.trim()
      : null
  const followerCount =
    body?.followerCount !== undefined && body?.followerCount !== null && body?.followerCount !== ""
      ? Math.max(0, Math.floor(Number(body.followerCount)))
      : null
  const verifiedMarkTypeRaw =
    typeof body?.verifiedMarkType === "string" && body.verifiedMarkType.trim()
      ? body.verifiedMarkType.trim()
      : null
  const apiHydrated = Boolean(body?.apiHydrated)

  if (!platform) {
    return NextResponse.json(
      { success: false, error: "유효한 플랫폼을 선택해 주세요." },
      { status: 400 }
    )
  }

  if (!name) {
    return NextResponse.json(
      { success: false, error: "스트리머 이름을 입력해 주세요." },
      { status: 400 }
    )
  }

  const normalizedName = normalizeStreamerName(name)
  if (!normalizedName) {
    return NextResponse.json(
      { success: false, error: "유효한 스트리머 이름을 입력해 주세요." },
      { status: 400 }
    )
  }

  // SOOP은 공식 배지 미표시 정책 강제
  const verifiedMarkType = platform === "soop" ? null : verifiedMarkTypeRaw
  const verifiedMark = Boolean(verifiedMarkType)

  const resolvedChannelUrl =
    channelUrlInput ||
    getStreamerChannelUrl(null, channelId, platform, channelHandle)

  const payload = {
    platform,
    channel_id: channelId,
    channel_handle: channelHandle,
    name,
    normalized_name: normalizedName,
    image_url: imageUrl,
    channel_url: resolvedChannelUrl,
    follower_count: Number.isFinite(followerCount) ? followerCount : null,
    verified_mark: verifiedMark,
    verified_mark_type: verifiedMarkType,
    // DB CHECK 제약('manual' | 'schedule_created' | 'api_verified') 준수
    source_type: apiHydrated ? "api_verified" : "manual",
    is_active: true,
    updated_at: new Date().toISOString(),
  }

  if (channelId) {
    const { data, error } = await supabase
      .from("streamers")
      .upsert(payload, { onConflict: "platform,channel_id" })
      .select()
      .single()

    if (error) {
      console.error("[admin/streamers/register] Upsert 실패:", error)
      return NextResponse.json(
        { success: false, error: `스트리머 저장에 실패했습니다: ${error.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: `${name} (${platform.toUpperCase()}) 스트리머가 등록/업데이트되었습니다.`,
      data,
    })
  }

  // channel_id 없이 수동 등록하는 경우 (동일 플랫폼 + normalized_name 중복 확인)
  const { data: existingByName } = await supabase
    .from("streamers")
    .select("id")
    .eq("platform", platform)
    .eq("normalized_name", normalizedName)
    .maybeSingle()

  const query = existingByName
    ? supabase
        .from("streamers")
        .update(payload)
        .eq("id", existingByName.id)
        .select()
        .single()
    : supabase.from("streamers").insert(payload).select().single()

  const { data, error } = await query

  if (error) {
    console.error("[admin/streamers/register] 저장 실패:", error)
    return NextResponse.json(
      { success: false, error: `스트리머 저장에 실패했습니다: ${error.message}` },
      { status: 500 }
    )
  }

  return NextResponse.json({
    success: true,
    message: `${name} (${platform.toUpperCase()}) 스트리머가 등록/업데이트되었습니다.`,
    data,
  })
}
