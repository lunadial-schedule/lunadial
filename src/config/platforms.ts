/**
 * 멀티 플랫폼 운영 정책 및 메타데이터 설정
 *
 * 플랫폼별 팔로워(애청자) 컷라인, 표시 라벨, 로고 경로, 배지 정책 등
 * 운영 규칙을 코드에 분산하지 않고 이 설정 파일에서 중앙 관리한다.
 */
import type { SupportedPlatform } from "@/types/live"

export const SUPPORTED_PLATFORMS: readonly SupportedPlatform[] = [
  "chzzk",
  "soop",
  "cime",
] as const

export interface PlatformBadgeOption {
  value: string
  label: string
  imageSrc: string
}

export interface PlatformPolicy {
  id: SupportedPlatform
  label: string
  shortLabel: string
  logoSrc: string
  /** 자동 수집 시 등록 허용 최소 팔로워(애청자) 수 */
  minFollowers: number
  /** 팔로워 지표 표시 단위 */
  followerUnitLabel: string
  /** 연결 버튼 등 UI 강조 색상 */
  accentBgClass: string
  accentTextClass: string
  /** 플랫폼별 지원 공식 인증 배지 목록 (SOOP은 미표시) */
  verifiedBadges: readonly PlatformBadgeOption[]
}

export const PLATFORM_POLICIES: Record<SupportedPlatform, PlatformPolicy> = {
  chzzk: {
    id: "chzzk",
    label: "치지직",
    shortLabel: "치지직",
    logoSrc: "/chzzk-logo.png",
    minFollowers: 5000,
    followerUnitLabel: "팔로워",
    accentBgClass: "bg-[#00FFA3] hover:bg-[#00E592]",
    accentTextClass: "text-black",
    verifiedBadges: [
      { value: "PARTNER", label: "파트너 스트리머", imageSrc: "/images/partner-badge.png" },
      { value: "CHALLENGER", label: "챌린저 스트리머", imageSrc: "/images/challenger-badge.png" },
    ],
  },
  soop: {
    id: "soop",
    label: "SOOP",
    shortLabel: "SOOP",
    logoSrc: "/soop-logo.png",
    minFollowers: 5000,
    followerUnitLabel: "애청자",
    accentBgClass: "bg-[#0066FF] hover:bg-[#0052CC]",
    accentTextClass: "text-white",
    verifiedBadges: [],
  },
  cime: {
    id: "cime",
    label: "씨미",
    shortLabel: "씨미",
    logoSrc: "/cime-logo.png",
    minFollowers: 500,
    followerUnitLabel: "팔로워",
    accentBgClass: "bg-[#FF4D8D] hover:bg-[#E63E7A]",
    accentTextClass: "text-white",
    verifiedBadges: [
      { value: "CIME_PARTNER", label: "씨미 파트너 스트리머", imageSrc: "/images/cime_Partner.png" },
      { value: "CIME_BETA", label: "씨미 개국공신", imageSrc: "/images/cime_beta.png" },
    ],
  },
}

export function isSupportedPlatform(value: unknown): value is SupportedPlatform {
  return typeof value === "string" && (SUPPORTED_PLATFORMS as readonly string[]).includes(value)
}

export function getPlatformPolicy(platform: SupportedPlatform): PlatformPolicy {
  return PLATFORM_POLICIES[platform]
}
