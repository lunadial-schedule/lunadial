"use client"

/**
 * 앱 전역 테마 프로바이더 — next-themes 래퍼
 *
 * OS 시스템 테마를 초기 기본값으로 자동 감지하며,
 * 사용자가 사이드바 스위치로 전환한 light/dark 설정을 localStorage에 영속화한다.
 */

import * as React from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"

interface ThemeProviderProps {
  children: React.ReactNode
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  )
}
