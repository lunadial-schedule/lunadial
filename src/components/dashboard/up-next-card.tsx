"use client"

/**
 * 곧 시작 카드 — 다음 방송 예정 일정 표시
 *
 * 서버에서 전달받은 초기 데이터(initialEvents)로 즉시 렌더하고,
 * 미리 생성된 페이지가 오래됐을 수 있으므로 마운트 후 1회 다시 조회한다.
 */;

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { parseISO, isAfter, addHours, formatDistanceStrict } from "date-fns";
import { ko } from "date-fns/locale";
import { formatKstTime, parseDateInputMs } from "@/lib/kst-date";
import { filterNotStarted } from "@/lib/home-schedule";
import Link from "next/link";
import type { HomeSchedule } from "@/app/actions/schedules";
import { ScheduleDetailDrawer } from "@/components/schedule-detail-drawer";
import { CATEGORY_LIST } from "@/config/categories";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { PlatformBadge } from "@/components/ui/platform-badge";
import { LiveIndicator } from "@/components/ui/live-indicator";
import { useLiveStatus } from "@/hooks/use-live-status";
import { detectPlatform } from "@/lib/platform";
import { cn } from "@/lib/utils";
import type { Schedule } from "@/app/actions/schedules";

interface UpNextCardProps {
  initialEvents?: HomeSchedule[];
  initialNowIso?: string;
}

