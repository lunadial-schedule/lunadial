"use client"

/**
 * 데스크톱 좌측 접이식 사이드바 (>= 1024px)
 *
 * - 펼침(248px): 로고, 접기 버튼, 검색창, 일정 추가 CTA, 네비게이션 메뉴, 테마 스위치, 유저 프로필
 * - 접힘(68px 아이콘 레일): 심볼 로고, 펼치기 버튼, 아이콘 전용 버튼 + 우측 툴팁
 */

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { NAV_ITEMS, isNavItemActive } from "@/config/navigation"
import { BrandLogo } from "@/components/layout/brand-logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { UserMenu } from "@/components/layout/user-menu"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

interface AppSidebarProps {
  collapsed: boolean
  onToggleCollapse: () => void
  onExpand: () => void
  searchQuery: string
  onSearchQueryChange: (value: string) => void
  onSearchSubmit: () => void
  onOpenCreateSchedule: () => void
}

export function AppSidebar({
  collapsed,
  onToggleCollapse,
  onExpand,
  searchQuery,
  onSearchQueryChange,
  onSearchSubmit,
  onOpenCreateSchedule,
}: AppSidebarProps) {
  const pathname = usePathname()
  const searchInputRef = React.useRef<HTMLInputElement>(null)
  const pendingFocusSearchRef = React.useRef(false)

  // 접힘 상태에서 검색 아이콘을 눌렀을 때 펼친 뒤 입력창으로 포커스 이동
  React.useEffect(() => {
    if (!collapsed && pendingFocusSearchRef.current) {
      pendingFocusSearchRef.current = false
      requestAnimationFrame(() => {
        searchInputRef.current?.focus()
      })
    }
  }, [collapsed])

  const handleCollapsedSearchClick = () => {
    pendingFocusSearchRef.current = true
    onExpand()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      onSearchSubmit()
    }
  }

  return (
    <aside
      aria-label="주요 내비게이션"
      className={cn(
        "hidden lg:flex flex-col sticky top-0 h-dvh shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out z-30",
        collapsed ? "w-[68px]" : "w-[248px]"
      )}
    >
      {/* 우측 경계선 세로 정중앙 접기/펼치기 원형 버튼 */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="absolute top-1/2 -right-3.5 -translate-y-1/2 z-40 flex h-7 w-7 items-center justify-center rounded-full border border-sidebar-border bg-sidebar text-muted-foreground shadow-sm hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </TooltipTrigger>

      </Tooltip>

      {/* 상단: 로고 */}
      <div
        className={cn(
          "flex items-center shrink-0 h-16 border-b border-sidebar-border/70",
          collapsed ? "justify-center px-2" : "justify-start px-4"
        )}
      >
        <Link
          href="/"
          aria-label="LUNA DIAL 홈으로 이동"
          className={cn(
            "flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
            collapsed && "p-1"
          )}
        >
          <BrandLogo compact={collapsed} size="md" />
        </Link>
      </div>

      {/* 상단 액션 영역: 검색 + 일정 추가 */}
      <div
        className={cn(
          "flex flex-col gap-2.5 shrink-0 pt-3.5 pb-2",
          collapsed ? "items-center px-2" : "px-3"
        )}
      >
        {/* 글로벌 검색 */}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={handleCollapsedSearchClick}
                aria-label="스트리머, 일정 검색"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-sidebar-border bg-background/60 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer"
              >
                <Search className="h-[18px] w-[18px]" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={10}>
              검색
            </TooltipContent>
          </Tooltip>
        ) : (
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              type="search"
              placeholder="스트리머, 일정 검색..."
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              onKeyDown={handleKeyDown}
              className="h-9 w-full rounded-lg bg-background pl-9 pr-3 text-sm border-sidebar-border focus-visible:ring-1 focus-visible:ring-primary"
            />
          </div>
        )}

        {/* 일정 추가 CTA */}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                onClick={onOpenCreateSchedule}
                aria-label="새 일정 추가"
                className="h-10 w-10 rounded-lg shadow-xs cursor-pointer"
              >
                <Plus className="h-5 w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={10}>
              일정 추가
            </TooltipContent>
          </Tooltip>
        ) : (
          <Button
            type="button"
            onClick={onOpenCreateSchedule}
            className="w-full h-9 rounded-lg font-semibold gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>일정 추가</span>
          </Button>
        )}
      </div>

      {/* 네비게이션 메뉴 */}
      <nav
        aria-label="페이지 메뉴"
        className={cn(
          "flex-1 overflow-y-auto py-2 flex flex-col gap-1",
          collapsed ? "items-center px-2" : "px-3"
        )}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = isNavItemActive(pathname, item)

          if (collapsed) {
            return (
              <Tooltip key={item.id}>
                <TooltipTrigger asChild>
                  <Link
                    href={item.href}
                    aria-label={item.label}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-lg transition-colors",
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold shadow-xs"
                        : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"
                    )}
                  >
                    <Icon className="h-[18px] w-[18px]" />
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={10}>
                  {item.label}
                </TooltipContent>
              </Tooltip>
            )
          }

          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                  : "text-sidebar-foreground/75 font-medium hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          )
        })}
      </nav>

      {/* 하단: 테마 스위치 + 사용자 프로필 */}
      <div
        className={cn(
          "mt-auto shrink-0 border-t border-sidebar-border/80 flex flex-col gap-2 py-3",
          collapsed ? "items-center px-2" : "px-3"
        )}
      >
        <ThemeToggle collapsed={collapsed} />
        <UserMenu
          variant={collapsed ? "sidebar-collapsed" : "sidebar-row"}
          dropdownSide={collapsed ? "right" : "top"}
          dropdownAlign={collapsed ? "end" : "start"}
        />
      </div>
    </aside>
  )
}
