import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { normalizeStreamerName } from "@/lib/utils"
import { assertScheduledJobAuthorized } from "@/lib/admin-auth"
import {
  getPlatformPolicy,
  isSupportedPlatform,
  SUPPORTED_PLATFORMS,
} from "@/config/platforms"
import { getPlatformAdapter } from "@/services/platforms"
import type { SupportedPlatform } from "@/types/live"

// 비정상적인 스트리머 이름 패턴
const INVALID_NAMES = [
  "방송 예정",
  "미정",
  "추후 공지",
  "업데이트 예정",
  "제목없음",
  "-",
  ".",
  "방송예정",
]

interface PlatformRunSummary {
  platform: SupportedPlatform
  provider_mode: "real" | "unconfigured"
  min_followers: number
  seed_count: number
  profile_hydrated_count: number
  unknown_follower_count: number
  fetched_count: number
  filtered_low_followers: number
  filtered_unknown_followers: number
  upserted_count: number
  unchanged_count: number
  errors: number
  note?: string
}

async function runIngestionForPlatform(params: {
  supabase: ReturnType<typeof createAdminClient>
  platform: SupportedPlatform
  dryRun: boolean
  limit: number
  minFollowersOverride: number | null
}) {
  const { supabase, platform, dryRun, limit, minFollowersOverride } = params
  const policy = getPlatformPolicy(platform)
  const minFollowers =
    minFollowersOverride !== null ? minFollowersOverride : policy.minFollowers

  const adapter = getPlatformAdapter(platform)
  const ingestion = await adapter.fetchTopChannelsForIngestion(limit, minFollowers)
  const fetchedChannels = ingestion.channels

  const summary: PlatformRunSummary = {
    platform,
    provider_mode: ingestion.providerMode,
    min_followers: minFollowers,
    seed_count: ingestion.stats.seedCount,
    profile_hydrated_count: ingestion.stats.detailSuccessCount,
    unknown_follower_count: ingestion.stats.followerCountUnknown,
    fetched_count: fetchedChannels.length,
    filtered_low_followers: 0,
    filtered_unknown_followers: 0,
    upserted_count: 0,
    unchanged_count: 0,
    errors: 0,
    note: ingestion.note,
  }

  const preview = {
    would_insert: [] as Record<string, unknown>[],
    would_update: [] as Record<string, unknown>[],
    would_skip: [] as Record<string, unknown>[],
    errors: [] as string[],
  }

  const channelIds = fetchedChannels.map((c) => c.channelId)
  if (channelIds.length === 0) {
    return { summary, preview }
  }

  // URI 길이 제한 방지를 위해 100개씩 Chunk 조회
  const existingStreamers: Array<{
    id: string
    platform: string
    channel_id: string | null
    channel_handle: string | null
    name: string
    aliases: string[] | null
    image_url: string | null
    channel_url: string | null
    follower_count: number | null
    verified_mark: boolean
    verified_mark_type: string | null
  }> = []

  for (let i = 0; i < channelIds.length; i += 100) {
    const chunkIds = channelIds.slice(i, i + 100)
    const { data, error } = await supabase
      .from("streamers")
      .select(
        "id, platform, channel_id, channel_handle, name, aliases, image_url, channel_url, follower_count, verified_mark, verified_mark_type"
      )
      .eq("platform", platform)
      .in("channel_id", chunkIds)

    if (error) {
      summary.errors++
      preview.errors.push(`[${platform}] 기존 스트리머 조회 실패: ${error.message}`)
      return { summary, preview }
    }
    if (data) existingStreamers.push(...data)
  }

  const existingMap = new Map(
    existingStreamers
      .filter((s) => s.channel_id)
      .map((s) => [s.channel_id as string, s])
  )

  const batchUpserts: Record<string, unknown>[] = []

  for (const ch of fetchedChannels) {
    try {
      if (ch.followerCount === 0 && ch.followerCountSource === "unknown") {
        summary.filtered_unknown_followers++
        continue
      }
      if (ch.followerCount < minFollowers) {
        summary.filtered_low_followers++
        continue
      }

      const normalizedName = normalizeStreamerName(ch.channelName)
      const existing = existingMap.get(ch.channelId)

      // 씨미처럼 공식 API에 배지 필드가 없는 경우 기존 DB의 수동 배지 정보를 보존한다.
      const nextVerifiedMark = ch.preserveExistingBadge
        ? (existing?.verified_mark ?? ch.verifiedMark)
        : ch.verifiedMark
      const nextVerifiedMarkType = ch.preserveExistingBadge
        ? (existing?.verified_mark_type ?? ch.verifiedMarkType ?? null)
        : ch.verifiedMark
          ? (ch.verifiedMarkType ?? null)
          : null

      const nextChannelHandle =
        ch.channelHandle !== undefined
          ? ch.channelHandle
          : (existing?.channel_handle ?? null)

      let finalAliases: string[] = []
      let finalNormalizedAliases: string[] = []
      const wouldUpdateFields: string[] = []

      if (existing) {
        const oldAliases = Array.isArray(existing.aliases) ? existing.aliases : []
        const rawAliases = [...oldAliases]

        if (existing.name && normalizeStreamerName(existing.name) !== normalizedName) {
          const isOldNameGarbage = INVALID_NAMES.some((iv) =>
            existing.name.includes(iv)
          )
          if (!isOldNameGarbage) {
            rawAliases.push(existing.name)
          }
        }

        const validRawAliases = rawAliases.filter(
          (a) => typeof a === "string" && a.trim().length > 0 && a !== ch.channelName
        )
        const cleanedAliases: string[] = []
        const seenNorm = new Set<string>([normalizedName])

        for (const a of validRawAliases) {
          const norm = normalizeStreamerName(a)
          if (norm && !seenNorm.has(norm)) {
            cleanedAliases.push(a)
            seenNorm.add(norm)
          }
        }

        if (cleanedAliases.length > 10) {
          cleanedAliases.splice(10)
        }

        finalAliases = cleanedAliases
        finalNormalizedAliases = cleanedAliases
          .map((a) => normalizeStreamerName(a))
          .filter(Boolean)

        if (existing.name !== ch.channelName) wouldUpdateFields.push("name")
        if ((existing.image_url ?? null) !== (ch.channelImageUrl ?? null)) {
          wouldUpdateFields.push("image_url")
        }
        if ((existing.channel_url ?? null) !== (ch.channelUrl ?? null)) {
          wouldUpdateFields.push("channel_url")
        }
        if ((existing.channel_handle ?? null) !== (nextChannelHandle ?? null)) {
          wouldUpdateFields.push("channel_handle")
        }
        if (existing.follower_count !== ch.followerCount) {
          wouldUpdateFields.push("follower_count")
        }
        if (existing.verified_mark !== nextVerifiedMark) {
          wouldUpdateFields.push("verified_mark")
        }
        if ((existing.verified_mark_type ?? null) !== (nextVerifiedMarkType ?? null)) {
          wouldUpdateFields.push("verified_mark_type")
        }
        if (JSON.stringify(oldAliases) !== JSON.stringify(finalAliases)) {
          wouldUpdateFields.push("aliases")
        }
      }

      if (existing && wouldUpdateFields.length === 0) {
        summary.unchanged_count++
        if (preview.would_skip.length < 30) {
          preview.would_skip.push({
            platform,
            channel_id: ch.channelId,
            reason: "No fields to update",
          })
        }
        continue
      }

      const upsertPayload: Record<string, unknown> = {
        platform,
        channel_id: ch.channelId,
        channel_handle: nextChannelHandle,
        name: ch.channelName,
        normalized_name: normalizedName,
        image_url: ch.channelImageUrl,
        channel_url: ch.channelUrl,
        follower_count: ch.followerCount,
        verified_mark: nextVerifiedMark,
        verified_mark_type: nextVerifiedMarkType,
        source_type: "api_verified",
        is_active: true,
        ...(existing && {
          aliases: finalAliases,
          normalized_aliases: finalNormalizedAliases,
        }),
        updated_at: new Date().toISOString(),
      }

      batchUpserts.push(upsertPayload)

      const previewItem = {
        platform,
        channel_id: ch.channelId,
        channel_handle: nextChannelHandle,
        name: ch.channelName,
        channel_url: ch.channelUrl,
        follower_count: ch.followerCount,
        verified_mark: nextVerifiedMark,
        verified_mark_type: nextVerifiedMarkType,
        follower_count_source: ch.followerCountSource,
        profile_hydrated: Boolean(ch.profileHydrated),
      }

      if (existing) {
        summary.upserted_count++
        if (preview.would_update.length < 30) {
          preview.would_update.push({
            ...previewItem,
            from_name: existing.name,
            to_name: ch.channelName,
            merged_aliases: finalAliases,
            would_update_fields: wouldUpdateFields,
          })
        }
      } else {
        summary.upserted_count++
        if (preview.would_insert.length < 30) {
          preview.would_insert.push(previewItem)
        }
      }
    } catch (e: unknown) {
      summary.errors++
      const msg = e instanceof Error ? e.message : "Unknown error"
      if (preview.errors.length < 30) {
        preview.errors.push(`[${platform}] Exception processing ${ch.channelName}: ${msg}`)
      }
    }
  }

  if (!dryRun && batchUpserts.length > 0) {
    for (let i = 0; i < batchUpserts.length; i += 100) {
      const chunk = batchUpserts.slice(i, i + 100)
      const { error: upsertError } = await supabase
        .from("streamers")
        .upsert(chunk as never[], { onConflict: "platform,channel_id" })

      if (upsertError) {
        console.error(
          "[load-streamers:%s] Batch upsert error, retrying row-by-row:",
          platform,
          upsertError
        )
        // 청크 전체 롤백 방지: 개별 행 단위로 재시도해 정상 데이터는 모두 적재하고 실패 건만 격리 기록
        for (const row of chunk) {
          const { error: singleError } = await supabase
            .from("streamers")
            .upsert(row as never, { onConflict: "platform,channel_id" })

          if (singleError) {
            summary.errors++
            summary.upserted_count = Math.max(0, summary.upserted_count - 1)
            if (preview.errors.length < 30) {
              preview.errors.push(
                `[${platform}] Upsert failed (${String(row.channel_id ?? row.name)}): ${singleError.message}`
              )
            }
          }
        }
      }
    }
  }

  return { summary, preview }
}

