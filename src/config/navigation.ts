/**
 * 전역 네비게이션 메뉴 및 사이드바 설정 상수
 *
 * 향후 새 기능/메뉴가 추가될 때 이 배열에 항목을 등록하면
 * 데스크톱 사이드바와 모바일 전체화면 메뉴에 일괄 반영된다.
 */

import { Calendar, Home, Star, type LucideIcon } from "lucide-react"

export interface NavItem {
  id: string
  label: string
  href: string
  icon: LucideIcon
  /** exact: true이면 정확히 일치할 때만 활성, false이면 하위 경로 포함 */
  exact?: boolean
  /** false이면 링크가 화면에 보여도 미리 불러오지 않는다 */
  prefetch?: false
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "home",
    label: "홈",
    href: "/",
    icon: Home,
    exact: true,
  },
  {
    id: "calendar",
    label: "캘린더",
    href: "/calendar",
    icon: Calendar,
  },
  {
    id: "favorites",
    label: "즐겨찾기",
    href: "/favorites",
    icon: Star,
    // middleware에서 세션을 확인하는 경로라, 미리 불러오면 브라우저의 토큰 갱신과 겹쳐 같은 세션을 두 번 갱신할 수 있다
    prefetch: false,
  },
] as const

export const SIDEBAR_STORAGE_KEY = "lunadial:sidebar-collapsed"
export const SIDEBAR_WIDTH_EXPANDED = 248
export const SIDEBAR_WIDTH_COLLAPSED = 68

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    return pathname === item.href
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}
