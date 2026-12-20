"use client"

/**
 * 전역 반응형 앱 셸
 *
 * - 데스크톱(>= 1024px): 좌측 접이식 사이드바(AppSidebar) + 우측 본문/푸터
 * - 모바일·태블릿(< 1024px): 상단 1줄 헤더(MobileHeader) + 전체화면 메뉴(MobileMenuOverlay) + 본문/푸터
 * - 검색, 일정 추가 다이얼로그, 사이드바 접힘 상태(localStorage)를 한 곳에서 관리한다.
 */

import * as React from "react"
import { useRouter } from "next/navigation"

import { SIDEBAR_STORAGE_KEY } from "@/config/navigation"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { MobileHeader } from "@/components/layout/mobile-header"
import { MobileMenuOverlay } from "@/components/layout/mobile-menu-overlay"
import { SiteFooter } from "@/components/layout/site-footer"
import { CreateScheduleDialog } from "@/components/dashboard/create-schedule-dialog"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useAuth } from "@/components/providers/auth-provider"

interface AppShellProps {
  children: React.ReactNode
}

export function AppShell({ children }: AppShellProps) {
  const router = useRouter()
  const { user } = useAuth()

  const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false)
  const [searchQuery, setSearchQuery] = React.useState("")
  const [isCreateScheduleOpen, setIsCreateScheduleOpen] = React.useState(false)

  // 저장된 사이드바 접힘 상태 복원
  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY)
      if (saved === "true") {
        setIsSidebarCollapsed(true)
      }
    } catch {
      // 스토리지 접근 불가 환경(프라이빗 모드 등)에서는 기본 펼침 상태 유지
    }
  }, [])

  const updateSidebarCollapsed = React.useCallback((next: boolean) => {
    setIsSidebarCollapsed(next)
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
    } catch {
      // ignore
    }
  }, [])

  const handleToggleCollapse = React.useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  const handleSearchSubmit = React.useCallback(() => {
    const trimmed = searchQuery.trim()
    const isCalendarPage = window.location.pathname === "/calendar"

    if (isCalendarPage) {
      const currentParams = new URLSearchParams(window.location.search)
      if (trimmed) {
        currentParams.set("q", trimmed)
      } else {
        currentParams.delete("q")
      }
      const queryString = currentParams.toString()
      router.push(queryString ? `/calendar?${queryString}` : "/calendar")
    } else if (trimmed) {
      router.push(`/calendar?q=${encodeURIComponent(trimmed)}`)
    } else {
      router.push("/calendar")
    }
  }, [router, searchQuery])

  const handleOpenCreateSchedule = React.useCallback(() => {
    if (!user) {
      if (window.confirm("로그인이 필요한 서비스입니다. 로그인 하시겠습니까?")) {
        router.push("/login")
      }
      return
    }
    setIsCreateScheduleOpen(true)
  }, [router, user])

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex min-h-dvh w-full flex-col lg:flex-row bg-background text-foreground">
        {/* 데스크톱 좌측 사이드바 */}
        <AppSidebar
          collapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleCollapse}
          onExpand={() => updateSidebarCollapsed(false)}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onSearchSubmit={handleSearchSubmit}
          onOpenCreateSchedule={handleOpenCreateSchedule}
        />

        {/* 모바일·태블릿 상단 헤더 & 전체화면 메뉴 */}
        <MobileHeader
          isMenuOpen={isMobileMenuOpen}
          onToggleMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        />
        <MobileMenuOverlay
          open={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onSearchSubmit={handleSearchSubmit}
          onOpenCreateSchedule={handleOpenCreateSchedule}
        />

        {/* 본문 + 푸터 영역 */}
        <div className="flex flex-1 min-w-0 flex-col min-h-[calc(100dvh-3.5rem)] lg:min-h-dvh">
          <main className="flex-1 w-full pb-10">{children}</main>
          <SiteFooter />
        </div>
      </div>

      {/* 사이드바 및 모바일 메뉴 공용 일정 생성 다이얼로그 */}
      <CreateScheduleDialog
        hideTrigger
        externalOpen={isCreateScheduleOpen}
        onExternalOpenChange={setIsCreateScheduleOpen}
      />
    </TooltipProvider>
  )
}
