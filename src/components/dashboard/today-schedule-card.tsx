"use client"

/**
 * 오늘의 일정 카드 — 날짜별 일정 목록, 즐겨찾기 필터 지원
 *
 * 서버에서 전달받은 초기 데이터(initialEvents, initialFavoriteNames)를
 * 사용하여 초기 로드 시 추가 fetch 없이 즉시 렌더한다.
 * 날짜 변경 시에만 클라이언트에서 추가 조회한다.
 */;

import * as React from "react";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Plus } from "lucide-react";
import {
  addKstDays,
  formatKstShortDateWithWeekday,
  formatKstTime,
  formatKstWeekdayLong,
  getKstDateKey,
  getKstDayBoundsIso,
  parseDateInputMs,
} from "@/lib/kst-date";
import { followTodayKey } from "@/lib/home-schedule";

import { getHomeSchedules, getFavoriteStreamerIdsByUserId } from "@/app/actions/schedules";
import type { HomeSchedule } from "@/app/actions/schedules";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScheduleDetailDrawer } from "@/components/schedule-detail-drawer";
import { CreateScheduleDialog } from "@/components/dashboard/create-schedule-dialog";
import { CATEGORY_LIST } from "@/config/categories";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { PlatformBadge } from "@/components/ui/platform-badge";
import {
  PlatformFilterChips,
  type PlatformFilterValue,
} from "@/components/ui/platform-filter-chips";
import { LiveIndicator } from "@/components/ui/live-indicator";
import { useLiveStatus } from "@/hooks/use-live-status";
import { detectPlatform } from "@/lib/platform";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import type { Schedule } from "@/app/actions/schedules";

interface TodayScheduleCardProps {
  initialEvents?: HomeSchedule[];
  initialTodayKey?: string;
  initialNowIso?: string;
}

