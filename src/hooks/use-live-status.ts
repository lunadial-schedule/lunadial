"use client"

/**
 * 멀티 플랫폼 실시간 라이브 상태 조회 훅
 *
 * 대시보드 내 여러 카드(오늘의 일정, 곧 시작, 상세 드로어, 캘린더, 즐겨찾기)가
 * 동일 채널을 중복 조회하지 않도록 모듈 단위 캐시(`platform:channelId`)를 공유한다.
 */
import * as React from "react"
import { isSupportedPlatform } from "@/config/platforms"
import { makeChannelKey } from "@/lib/platform"
import type { LiveChannelTarget, SupportedPlatform } from "@/types/live"

const CLIENT_CACHE_TTL_MS = 30 * 1000

interface ClientCacheEntry {
  isLive: boolean
  expiresAt: number
}

export type LiveStatusInput =
  | string
  | null
  | undefined
  | {
      platform?: string | null
      channelId?: string | null
      channelHandle?: string | null
    }

const clientLiveCache = new Map<string, ClientCacheEntry>()
const clientInFlight = new Map<string, Promise<Record<string, boolean>>>()

function normalizeInputTargets(inputs: LiveStatusInput[]): LiveChannelTarget[] {
  const map = new Map<string, LiveChannelTarget>()
  for (const item of inputs) {
    if (!item) continue
    if (typeof item === "string") {
      const id = item.trim()
      if (!id) continue
      const key = makeChannelKey("chzzk", id)
      if (!map.has(key)) {
        map.set(key, { platform: "chzzk", channelId: id })
      }
      continue
    }

    const id = item.channelId?.trim()
    if (!id) continue
    const platform: SupportedPlatform = isSupportedPlatform(item.platform)
      ? item.platform
      : "chzzk"
    const key = makeChannelKey(platform, id)
    if (!map.has(key)) {
      map.set(key, {
        platform,
        channelId: id,
        channelHandle: item.channelHandle ?? null,
      })
    }
  }
  return Array.from(map.values())
}

async function fetchLiveStatuses(
  targets: LiveChannelTarget[]
): Promise<Record<string, boolean>> {
  if (targets.length === 0) return {}

  const key = targets
    .map((t) => makeChannelKey(t.platform, t.channelId))
    .sort()
    .join(",")
  const existing = clientInFlight.get(key)
  if (existing) return existing

  const promise = (async () => {
    try {
      const res = await fetch("/api/live/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targets }),
        cache: "no-store",
      })
      if (!res.ok) return {}
      const data = await res.json()
      const liveMap: Record<string, boolean> = data?.liveMap || {}
      const expiresAt = Date.now() + CLIENT_CACHE_TTL_MS
      for (const target of targets) {
        const compositeKey = makeChannelKey(target.platform, target.channelId)
        clientLiveCache.set(compositeKey, {
          isLive: Boolean(liveMap[compositeKey]),
          expiresAt,
        })
      }
      return liveMap
    } catch {
      return {}
    } finally {
      clientInFlight.delete(key)
    }
  })()

  clientInFlight.set(key, promise)
  return promise
}

export function useLiveStatus(inputs: LiveStatusInput[], enabled = true) {
  const normalizedTargets = React.useMemo(() => {
    if (!enabled) return []
    return normalizeInputTargets(inputs)
  }, [inputs, enabled])

  const uniqueKeysSignature = React.useMemo(
    () =>
      normalizedTargets
        .map((t) => makeChannelKey(t.platform, t.channelId))
        .sort()
        .join(","),
    [normalizedTargets]
  )

  const [liveMap, setLiveMap] = React.useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    if (!uniqueKeysSignature) return initial
    const now = Date.now()
    for (const key of uniqueKeysSignature.split(",")) {
      const cached = clientLiveCache.get(key)
      if (cached && cached.expiresAt > now) {
        initial[key] = cached.isLive
      }
    }
    return initial
  })

  React.useEffect(() => {
    if (!enabled || !uniqueKeysSignature) return

    let cancelled = false
    const now = Date.now()
    const uncachedTargets: LiveChannelTarget[] = []
    const cachedSnapshot: Record<string, boolean> = {}

    for (const target of normalizedTargets) {
      const compositeKey = makeChannelKey(target.platform, target.channelId)
      const cached = clientLiveCache.get(compositeKey)
      if (cached && cached.expiresAt > now) {
        cachedSnapshot[compositeKey] = cached.isLive
      } else {
        uncachedTargets.push(target)
      }
    }

    if (Object.keys(cachedSnapshot).length > 0) {
      setLiveMap((prev) => ({ ...prev, ...cachedSnapshot }))
    }

    if (uncachedTargets.length === 0) return

    fetchLiveStatuses(uncachedTargets).then((fetched) => {
      if (cancelled) return
      setLiveMap((prev) => ({ ...prev, ...fetched }))
    })

    return () => {
      cancelled = true
    }
  }, [uniqueKeysSignature, enabled, normalizedTargets])

  const isChannelLive = React.useCallback(
    (channelId?: string | null, platform?: string | null) => {
      if (!channelId) return false
      const resolvedPlatform: SupportedPlatform = isSupportedPlatform(platform)
        ? platform
        : "chzzk"
      const compositeKey = makeChannelKey(resolvedPlatform, channelId)
      return Boolean(liveMap[compositeKey])
    },
    [liveMap]
  )

  return { liveMap, isChannelLive }
}
