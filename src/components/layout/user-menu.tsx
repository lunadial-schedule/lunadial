"use client"

/**
 * 사용자 프로필 드롭다운 및 로그인 버튼
 *
 * - avatar: 모바일 상단 바 / 사이드바 접힘 상태용 컴팩트 아바타
 * - sidebar-row: 데스크톱 사이드바 펼침 상태 하단 행
 */

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ChevronsUpDown, LogIn, LogOut, Settings } from "lucide-react"
import { toast } from "sonner"

import { getAuthViewStatus, getUserDisplayName } from "@/lib/auth-view"
import { cn } from "@/lib/utils"
import { createClient } from "@/lib/supabase/client"
import { useAuth } from "@/components/providers/auth-provider"
import { AuthPlaceholder } from "@/components/layout/auth-placeholder"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

interface UserMenuProps {
  variant: "avatar" | "sidebar-row" | "sidebar-collapsed"
  dropdownSide?: "top" | "right" | "bottom" | "left"
  dropdownAlign?: "start" | "center" | "end"
}

export function UserMenu({
  variant,
  dropdownSide = "bottom",
  dropdownAlign = "end",
}: UserMenuProps) {
  const { user, profile, isSessionLoading } = useAuth()
  const supabase = React.useMemo(() => createClient(), [])
  const router = useRouter()
  const pathname = usePathname()

  const handleLogout = async () => {
    const isProtectedPage =
      pathname === "/favorites" || pathname.startsWith("/settings")
    await supabase.auth.signOut()
    toast.success("로그아웃 되었습니다.")
    if (isProtectedPage) {
      router.push("/")
    } else {
      router.refresh()
    }
  }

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

  if (getAuthViewStatus({ hasUser: !!user, isSessionLoading }) === "checking") {
    return (
      <AuthPlaceholder
        className={
          variant === "avatar" ? "h-8 px-3 rounded-lg" : "h-10 w-full rounded-lg overflow-hidden"
        }
      />
    )
  }

  if (!user) {
    if (variant === "sidebar-collapsed") {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              asChild
              className="h-10 w-full justify-start rounded-lg px-0 pl-[13px] has-[>svg]:px-0 has-[>svg]:pl-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <Link href="/login" aria-label="로그인">
                <LogIn className="size-[18px] shrink-0" />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={10}>
            로그인
          </TooltipContent>
        </Tooltip>
      )
    }

    if (variant === "sidebar-row") {
      return (
        <Button
          variant="default"
          asChild
          className="h-10 w-full justify-start gap-3 rounded-lg font-semibold px-0 pl-[13px] pr-3 has-[>svg]:px-0 has-[>svg]:pl-[13px] has-[>svg]:pr-3 overflow-hidden"
        >
          <Link href="/login">
            <LogIn className="size-[18px] shrink-0" />
            <span className="truncate">로그인</span>
          </Link>
        </Button>
      )
    }

    return (
      <Button variant="default" size="sm" asChild className="h-8 px-3 rounded-lg">
        <Link href="/login">로그인</Link>
      </Button>
    )
  }

  const triggerNode =
    variant === "sidebar-row" ? (
      <button
        type="button"
        className="flex h-11 w-full items-center gap-2.5 rounded-lg pl-[6px] pr-2 text-left hover:bg-sidebar-accent transition-colors cursor-pointer overflow-hidden"
      >
        <Avatar className="h-8 w-8 shrink-0 ring-1 ring-border">
          <AvatarImage src={avatarSrc} alt={displayName} />
          <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
            {fallbackChar}
          </AvatarFallback>
        </Avatar>
        <div className="flex flex-col min-w-0 flex-1">
          <span className="text-sm font-semibold leading-tight text-sidebar-foreground truncate">
            {displayName}
          </span>
          {user.email && (
            <span className="text-[11px] leading-tight text-muted-foreground truncate mt-0.5">
              {user.email}
            </span>
          )}
        </div>
        <ChevronsUpDown className="h-4 w-4 text-muted-foreground shrink-0" />
      </button>
    ) : (
      <button
        type="button"
        aria-label="계정 메뉴 열기"
        className={cn(
          "rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          variant === "sidebar-collapsed" && "flex h-11 w-full items-center pl-[6px] rounded-lg hover:bg-sidebar-accent"
        )}
      >
        <Avatar className="h-8 w-8 shrink-0 ring-1 ring-border">
          <AvatarImage src={avatarSrc} alt={displayName} />
          <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
            {fallbackChar}
          </AvatarFallback>
        </Avatar>
      </button>
    )

  return (
    <DropdownMenu>
      {variant === "sidebar-collapsed" ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>{triggerNode}</DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={10}>
            {displayName}
          </TooltipContent>
        </Tooltip>
      ) : (
        <DropdownMenuTrigger asChild>{triggerNode}</DropdownMenuTrigger>
      )}

      <DropdownMenuContent
        side={dropdownSide}
        align={dropdownAlign}
        sideOffset={8}
        className="w-52"
      >
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium leading-none truncate">{displayName}</p>
            {user.email && (
              <p className="text-xs leading-none text-muted-foreground truncate">
                {user.email}
              </p>
            )}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings/account" className="w-full cursor-pointer flex items-center gap-2">
            <Settings className="h-4 w-4" />
            <span>계정 설정</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive cursor-pointer flex items-center gap-2"
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4" />
          <span>로그아웃</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