export function TodayScheduleCard({
  initialEvents = [],
  initialTodayKey,
  initialNowIso,
}: TodayScheduleCardProps) {
  const router = useRouter();
  const { user } = useAuth();
  const resolvedInitialTodayKey = initialTodayKey || getKstDateKey(new Date());
  const [todayKey, setTodayKey] = React.useState(resolvedInitialTodayKey);
  const [currentDateKey, setCurrentDateKey] = React.useState(resolvedInitialTodayKey);
  const [nowMs, setNowMs] = React.useState(
    () => (initialNowIso ? parseDateInputMs(initialNowIso) ?? Date.now() : Date.now())
  );
  const [events, setEvents] = React.useState<HomeSchedule[]>(initialEvents);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isRefreshing, setIsRefreshing] = React.useState(false); // Background revalidation
  const [isDetailOpen, setIsDetailOpen] = React.useState(false);
  const [selectedEvent, setSelectedEvent] = React.useState<Schedule | null>(null);
  const [isFavoritesOnly, setIsFavoritesOnly] = React.useState(false);
  const [selectedPlatform, setSelectedPlatform] = React.useState<PlatformFilterValue>("all");
  const [favoriteStreamerIds, setFavoriteStreamerIds] = React.useState<string[]>([]);

  // 초기 날짜(오늘) 기준인지 추적 — 서버 데이터를 그대로 사용할지 판단
  const initialDateRef = React.useRef(true);

  // 시계 동기화 시점에 "오늘"이 바뀌었는지 비교하기 위한 직전 오늘 날짜
  const todayKeyRef = React.useRef(resolvedInitialTodayKey);

  // SSR과 초기 하이드레이션 시각을 일치시킨 뒤 마운트 후 실시간 시계와 동기화한다.
  // 미리 생성된 페이지가 자정을 넘겨 전달될 수 있으므로, 오늘을 보고 있었다면 표시 날짜도 함께 옮긴다.
  React.useEffect(() => {
    const syncClock = () => {
      const now = new Date();
      setNowMs(now.getTime());
      const prevTodayKey = todayKeyRef.current;
      const nextTodayKey = getKstDateKey(now);
      if (nextTodayKey === prevTodayKey) return;
      todayKeyRef.current = nextTodayKey;
      setTodayKey(nextTodayKey);
      setCurrentDateKey(prev => followTodayKey(prev, prevTodayKey, nextTodayKey));
    };
    syncClock();
    const timer = setInterval(syncClock, 60_000);
    return () => clearInterval(timer);
  }, []);

  // 어제, 오늘, 내일 KST 날짜 키("YYYY-MM-DD") 배열
  const targetDays = React.useMemo(() => [
    addKstDays(currentDateKey, -1),
    currentDateKey,
    addKstDays(currentDateKey, 1)
  ], [currentDateKey]);

  const visibleLiveTargets = React.useMemo(
    () =>
      events.map((e) => ({
        platform: detectPlatform(
          e.streamers?.channel_url,
          e.streamers?.channel_id,
          e.streamers?.platform
        ),
        channelId: e.streamers?.channel_id,
        channelHandle: e.streamers?.channel_handle,
      })),
    [events]
  );
  const { isChannelLive } = useLiveStatus(visibleLiveTargets);

  const goNext = () => { initialDateRef.current = false; setCurrentDateKey(prev => addKstDays(prev, 1)); };
  const goPrev = () => { initialDateRef.current = false; setCurrentDateKey(prev => addKstDays(prev, -1)); };
  const goToday = () => {
    const nextTodayKey = getKstDateKey(new Date());
    todayKeyRef.current = nextTodayKey;
    setTodayKey(nextTodayKey);
    setCurrentDateKey(nextTodayKey);
  };

  const handleEventClick = (event: HomeSchedule) => {
    // HomeSchedule을 Schedule로 캐스팅 — ScheduleDetailDrawer에서 getScheduleById로 상세 조회함
    setSelectedEvent(event as unknown as Schedule);
    setIsDetailOpen(true);
  };

  const lastRequestIdRef = React.useRef(0);

  const loadData = React.useCallback(async (isBackground = false) => {
    // 초기 로드 시에는 서버에서 받은 데이터 사용
    if (!isBackground && initialDateRef.current) {
      initialDateRef.current = false;
      return;
    }
    
    const requestId = ++lastRequestIdRef.current;
    if (isBackground) setIsRefreshing(true);
    else setIsLoading(true);
    
    const startBounds = getKstDayBoundsIso(addKstDays(currentDateKey, -3));
    const endBounds = getKstDayBoundsIso(addKstDays(currentDateKey, 3));
    if (!startBounds || !endBounds) {
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }
    const startDate = new Date(startBounds.startIso);
    const endDate = new Date(endBounds.endIso);
    
    try {
      // 일정만 조회 (favorites는 별도 useEffect에서 user 변경 시에만 1회 로드)
      const schedulesRes = await getHomeSchedules(startDate, endDate);
      
      if (requestId !== lastRequestIdRef.current) return;
      
      if (schedulesRes.data) {
        setEvents(schedulesRes.data);
      }
    } catch (e) {
      console.error("[TodayScheduleCard] Load Error:", e);
    } finally {
      if (requestId === lastRequestIdRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [currentDateKey]);

  React.useEffect(() => {
    loadData(false);
  }, [loadData]);

  // 마운트 직후 표시 날짜가 바뀌어도 이전 날짜 범위로 덮어쓰지 않도록 최신 loadData를 참조한다
  const loadDataRef = React.useRef(loadData);
  React.useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  // SSR 캐시(unstable_cache)가 stale할 수 있으므로 마운트 후 백그라운드에서 최신 데이터 갱신
  React.useEffect(() => {
    const timer = setTimeout(() => loadDataRef.current(true), 500)
    return () => clearTimeout(timer)
  }, [])

  // 즐겨찾기: user.id가 바뀔 때와 즐겨찾기가 바뀔 때만 조회 (auth 중복 호출 방지)
  const userId = user?.id;
  React.useEffect(() => {
    if (!userId) {
      setFavoriteStreamerIds([]);
      return;
    }

    let isStale = false;
    const loadFavoriteIds = () => {
      // 매 요청마다 타이머 이름이 고유하게 생성 (중복 방지)
      const timerLabel = `Dashboard_Favorite_IDs_Fetch_${Math.random().toString(36).slice(2, 7)}`;
      console.time(timerLabel);
      getFavoriteStreamerIdsByUserId(userId).then(ids => {
        if (!isStale) setFavoriteStreamerIds(ids);
        console.timeEnd(timerLabel);
      }).catch(() => {});
    };
    loadFavoriteIds();
    // 일정 상세의 하트로 즐겨찾기를 바꾸면 "즐겨찾기만 보기" 필터도 바로 따라가게 한다
    window.addEventListener("favoritesUpdated", loadFavoriteIds);
    return () => {
      isStale = true;
      window.removeEventListener("favoritesUpdated", loadFavoriteIds);
    };
  }, [userId]);

  React.useEffect(() => {
    const handleUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      const detail = customEvent.detail;

      if (detail && detail.action) {
        setEvents(prev => {
          let newEvents = [...prev];
          if (detail.action === 'update' && detail.schedule) {
            const idx = newEvents.findIndex(ev => ev.id === detail.schedule.id);
            if (idx >= 0) {
              const u = detail.schedule;
              newEvents[idx] = {
                ...newEvents[idx],
                title: u.title,
                streamer: u.streamer,
                streamer_id: u.streamer_id,
                categories: u.categories,
                link: u.link,
                status: u.status,
                is_all_day: u.is_all_day,
                start_time: u.start_time,
                streamers: u.streamers || newEvents[idx].streamers
              } as HomeSchedule;
            }
          } else if (detail.action === 'delete' && detail.scheduleId) {
            newEvents = newEvents.filter(ev => ev.id !== detail.scheduleId);
          }
          return newEvents;
        });
        loadData(true);
      } else {
        loadData(true);
      }
    };

    window.addEventListener("schedulesUpdated", handleUpdate);
    return () => window.removeEventListener("schedulesUpdated", handleUpdate);
  }, [loadData]);

  const getEventsForDay = (dayKey: string) => {
    return events.filter(e => {
      if (getKstDateKey(e.start_time) !== dayKey) return false;
      if (isFavoritesOnly && (!e.streamer_id || !favoriteStreamerIds.includes(e.streamer_id))) return false;
      if (selectedPlatform !== "all") {
        const eventPlatform = detectPlatform(
          e.streamers?.channel_url,
          e.streamers?.channel_id,
          e.streamers?.platform
        );
        if (eventPlatform !== selectedPlatform) return false;
      }
      return true;
    });
  };
  
  const getDayLabel = (dayKey: string) => {
    if (dayKey === todayKey) return "오늘";
    if (dayKey === addKstDays(todayKey, -1)) return "어제";
    if (dayKey === addKstDays(todayKey, 1)) return "내일";
    return formatKstWeekdayLong(dayKey);
  };

  const handleFavoritesFilterChange = (checked: boolean) => {
    if (checked && !user) {
      if (window.confirm("로그인이 필요한 서비스입니다. 로그인 하시겠습니까?")) {
        router.push("/login");
      }
      return;
    }
    setIsFavoritesOnly(checked);
  };

  return (
    <>
      <Card className="flex flex-col border-border/50 bg-card overflow-hidden h-[700px] lg:h-[1484px]">
        {/* Header & Controls (단일 헤더 통합: 모바일 2행 전체 너비 / 데스크톱 1행 우측 배치) */}
        <CardHeader className="px-3 py-2 sm:h-10 sm:py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b shrink-0 space-y-0">
          <div className="flex items-center justify-between gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
            <CardTitle className="text-[18px] font-bold flex items-center gap-1.5 m-0 p-0 relative whitespace-nowrap">
              <CalendarIcon className="h-4 w-4 text-primary" />
              오늘의 일정
            </CardTitle>
            <div className="flex items-center gap-1.5 md:gap-2">
              <div className="flex items-center">
                <Checkbox 
                  id="favorites-only-today" 
                  checked={isFavoritesOnly}
                  onCheckedChange={handleFavoritesFilterChange}
                  className="hidden peer"
                />
                <Label htmlFor="favorites-only-today" className="flex items-center justify-center cursor-pointer select-none">
                  <div className={cn(
                    "flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors",
                    isFavoritesOnly ? "text-amber-500 bg-amber-500/10" : "text-muted-foreground hover:bg-muted"
                  )}>
                    <span className="text-[15px]">★</span>
                    <span className="hidden sm:inline">즐겨찾기</span>
                  </div>
                </Label>
              </div>
              <div className="flex items-center gap-1.5 border-l border-border/60 pl-2">
                <Button variant="ghost" size="sm" onClick={goToday} className="h-7 px-2 text-xs font-semibold text-foreground/70 hover:text-foreground rounded-md tracking-tight">오늘</Button>
                <div className="flex items-center bg-muted/40 rounded-md p-0.5">
                  <Button variant="ghost" size="icon" className="h-6 w-6 rounded-sm text-foreground/80 hover:text-foreground" onClick={goPrev}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-6 w-6 rounded-sm text-foreground/80 hover:text-foreground" onClick={goNext}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="w-full sm:w-auto sm:flex sm:items-center sm:border-l sm:border-border/60 sm:pl-2">
            <PlatformFilterChips
              value={selectedPlatform}
              onChange={setSelectedPlatform}
              size="sm"
              widthMode="mobile-full"
            />
          </div>
        </CardHeader>

        {/* Scrollable Columns Container */}
        <div className="flex-1 overflow-x-auto overflow-y-hidden snap-x snap-mandatory scrollbar-hide bg-muted/10 p-2.5 md:p-3">
          <div className="flex lg:grid lg:grid-cols-3 gap-3 md:gap-4 h-full w-full">
            {targetDays.map((dayKey, colIndex) => {
              const dayEvents = getEventsForDay(dayKey);
              const isTodayDate = dayKey === todayKey;
              const label = getDayLabel(dayKey);

              return (
                <div 
                  key={dayKey} 
                  className={cn(
                    "relative flex-shrink-0 w-full lg:w-auto snap-center flex flex-col bg-background border border-border/50 rounded-xl p-2.5 md:p-3 transition-all h-full overflow-hidden",
                    colIndex !== 1 && "hidden lg:flex"
                  )}
                >
                  {/* Column Header */}
                  <div className="flex items-center gap-1.5 mb-2 shrink-0 pb-2 border-b border-border/50">
                    <span className={cn(
                      "text-xs font-semibold px-2 py-0.5 rounded-md",
                      isTodayDate ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    )}>
                      {label}
                    </span>
                    <span className="text-sm font-semibold tracking-tight">
                      {formatKstShortDateWithWeekday(dayKey)}
                    </span>
                    <span className="text-sm text-muted-foreground mx-0.5">·</span>
                    <span className="text-sm text-muted-foreground font-medium">
                      {dayEvents.length}개
                    </span>
                  </div>
                  
                  <div className={cn(
                    "flex-1 flex flex-col gap-1.5 overflow-y-auto pr-1 relative min-h-0 pt-1.5 pb-4 z-10 transition-opacity duration-200",
                    (isLoading && events.length > 0) && "opacity-50 pointer-events-none"
                  )}>
                    {isLoading ? (
                       <div className="flex-1 flex items-center justify-center min-h-[150px]">
                         <span className="text-xs text-muted-foreground animate-pulse">로딩 중...</span>
                       </div>
                    ) : dayEvents.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center min-h-[150px] gap-2 text-muted-foreground">
                        <p className="text-sm font-medium">등록된 일정이 없습니다</p>
                        <p className="text-xs mb-1">새 일정을 추가해보세요</p>
                        <div className="mt-1 flex flex-col items-center">
                          <CreateScheduleDialog />
                        </div>
                      </div>
                    ) : (
                      <>
                        {dayEvents.map((event, idx) => {
                          const eventTimeMs = parseDateInputMs(event.start_time) ?? 0;
                          const diffMinutes = (eventTimeMs - nowMs) / 60000;
                          const isUpNext = event.status !== "canceled" && diffMinutes > 0 && diffMinutes <= 60 && !event.is_all_day;
                          
                          const isFirstUpNext = isTodayDate && isUpNext && dayEvents.findIndex(e => {
                            const d = ((parseDateInputMs(e.start_time) ?? 0) - nowMs) / 60000;
                            return d > 0 && d <= 60 && !e.is_all_day;
                          }) === idx;
                          
                          return (
                            <div 
                              key={event.id}
                              id={isFirstUpNext ? 'upnext-first' : undefined}
                              className={cn(
                                "group flex flex-col gap-1.5 p-3 rounded-xl border border-border/60 hover:bg-muted/30 hover:border-primary/50 transition-all cursor-pointer relative shrink-0",
                                isUpNext && "bg-amber-500/5 dark:bg-amber-500/10"
                              )}
                              onClick={() => handleEventClick(event)}
                            >
                              <div className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full overflow-hidden flex flex-col">
                                {event.categories && event.categories.length > 0 ? (
                                  [...event.categories]
                                    .sort((a, b) => {
                                      const idxA = CATEGORY_LIST.findIndex(c => c.id === a);
                                      const idxB = CATEGORY_LIST.findIndex(c => c.id === b);
                                      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
                                    })
                                    .map((cat, idx) => {
                                    const styleCat = CATEGORY_LIST.find(c => c.id === cat) || CATEGORY_LIST[0];
                                    return <div key={idx} className={cn("flex-1", styleCat.color)} />;
                                  })
                                ) : (
                                  <div className={cn("flex-1", CATEGORY_LIST[0].color)} />
                                )}
                              </div>
                              
                              <div className="flex items-start justify-between gap-2 pl-2">
                                <div className={cn(
                                  "flex items-center gap-1.5 text-xs font-medium shrink-0 mt-[2px]",
                                  isUpNext ? "text-primary font-bold" : "text-muted-foreground"
                                )}>
                                   {event.is_all_day ? "하루 종일" : formatKstTime(event.start_time)}
                                </div>
                                <div className={cn(
                                  "flex-1 min-w-0 text-sm font-semibold group-hover:text-primary transition-colors leading-snug flex items-center gap-1",
                                  isUpNext && "text-foreground"
                                )}>
                                  <PlatformBadge
                                    platform={event.streamers?.platform}
                                    channelUrl={event.streamers?.channel_url}
                                    channelId={event.streamers?.channel_id}
                                    asLink={false}
                                    size={14}
                                  />
                                  <span className="truncate">{event.streamer}</span>
                                  {event.streamers?.verified_mark && (
                                    <VerifiedBadge
                                      platform={event.streamers.platform}
                                      type={event.streamers.verified_mark_type}
                                      size={14}
                                    />
                                  )}
                                  {isChannelLive(
                                    event.streamers?.channel_id,
                                    detectPlatform(
                                      event.streamers?.channel_url,
                                      event.streamers?.channel_id,
                                      event.streamers?.platform
                                    )
                                  ) && (
                                    <LiveIndicator variant="dot" className="ml-0.5" />
                                  )}
                                </div>
                                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 shrink-0">
                                  {isUpNext && (
                                    <span className="shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-sm font-semibold tracking-tight bg-amber-100/50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300">
                                      곧 시작
                                    </span>
                                  )}
                                  {(event.status === "changed" || event.status === "canceled") && (
                                    <span className={cn(
                                      "shrink-0 text-[10px] px-1.5 py-0.5 rounded-sm font-medium",
                                      event.status === "changed" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                                    )}>
                                      {event.status === "changed" ? "변경" : "취소"}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="text-xs text-muted-foreground truncate flex items-center">
                                <span className={cn("w-2 h-2 rounded-full shrink-0")} />
                                {event.title}
                              </div>
                            </div>
                          )
                        })}
                      </>
                    )}
                  </div>
                  {/* 하단 빈 공간 그라데이션 (허전함 방지) */}
                  <div className="absolute bottom-0 left-0 right-0 h-14 bg-gradient-to-t from-muted/30 via-muted/10 to-transparent pointer-events-none z-0" />
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      <ScheduleDetailDrawer 
        open={isDetailOpen} 
        onOpenChange={setIsDetailOpen} 
        schedule={selectedEvent}
      />
    </>
  );
}