export function UpNextCard({ initialEvents = [], initialNowIso }: UpNextCardProps) {
  const [events, setEvents] = React.useState<HomeSchedule[]>(initialEvents);
  const [isLoading, setIsLoading] = React.useState(initialEvents.length === 0 ? false : false);
  const [isDetailOpen, setIsDetailOpen] = React.useState(false);
  const [selectedEvent, setSelectedEvent] = React.useState<Schedule | null>(null);
  const [nowMs, setNowMs] = React.useState(
    () => (initialNowIso ? parseDateInputMs(initialNowIso) ?? Date.now() : Date.now())
  );

  // SSR과 초기 하이드레이션의 상대시간 텍스트를 일치시킨 뒤 마운트 후 실시간 갱신한다.
  React.useEffect(() => {
    const syncClock = () => setNowMs(Date.now());
    syncClock();
    const timer = setInterval(syncClock, 60_000);
    return () => clearInterval(timer);
  }, []);

  const liveTargets = React.useMemo(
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
  const { isChannelLive } = useLiveStatus(liveTargets);

  const handleEventClick = (event: HomeSchedule) => {
    setSelectedEvent(event as unknown as Schedule);
    setIsDetailOpen(true);
  };

  const lastRequestIdRef = React.useRef(0);

  React.useEffect(() => {
    const loadUpcoming = async (canceled: "include" | "exclude") => {
      const requestId = ++lastRequestIdRef.current;
      try {
        const { getHomeSchedules } = await import("@/app/actions/schedules");
        const now = new Date();
        const { data } = await getHomeSchedules(now, addHours(now, 24));
        if (!data || requestId !== lastRequestIdRef.current) return;
        const upcoming = data.filter(e => isAfter(parseISO(e.start_time), now) && (canceled === "include" || e.status !== "canceled")).slice(0, 10);
        setEvents(upcoming);
      } catch (e) {
        console.error("[UpNextCard] Load Error:", e);
      }
    };

    // 서버 초기 목록(취소 일정 포함)과 같은 기준으로 다시 조회해 화면 구성이 달라지지 않게 한다
    loadUpcoming("include");

    const handleUpdate = () => loadUpcoming("exclude");
    window.addEventListener("schedulesUpdated", handleUpdate);
    return () => window.removeEventListener("schedulesUpdated", handleUpdate);
  }, []);

  // 재조회가 끝나기 전이나 실패한 경우에도 이미 시작한 일정이 보이지 않게 한다
  const visibleEvents = filterNotStarted(events, nowMs);

  return (
    <>
      <Card className="flex flex-col border-border/50 bg-card overflow-hidden lg:h-[810px]">
        <CardHeader className="h-10 px-3 py-1.5 flex flex-row items-center justify-between border-b shrink-0 space-y-0">
          <CardTitle className="text-[15px] font-bold flex items-center gap-1.5 m-0 hover:text-primary transition-colors cursor-pointer" onClick={() => window.location.href = "/calendar"}>
            <Clock className="h-4 w-4 text-primary" />
            곧 시작
          </CardTitle>
          <Badge variant="secondary" className="text-[10px] px-1.5 h-4.5 font-medium whitespace-nowrap flex items-center m-0">다음 방송 예정</Badge>
        </CardHeader>
        <CardContent className="p-0 flex-1 flex flex-col min-h-0">
          {isLoading ? (
            <div className="flex-1 flex items-center justify-center p-4 text-center text-xs text-muted-foreground animate-pulse">
              일정을 불러오는 중입니다...
            </div>
          ) : visibleEvents.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-muted/5">
              <span className="text-sm font-medium text-muted-foreground mb-1">다가오는 일정이 없습니다</span>
              <span className="text-[11px] text-muted-foreground/70 mb-4">현재로부터 24시간 이내에 예정된 일정이 없어요.</span>
              <Button variant="outline" size="sm" asChild className="h-8 text-xs rounded-md">
                <Link href="/calendar">전체 캘린더 보기</Link>
              </Button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col p-2.5 md:p-3 gap-1.5 min-h-0">
              {visibleEvents.map((event) => {
                const startMs = parseDateInputMs(event.start_time) ?? 0;
                const isWithinOneHour =
                  event.status !== "canceled" &&
                  startMs > nowMs &&
                  startMs < nowMs + 60 * 60 * 1000;
                return (
                  <div 
                    key={event.id} 
                    className={cn(
                      "group flex items-center px-3 py-2 rounded-xl border border-border/60 hover:bg-muted/30 hover:border-primary/50 transition-all cursor-pointer relative shrink-0 min-h-[50px]",
                      isWithinOneHour ? "bg-amber-500/5 dark:bg-amber-500/10" : "bg-card"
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
                    
                    <div className="w-[56px] shrink-0 flex flex-col items-start justify-center pr-2 pl-1 border-r border-border/50">
                      <span className={cn(
                        "text-[13px] font-bold",
                        isWithinOneHour ? 'text-primary' : 'text-foreground'
                      )}>
                        {event.is_all_day ? "종일" : formatKstTime(event.start_time)}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-center gap-[2px] pl-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={cn(
                          "font-bold text-sm min-w-0 group-hover:text-primary transition-colors flex items-center gap-1",
                          isWithinOneHour && "text-foreground"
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
                        </span>
                        {event.status === "canceled" && <span className="bg-muted text-muted-foreground shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-sm font-medium">취소됨</span>}
                        {event.status === "changed" && <span className="bg-primary/10 text-primary shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-sm font-medium">변경됨</span>}
                        {isWithinOneHour && <span className="shrink-0 whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-sm font-semibold tracking-tight bg-amber-100/50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300">곧 시작</span>}
                      </div>
                      <span className="text-[11px] text-muted-foreground truncate flex items-center">
                        {event.title}
                      </span>
                    </div>
                    <div className="shrink-0 flex items-center justify-end h-full pl-2 min-w-[64px] text-right">
                      {!event.is_all_day ? (
                        <span className={cn(
                          "text-[11px] font-medium whitespace-nowrap",
                          isWithinOneHour ? 'text-primary' : 'text-muted-foreground'
                        )}>
                          {formatDistanceStrict(parseISO(event.start_time), new Date(nowMs), { locale: ko, addSuffix: true })}
                        </span>
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-primary transition-colors" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
        <CardFooter className="p-0 shrink-0">
          <Button variant="ghost" size="sm" asChild className="w-full h-8.5 text-xs text-muted-foreground gap-1 rounded-none border-t border-border/50 hover:bg-muted/30">
            <Link href="/calendar">
              전체 보기
              <ChevronRight className="h-3 w-3 inline-block ml-0.5" />
            </Link>
          </Button>
        </CardFooter>
      </Card>
      
      <ScheduleDetailDrawer 
        open={isDetailOpen} 
        onOpenChange={setIsDetailOpen} 
        schedule={selectedEvent}
        enableDeepLink={false}
      />
    </>
  );
}
