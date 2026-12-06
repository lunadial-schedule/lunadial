"use server"

/**
 * 스트리머(Streamer) Server Actions
 *
 * 멀티 플랫폼 스트리머 검색 및 수정 기능을 제공한다.
 * 중복 판별은 동일 플랫폼 내 정규화 이름(`platform + normalized_name`) 기준으로 수행한다.
 */
import { createClient } from "@/lib/supabase/server"
import { normalizeStreamerName } from "@/lib/utils"
import { isSupportedPlatform } from "@/config/platforms"
import type { SupportedPlatform } from "@/types/live"

/**
 * 스트리머를 이름으로 검색한다.
 * 원본 이름, 정규화 이름, 별칭에서 부분 일치 검색을 수행하며 선택적으로 플랫폼을 필터링한다.
 * @param query - 검색어
 * @param platform - 선택적 플랫폼 필터 ("all" | "chzzk" | "soop" | "cime")
 * @returns 팔로워 수 내림차순 정렬, 최대 20건
 */
export async function searchStreamers(
  query: string,
  platform?: "all" | SupportedPlatform
) {
  if (!query || query.trim().length === 0) return { data: [], error: null }

  const supabase = await createClient()
  const trimmed = query.trim()
  const normalizedQuery = normalizeStreamerName(trimmed)

  let dbQuery = supabase
    .from("streamers")
    .select("*")
    .eq("is_active", true)
    .or(
      `name.ilike.%${trimmed}%,normalized_name.ilike.%${normalizedQuery}%,aliases.cs.{${trimmed}},normalized_aliases.cs.{${normalizedQuery}}`
    )

  if (platform && platform !== "all" && isSupportedPlatform(platform)) {
    dbQuery = dbQuery.eq("platform", platform)
  }

  const { data, error } = await dbQuery
    .order("follower_count", { ascending: false, nullsFirst: false })
    .limit(20)

  if (error) {
    console.error("스트리머 검색 에러:", error)
    return { data: null, error: "스트리머 검색에 실패했습니다." }
  }

  return { data, error: null }
}

/**
 * 등록된 스트리머를 검색한다. (미등록 스트리머의 일반 사용자 직접 생성은 차단)
 */
export async function findOrCreateStreamer(input: {
  name: string
  platform?: SupportedPlatform
  channelUrl?: string
  imageUrl?: string
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { data: null, error: "로그인이 필요합니다." }
  }

  if (!input.name || input.name.trim().length === 0) {
    return { data: null, error: "스트리머 이름을 입력해주세요." }
  }

  const normalizedName = normalizeStreamerName(input.name)
  if (!normalizedName) {
    return { data: null, error: "유효한 스트리머 이름을 입력해주세요." }
  }

  let searchQuery = supabase
    .from("streamers")
    .select("*")
    .or(`normalized_name.eq.${normalizedName},normalized_aliases.cs.{${normalizedName}}`)

  if (input.platform && isSupportedPlatform(input.platform)) {
    searchQuery = searchQuery.eq("platform", input.platform)
  }

  const { data: existing, error: searchError } = await searchQuery.limit(1).maybeSingle()

  if (searchError && searchError.details !== "The result contains 0 rows") {
    console.error("스트리머 확인 에러:", searchError)
  }

  if (existing) {
    return { data: existing, error: null, isNew: false }
  }

  return {
    data: null,
    error: "등록되지 않은 스트리머입니다. 찾는 스트리머가 없다면 이메일로 추가 문의해주세요.",
  }
}

/**
 * 기존 스트리머 정보를 수정한다.
 * 이름 변경 시 동일 플랫폼 내 정규화 이름 중복 검사를 수행한다.
 */
export async function updateStreamer(
  streamerId: string,
  input: {
    name?: string
    channelUrl?: string | null
    channelHandle?: string | null
    imageUrl?: string | null
    followerCount?: number | null
    verifiedMark?: boolean
    verifiedMarkType?: string | null
    isActive?: boolean
  }
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { data: null, error: "로그인이 필요합니다." }
  }

  const updates: Record<string, unknown> = {}
  if (input.name !== undefined) {
    if (!input.name.trim()) return { data: null, error: "스트리머 이름을 입력해주세요." }
    const normalizedName = normalizeStreamerName(input.name)

    const { data: current } = await supabase
      .from("streamers")
      .select("platform")
      .eq("id", streamerId)
      .maybeSingle()

    let dupQuery = supabase
      .from("streamers")
      .select("id")
      .eq("normalized_name", normalizedName)
      .neq("id", streamerId)

    if (current?.platform) {
      dupQuery = dupQuery.eq("platform", current.platform)
    }

    const { data: existing } = await dupQuery.maybeSingle()

    if (existing) {
      return {
        data: null,
        error: "동일 플랫폼에 같은(유사한) 이름의 다른 스트리머가 이미 존재합니다.",
      }
    }
    updates.name = input.name.trim()
    updates.normalized_name = normalizedName
  }

  if (input.channelUrl !== undefined) updates.channel_url = input.channelUrl
  if (input.channelHandle !== undefined) updates.channel_handle = input.channelHandle
  if (input.imageUrl !== undefined) updates.image_url = input.imageUrl
  if (input.followerCount !== undefined) updates.follower_count = input.followerCount
  if (input.verifiedMark !== undefined) updates.verified_mark = input.verifiedMark
  if (input.verifiedMarkType !== undefined) updates.verified_mark_type = input.verifiedMarkType
  if (input.isActive !== undefined) updates.is_active = input.isActive

  updates.updated_at = new Date().toISOString()

  const { data, error } = await supabase
    .from("streamers")
    .update(updates)
    .eq("id", streamerId)
    .select()
    .single()

  if (error) {
    console.error("스트리머 수정 에러:", error)
    return { data: null, error: "스트리머 수정에 실패했습니다." }
  }

  return { data, error: null }
}
