"use client"

/**
 * 즐겨찾기 스트리머 목록 — 로딩/빈 상태/목록 렌더링/정렬/다음방송 표시
 */

import * as React from "react"
import { getMyFavorites, isFavorited } from "@/app/actions/favorites"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { VerifiedBadge } from "@/components/ui/verified-badge"
import { PlatformBadge } from "@/components/ui/platform-badge"
import { LiveIndicator } from "@/components/ui/live-indicator"
import { useLiveStatus } from "@/hooks/use-live-status"
import { detectPlatform, getStreamerLiveUrl } from "@/lib/platform"
import { FavoriteButton } from "./favorite-button"
import { Loader2, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  addKstDays,
  formatKstShortDate,
  formatKstTime,
  getKstDateKey,
  parseDateInputMs,
} from "@/lib/kst-date"

function formatNextBroadcast(schedule: any, nowMs: number) {
  if (!schedule) return "예정 없음";
  const startMs = parseDateInputMs(schedule.start_time);
  const startKey = getKstDateKey(schedule.start_time);
  if (startMs === null || !startKey) return "예정 없음";

  const todayKey = getKstDateKey(nowMs);
  const tomorrowKey = addKstDays(todayKey, 1);

  if (schedule.is_all_day) {
    if (startKey === todayKey) return "오늘 종일";
    if (startKey === tomorrowKey) return "내일 종일";
    return `${formatKstShortDate(schedule.start_time)} 종일`;
  }

  const timeStr = formatKstTime(schedule.start_time);
  if (startKey === todayKey) {
    const diffMs = startMs - nowMs;
    const diffH = Math.trunc(diffMs / 3_600_000);
    const diffM = Math.trunc(diffMs / 60_000);
    let relative = "";
    if (diffH > 0) relative = ` · ${diffH}시간 후`;
    else if (diffM >= 0) relative = ` · ${diffM}분 후`;
    else relative = ` · 진행중`;
    
    return `오늘 ${timeStr}${relative}`;
  }
  if (startKey === tomorrowKey) {
    return `내일 ${timeStr}`;
  }
  return `${formatKstShortDate(schedule.start_time)} ${timeStr}`;
}

import type { PlatformFilterValue } from "@/components/ui/platform-filter-chips"

export type SortOption = 'next_broadcast' | 'latest' | 'name';

interface FavoriteListProps {
  sortOption?: SortOption;
  platformFilter?: PlatformFilterValue;
  initialFavorites?: any[];
  initialNowIso?: string;
}

