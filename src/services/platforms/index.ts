/**
 * 플랫폼 서비스 어댑터 레지스트리
 */
import type { SupportedPlatform } from "@/types/live"
import type { PlatformAdapter } from "@/services/platforms/types"
import { chzzkAdapter } from "@/services/platforms/chzzk-adapter"
import { soopAdapter } from "@/services/platforms/soop-adapter"
import { cimeAdapter } from "@/services/platforms/cime-adapter"

const ADAPTER_MAP: Record<SupportedPlatform, PlatformAdapter> = {
  chzzk: chzzkAdapter,
  soop: soopAdapter,
  cime: cimeAdapter,
}

export function getPlatformAdapter(platform: SupportedPlatform): PlatformAdapter {
  return ADAPTER_MAP[platform]
}

export function getAllPlatformAdapters(): PlatformAdapter[] {
  return [chzzkAdapter, soopAdapter, cimeAdapter]
}
