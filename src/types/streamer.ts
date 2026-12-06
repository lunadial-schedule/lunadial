import type { SupportedPlatform } from "@/types/live"

export type VerifiedMarkType =
  | "PARTNER"
  | "CHALLENGER"
  | "CIME_PARTNER"
  | "CIME_BETA"
  | string

export interface StreamerShortInfo {
  id: string
  name: string
  platform?: SupportedPlatform | null
  image_url?: string | null
  verified_mark?: boolean
  verified_mark_type?: VerifiedMarkType | null
  channel_id?: string | null
  channel_handle?: string | null
  channel_url?: string | null
  follower_count?: number | null
}