export async function POST(req: Request) {
  const authErrorResponse = await assertScheduledJobAuthorized(req)
  if (authErrorResponse) return authErrorResponse

  const url = new URL(req.url)
  const dryRunParam = url.searchParams.get("dryRun")
  const limitParam = url.searchParams.get("limit")
  const minFollowersParam = url.searchParams.get("minFollowers")
  const platformParam = url.searchParams.get("platform")

  let dryRun = dryRunParam === "true"
  let limit = limitParam ? parseInt(limitParam, 10) : 1000
  if (isNaN(limit) || limit <= 0) limit = 1000

  let minFollowersOverride: number | null = minFollowersParam
    ? parseInt(minFollowersParam, 10)
    : null
  if (minFollowersOverride !== null && (isNaN(minFollowersOverride) || minFollowersOverride < 0)) {
    minFollowersOverride = null
  }

  let requestedPlatform: string = (platformParam || "all").toLowerCase()

  try {
    const body = await req.json().catch(() => ({}))
    if (body.dryRun !== undefined) dryRun = Boolean(body.dryRun)
    if (body.limit !== undefined && Number(body.limit) > 0) limit = Number(body.limit)
    if (body.minFollowers !== undefined && body.minFollowers !== null) {
      const parsed = Number(body.minFollowers)
      if (Number.isFinite(parsed) && parsed >= 0) minFollowersOverride = parsed
    }
    if (typeof body.platform === "string" && body.platform.trim()) {
      requestedPlatform = body.platform.trim().toLowerCase()
    }
  } catch {
    // query param 유지
  }

  if (requestedPlatform !== "all" && !isSupportedPlatform(requestedPlatform)) {
    return NextResponse.json(
      { success: false, error: `지원하지 않는 플랫폼입니다: ${requestedPlatform}` },
      { status: 400 }
    )
  }

  const targetPlatforms: SupportedPlatform[] =
    requestedPlatform === "all" ? [...SUPPORTED_PLATFORMS] : [requestedPlatform]

  const supabase = createAdminClient()

  const byPlatform: Record<string, PlatformRunSummary> = {}
  const combinedSummary = {
    platforms: targetPlatforms.join(","),
    seed_count: 0,
    profile_hydrated_count: 0,
    unknown_follower_count: 0,
    fetched_count: 0,
    filtered_low_followers: 0,
    filtered_unknown_followers: 0,
    upserted_count: 0,
    unchanged_count: 0,
    errors: 0,
  }
  const combinedPreview = {
    would_insert: [] as Record<string, unknown>[],
    would_update: [] as Record<string, unknown>[],
    would_skip: [] as Record<string, unknown>[],
    errors: [] as string[],
  }

  for (const platform of targetPlatforms) {
    try {
      const { summary, preview } = await runIngestionForPlatform({
        supabase,
        platform,
        dryRun,
        limit,
        minFollowersOverride,
      })

      byPlatform[platform] = summary
      combinedSummary.seed_count += summary.seed_count
      combinedSummary.profile_hydrated_count += summary.profile_hydrated_count
      combinedSummary.unknown_follower_count += summary.unknown_follower_count
      combinedSummary.fetched_count += summary.fetched_count
      combinedSummary.filtered_low_followers += summary.filtered_low_followers
      combinedSummary.filtered_unknown_followers += summary.filtered_unknown_followers
      combinedSummary.upserted_count += summary.upserted_count
      combinedSummary.unchanged_count += summary.unchanged_count
      combinedSummary.errors += summary.errors

      combinedPreview.would_insert.push(...preview.would_insert)
      combinedPreview.would_update.push(...preview.would_update)
      combinedPreview.would_skip.push(...preview.would_skip)
      combinedPreview.errors.push(...preview.errors)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Unknown error"
      combinedSummary.errors++
      combinedPreview.errors.push(`[${platform}] 수집 중 예외 발생: ${msg}`)
    }
  }

  return NextResponse.json({
    success: true,
    mode: dryRun ? "dry-run" : "execution",
    message: dryRun
      ? "멀티 플랫폼 스트리머 점검(Dry-run)이 완료되었습니다."
      : "멀티 플랫폼 스트리머 마스터 적재가 완료되었습니다.",
    summary: combinedSummary,
    by_platform: byPlatform,
    preview: combinedPreview,
  })
}