export function FavoriteList({
  sortOption = 'next_broadcast',
  platformFilter = 'all',
  initialFavorites = [],
  initialNowIso,
}: FavoriteListProps) {
  const [favorites, setFavorites] = React.useState<any[]>(initialFavorites)
  const [nowMs, setNowMs] = React.useState(
    () => (initialNowIso ? parseDateInputMs(initialNowIso) ?? Date.now() : Date.now())
  )
  // 초기 로딩은 서버에서 데이터를 주입해주므로 이제 필요 없습니다.
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [isExpanded, setIsExpanded] = React.useState(false)

  // SSR과 초기 하이드레이션 일치 후 클라이언트 시계와 동기화한다.
  React.useEffect(() => {
    const syncClock = () => setNowMs(Date.now())
    syncClock()
    const timer = setInterval(syncClock, 60_000)
    return () => clearInterval(timer)
  }, [])

  const favoriteLiveTargets = React.useMemo(
    () =>
      favorites.map((f) => ({
        platform: detectPlatform(
          f.streamers?.channel_url,
          f.streamers?.channel_id,
          f.streamers?.platform
        ),
        channelId: f.streamers?.channel_id,
        channelHandle: f.streamers?.channel_handle,
      })),
    [favorites]
  )
  const { isChannelLive } = useLiveStatus(favoriteLiveTargets)

  const loadFavorites = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { data, error } = await getMyFavorites()
    if (error) {
      setError(error)
    } else if (data) {
      setFavorites(data)
    }
    setIsLoading(false)
  }, [])

  // 서버에서 새로운 초기값이 내려올 때 상태 동기화 (revalidatePath 등)
  React.useEffect(() => {
    setFavorites(initialFavorites)
  }, [initialFavorites])

  // 전역 리스너는 백그라운드 새로고침(또는 서버 네비게이션)으로 대체 가능하나, 
  // 다른 화면(예: 헤더)에서 발생한 이벤트를 잡기 위해 유지
  React.useEffect(() => {
    const handleFavoritesUpdated = () => {
      loadFavorites()
    }
    
    window.addEventListener("favoritesUpdated", handleFavoritesUpdated)
    return () => {
      window.removeEventListener("favoritesUpdated", handleFavoritesUpdated)
    }
  }, [loadFavorites])

  // 서버 SSR 데이터가 stale할 수 있으므로 마운트 후 백그라운드에서 최신 데이터 갱신
  React.useEffect(() => {
    const timer = setTimeout(() => loadFavorites(), 300)
    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filteredAndSortedFavorites = React.useMemo(() => {
    const filtered =
      platformFilter === "all"
        ? favorites
        : favorites.filter((fav) => {
            const s = fav.streamers
            const p =
              detectPlatform(s?.channel_url, s?.channel_id, s?.platform) || "chzzk"
            return p === platformFilter
          })

    return [...filtered].sort((a, b) => {
      if (sortOption === 'name') {
        const nameA = a.streamers.name || "";
        const nameB = b.streamers.name || "";
        return nameA.localeCompare(nameB, 'ko-KR');
      } else if (sortOption === 'latest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      } else {
        // next_broadcast
        const tA = a.next_broadcast ? new Date(a.next_broadcast.start_time).getTime() : Infinity;
        const tB = b.next_broadcast ? new Date(b.next_broadcast.start_time).getTime() : Infinity;
        if (tA === tB) {
           return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }
        return tA - tB;
      }
    });
  }, [favorites, sortOption, platformFilter]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">즐겨찾기 목록을 불러오는 중...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="py-8 text-center text-sm text-destructive">
        {error}
      </div>
    )
  }

  if (favorites.length === 0) {
    return (
      <div className="py-12 flex flex-col items-center justify-center text-center gap-3 bg-muted/20 border border-dashed rounded-lg">
        <p className="text-muted-foreground text-sm">아직 즐겨찾기한 스트리머가 없습니다.</p>
        <p className="text-muted-foreground text-xs">검색을 통해 관심있는 스트리머를 추가해보세요!</p>
      </div>
    )
  }

  if (filteredAndSortedFavorites.length === 0) {
    return (
      <div className="py-12 flex flex-col items-center justify-center text-center gap-2 bg-muted/20 border border-dashed rounded-lg">
        <p className="text-muted-foreground text-sm">선택한 플랫폼에 즐겨찾기한 스트리머가 없습니다.</p>
      </div>
    )
  }

  const displayLimit = 15
  const displayedFavorites = isExpanded
    ? filteredAndSortedFavorites
    : filteredAndSortedFavorites.slice(0, displayLimit)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0 border border-border/50 rounded-lg overflow-hidden bg-background max-h-[800px] overflow-y-auto">
        {displayedFavorites.map((fav) => {
          const streamer = fav.streamers
          const nextBroadcastInfo = formatNextBroadcast(fav.next_broadcast, nowMs)
          const hasSchedule = !!fav.next_broadcast
          
          return (
            <div 
              key={fav.id}
              className="flex items-center gap-3 p-[10px] sm:p-3 border-b border-border/50 last:border-0 hover:bg-muted/30 transition-all group"
            >
              <Avatar className="h-9 w-9 sm:h-10 sm:w-10 border border-border/40 shrink-0">
                <AvatarImage src={streamer.image_url || undefined} alt={streamer.name} />
                <AvatarFallback>{streamer.name[0]}</AvatarFallback>
              </Avatar>
              <div className="flex flex-col flex-1 min-w-0 justify-center">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="font-semibold text-sm truncate group-hover:text-primary transition-colors">{streamer.name}</span>
                    {streamer.verified_mark && (
                      <VerifiedBadge
                        platform={streamer.platform}
                        type={streamer.verified_mark_type}
                        size={14}
                      />
                    )}
                  </div>
                  <PlatformBadge
                    platform={streamer.platform}
                    channelUrl={streamer.channel_url}
                    channelId={streamer.channel_id}
                    channelHandle={streamer.channel_handle}
                    size={16}
                  />
                  {isChannelLive(
                    streamer.channel_id,
                    detectPlatform(
                      streamer.channel_url,
                      streamer.channel_id,
                      streamer.platform
                    )
                  ) && (
                    <LiveIndicator
                      variant="badge"
                      href={getStreamerLiveUrl(
                        streamer.channel_url,
                        streamer.channel_id,
                        streamer.platform,
                        streamer.channel_handle
                      )}
                    />
                  )}
                </div>
                <div className="flex items-center gap-1 mt-0.5">
                  <Clock className={`w-3 h-3 ${hasSchedule ? 'text-primary/70' : 'text-muted-foreground/50'}`} />
                  <span className={`text-[11px] sm:text-xs truncate block ${hasSchedule ? 'text-foreground/80 font-medium' : 'text-muted-foreground'}`}>
                    {nextBroadcastInfo}
                  </span>
                </div>
              </div>
              
              <div className="flex items-center gap-1 shrink-0">
                <FavoriteButton 
                  streamerId={streamer.id} 
                  initialFavorited={true}
                  onFavoriteChange={(isFav) => {
                    if (!isFav) {
                      setFavorites(prev => prev.filter(f => f.streamers.id !== streamer.id))
                    }
                  }}
                />
              </div>
            </div>
          )
        })}

        {filteredAndSortedFavorites.length > displayLimit && !isExpanded && (
          <div className="p-2 border-t border-border/50 bg-muted/5 flex justify-center">
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={() => setIsExpanded(true)}
              className="w-full text-xs text-muted-foreground hover:text-foreground"
            >
              {filteredAndSortedFavorites.length - displayLimit}명 더 보기
            </Button>
          </div>
        )}

      </div>
    </div>
  )
}
