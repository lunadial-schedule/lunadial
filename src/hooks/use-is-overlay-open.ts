"use client"

/**
 * 오버레이(모달/시트/모바일 전체화면 메뉴) 열림 상태 감지 훅
 *
 * Radix UI 모달/시트의 `data-scroll-locked` 또는
 * 모바일 전체화면 메뉴의 `data-mobile-menu-open` 속성을 감시하여
 * FAB 버튼 등이 오버레이 위에 겹치지 않도록 숨김 여부를 반환한다.
 */
import * as React from "react"

function checkOverlayAttribute(): boolean {
  return (
    document.body.hasAttribute("data-scroll-locked") ||
    document.body.hasAttribute("data-mobile-menu-open")
  )
}

/** @returns 오버레이(모달/시트/모바일 메뉴)가 열려있으면 true */
export function useIsOverlayOpen() {
  const [isOpen, setIsOpen] = React.useState(false)

  React.useEffect(() => {
    setIsOpen(checkOverlayAttribute())

    const observer = new MutationObserver(() => {
      setIsOpen(checkOverlayAttribute())
    })

    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-scroll-locked", "data-mobile-menu-open"],
    })

    return () => observer.disconnect()
  }, [])

  return isOpen
}
