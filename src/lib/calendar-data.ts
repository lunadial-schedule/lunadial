import { unstable_cache } from "next/cache";
import { getCalendarMonthSchedules, getCalendarDaySchedules } from "@/app/actions/schedules";
import { addKstDays, getKstDayBoundsIso, getKstMonthGrid } from "@/lib/kst-date";

/**
 * [월간 캘린더 전역 캐시]
 * 60초 TTL을 가진 월간 뷰 전역 캐시입니다.
 * 
 * @param monthStr "yyyy-MM" 형식의 KST 월 문자열
 */
export const getCachedCalendarMonthSchedules = unstable_cache(
  async (monthStr: string) => {
    
    // 매 요청마다 타이머 이름이 고유하게 생성 (중복 방지)
    const timerLabel = `Calendar_Month_Cache_Overhead_${Math.random().toString(36).slice(2, 7)}`;
    console.time(timerLabel);
    const grid = getKstMonthGrid(monthStr);
    if (grid.length === 0) {
      console.timeEnd(timerLabel);
      return { data: [], error: null };
    }

    const firstCellKey = grid[0].dateKey;
    const lastCellKey = grid[grid.length - 1].dateKey;
    const startBounds = getKstDayBoundsIso(addKstDays(firstCellKey, -2));
    const endBounds = getKstDayBoundsIso(addKstDays(lastCellKey, 2));
    if (!startBounds || !endBounds) {
      console.timeEnd(timerLabel);
      return { data: [], error: null };
    }

    const safeStart = new Date(startBounds.startIso);
    const safeEnd = new Date(endBounds.endIso);

    const result = await getCalendarMonthSchedules(safeStart, safeEnd);
    console.timeEnd(timerLabel);
    return result;
  },
  ["calendar-month-schedules"],
  { revalidate: 60, tags: ["calendar-month"] }
);

/**
 * [일간 캘린더 전역 캐시]
 * 60초 TTL을 가진 일간 뷰 전역 캐시입니다.
 * 
 * @param dayStr "yyyy-MM-dd" 형식의 KST 일자 문자열
 */
export const getCachedCalendarDaySchedules = unstable_cache(
  async (dayStr: string) => {
    
    // 매 요청마다 타이머 이름이 고유하게 생성 (중복 방지)
    const timerLabel = `Calendar_Day_Cache_Overhead_${dayStr}_${Math.random().toString(36).slice(2, 7)}`;
    console.time(timerLabel);
    const startBounds = getKstDayBoundsIso(addKstDays(dayStr, -2));
    const endBounds = getKstDayBoundsIso(addKstDays(dayStr, 2));
    if (!startBounds || !endBounds) {
      console.timeEnd(timerLabel);
      return { data: [], error: null };
    }

    const start = new Date(startBounds.startIso);
    const end = new Date(endBounds.endIso);

    const result = await getCalendarDaySchedules(start, end);
    console.timeEnd(timerLabel);
    return result;
  },
  ["calendar-day-schedules"],
  { revalidate: 60, tags: ["calendar-day"] }
);
