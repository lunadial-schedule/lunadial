"use client"

/**
 * 모바일·태블릿 전용 상단 헤더 (< 1024px)
 *
 * 좌측에 LUNA DIAL 로고, 우측에 프로필(또는 로그인 버튼)과 메뉴 토글 버튼만 1줄(56px)로 유지한다.
 */

import Link from "next/link"
import { Menu, X } from "lucide-react"

import { BrandLogo } from "@/components/layout/brand-logo"
import { UserMenu } from "@/components/layout/user-menu"
import { Button } from "@/components/ui/button"

interface MobileHeaderProps {
  isMenuOpen: boolean
  onToggleMenu: () => void
}

export function MobileHeader({ isMenuOpen, onToggleMenu }: MobileHeaderProps) {
  return (
    <header className="lg:hidden sticky top-0 z-40 h-14 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-full w-full max-w-[1400px] items-center justify-between px-3 min-[361px]:px-4 md:px-5">
        <Link
          href="/"
          aria-label="LUNA DIAL 홈으로 이동"
          className="flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo size="sm" />
        </Link>

        <div className="flex items-center gap-2">
          <UserMenu variant="avatar" dropdownSide="bottom" dropdownAlign="end" />

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleMenu}
            aria-label={isMenuOpen ? "메뉴 닫기" : "메뉴 열기"}
            aria-expanded={isMenuOpen}
            className="h-9 w-9 rounded-lg text-foreground cursor-pointer"
          >
            {isMenuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </Button>
        </div>
      </div>
    </header>
  )
}
