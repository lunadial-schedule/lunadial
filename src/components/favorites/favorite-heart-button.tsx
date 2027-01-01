"use client"

/**
 * 즐겨찾기 하트 모양 버튼(표시 전용). 추가/해제 동작은 FavoriteButton이 맡는다.
 */

import * as React from "react"
import { Heart } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** default: 목록 행 안의 32px 버튼, toolbar: 일정 상세 상단의 공유 버튼과 같은 40px 원형 버튼 */
export type FavoriteHeartVariant = "default" | "toolbar"

const BUTTON_CLASS: Record<FavoriteHeartVariant, string> = {
  default: "h-8 w-8",
  toolbar: "focus-visible:ring-2 focus-visible:ring-ring",
}

const BUTTON_SIZE: Record<FavoriteHeartVariant, "icon" | "icon-lg"> = {
  default: "icon",
  toolbar: "icon-lg",
}

const IDLE_COLOR_CLASS: Record<FavoriteHeartVariant, string> = {
  default: "text-muted-foreground hover:text-foreground",
  toolbar: "text-muted-foreground hover:bg-muted/80 hover:text-foreground",
}

// size-* 클래스를 써야 Button 기본 규칙([&_svg:not([class*='size-'])]:size-4)에 덮이지 않는다
const ICON_CLASS: Record<FavoriteHeartVariant, string> = {
  default: "size-4",
  toolbar: "size-[18px]",
}

interface FavoriteHeartButtonProps {
  isFavorited: boolean
  label: string
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  disabled?: boolean
  /** 상태를 확인하는 중이라 아직 누를 수 없음을 보조기기에 알린다 */
  busy?: boolean
  variant?: FavoriteHeartVariant
  className?: string
}

export function FavoriteHeartButton({
  isFavorited,
  label,
  onClick,
  disabled,
  busy,
  variant = "default",
  className,
}: FavoriteHeartButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size={BUTTON_SIZE[variant]}
      className={cn(
        "shrink-0 rounded-full transition-colors cursor-pointer",
        BUTTON_CLASS[variant],
        isFavorited
          ? "text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
          : IDLE_COLOR_CLASS[variant],
        className
      )}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      // 상태를 모르는 동안에는 눌림 여부를 알리지 않는다
      aria-pressed={busy ? undefined : isFavorited}
      aria-busy={busy || undefined}
      title={label}
    >
      <Heart className={cn(ICON_CLASS[variant], isFavorited && "fill-current")} />
    </Button>
  )
}
