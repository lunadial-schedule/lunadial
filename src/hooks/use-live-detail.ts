"use client"

/**
 * 개별 채널의 실시간 치지직 라이브 상세 정보를 조회하는 훅
 *
 * - 30초 클라이언트 캐시로 같은 일정 드로어를 반복 열 때 중복 네트워크 요청을 방지한다.
 * - refresh() 호출 시 캐시를 우회하고 썸네일 cache-buster 타임스탬프를 갱신한다.
 */

import * as React from "react"
import type { ChzzkLiveDetail } from "@/types/chzzk"

const CLIENT_CACHE_TTL_MS = 30 * 1000

export type LiveDetailStatus = "idle" | "loading" | "success" | "empty" | "error"

interface ClientDetailCacheEntry {
  data: ChzzkLiveDetail
  expiresAt: number
}

const clientDetailCache = new Map<string, ClientDetailCacheEntry>()

export function useLiveDetail(
  channelId?: string | null,
  enabled = true
) {
  const trimmedId = channelId?.trim() || ""

  const [status, setStatus] = React.useState<LiveDetailStatus>("idle")
  const [data, setData] = React.useState<ChzzkLiveDetail | null>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = React.useState(false)
  const [thumbnailNonce, setThumbnailNonce] = React.useState<number>(() => Date.now())

  const requestIdRef = React.useRef(0)

  const fetchDetail = React.useCallback(
    async (forceRefresh = false) => {
      if (!enabled || !trimmedId) {
        setStatus("idle")
        setData(null)
        setErrorMessage(null)
        return
      }

      const now = Date.now()
      if (!forceRefresh) {
        const cached = clientDetailCache.get(trimmedId)
        if (cached && cached.expiresAt > now) {
          setData(cached.data)
          setErrorMessage(null)
          setStatus(cached.data.status === "OPEN" ? "success" : "empty")
          return
        }
      }

      const requestId = ++requestIdRef.current
      if (forceRefresh && data) {
        setIsRefreshing(true)
      } else {
        setStatus("loading")
      }
      setErrorMessage(null)

      try {
        const params = new URLSearchParams({ channelId: trimmedId })
        if (forceRefresh) {
          params.set("refresh", "1")
        }

        const res = await fetch(`/api/chzzk/live/detail?${params.toString()}`, {
          cache: "no-store",
        })

        if (!res.ok) {
          throw new Error("라이브 방송 정보를 불러오지 못했습니다.")
        }

        const json = (await res.json()) as { data?: ChzzkLiveDetail }
        if (requestId !== requestIdRef.current) return

        const detail = json?.data ?? null
        if (!detail) {
          setData(null)
          setStatus("empty")
          return
        }

        clientDetailCache.set(trimmedId, {
          data: detail,
          expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
        })

        setData(detail)
        setThumbnailNonce(Date.now())
        setStatus(detail.status === "OPEN" ? "success" : "empty")
      } catch (err) {
        if (requestId !== requestIdRef.current) return
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "라이브 방송 정보를 불러오지 못했습니다."
        )
        // 새로고침 실패 시 기존 데이터가 없다면 error 상태로 전환
        if (!forceRefresh || !data) {
          setStatus("error")
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setIsRefreshing(false)
        }
      }
    },
    [enabled, trimmedId, data]
  )

  // channelId 또는 enabled가 바뀔 때 조회 (data 의존성 루프 방지를 위해 직접 실행)
  React.useEffect(() => {
    if (!enabled || !trimmedId) {
      setStatus("idle")
      setData(null)
      setErrorMessage(null)
      setIsRefreshing(false)
      return
    }

    const now = Date.now()
    const cached = clientDetailCache.get(trimmedId)
    if (cached && cached.expiresAt > now) {
      setData(cached.data)
      setErrorMessage(null)
      setStatus(cached.data.status === "OPEN" ? "success" : "empty")
      return
    }

    const requestId = ++requestIdRef.current
    setStatus("loading")
    setErrorMessage(null)

    fetch(`/api/chzzk/live/detail?channelId=${encodeURIComponent(trimmedId)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("라이브 방송 정보를 불러오지 못했습니다.")
        }
        return (await res.json()) as { data?: ChzzkLiveDetail }
      })
      .then((json) => {
        if (requestId !== requestIdRef.current) return
        const detail = json?.data ?? null
        if (!detail) {
          setData(null)
          setStatus("empty")
          return
        }
        clientDetailCache.set(trimmedId, {
          data: detail,
          expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
        })
        setData(detail)
        setThumbnailNonce(Date.now())
        setStatus(detail.status === "OPEN" ? "success" : "empty")
      })
      .catch((err) => {
        if (requestId !== requestIdRef.current) return
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "라이브 방송 정보를 불러오지 못했습니다."
        )
        setStatus("error")
      })
  }, [enabled, trimmedId])

  const refresh = React.useCallback(() => {
    void fetchDetail(true)
  }, [fetchDetail])

  return {
    status,
    data,
    errorMessage,
    isRefreshing,
    thumbnailNonce,
    refresh,
  }
}
