"use client"

import Image from "next/image"
import { cn } from "@/lib/utils"
import {
  detectPlatform,
  getPlatformLabel,
  getStreamerChannelUrl,
  type PlatformType,
} from "@/lib/platform"

interface PlatformBadgeProps {
  platform?: string | null
  channelUrl?: string | null
  channelId?: string | null
  channelHandle?: string | null
  size?: number
  className?: string
  /** false이면 링크(<a>) 없이 순수 아이콘만 표시 (드롭다운·선택기 내부용) */
  asLink?: boolean
}

export function PlatformIcon({
  platform,
  size,
}: {
  platform: PlatformType
  size: number
}) {
  if (platform === "chzzk") {
    return (
      <Image
        src="/chzzk-logo.png"
        alt="치지직"
        width={size}
        height={size}
        className="rounded-[4px] object-contain"
      />
    )
  }

  if (platform === "soop") {
    return (
      <Image
        src="/soop-logo.png"
        alt="SOOP"
        width={size}
        height={size}
        className="rounded-[4px] object-contain"
      />
    )
  }

  if (platform === "cime") {
    return (
      <Image
        src="/cime-logo.png"
        alt="씨미"
        width={size}
        height={size}
        className="rounded-[4px] object-contain"
      />
    )
  }

  if (platform === "youtube") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="rounded-[4px]"
      >
        <rect width="24" height="24" rx="5" fill="#FF0000" />
        <path d="M10 8.5L16 12L10 15.5V8.5Z" fill="#FFFFFF" />
      </svg>
    )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="rounded-[4px]"
    >
      <rect width="24" height="24" rx="5" fill="#9146FF" />
      <path d="M7 6H18V14L15 17H12L10 19V17H7V6Z" fill="#FFFFFF" />
    </svg>
  )
}

export function PlatformBadge({
  platform: explicitPlatform,
  channelUrl,
  channelId,
  channelHandle,
  size = 18,
  className,
  asLink = true,
}: PlatformBadgeProps) {
  const platform = detectPlatform(channelUrl, channelId, explicitPlatform)
  if (!platform) return null

  const label = getPlatformLabel(platform)

  if (!asLink) {
    return (
      <span
        title={label}
        aria-label={label}
        className={cn(
          "relative shrink-0 inline-flex items-center justify-center rounded-[4px]",
          className
        )}
        style={{ width: size, height: size }}
      >
        <PlatformIcon platform={platform} size={size} />
      </span>
    )
  }

  const href = getStreamerChannelUrl(
    channelUrl,
    channelId,
    explicitPlatform,
    channelHandle
  )
  if (!href) return null

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`${label} 방송국으로 이동`}
      aria-label={`${label} 방송국으로 이동`}
      className={cn(
        "relative shrink-0 inline-flex items-center justify-center rounded-[4px] hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        className
      )}
      style={{ width: size, height: size }}
    >
      <PlatformIcon platform={platform} size={size} />
    </a>
  )
}
