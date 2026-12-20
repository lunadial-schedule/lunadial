import * as React from "react"
import { CalendarClient } from "./calendar-client"
import { getCachedCalendarMonthSchedules, getCachedCalendarDaySchedules } from "@/lib/calendar-data"
import { getFavoriteStreamerIdsByUserId } from "@/app/actions/schedules"
import { getServerUser } from "@/lib/auth/server-user"
import { addKstDays, getKstDateKey, getKstMonthKey, parseKstDateKey } from "@/lib/kst-date"


export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams;
  
  const scope = (typeof sp.scope === 'string' ? sp.scope : 'all') as 'all' | 'favorites';
  const rawView = typeof sp.view === 'string' ? sp.view : null;
  const rawDate = typeof sp.date === 'string' ? sp.date : null;

  const now = new Date();
  const todayKey = getKstDateKey(now);
  const initialNowIso = now.toISOString();

  // 유효한 "YYYY-MM-DD" 또는 ISO 날짜 파라미터가 아니면 KST 오늘 날짜로 폴백한다.
  const parsedRawDateKey = rawDate
    ? parseKstDateKey(rawDate)
      ? rawDate.trim()
      : getKstDateKey(rawDate)
    : "";
  const dateKey = parsedRawDateKey || todayKey;

  // 데스크톱/서버의 기본 뷰를 'month'로 설정. 
  // (모바일일 경우 CSR에서 'day'로 router.replace 가 수행될 수 있음)
  const view = (rawView === 'day' || rawView === 'month') ? rawView : (rawView === 'week' ? 'day' : 'month');

  let initialEvents = [];
  
  // 매 요청마다 타이머 이름이 고유하게 생성 (중복 방지)
  const timerLabel = `Calendar_Server_Initial_Data_${crypto.randomUUID().slice(0, 5)}`;
  console.time(timerLabel);
  if (view === 'month') {
    const monthStr = getKstMonthKey(dateKey);
    const res = await getCachedCalendarMonthSchedules(monthStr);
    initialEvents = res.data || [];
  } else {
    const dayStr = dateKey;
    
    // Server Prefetch for day view
    // (서버에서 페이지를 그릴 때 이전, 다음 날짜 캐시도 채워두기 위해 비동기로 호출)
    const prevDayStr = addKstDays(dateKey, -1);
    const nextDayStr = addKstDays(dateKey, 1);
    getCachedCalendarDaySchedules(prevDayStr).catch(() => {});
    getCachedCalendarDaySchedules(nextDayStr).catch(() => {});

    const res = await getCachedCalendarDaySchedules(dayStr);
    initialEvents = res.data || [];
  }
  console.timeEnd(timerLabel);

  // 즐겨찾기 필터 모드일 경우 로그인 유저의 즐겨찾기 ID 목록을 서버에서 미리 주입
  let initialFavoriteIds: string[] = [];
  if (scope === 'favorites') {
    const user = await getServerUser();
    if (user) {
      initialFavoriteIds = await getFavoriteStreamerIdsByUserId(user.id);
    }
  }

  return (
    <CalendarClient 
      initialEvents={initialEvents}
      initialFavoriteIds={initialFavoriteIds}
      initialDateKey={dateKey}
      todayKey={todayKey}
      initialNowIso={initialNowIso}
      initialView={view}
      initialScope={scope}

    />
  )
}
