"use server"

import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import { SUPPORTED_PLATFORMS } from "@/config/platforms"
import type { SupportedPlatform } from "@/types/live"
import { isCurrentUserAdmin } from "@/lib/auth/admin-check"

export async function getMaintenanceStats() {
  if (!(await isCurrentUserAdmin())) {
    throw new Error("관리자 권한이 필요합니다.")
  }

  const supabase = createAdminClient()

  const [
    totalActiveRes,
    lastUpdatedRes,
    ...platformCountsRes
  ] = await Promise.all([
    supabase
      .from("streamers")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true),
    supabase
      .from("streamers")
      .select("updated_at")
      .eq("source_type", "api_verified")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    ...SUPPORTED_PLATFORMS.map((platform) =>
      supabase
        .from("streamers")
        .select("*", { count: "exact", head: true })
        .eq("is_active", true)
        .eq("platform", platform)
    ),
  ])

  const byPlatform: Record<SupportedPlatform, number> = {
    chzzk: 0,
    soop: 0,
    cime: 0,
  }

  SUPPORTED_PLATFORMS.forEach((platform, idx) => {
    byPlatform[platform] = platformCountsRes[idx]?.count || 0
  })

  return {
    totalActive: totalActiveRes.count || 0,
    byPlatform,
    lastVerifiedUpdateAt: lastUpdatedRes.data?.updated_at || null,
  }
}

export async function revalidateAdminSystemPath() {
  if (!(await isCurrentUserAdmin())) return
  revalidatePath("/admin/system/chzzk-session")
}
