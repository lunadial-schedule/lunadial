"use client"

/**
 * 일정 상세 드로어 전용 브라우저 히스토리 · 딥링크 제어 훅
 *
 * - 목록 클릭으로 드로어를 열면 `?event=[ID]` 히스토리를 최대 1칸만 push한다.
 * - X/배경/ESC/삭제로 닫을 때는 `history.back()`으로 방금 쌓은 1칸을 즉시 회수해
 *   여러 일정을 연속 조회해도 뒤로가기 스택이 누적되지 않도록 보장한다.
 * - `/?event=[ID]` 등 공유 링크로 직접 진입한 경우 리다이렉트 없이 드로어를 즉시 열고,
 *   수동 닫기 시 `replaceState`로 쿼리만 정리해 외부 페이지로 튕기지 않게 한다.
 * - 내부 자식 다이얼로그(`useHistoryDialog`)와 동시 닫힘 시 순차적으로 히스토리를 정리한다.
 */

import * as React from "react"
import { getScheduleById, type Schedule } from "@/app/actions/schedules"

const DRAWER_HISTORY_STATE_KEY = "__lunaDrawer"
const BACK_CLEANUP_RESET_MS = 300

// 동일 페이지에 ScheduleDetailDrawer가 여러 개 마운트되어도 같은 ?event 딥링크를 1개 인스턴스만 선점하도록 관리
const deepLinkOwnerByEventId = new Map<string, symbol>()

interface UseScheduleDrawerHistoryOptions {
  open: boolean
  scheduleId: string | null
  enableDeepLink: boolean
  onOpenChange: (open: boolean) => void
  onDeepLinkScheduleLoaded: (schedule: Schedule) => void
}

function buildDrawerHistoryState(eventId: string): Record<string, unknown> {
  const baseState =
    window.history.state && typeof window.history.state === "object"
      ? window.history.state
      : {}
  return {
    ...baseState,
    [DRAWER_HISTORY_STATE_KEY]: true,
    drawerEventId: eventId,
  }
}

function stripDrawerHistoryState(): Record<string, unknown> {
  const baseState =
    window.history.state && typeof window.history.state === "object"
      ? { ...(window.history.state as Record<string, unknown>) }
      : {}
  delete baseState[DRAWER_HISTORY_STATE_KEY]
  delete baseState.drawerEventId
  return baseState
}

function clearEventQueryViaReplace() {
  const url = new URL(window.location.href)
  if (url.searchParams.has("event")) {
    url.searchParams.delete("event")
    window.history.replaceState(stripDrawerHistoryState(), "", url.toString())
  }
}

