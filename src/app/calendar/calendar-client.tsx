"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Card, CardContent } from "@/components/ui/card"
import { ChevronLeft, ChevronRight, Loader2, List, Grid, SlidersHorizontal, Plus } from "lucide-react"
import { ScheduleDetailDrawer } from "@/components/schedule-detail-drawer"
import { PageContainer } from "@/components/layout/page-container"
import { CATEGORY_LIST } from "@/config/categories"
import type { HomeSchedule, Schedule } from "@/app/actions/schedules"
import {
  addKstDays,
  addKstMonths,
  formatKstDotMonthDayWithWeekday,
  formatKstYearMonthDayKorean,
  formatKstTime,
  formatKstYearMonth,
  getKstDateKey,
  getKstMonthGrid,
  parseDateInputMs,
} from "@/lib/kst-date"
import { useRouter, useSearchParams, usePathname } from "next/navigation"
import { CreateScheduleDialog } from "@/components/dashboard/create-schedule-dialog"
import { useAuth } from "@/components/providers/auth-provider"
import { VerifiedBadge } from "@/components/ui/verified-badge"
import { PlatformBadge } from "@/components/ui/platform-badge"
import {
  PlatformFilterChips,
  type PlatformFilterValue,
} from "@/components/ui/platform-filter-chips"
import { LiveIndicator } from "@/components/ui/live-indicator"
import { useLiveStatus } from "@/hooks/use-live-status"
import { detectPlatform } from "@/lib/platform"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useIsOverlayOpen } from "@/hooks/use-is-overlay-open"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"

interface CalendarClientProps {
  initialEvents: HomeSchedule[];
  initialFavoriteIds: string[];
  initialDateKey: string;
  todayKey: string;
  initialNowIso: string;
  initialView: 'month' | 'day';
  initialScope: 'all' | 'favorites';
}

