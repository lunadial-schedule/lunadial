"use client"

/**
 * 공용 멀티 플랫폼 세그먼트 아이콘 탭 (전체 | 치지직 로고 | SOOP 로고 | 씨미 로고)
 *
 * widthMode:
 * - "auto": 내용 크기에 맞춘 컴팩트 너비
 * - "full": 모든 뷰포트에서 가로 100% 균등 분할 (캘린더 필터, 스트리머 찾기)
 * - "mobile-full": 모바일(< sm)에서 가로 100% 균등 분할, 데스크톱(sm+)은 컴팩트 (메인·내 즐겨찾기 헤더)
 */
import * as React from "react"
import Image from "next/image"
import { cn } from "@/lib/utils"
import { PLATFORM_POLICIES, SUPPORTED_PLATFORMS } from "@/config/platforms"
import type { SupportedPlatform } from "@/types/live"

export type PlatformFilterValue = "all" | SupportedPlatform
export type PlatformFilterWidthMode = "auto" | "full" | "mobile-full"

interface PlatformFilterChipsProps {
  value: PlatformFilterValue
  onChange: (value: PlatformFilterValue) => void
  size?: "sm" | "md"
  widthMode?: PlatformFilterWidthMode
  className?: string
}

const FILTER_ITEMS: readonly PlatformFilterValue[] = [
  "all",
  ...SUPPORTED_PLATFORMS,
]

export function PlatformFilterChips({
  value,
  onChange,
  size = "sm",
  widthMode = "auto",
  className,
}: PlatformFilterChipsProps) {
  const containerWidthClass =
    widthMode === "full"
      ? "flex w-full"
      : widthMode === "mobile-full"
        ? "flex w-full sm:inline-flex sm:w-auto"
        : "inline-flex"

  const itemFlexClass =
    widthMode === "full"
      ? "flex-1"
      : widthMode === "mobile-full"
        ? "flex-1 sm:flex-none"
        : ""

  const itemHeightClass =
    size === "md"
      ? "h-8"
      : widthMode === "mobile-full"
        ? "h-7 sm:h-6"
        : widthMode === "full"
          ? "h-7"
          : "h-6"

  const textPaddingClass = size === "md" ? "px-2.5 text-xs" : "px-2 text-[11px]"
  const iconPaddingClass = size === "md" ? "px-2" : "px-1.5"
  const iconSize = size === "md" ? 18 : 16

  return (
    <div
      role="tablist"
      aria-label="플랫폼 필터"
      className={cn(
        "items-center rounded-lg border border-zinc-200/90 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900/90 p-0.5 shrink-0",
        containerWidthClass,
        className
      )}
    >
      {FILTER_ITEMS.map((item, idx) => {
        const active = value === item
        const prevItem = idx > 0 ? FILTER_ITEMS[idx - 1] : null
        const prevActive = prevItem !== null && value === prevItem

        const isAll = item === "all"
        const policy = isAll ? null : PLATFORM_POLICIES[item]
        const label = isAll ? "전체" : policy!.label

        return (
          <React.Fragment key={item}>
            {idx > 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  "h-3.5 w-px mx-0.5 shrink-0 bg-border/70 transition-opacity",
                  (active || prevActive) && "opacity-30"
                )}
              />
            )}
            <button
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={isAll ? "전체" : `${label} 필터`}
              title={isAll ? "전체" : label}
              onClick={() => onChange(item)}
              className={cn(
                "group inline-flex items-center justify-center rounded-[6px] font-bold transition-all duration-150 cursor-pointer whitespace-nowrap select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                itemFlexClass,
                itemHeightClass,
                isAll ? textPaddingClass : iconPaddingClass,
                active
                  ? "bg-zinc-300/95 text-zinc-950 shadow-xs ring-1 ring-zinc-400/80 opacity-100 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-white dark:ring-zinc-500/80 dark:hover:bg-zinc-600/90"
                  : "text-zinc-500 opacity-65 hover:opacity-100 hover:text-zinc-900 hover:bg-zinc-200/80 hover:ring-1 hover:ring-zinc-300/90 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800/85 dark:hover:ring-zinc-600/80"
              )}
            >
              {isAll ? (
                <span className="transition-transform duration-150 group-hover:scale-105 group-active:scale-95">
                  전체
                </span>
              ) : (
                <Image
                  src={policy!.logoSrc}
                  alt={label}
                  width={iconSize}
                  height={iconSize}
                  className="rounded-[4px] object-contain shrink-0 transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                />
              )}
            </button>
          </React.Fragment>
        )
      })}
    </div>
  )
}