export function useScheduleDrawerHistory({
  open,
  scheduleId,
  enableDeepLink,
  onOpenChange,
  onDeepLinkScheduleLoaded,
}: UseScheduleDrawerHistoryOptions) {
  const [instanceId] = React.useState(() => Symbol("ScheduleDetailDrawer"))

  // 목록 클릭으로 이 드로어 인스턴스가 pushState한 히스토리 1칸을 보유 중인지 여부
  const hasPushedEntryRef = React.useRef(false)
  // 수동 닫기(history.back)로 발생한 popstate를 내부 정리 이벤트로 식별하기 위한 플래그
  const closingViaBackRef = React.useRef(false)
  const closingResetTimerRef = React.useRef<number | null>(null)
  // 자식 다이얼로그(UpdateScheduleDialog)가 먼저 popstate된 직후 드로어 히스토리를 이어서 정리하기 위한 플래그
  const pendingCloseAfterChildRef = React.useRef(false)

  const openRef = React.useRef(open)
  const scheduleIdRef = React.useRef(scheduleId)
  const onOpenChangeRef = React.useRef(onOpenChange)
  const onDeepLinkLoadedRef = React.useRef(onDeepLinkScheduleLoaded)

  React.useEffect(() => {
    openRef.current = open
  }, [open])

  React.useEffect(() => {
    scheduleIdRef.current = scheduleId
  }, [scheduleId])

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange
  }, [onOpenChange])

  React.useEffect(() => {
    onDeepLinkLoadedRef.current = onDeepLinkScheduleLoaded
  }, [onDeepLinkScheduleLoaded])

  const releaseDeepLinkOwner = React.useCallback(
    (targetId?: string | null) => {
      if (!targetId) return
      if (deepLinkOwnerByEventId.get(targetId) === instanceId) {
        deepLinkOwnerByEventId.delete(targetId)
      }
    },
    [instanceId]
  )

  const triggerSafeHistoryBack = React.useCallback(() => {
    closingViaBackRef.current = true
    if (closingResetTimerRef.current !== null) {
      window.clearTimeout(closingResetTimerRef.current)
    }
    // popstate가 예기치 않게 누락되더라도 플래그가 영구 고착되지 않도록 안전 타이머 설정
    closingResetTimerRef.current = window.setTimeout(() => {
      closingViaBackRef.current = false
      closingResetTimerRef.current = null
    }, BACK_CLEANUP_RESET_MS)
    window.history.back()
  }, [])

  const cleanupDrawerHistory = React.useCallback(() => {
    if (hasPushedEntryRef.current) {
      hasPushedEntryRef.current = false
      if (window.history.state?.[DRAWER_HISTORY_STATE_KEY] === true) {
        triggerSafeHistoryBack()
        return
      }
    }
    clearEventQueryViaReplace()
  }, [triggerSafeHistoryBack])

  // 1. 직접 URL 진입 (?event=[스케줄ID]) 또는 새로고침 처리
  React.useEffect(() => {
    if (!enableDeepLink || openRef.current) return

    const initialEventId = new URLSearchParams(window.location.search).get("event")
    if (!initialEventId) return

    const existingOwner = deepLinkOwnerByEventId.get(initialEventId)
    if (existingOwner && existingOwner !== instanceId) {
      return
    }
    deepLinkOwnerByEventId.set(initialEventId, instanceId)

    let isMounted = true
    const loadDeepLinkSchedule = async () => {
      if (scheduleIdRef.current === initialEventId) {
        hasPushedEntryRef.current = false
        onOpenChangeRef.current(true)
        return
      }

      const { data } = await getScheduleById(initialEventId)
      if (!isMounted) return

      if (data) {
        hasPushedEntryRef.current = false
        onDeepLinkLoadedRef.current(data)
        onOpenChangeRef.current(true)
      } else {
        // 존재하지 않거나 삭제된 일정 ID인 경우 URL에서 ?event 쿼리 정리
        releaseDeepLinkOwner(initialEventId)
        const url = new URL(window.location.href)
        if (url.searchParams.get("event") === initialEventId) {
          clearEventQueryViaReplace()
        }
      }
    }

    loadDeepLinkSchedule()

    return () => {
      isMounted = false
      releaseDeepLinkOwner(initialEventId)
    }
  }, [enableDeepLink, instanceId, releaseDeepLinkOwner])

  // 2. 드로어 열림 / 일정 전환 시 URL 및 히스토리 1칸 동기화
  React.useEffect(() => {
    if (!open || !scheduleId) return

    const url = new URL(window.location.href)
    const currentUrlEvent = url.searchParams.get("event")

    // 이미 같은 일정 URL에 있는 경우(딥링크 직접 진입 포함) 추가 push 금지
    if (currentUrlEvent === scheduleId) {
      return
    }

    url.searchParams.set("event", scheduleId)

    // 이미 드로어가 히스토리를 점유 중이거나 다른 ?event에서 전환된 경우 replace로 1칸 유지
    if (hasPushedEntryRef.current || currentUrlEvent !== null) {
      window.history.replaceState(
        buildDrawerHistoryState(scheduleId),
        "",
        url.toString()
      )
      return
    }

    window.history.pushState(
      buildDrawerHistoryState(scheduleId),
      "",
      url.toString()
    )
    hasPushedEntryRef.current = true
  }, [open, scheduleId])

  // 3. popstate(모바일/브라우저 뒤로가기 및 내부 정리 back) 대응
  React.useEffect(() => {
    const handlePopState = () => {
      // 수동 닫기로 호출한 history.back() 완료 처리
      if (closingViaBackRef.current) {
        closingViaBackRef.current = false
        if (closingResetTimerRef.current !== null) {
          window.clearTimeout(closingResetTimerRef.current)
          closingResetTimerRef.current = null
        }
        return
      }

      // 자식 다이얼로그(UpdateScheduleDialog) 종료 직후 예약된 드로어 히스토리 정리 수행
      if (pendingCloseAfterChildRef.current) {
        pendingCloseAfterChildRef.current = false
        cleanupDrawerHistory()
        return
      }

      if (!openRef.current) return

      // 자식 오버레이가 popstate를 유발한 경우 URL의 ?event가 현재 일정 ID와 동일하게 남아있으므로 드로어 유지
      const urlEvent = new URL(window.location.href).searchParams.get("event")
      if (urlEvent && urlEvent === scheduleIdRef.current) {
        return
      }

      releaseDeepLinkOwner(scheduleIdRef.current)
      hasPushedEntryRef.current = false
      onOpenChangeRef.current(false)
    }

    window.addEventListener("popstate", handlePopState)
    return () => {
      window.removeEventListener("popstate", handlePopState)
      if (closingResetTimerRef.current !== null) {
        window.clearTimeout(closingResetTimerRef.current)
        closingResetTimerRef.current = null
      }
    }
  }, [cleanupDrawerHistory, releaseDeepLinkOwner])

  const handleDrawerOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && openRef.current) {
        releaseDeepLinkOwner(scheduleIdRef.current)
        onOpenChangeRef.current(false)
        cleanupDrawerHistory()
        return
      }
      onOpenChangeRef.current(nextOpen)
    },
    [cleanupDrawerHistory, releaseDeepLinkOwner]
  )

  const closeAfterChildDialog = React.useCallback(() => {
    releaseDeepLinkOwner(scheduleIdRef.current)
    onOpenChangeRef.current(false)

    // 자식 다이얼로그(useHistoryDialog)가 현재 히스토리 상단을 점유 중이면,
    // 자식의 history.back() popstate 직후 드로어 히스토리를 이어서 정리한다.
    if (window.history.state?.dialogId) {
      pendingCloseAfterChildRef.current = true
      return
    }

    cleanupDrawerHistory()
  }, [cleanupDrawerHistory, releaseDeepLinkOwner])

  return {
    handleDrawerOpenChange,
    closeAfterChildDialog,
  }
}
