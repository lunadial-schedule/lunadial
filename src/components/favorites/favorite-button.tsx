"use client"

/**
 * 즐겨찾기 토글 버튼 — 추가/해제 기능
 */

import * as React from "react"
import { addFavorite, removeFavorite } from "@/app/actions/favorites"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { getFavoriteHeartLabel } from "@/lib/favorite-heart"
import { FavoriteHeartButton, type FavoriteHeartVariant } from "./favorite-heart-button"

interface FavoriteButtonProps {
  streamerId: string
  initialFavorited: boolean
  className?: string
  variant?: FavoriteHeartVariant
  onFavoriteChange?: (isFavorited: boolean) => void
}

export function FavoriteButton({ streamerId, initialFavorited, className, variant, onFavoriteChange }: FavoriteButtonProps) {
  const [isFavorited, setIsFavorited] = React.useState(initialFavorited)
  const [isLoading, setIsLoading] = React.useState(false)
  const router = useRouter()

  React.useEffect(() => {
    setIsFavorited(initialFavorited)
  }, [initialFavorited])

  const toggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()

    if (isLoading) return

    // 낙관적 업데이트
    setIsLoading(true)
    const nextState = !isFavorited
    setIsFavorited(nextState)
    if (onFavoriteChange) onFavoriteChange(nextState)

    try {
      if (nextState) {
        const res = await addFavorite(streamerId)
        if (res.error) {
          throw new Error(res.error)
        }
        toast.success("즐겨찾기에 추가되었습니다.")
      } else {
        const res = await removeFavorite(streamerId)
        if (res.error) {
          throw new Error(res.error)
        }
        toast.success("즐겨찾기가 해제되었습니다.")
      }
      window.dispatchEvent(new Event("favoritesUpdated"))
      router.refresh()
    } catch (err: any) {
      // 롤백
      setIsFavorited(!nextState)
      if (onFavoriteChange) onFavoriteChange(!nextState)
      
      const errMsg = err.message || ""
      toast.error(errMsg || (nextState ? "즐겨찾기 추가 실패" : "즐겨찾기 해제 실패"), {
        description: errMsg === "로그인이 필요합니다." ? "로그인 후 다시 시도해주세요." : undefined
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <FavoriteHeartButton
      isFavorited={isFavorited}
      label={getFavoriteHeartLabel("ready", isFavorited)}
      onClick={toggleFavorite}
      disabled={isLoading}
      variant={variant}
      className={className}
    />
  )
}
