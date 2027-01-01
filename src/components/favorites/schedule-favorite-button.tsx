"use client"

/**
 * 일정 상세에서 그 일정의 스트리머를 즐겨찾기에 추가/해제하는 하트 버튼.
 * 추가/해제 자체는 FavoriteButton(서버 액션, 낙관적 갱신, 실패 시 되돌림)을 그대로 쓴다.
 */

import * as React from "react"
import { useRouter } from "next/navigation"
import { isFavorited as fetchIsFavorited } from "@/app/actions/favorites"
import { useAuth } from "@/components/providers/auth-provider"
import { getAuthViewStatus } from "@/lib/auth-view"
import { getFavoriteHeartLabel, getFavoriteHeartState } from "@/lib/favorite-heart"
import { FavoriteButton } from "./favorite-button"
import { FavoriteHeartButton } from "./favorite-heart-button"

interface ScheduleFavoriteButtonProps {
  streamerId: string | null
  /** 상세 창이 열려 있을 때만 즐겨찾기 여부를 조회한다 */
  enabled: boolean
}

interface FavoriteLookup {
  key: string
  isFavorited: boolean
}

export function ScheduleFavoriteButton({ streamerId, enabled }: ScheduleFavoriteButtonProps) {
  const router = useRouter()
  const { user, isSessionLoading } = useAuth()
  const authStatus = getAuthViewStatus({ hasUser: !!user, isSessionLoading })
  const userId = user?.id ?? null

  // 다른 사용자나 다른 스트리머로 바뀌면 이전 조회 결과를 쓰지 않도록 키로 묶어 둔다
  const lookupKey = userId && streamerId ? `${userId}:${streamerId}` : null
  const [lookup, setLookup] = React.useState<FavoriteLookup | null>(null)
  const isFavorited = lookup && lookup.key === lookupKey ? lookup.isFavorited : null

  React.useEffect(() => {
    if (!enabled || !lookupKey || !streamerId) return
    let isStale = false
    const load = () => {
      fetchIsFavorited(streamerId)
        .then(({ data }) => {
          if (!isStale) setLookup({ key: lookupKey, isFavorited: !!data })
        })
        .catch(() => {
          // 조회가 실패하면 버튼을 확인 중 상태로 두고, 상세를 다시 열 때 다시 조회한다
        })
    }
    load()
    // 다른 화면이나 이 버튼에서 즐겨찾기가 바뀌면 같은 상태를 보여주도록 다시 조회한다
    window.addEventListener("favoritesUpdated", load)
    return () => {
      isStale = true
      window.removeEventListener("favoritesUpdated", load)
    }
  }, [enabled, lookupKey, streamerId])

  const state = getFavoriteHeartState({ streamerId, authStatus, isFavorited })

  if (state === "hidden" || !streamerId) return null

  if (state === "ready") {
    return (
      <FavoriteButton
        streamerId={streamerId}
        initialFavorited={isFavorited === true}
        variant="toolbar"
        onFavoriteChange={(next) => lookupKey && setLookup({ key: lookupKey, isFavorited: next })}
      />
    )
  }

  if (state === "signed-out") {
    return (
      <FavoriteHeartButton
        isFavorited={false}
        label={getFavoriteHeartLabel(state, false)}
        variant="toolbar"
        onClick={() => {
          if (window.confirm("로그인이 필요한 서비스입니다. 로그인 하시겠습니까?")) {
            router.push("/login")
          }
        }}
      />
    )
  }

  // checking / loading: 로그인 여부나 즐겨찾기 여부를 모르는 동안에는 누를 수 없게만 둔다
  return (
    <FavoriteHeartButton
      isFavorited={false}
      label={getFavoriteHeartLabel(state, false)}
      variant="toolbar"
      disabled
      busy
    />
  )
}
