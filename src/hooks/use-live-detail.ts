"use client"

/**
 * 개별 채널의 실시간 라이브 상세 정보를 조회하는 멀티 플랫폼 훅
 *
 * - 30초 클라이언트 캐시(`platform:channelId`)로 같은 일정 드로어를 반복 열 때 중복 요청을 방지한다.
 * - refresh() 호출 시 캐시를 우회하고 썸네일 cache-buster 타임스탬프를 갱신한다.
 */
import * as React from "react"
import { isSupportedPlatform } from "@/config/platforms"
import { makeChannelKey } from "@/lib/platform"
import type { PlatformLiveDetail, SupportedPlatform } from "@/types/live"

const CLIENT_CACHE_TTL_MS = 30 * 1000

export type LiveDetailStatus = "idle" | "loading" | "success" | "empty" | "error"

interface ClientDetailCacheEntry {
  data: PlatformLiveDetail
  expiresAt: number
}

const clientDetailCache = new Map<string, ClientDetailCacheEntry>()

export function useLiveDetail(
  channelId?: string | null,
  enabled = true,
  platformInput?: string | null,
  channelHandle?: string | null
) {
  const trimmedId = channelId?.trim() || ""
  const platform: SupportedPlatform = isSupportedPlatform(platformInput)
    ? platformInput
    : "chzzk"
  const trimmedHandle = channelHandle?.trim() || ""
  const cacheKey = trimmedId ? makeChannelKey(platform, trimmedId) : ""

  const [status, setStatus] = React.useState<LiveDetailStatus>("idle")
  const [data, setData] = React.useState<PlatformLiveDetail | null>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = React.useState(false)
  const [thumbnailNonce, setThumbnailNonce] = React.useState<number>(() => Date.now())

  const requestIdRef = React.useRef(0)

  const buildRequestUrl = React.useCallback(
    (forceRefresh: boolean) => {
      const params = new URLSearchParams({
        platform,
        channelId: trimmedId,
      })
      if (trimmedHandle) {
        params.set("channelHandle", trimmedHandle)
      }
      if (forceRefresh) {
        params.set("refresh", "1")
      }
      return `/api/live/detail?${params.toString()}`
    },
    [platform, trimmedId, trimmedHandle]
  )

  const fetchDetail = React.useCallback(
    async (forceRefresh = false) => {
      if (!enabled || !trimmedId || !cacheKey) {
        setStatus("idle")
        setData(null)
        setErrorMessage(null)
        return
      }

      const now = Date.now()
      if (!forceRefresh) {
        const cached = clientDetailCache.get(cacheKey)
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
        const res = await fetch(buildRequestUrl(forceRefresh), {
          cache: "no-store",
        })

        if (!res.ok) {
          throw new Error("라이브 방송 정보를 불러오지 못했습니다.")
        }

        const json = (await res.json()) as { data?: PlatformLiveDetail }
        if (requestId !== requestIdRef.current) return

        const detail = json?.data ?? null
        if (!detail) {
          setData(null)
          setStatus("empty")
          return
        }

        clientDetailCache.set(cacheKey, {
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
        if (!forceRefresh || !data) {
          setStatus("error")
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setIsRefreshing(false)
        }
      }
    },
    [enabled, trimmedId, cacheKey, data, buildRequestUrl]
  )

  React.useEffect(() => {
    if (!enabled || !trimmedId || !cacheKey) {
      setStatus("idle")
      setData(null)
      setErrorMessage(null)
      setIsRefreshing(false)
      return
    }

    const now = Date.now()
    const cached = clientDetailCache.get(cacheKey)
    if (cached && cached.expiresAt > now) {
      setData(cached.data)
      setErrorMessage(null)
      setStatus(cached.data.status === "OPEN" ? "success" : "empty")
      return
    }

    const requestId = ++requestIdRef.current
    setStatus("loading")
    setErrorMessage(null)

    fetch(buildRequestUrl(false), { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("라이브 방송 정보를 불러오지 못했습니다.")
        }
        return (await res.json()) as { data?: PlatformLiveDetail }
      })
      .then((json) => {
        if (requestId !== requestIdRef.current) return
        const detail = json?.data ?? null
        if (!detail) {
          setData(null)
          setStatus("empty")
          return
        }
        clientDetailCache.set(cacheKey, {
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
  }, [enabled, trimmedId, cacheKey, buildRequestUrl])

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
