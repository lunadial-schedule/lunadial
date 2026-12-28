"use client"

/**
 * 모바일·태블릿 전체화면 메뉴 오버레이 (< 1024px)
 *
 * 검색, 네비게이션 메뉴, 일정 추가 버튼, 라이트/다크 테마 스위치, 계정 설정/로그아웃을
 * 한 화면에서 쾌적하게 탐색할 수 있도록 전체화면 레이어로 표시한다.
 */

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LogIn, LogOut, Plus, Search, Settings, X } from "lucide-react"
import { toast } from "sonner"

import { getAuthViewStatus, getUserDisplayName } from "@/lib/auth-view"
import { cn } from "@/lib/utils"
import { NAV_ITEMS, isNavItemActive } from "@/config/navigation"
import { AuthPlaceholder } from "@/components/layout/auth-placeholder"
import { BrandLogo } from "@/components/layout/brand-logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/components/providers/auth-provider"
import { createClient } from "@/lib/supabase/client"

interface MobileMenuOverlayProps {
  open: boolean
  onClose: () => void
  searchQuery: string
  onSearchQueryChange: (value: string) => void
  onSearchSubmit: () => void
  onOpenCreateSchedule: () => void
}

export function MobileMenuOverlay({
  open,
  onClose,
  searchQuery,
  onSearchQueryChange,
  onSearchSubmit,
  onOpenCreateSchedule,
}: MobileMenuOverlayProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, profile, isSessionLoading } = useAuth()
  const supabase = React.useMemo(() => createClient(), [])

  // 라우트 이동 시 자동으로 전체화면 메뉴 닫기
  const prevPathnameRef = React.useRef(pathname)
  React.useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname
      if (open) onClose()
    }
  }, [pathname, open, onClose])

  // ESC 키 닫기 + body 스크롤 잠금 + FAB 숨김용 속성 동기화
  React.useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    document.body.setAttribute("data-mobile-menu-open", "true")

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.body.removeAttribute("data-mobile-menu-open")
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  const displayName = getUserDisplayName({
    nickname: profile?.nickname,
    metadataName: user?.user_metadata?.name,
    email: user?.email,
  })
  const avatarSrc =
    profile?.avatar_url ||
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    ""
  const fallbackChar = displayName.slice(0, 1).toUpperCase()

  const authStatus = getAuthViewStatus({ hasUser: !!user, isSessionLoading })

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      onSearchSubmit()
      onClose()
    }
  }

  const handleCreateScheduleClick = () => {
    onClose()
    onOpenCreateSchedule()
  }

  const handleLogout = async () => {
    const isProtectedPage =
      pathname === "/favorites" || pathname.startsWith("/settings")
    onClose()
    await supabase.auth.signOut()
    toast.success("로그아웃 되었습니다.")
    if (isProtectedPage) {
      router.push("/")
    } else {
      router.refresh()
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="전체 메뉴"
      className="lg:hidden fixed inset-0 z-50 flex flex-col bg-background text-foreground animate-in fade-in-0 duration-150"
    >
      {/* 오버레이 상단 바 (MobileHeader와 동일한 컨테이너·정렬 유지) */}
      <div className="h-14 w-full shrink-0 border-b border-border">
        <div className="mx-auto flex h-full w-full max-w-[1400px] items-center justify-between px-3 min-[361px]:px-4 md:px-5">
          <Link
            href="/"
            onClick={onClose}
            aria-label="LUNA DIAL 홈으로 이동"
            className="flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandLogo size="sm" />
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="메뉴 닫기"
            className="h-9 w-9 rounded-lg cursor-pointer"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* 본문 스크롤 영역 */}
      <div className="flex-1 overflow-y-auto px-4 py-5 flex flex-col gap-5">
        {/* 검색창 */}
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="스트리머, 일정 검색..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            className="h-11 w-full rounded-xl bg-muted/40 pl-10 pr-4 text-base border-border"
          />
        </div>

        {/* 일정 추가 CTA */}
        <Button
          type="button"
          onClick={handleCreateScheduleClick}
          className="w-full h-11 rounded-xl font-semibold text-[15px] gap-2 shadow-xs cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>새 일정 추가</span>
        </Button>

        {/* 네비게이션 메뉴 */}
        <nav aria-label="모바일 메뉴" className="flex flex-col gap-1.5">
          <span className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          </span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = isNavItemActive(pathname, item)
            return (
              <Link
                key={item.id}
                href={item.href}
                prefetch={item.prefetch}
                onClick={onClose}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3.5 rounded-xl px-3.5 h-12 text-[15px] transition-colors",
                  active
                    ? "bg-accent text-accent-foreground font-semibold"
                    : "text-foreground/80 font-medium hover:bg-accent/60"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>
      </div>

      {/* 하단 고정 영역: 테마 스위치 + 계정 */}
      <div
        className="shrink-0 border-t border-border bg-muted/20 px-4 pt-3 flex flex-col gap-3"
        style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
      >
        <ThemeToggle className="px-3 py-2.5 bg-background border border-border/70 rounded-xl" />

        {user ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background px-3 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar className="h-9 w-9 shrink-0 ring-1 ring-border">
                <AvatarImage src={avatarSrc} alt={displayName} />
                <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                  {fallbackChar}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-semibold truncate">{displayName}</span>
                {user.email && (
                  <span className="text-xs text-muted-foreground truncate">
                    {user.email}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button variant="ghost" size="icon" asChild className="h-9 w-9 rounded-lg">
                <Link href="/settings/account" onClick={onClose} aria-label="계정 설정">
                  <Settings className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleLogout}
                aria-label="로그아웃"
                className="h-9 w-9 rounded-lg text-destructive hover:text-destructive cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : authStatus === "checking" ? (
          <AuthPlaceholder className="h-11 w-full rounded-xl" />
        ) : (
          <Button asChild className="w-full h-11 rounded-xl font-semibold gap-2">
            <Link href="/login" onClick={onClose}>
              <LogIn className="h-4 w-4" />
              <span>로그인</span>
            </Link>
          </Button>
        )}
      </div>
    </div>
  )
}
