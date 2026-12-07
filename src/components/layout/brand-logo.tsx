/**
 * LUNA DIAL 브랜드 로고 컴포넌트
 *
 * 노란 달 시계 심볼은 SVG로 선명하게 렌더링하고,
 * 워드마크 텍스트는 테마 색상(text-foreground)을 따라 라이트/다크 모드 모두 대비를 유지한다.
 */

import { cn } from "@/lib/utils"

interface BrandLogoProps {
  /** true일 때 심볼 아이콘만 렌더링 (사이드바 접힘 상태용) */
  compact?: boolean
  size?: "sm" | "md"
  className?: string
}

export function BrandLogo({
  compact = false,
  size = "md",
  className,
}: BrandLogoProps) {
  const iconSize = size === "sm" ? 28 : 32

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 select-none shrink-0",
        size === "sm" ? "h-7" : "h-8",
        className
      )}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* 외곽 시계 테두리 */}
        <circle
          cx="32"
          cy="32"
          r="27"
          stroke="#F7CA55"
          strokeWidth="4.2"
        />
        {/* 12시 / 3시 / 6시 눈금 */}
        <line
          x1="32"
          y1="5"
          x2="32"
          y2="13"
          stroke="#F7CA55"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <line
          x1="59"
          y1="32"
          x2="51"
          y2="32"
          stroke="#F7CA55"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <line
          x1="32"
          y1="59"
          x2="32"
          y2="52"
          stroke="#F7CA55"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        {/* 좌측 초승달 심볼 */}
        <path
          d="M28.5 11.2C17.2 13 9.8 23.2 11.3 34.8C12.9 46.8 23.8 55.2 35.8 53.6C41.8 52.8 46.9 49.5 50.1 44.8C46.5 46.2 42.3 46.6 38 45.7C26.9 43.3 20.1 32.3 22.8 21.3C23.8 17.2 25.8 13.7 28.5 11.2Z"
          fill="#F7CA55"
        />
        {/* 시계 바늘 (12시 & 2시 방향) */}
        <path
          d="M32 19V33L42.5 27.5"
          stroke="#F7CA55"
          strokeWidth="3.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {!compact && (
        <span
          className={cn(
            "font-jua font-normal tracking-[0.04em] text-foreground leading-none whitespace-nowrap translate-y-[1px]",
            size === "sm" ? "text-[20px]" : "text-[23px]"
          )}
        >
          LUNA DIAL
        </span>
      )}
    </span>
  )
}