export function CalendarClient({
  initialEvents,
  initialFavoriteIds,
  initialDateKey,
  todayKey,
  initialNowIso,
  initialView,
  initialScope,
}: CalendarClientProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const { user } = useAuth()

  const [isPending, startTransition] = React.useTransition()

  // 서버에서 받은 초기값 동기화
  const [events, setEvents] = React.useState<HomeSchedule[]>(initialEvents)
  const [favoriteStreamerIds, setFavoriteStreamerIds] = React.useState<string[]>(initialFavoriteIds)
  const [activeTodayKey, setActiveTodayKey] = React.useState(todayKey)
  const [nowMs, setNowMs] = React.useState(
    () => parseDateInputMs(initialNowIso) ?? Date.now()
  )

  React.useEffect(() => {
    setActiveTodayKey(todayKey)
  }, [todayKey])

  React.useEffect(() => {
    const parsed = parseDateInputMs(initialNowIso)
    if (parsed !== null) {
      setNowMs(parsed)
    }
  }, [initialNowIso])

  // SSR과 초기 하이드레이션 일치 후 클라이언트 시계와 동기화한다.
  React.useEffect(() => {
    const syncClock = () => {
      const now = new Date()
      setNowMs(now.getTime())
      setActiveTodayKey(getKstDateKey(now))
    }
    syncClock()
    const timer = setInterval(syncClock, 60_000)
    return () => clearInterval(timer)
  }, [])
  
  React.useEffect(() => {
    setEvents(initialEvents)
    if (process.env.NODE_ENV === 'development') {
      console.log(`[Calendar] Client Paint Complete with ${initialEvents.length} events`)
    }
  }, [initialEvents])

  React.useEffect(() => {
    setFavoriteStreamerIds(initialFavoriteIds)
  }, [initialFavoriteIds])

  const q = searchParams.get('q') || ''
  const [selectedCats, setSelectedCats] = React.useState<string[]>(CATEGORY_LIST.map(c => c.id))
  const [selectedPlatform, setSelectedPlatform] = React.useState<PlatformFilterValue>("all")

  // 모바일 필터 시트 상태
  const [isFilterSheetOpen, setIsFilterSheetOpen] = React.useState(false)
  const [tempSelectedCats, setTempSelectedCats] = React.useState<string[]>(selectedCats)
  const [tempSelectedPlatform, setTempSelectedPlatform] = React.useState<PlatformFilterValue>("all")

  const [isDetailOpen, setIsDetailOpen] = React.useState(false)
  const [selectedEvent, setSelectedEvent] = React.useState<Schedule | null>(null)
  const [isSpeedDialOpen, setIsSpeedDialOpen] = React.useState(false)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = React.useState(false)
  const isOverlayOpen = useIsOverlayOpen()

  const dayLiveTargets = React.useMemo(
    () =>
      initialView === "day"
        ? events.map((e) => ({
            platform: detectPlatform(
              e.streamers?.channel_url,
              e.streamers?.channel_id,
              e.streamers?.platform
            ),
            channelId: e.streamers?.channel_id,
            channelHandle: e.streamers?.channel_handle,
          }))
        : [],
    [events, initialView]
  )
  const { isChannelLive } = useLiveStatus(dayLiveTargets, initialView === "day")

  const handleEventClick = (event: HomeSchedule) => {
    setSelectedEvent(event as unknown as Schedule)
    setIsDetailOpen(true)
  }

  // 전역 리스너는 순수 낙관적 업데이트용으로만 남김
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
              newEvents[idx] = { ...newEvents[idx], ...u } as HomeSchedule;
            }
          } else if (detail.action === 'delete' && detail.scheduleId) {
            newEvents = newEvents.filter(ev => ev.id !== detail.scheduleId);
          }
          return newEvents;
        });
        // 강제 서버 갱신
        startTransition(() => {
          router.refresh();
        });
      }
    };
    const handleFavUpdate = () => {
      startTransition(() => {
        router.refresh();
      });
    };

    window.addEventListener("schedulesUpdated", handleUpdate)
    window.addEventListener("favoritesUpdated", handleFavUpdate)
    return () => {
      window.removeEventListener("schedulesUpdated", handleUpdate)
      window.removeEventListener("favoritesUpdated", handleFavUpdate)
    }
  }, [router])

  const getDayEvents = (targetDateKey: string) => {
    return events.filter((e: HomeSchedule) => {
      if (getKstDateKey(e.start_time) !== targetDateKey) return false;
      if (!e.categories || !e.categories.some((cat: string) => selectedCats.includes(cat))) return false;
      if (selectedPlatform !== "all") {
        const eventPlatform = detectPlatform(
          e.streamers?.channel_url,
          e.streamers?.channel_id,
          e.streamers?.platform
        ) || "chzzk";
        if (eventPlatform !== selectedPlatform) return false;
      }
      if (q && !e.title.toLowerCase().includes(q.toLowerCase()) && !e.streamer.toLowerCase().includes(q.toLowerCase())) return false;
      if (initialScope === 'favorites' && (!e.streamer_id || !favoriteStreamerIds.includes(e.streamer_id))) return false;
      return true;
    });
  }

  const updateUrlParam = (key: string, value: string, additionalParams?: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set(key, value)
    if (additionalParams) {
      Object.entries(additionalParams).forEach(([k, v]) => params.set(k, v))
    }
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`, { scroll: false })
    })
  }

  const handleFavoritesScope = () => {
    if (!user) {
      if (window.confirm("로그인이 필요한 서비스입니다. 로그인 하시겠습니까?")) {
        router.push("/login");
      }
      return;
    }
    updateUrlParam('scope', 'favorites');
  };

  const goPrev = () => {
    const nextDateKey =
      initialView === 'month'
        ? addKstMonths(initialDateKey, -1)
        : addKstDays(initialDateKey, -1)
    updateUrlParam('date', nextDateKey)
  }

  const goNext = () => {
    const nextDateKey =
      initialView === 'month'
        ? addKstMonths(initialDateKey, 1)
        : addKstDays(initialDateKey, 1)
    updateUrlParam('date', nextDateKey)
  }

  const goToday = () => {
    updateUrlParam('date', getKstDateKey(new Date()))
  }

  const monthCells = React.useMemo(
    () => (initialView === 'month' ? getKstMonthGrid(initialDateKey) : []),
    [initialView, initialDateKey]
  )

  // 모바일 필터 시트 열기 — history 상태 연동으로 뒤로가기 시 시트 닫기 지원
  const openFilterSheet = () => {
    setTempSelectedCats([...selectedCats])
    setTempSelectedPlatform(selectedPlatform)
    setIsFilterSheetOpen(true)
    // Sheet 오픈 시 히스토리 스택에 상태 추가
    window.history.pushState({ filterSheetOpen: true }, '')
  }

  // Sheet가 닫힐 때(바깥 탭, X 버튼 등 onOpenChange) 히스토리 정리
  const handleFilterSheetChange = (open: boolean) => {
    if (!open && isFilterSheetOpen) {
      // 뒤로가기가 아닌 다른 방법으로 닫힌 경우, 추가된 히스토리 엔트리 제거
      if (window.history.state?.filterSheetOpen) {
        window.history.back()
      }
    }
    setIsFilterSheetOpen(open)
  }

  // popstate 이벤트 리스너: 뒤로가기 시 Sheet 닫기
  React.useEffect(() => {
    const handlePopState = () => {
      if (isFilterSheetOpen) {
        setIsFilterSheetOpen(false)
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [isFilterSheetOpen])

  // 모바일 필터 적용
  const applyMobileFilter = () => {
    setSelectedCats(tempSelectedCats)
    setSelectedPlatform(tempSelectedPlatform)
    setIsFilterSheetOpen(false)
  }

  // 모바일 필터 초기화
  const resetMobileFilter = () => {
    setTempSelectedCats(CATEGORY_LIST.map(c => c.id))
    setTempSelectedPlatform("all")
  }

  const activeFilterCount = selectedCats.length
  const totalFilterCount = CATEGORY_LIST.length
  const isAllSelected = activeFilterCount === totalFilterCount && selectedPlatform === "all"

  // 공통 필터 UI 렌더링 함수
  const renderFilterContent = (
    cats: string[],
    setCats: React.Dispatch<React.SetStateAction<string[]>>,
    platformVal: PlatformFilterValue,
    setPlatformVal: React.Dispatch<React.SetStateAction<PlatformFilterValue>>,
    isMobile = false
  ) => (
    <>
      <div>
        <div className={cn("flex bg-muted/60 p-1 rounded-lg", isMobile && "mb-4")}>
          <Button variant="ghost" size="sm" className={`flex-1 text-[11px] sm:text-xs h-7 sm:h-8 ${initialScope === 'all' ? 'bg-foreground shadow-sm text-background font-bold hover:bg-foreground/90 hover:text-background' : 'text-muted-foreground hover:text-foreground/80'}`} onClick={() => updateUrlParam('scope', 'all')}>전체</Button>
          <Button variant="ghost" size="sm" className={`flex-1 text-[11px] sm:text-xs h-7 sm:h-8 ${initialScope === 'favorites' ? 'bg-foreground shadow-sm text-background font-bold hover:bg-foreground/90 hover:text-background' : 'text-muted-foreground hover:text-foreground/80'}`} onClick={handleFavoritesScope}>즐겨찾기</Button>
        </div>
      </div>

      <div>
        <PlatformFilterChips
          value={platformVal}
          onChange={setPlatformVal}
          size={isMobile ? "md" : "sm"}
          widthMode="full"
        />
      </div>
      
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-[13px] font-semibold tracking-tight text-foreground/90">카테고리</h3>
          <div className="flex items-center gap-2 md:gap-1.5">
            <Button variant="ghost" size="sm" className={cn("bg-muted/50 rounded-md hover:bg-muted font-medium text-foreground/80", isMobile ? "h-9 px-4 text-[13px]" : "h-9 md:h-6 px-4 md:px-2 text-[13px] md:text-[11px]")} onClick={() => setCats(CATEGORY_LIST.map(c => c.id))}>전체 선택</Button>
            <Button variant="ghost" size="sm" className={cn("bg-muted/50 rounded-md hover:bg-muted font-medium text-foreground/80", isMobile ? "h-9 px-4 text-[13px]" : "h-9 md:h-6 px-4 md:px-2 text-[13px] md:text-[11px]")} onClick={() => setCats([])}>해제</Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {CATEGORY_LIST.map((cat) => {
            const isSelected = cats.includes(cat.id);
            return (
              <div 
                key={cat.id} 
                className={cn(
                  "flex items-center gap-1.5 px-3 rounded-full border text-xs font-semibold cursor-pointer transition-colors leading-none shrink-0",
                  isMobile ? "h-[36px]" : "h-[28px]",
                  isSelected ? "border-primary bg-primary/10 text-primary" : "border-border/60 bg-background text-muted-foreground hover:bg-muted/50"
                )}
                onClick={() => {
                    if (isSelected) setCats(prev => prev.filter(c => c !== cat.id))
                    else setCats(prev => [...prev, cat.id])
                }}
              >
                <span className={cn("w-1.5 h-1.5 rounded-full", cat.color)} />
                {cat.label}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )

  return (
    <PageContainer className="min-h-[calc(100vh-3.5rem)] lg:min-h-screen bg-background lg:py-4 flex flex-col lg:flex-row gap-4 lg:gap-5 items-start pb-20 lg:pb-6">
      {/* Left Sidebar Filter — 데스크톱: sticky, 모바일: hidden */}
      <Card className="hidden lg:flex w-full lg:w-56 xl:w-64 flex-col shrink-0 border-border/50 h-fit lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:rounded-[12px]">
        <div className="p-3 md:p-3.5 flex flex-col gap-4 flex-1">
          {renderFilterContent(selectedCats, setSelectedCats, selectedPlatform, setSelectedPlatform)}
        </div>

      </Card>

      {/* 모바일 필터 Bottom Sheet */}
      <Sheet open={isFilterSheetOpen} onOpenChange={handleFilterSheetChange}>
        <SheetContent side="bottom" showCloseButton={false} className="rounded-t-2xl max-h-[85vh] flex flex-col">
          <SheetHeader className="pb-2 border-b">
            <SheetTitle className="text-base">필터 설정</SheetTitle>
            <SheetDescription className="sr-only">캘린더 카테고리 필터를 설정합니다</SheetDescription>
          </SheetHeader>
          
          <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-5">
            {renderFilterContent(tempSelectedCats, setTempSelectedCats, tempSelectedPlatform, setTempSelectedPlatform, true)}
          </div>

          {/* 하단 고정 버튼 */}
          <div className="shrink-0 flex items-center gap-3 px-4 py-4 border-t bg-background" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>
            <Button variant="outline" className="flex-1 h-11" onClick={resetMobileFilter}>
              초기화
            </Button>
            <Button className="flex-1 h-11 font-bold" onClick={applyMobileFilter}>
              적용
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Main Calendar Area */}
      <Card className="flex-1 w-full lg:w-auto border-border/50 flex flex-col min-w-0 bg-card overflow-hidden rounded-none border-x-0 lg:border-x lg:rounded-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b px-3 py-2.5 md:px-4 md:py-3 gap-2 bg-muted/5 shrink-0">
          <div className={cn(
            "flex items-center md:gap-4 w-full sm:w-auto",
            initialView === 'month' ? "gap-3" : "gap-2 sm:gap-3"
          )}>
            {/* 일간 제목은 연도까지 포함해 월간보다 길어서, 390px에서도 이동 버튼과 한 줄에 들어가도록 모바일 글자 크기를 줄인다. */}
            <h2 className={cn(
              "md:text-[30px] font-bold tracking-tight shrink-0 whitespace-nowrap flex items-center gap-1 md:gap-2",
              initialView === 'month' ? "text-[26px]" : "text-[22px]"
            )}>
              {/* 날짜가 바뀌어도 이동 버튼 위치가 흔들리지 않도록 가장 긴 제목 기준 최소 폭을 둔다. */}
              <div className={cn(
                "tabular-nums text-left",
                initialView === 'month' ? "w-[150px] md:w-[175px]" : "min-w-[180px] md:min-w-[245px]"
              )}>
                {initialView === 'month' ? formatKstYearMonth(initialDateKey) : formatKstYearMonthDayKorean(initialDateKey)}
              </div>
            </h2>
            <div className="flex items-center bg-muted/50 rounded-full p-0.5">
              <Button variant="ghost" size="icon" className="h-6.5 w-6.5 md:h-7 md:w-7 rounded-full" onClick={goPrev} disabled={isPending}><ChevronLeft className="h-4 w-4 md:h-5 md:w-5" /></Button>
              <Button variant="ghost" size="sm" className="h-6.5 md:h-7 px-2.5 md:px-3 text-[11px] md:text-xs" onClick={goToday} disabled={isPending}>오늘</Button>
              <Button variant="ghost" size="icon" className="h-6.5 w-6.5 md:h-7 md:w-7 rounded-full" onClick={goNext} disabled={isPending}><ChevronRight className="h-4 w-4 md:h-5 md:w-5" /></Button>
            </div>
            <div className="w-5 h-5 flex items-center justify-center shrink-0 ml-auto sm:ml-0">
              <Loader2 className={cn("w-4 h-4 md:w-5 md:h-5 text-muted-foreground animate-spin transition-opacity", isPending ? "opacity-100" : "opacity-0")} />
            </div>
          </div>
          <div className="flex items-center bg-muted/60 p-0.5 rounded-full w-full sm:w-auto">
            <Button disabled={isPending} variant="ghost" size="sm" className={`flex-1 sm:flex-none h-6.5 rounded-full px-3 text-[11px] ${initialView === 'month' ? 'bg-foreground shadow-sm text-background font-bold hover:bg-foreground/90 hover:text-background' : 'text-muted-foreground hover:text-foreground/80'}`} onClick={() => updateUrlParam('view', 'month')}>
              <Grid className="w-3 h-3 mr-1.5" />
              월간
            </Button>
            <Button disabled={isPending} variant="ghost" size="sm" className={`flex-1 sm:flex-none h-6.5 rounded-full px-3 text-[11px] ${initialView === 'day' ? 'bg-foreground shadow-sm text-background font-bold hover:bg-foreground/90 hover:text-background' : 'text-muted-foreground hover:text-foreground/80'}`} onClick={() => updateUrlParam('view', 'day')}>
              <List className="w-3 h-3 mr-1.5" />
              일간
            </Button>
          </div>
        </div>



        <CardContent className="flex-1 p-0 flex flex-col relative h-[500px] lg:h-auto min-h-[500px]">
          {/* Calendar Header Row */}
          <div className={`grid ${initialView === 'day' ? 'grid-cols-1' : 'grid-cols-7'} border-b h-8.5 bg-muted/5 z-10 shrink-0 px-2 sm:px-4`}>
            {initialView === 'day' ? (
              <div className="flex justify-between items-center text-xs font-semibold px-2 border-r last:border-0">
                <span className="text-muted-foreground">{formatKstDotMonthDayWithWeekday(initialDateKey)}</span>
                {initialDateKey === activeTodayKey && (
                  <span className="text-primary tracking-tighter bg-primary/10 px-2 py-0.5 rounded-full">TODAY</span>
                )}
              </div>
            ) : (
              ['일', '월', '화', '수', '목', '금', '토'].map((day, idx) => (
                <div key={day} className={`flex items-center justify-center text-[11px] md:text-xs font-semibold border-r last:border-0 ${idx === 0 ? 'text-red-500' : idx === 6 ? 'text-blue-500' : 'text-muted-foreground'}`}>
                  {day}
                </div>
              ))
            )}
          </div>
          
          {/* Calendar Cells */}
          <div className={cn(
            "px-2 sm:px-4 flex-1 transition-opacity duration-300",
            isPending && "opacity-80",
            initialView === 'month'
              ? monthCells.length > 35
                ? "grid grid-cols-7 grid-rows-6"
                : "grid grid-cols-7 grid-rows-5"
              : "flex flex-col overflow-y-auto"
          )}>
             {initialView === 'month' ? (
               monthCells.map((cell) => {
                 const isToday = cell.dateKey === activeTodayKey;
                 const isCurrentMonth = cell.isCurrentMonth;

                 return (
                   <div key={cell.dateKey} className={`border-r border-b flex flex-col overflow-hidden transition-colors ${!isCurrentMonth ? 'bg-muted/10 opacity-70' : 'bg-background hover:bg-muted/5'} ${isToday ? 'bg-primary/5 hover:bg-primary/10' : ''}`}>
                      <div className="flex justify-between items-center px-1 py-0.5 md:px-1.5 md:py-1 shrink-0 border-b border-border/30">
                        <div className={`text-[11px] md:text-xs inline-flex h-4 w-4 md:h-5 md:w-5 items-center justify-center rounded-sm ${isToday ? 'bg-primary text-primary-foreground font-bold' : 'text-foreground/70 font-medium'} ${cell.weekday === 0 && !isToday ? 'text-red-500' : ''} ${cell.weekday === 6 && !isToday ? 'text-blue-500' : ''}`}>
                          {cell.day}
                        </div>
                      </div>
                      
                      <div className="flex-1 flex flex-col gap-[2px] mt-0.5 p-0.5">
                        {(() => {
                          const dayEvents = getDayEvents(cell.dateKey);
                          const maxVisible = 8;
                          const displayEvents = dayEvents.slice(0, maxVisible);
                          const overflowCount = Math.max(0, dayEvents.length - maxVisible);
                          
                          return (
                            <>
                              <div className="hidden sm:flex flex-col gap-[2px]">
                                {displayEvents.map(event => {
                                  return (
                                    <div 
                                      key={event.id}
                                      className="group flex items-center gap-1.5 hover:bg-muted/50 px-1 py-[2px] rounded-[3px] cursor-pointer"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleEventClick(event);
                                      }}
                                    >
                                      <div className="w-1.5 h-1.5 flex flex-row overflow-hidden rounded-full flex-shrink-0">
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
                                      <span className="font-semibold text-[10px] sm:text-[11px] text-foreground/80 leading-tight truncate group-hover:text-primary transition-colors">
                                        {event.streamer}
                                      </span>
                                    </div>
                                  )
                                })}
                                {overflowCount > 0 && (
                                <div className="mt-auto pt-[3px]">
                                  <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    className="h-5 text-[10px] text-foreground/80 hover:text-foreground hover:bg-muted/50 hover:underline w-full justify-start px-1 py-0 rounded-[3px] font-semibold"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        updateUrlParam('view', 'day', { date: cell.dateKey });
                                      }}
                                    >
                                      + {overflowCount}개 더 보기
                                    </Button>
                                  </div>
                                )}
                              </div>

                              {dayEvents.length > 0 && (
                                <div className="flex sm:hidden flex-col items-center justify-center p-1" onClick={(e) => {
                                  e.stopPropagation();
                                  updateUrlParam('view', 'day', { date: cell.dateKey });
                                }}>
                                  <span className="text-[9px] font-bold bg-muted/80 text-muted-foreground px-1.5 py-0.5 rounded-md mt-0.5">{dayEvents.length}개</span>
                                </div>
                              )}
                            </>
                          )
                        })()}
                      </div>
                   </div>
                 )
               })
             ) : (
               <div className="flex-1 flex flex-col gap-2 py-2 pb-6 sm:pb-3">
                 {(() => {
                   const dayEvents = getDayEvents(initialDateKey);
                   if (dayEvents.length === 0) {
                     return (
                       <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground h-[300px]">
                         <span className="text-sm font-medium mb-1">등록된 일정이 없습니다</span>
                         <span className="text-xs text-muted-foreground/70 mb-4">새로운 일정을 추가하거나 다른 날짜를 선택해보세요.</span>
                       </div>
                     );
                   }

                   return dayEvents.map(event => {
                     const eventTimeMs = parseDateInputMs(event.start_time) ?? 0;
                     const diffMinutes = (eventTimeMs - nowMs) / 60000;
                     const isUpNext = event.status !== "canceled" && diffMinutes > 0 && diffMinutes <= 60 && !event.is_all_day;

                     return (
                       <div 
                         key={event.id}
                         className={cn(
                           "group flex flex-col gap-1 p-3 rounded-lg border border-border/60 bg-card hover:border-primary/50 hover:bg-muted/30 transition-all cursor-pointer relative shrink-0",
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
                         
                         <div className="flex items-start gap-3 pl-2 w-full min-w-0">
                           <div className={cn(
                             "flex items-start text-[13px] md:text-sm font-semibold shrink-0 pt-[1px] w-[48px] md:w-[56px] whitespace-nowrap",
                             isUpNext ? "text-primary font-bold" : "text-foreground/80"
                           )}>
                               {event.is_all_day ? "종일" : formatKstTime(event.start_time)}
                            </div>

                            <div className="shrink-0 pt-0.5">
                              <Avatar className="h-7 w-7 border">
                                <AvatarImage src={event.streamers?.image_url || undefined} alt={event.streamer} />
                                <AvatarFallback className="text-[10px]">{event.streamer[0]}</AvatarFallback>
                              </Avatar>
                            </div>

                           <div className="flex-1 min-w-0 flex flex-col">
                             <div className="flex items-center justify-between gap-2">
                               <div className={cn(
                                 "text-[14px] md:text-[15px] font-bold min-w-0 group-hover:text-primary transition-colors leading-snug flex items-center gap-1",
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
                               <div className="flex items-center gap-1 shrink-0">
                                 {isUpNext && (
                                   <span className="shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-sm font-semibold tracking-tight bg-amber-100/50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300">
                                     곧 시작
                                   </span>
                                 )}
                                 {(event.status === "changed" || event.status === "canceled") && (
                                   <span className={cn(
                                     "text-[10px] px-1.5 py-0.5 rounded-sm font-medium shrink-0",
                                     event.status === "changed" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                                   )}>
                                     {event.status === "changed" ? "변경" : "취소"}
                                   </span>
                                 )}
                               </div>
                             </div>
                             <div className="text-[12px] md:text-[13px] text-muted-foreground truncate w-full mt-[1px]">
                               {event.title}
                             </div>
                           </div>
                         </div>
                       </div>
                     )
                   })
                 })()}
               </div>
             )}
          </div>
        </CardContent>
      </Card>
      
      <ScheduleDetailDrawer 
        open={isDetailOpen} 
        onOpenChange={setIsDetailOpen} 
        schedule={selectedEvent}
      />

      {/* 모바일 Speed Dial FAB — 일정 추가 + 필터 */}
      <div className={`fixed z-[100] lg:hidden ${isOverlayOpen ? 'hidden' : 'flex'} flex-col items-end gap-3`}
        style={{ 
          bottom: 'calc(1.5rem + env(safe-area-inset-bottom))', 
          right: 'calc(1.5rem + env(safe-area-inset-right))' 
        }}
      >
        {/* Speed Dial 확장 액션들 */}
        <div className={`flex flex-col items-end gap-2.5 transition-all duration-200 ${isSpeedDialOpen ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-4 pointer-events-none'}`}>
          {/* 일정 추가 버튼 */}
          <button
            type="button"
            className="flex items-center gap-2.5 h-11 pl-4 pr-3 rounded-full bg-card border border-border/60 shadow-lg text-sm font-semibold text-foreground hover:bg-muted/50 transition-colors active:scale-95"
            onClick={() => {
              setIsSpeedDialOpen(false)
              if (!user) {
                if (window.confirm("로그인이 필요한 서비스입니다. 로그인 하시겠습니까?")) {
                  router.push("/login")
                }
                return
              }
              // CreateScheduleDialog 내부 open 상태로 전달
              setIsCreateDialogOpen(true)
            }}
          >
            <span>일정 추가</span>
            <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center">
              <Plus className="h-4 w-4 text-primary-foreground" />
            </div>
          </button>

          {/* 필터 버튼 */}
          <button
            type="button"
            className="flex items-center gap-2.5 h-11 pl-4 pr-3 rounded-full bg-card border border-border/60 shadow-lg text-sm font-semibold text-foreground hover:bg-muted/50 transition-colors active:scale-95"
            onClick={() => {
              setIsSpeedDialOpen(false)
              openFilterSheet()
            }}
          >
            <span>필터{!isAllSelected ? ` (${activeFilterCount})` : ''}</span>
            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
            </div>
          </button>
        </div>

        {/* 메인 FAB 버튼 */}
        <button
          type="button"
          aria-label="빠른 메뉴"
          className={`h-14 w-14 rounded-full shadow-lg flex items-center justify-center transition-all duration-200 active:scale-95 ${isSpeedDialOpen ? 'bg-muted-foreground' : 'bg-primary'}`}
          onClick={() => setIsSpeedDialOpen(prev => !prev)}
        >
          <div className={`transition-transform duration-200 ${isSpeedDialOpen ? 'rotate-45' : ''}`}>
            <Plus className={`h-6 w-6 ${isSpeedDialOpen ? 'text-background' : 'text-primary-foreground'}`} />
          </div>
        </button>
      </div>

      {/* Speed Dial 배경 오버레이 */}
      {isSpeedDialOpen && (
        <div 
          className="fixed inset-0 z-[99] bg-black/20 lg:hidden" 
          onClick={() => setIsSpeedDialOpen(false)} 
        />
      )}

      {/* Speed Dial에서 열리는 일정 추가 다이얼로그 (모바일) */}
      <CreateScheduleDialog 
        hideTrigger={true}
        externalOpen={isCreateDialogOpen} 
        onExternalOpenChange={setIsCreateDialogOpen} 
      />
    </PageContainer>
  )
}
