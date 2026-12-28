"use client"

/**
 * 계정 설정 페이지
 *
 * 즐겨찾기 현황, 멀티 플랫폼(치지직·SOOP·씨미) 계정 연동/해제, 계정 삭제를 관리한다.
 */
import { PageContainer } from "@/components/layout/page-container"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { createClient } from "@/lib/supabase/client"
import { useEffect, useState, useMemo, useCallback } from "react"
import { toast } from "sonner"
import { Star, ArrowRight } from "lucide-react"
import Link from "next/link"
import { getMyFavorites } from "@/app/actions/favorites"
import {
  PlatformConnectCard,
  type ConnectedPlatformAccount,
} from "@/components/mypage/platform-connect-card"
import { DeleteAccountSection } from "@/components/mypage/delete-account-section"
import { useAuth } from "@/components/providers/auth-provider"
import {
  ENABLE_CHZZK_CONNECT,
  ENABLE_CIME_CONNECT,
  ENABLE_SOOP_CONNECT,
} from "@/config/env"
import { isSupportedPlatform, PLATFORM_POLICIES } from "@/config/platforms"
import type { SupportedPlatform } from "@/types/live"

const MAX_FAVORITES = 100

const ENABLED_CONNECT_PLATFORMS: SupportedPlatform[] = [
  ...(ENABLE_CHZZK_CONNECT ? (["chzzk"] as const) : []),
  ...(ENABLE_SOOP_CONNECT ? (["soop"] as const) : []),
  ...(ENABLE_CIME_CONNECT ? (["cime"] as const) : []),
]

export default function AccountSettingsPage() {
  const { user } = useAuth()
  const supabase = useMemo(() => createClient(), [])

  const [favorites, setFavorites] = useState<any[]>([])
  const [favoritesCount, setFavoritesCount] = useState(0)
  const [connectedMap, setConnectedMap] = useState<
    Partial<Record<SupportedPlatform, ConnectedPlatformAccount>>
  >({})

  const loadConnectedAccounts = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from("connected_accounts")
      .select("id, provider, provider_user_id, provider_username")
      .eq("user_id", user.id)

    const nextMap: Partial<Record<SupportedPlatform, ConnectedPlatformAccount>> = {}
    for (const row of data || []) {
      if (isSupportedPlatform(row.provider)) {
        nextMap[row.provider] = row
      }
    }
    setConnectedMap(nextMap)
  }, [supabase, user])

  useEffect(() => {
    if (!user) return

    const loadAccountInfo = async () => {
      try {
        const { data: favs } = await getMyFavorites()
        if (favs) {
          setFavorites(favs)
          setFavoritesCount(favs.length)
        }
        await loadConnectedAccounts()
      } catch (error) {
        console.error("Failed to load account info:", error)
      }
    }

    loadAccountInfo()

    // OAuth 콜백 결과 토스트 처리 (신규 공통 파라미터 + 레거시 chzzk_* 하위 호환)
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search)

      const oauthProvider = sp.get("oauth_provider")
      const oauthStatus = sp.get("oauth_status")
      const oauthReason = sp.get("oauth_reason")

      if (oauthProvider && oauthStatus && isSupportedPlatform(oauthProvider)) {
        const label = PLATFORM_POLICIES[oauthProvider].label
        if (oauthStatus === "success") {
          toast.success(`${label} 계정 연동이 완료되었습니다.`)
        } else if (oauthReason === "already_linked") {
          toast.error(`이미 다른 계정에 연동된 ${label} 계정입니다.`)
        } else if (oauthReason === "canceled") {
          toast.error(`${label} 연동이 취소되었습니다.`)
        } else {
          toast.error(`${label} 연동 중 오류가 발생했습니다.`)
        }
        window.history.replaceState({}, "", window.location.pathname)
      } else {
        if (sp.get("chzzk_success")) {
          toast.success("치지직 계정 연동이 완료되었습니다.")
          window.history.replaceState({}, "", window.location.pathname)
        }
        const err = sp.get("chzzk_error")
        const details = sp.get("details")
        if (err) {
          if (err === "already_linked") {
            toast.error("이미 다른 계정에 연동된 치지직 계정입니다.")
          } else if (err === "canceled") {
            toast.error("치지직 연동이 취소되었습니다.")
          } else {
            toast.error(
              `치지직 연동 중 오류가 발생했습니다. ${details ? `(${details})` : ""}`
            )
          }
          window.history.replaceState({}, "", window.location.pathname)
        }
      }
    }
  }, [user, loadConnectedAccounts])

  return (
    <PageContainer className="py-8 max-w-2xl mx-auto">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">계정 설정</h1>
        </div>

        {/* 즐겨찾기 현황 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Star className="h-5 w-5 text-muted-foreground" />
              즐겨찾기 현황
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Label>등록된 스트리머</Label>
              <span className="text-sm">
                <span className="font-medium text-foreground">{favoritesCount}</span>
                <span className="text-muted-foreground"> / {MAX_FAVORITES}</span>
              </span>
            </div>
            <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary"
                style={{
                  width: `${Math.min((favoritesCount / MAX_FAVORITES) * 100, 100)}%`,
                }}
              />
            </div>

            {favoritesCount > 0 && (
              <div className="pt-2">
                <div className="flex flex-wrap gap-2">
                  {favorites.slice(0, 10).map((fav) => {
                    const streamer = fav.streamers
                    return (
                      <div
                        key={fav.id}
                        className="flex items-center gap-1.5 bg-muted/50 px-2 py-1.5 rounded-md border text-sm"
                      >
                        <Avatar className="h-5 w-5">
                          <AvatarImage
                            src={streamer?.image_url || undefined}
                            alt={streamer?.name}
                          />
                          <AvatarFallback className="text-[10px]">
                            {streamer?.name?.[0]}
                          </AvatarFallback>
                        </Avatar>
                        <span className="truncate max-w-[80px] font-medium">
                          {streamer?.name}
                        </span>
                      </div>
                    )
                  })}
                  {favoritesCount > 10 && (
                    <div className="flex items-center justify-center px-2 py-1.5 rounded-md border border-dashed text-xs text-muted-foreground font-medium">
                      +{favoritesCount - 10}명
                    </div>
                  )}
                </div>
                <div className="mt-3 flex justify-end">
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-muted-foreground hover:text-foreground"
                    asChild
                  >
                    <Link href="/favorites" prefetch={false}>
                      전체 목록 관리 <ArrowRight className="ml-1 h-3 w-3" />
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 멀티 플랫폼 계정 연동 카드 (Feature Flag로 플랫폼별 제어) */}
        {user &&
          ENABLED_CONNECT_PLATFORMS.map((platform) => (
            <PlatformConnectCard
              key={platform}
              platform={platform}
              initialAccount={connectedMap[platform] ?? null}
              onAccountChange={loadConnectedAccounts}
            />
          ))}

        {user && <DeleteAccountSection />}
      </div>
    </PageContainer>
  )
}
