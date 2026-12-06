"use client"

import Image from "next/image"
import { cn } from "@/lib/utils"
import type { VerifiedMarkType } from "@/types/streamer"

interface VerifiedBadgeProps {
  platform?: string | null
  type?: VerifiedMarkType | null
  className?: string
  size?: number
}

function resolveBadgeMeta(
  platform?: string | null,
  type?: VerifiedMarkType | null
): { src: string; label: string } | null {
  const normalizedPlatform = (platform || "").toLowerCase()
  const normalizedType = (type || "").toUpperCase()

  // SOOP은 공식 파트너/베스트 스트리머 인증 마크 미표시
  if (normalizedPlatform === "soop") {
    return null
  }

  // 씨미 전용 배지
  if (normalizedType === "CIME_PARTNER") {
    return {
      src: "/images/cime_Partner.png",
      label: "씨미 파트너 스트리머",
    }
  }
  if (normalizedType === "CIME_BETA") {
    return {
      src: "/images/cime_beta.png",
      label: "씨미 개국공신",
    }
  }
  if (normalizedPlatform === "cime") {
    return null
  }

  // 치지직 배지 (기본)
  if (normalizedType === "CHALLENGER") {
    return {
      src: "/images/challenger-badge.png",
      label: "챌린저 스트리머",
    }
  }

  return {
    src: "/images/partner-badge.png",
    label: "파트너 스트리머",
  }
}

export function VerifiedBadge({
  platform,
  type,
  className,
  size = 14,
}: VerifiedBadgeProps) {
  const meta = resolveBadgeMeta(platform, type)
  if (!meta) return null

  return (
    <div
      className={cn(
        "relative shrink-0 inline-flex items-center justify-center",
        className
      )}
      style={{ width: size, height: size }}
      title={meta.label}
    >
      <Image
        src={meta.src}
        alt={meta.label}
        width={size}
        height={size}
        className="object-contain"
        priority
      />
    </div>
  )
}
