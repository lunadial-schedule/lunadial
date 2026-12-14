"use client"

/**
 * 라이트/다크 모드 토글 스위치
 *
 * - 펼침 상태: 아이콘 + 라벨 + 접근성 2단 토글 스위치 (role="switch")
 * - 접힘 상태: 툴팁이 포함된 원클릭 아이콘 버튼
 * - 첫 방문 시 OS 시스템 테마(resolvedTheme)를 자동 반영하며, 클릭 시 light/dark를 명시적으로 저장한다.
 */

import * as React from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import { cn } from "@/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

interface ThemeToggleProps {
  collapsed?: boolean
  className?: string
}

export function ThemeToggle({ collapsed = false, className }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  const isDark = mounted && resolvedTheme === "dark"

  const handleToggle = () => {
    setTheme(isDark ? "light" : "dark")
  }

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={handleToggle}
            aria-label={isDark ? "라이트 모드로 전환" : "다크 모드로 전환"}
            className={cn(
              "flex h-10 w-full items-center pl-[13px] rounded-lg text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer",
              className
            )}
          >
            {mounted ? (
              isDark ? (
                <Moon className="size-[18px] shrink-0 text-amber-400" />
              ) : (
                <Sun className="size-[18px] shrink-0 text-amber-500" />
              )
            ) : (
              <span className="size-[18px] shrink-0 rounded-full bg-muted animate-pulse" />
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={10}>
          {isDark ? "라이트 모드로 전환" : "다크 모드로 전환"}
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="다크 모드 전환"
      onClick={handleToggle}
      className={cn(
        "flex h-10 w-full items-center justify-between gap-3 rounded-lg pl-[13px] pr-3 text-sm font-medium text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer overflow-hidden",
        className
      )}
    >
      <span className="flex items-center gap-3 min-w-0">
        {mounted ? (
          isDark ? (
            <Moon className="size-[18px] shrink-0 text-amber-400" />
          ) : (
            <Sun className="size-[18px] shrink-0 text-amber-500" />
          )
        ) : (
          <span className="size-[18px] shrink-0 rounded-full bg-muted animate-pulse" />
        )}
        <span className="truncate">
          {mounted ? (isDark ? "다크 모드" : "라이트 모드") : "테마 설정"}
        </span>
      </span>

      {/* 2단 슬라이딩 스위치 트랙 */}
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent transition-colors duration-200",
          isDark ? "bg-primary" : "bg-muted-foreground/25"
        )}
      >
        <span
          className={cn(
            "pointer-events-none block h-4 w-4 rounded-full bg-background shadow-sm transition-transform duration-200",
            isDark ? "translate-x-4" : "translate-x-0.5"
          )}
        />
      </span>
    </button>
  )
}
