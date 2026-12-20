import { cache } from "react";
import { unstable_cache } from "next/cache";
import { addKstDays, getKstDateKey, getKstDayBoundsIso } from "@/lib/kst-date";
import { getHomeSchedules } from "@/app/actions/schedules";

// unstable_cache는 서버 전체 공유 캐시이므로, KST 날짜 문자열을 키로 사용
const getCachedSchedulesData = unstable_cache(
  async (dateStr: string) => {
    // KST 기준 -3일 ~ +3일 범위를 UTC 경계로 변환해 조회
    const startBounds = getKstDayBoundsIso(addKstDays(dateStr, -3));
    const endBounds = getKstDayBoundsIso(addKstDays(dateStr, 3));
    if (!startBounds || !endBounds) {
      return [];
    }

    const schedulesRes = await getHomeSchedules(
      new Date(startBounds.startIso),
      new Date(endBounds.endIso)
    );
    return schedulesRes.data ?? [];
  },
  ['home-schedules-cache'],
  { revalidate: 60, tags: ['home-schedules'] }
);

/**
 * 대시보드(메인 페이지) 일정 데이터를 가져온다.
 *
 * React cache를 사용하여 같은 렌더링 사이클 내에서
 * TodayScheduleSection, UpNextSection이 중복 호출해도 DB 쿼리는 1회만,
 * 나아가 unstable_cache를 통해 최대 60초간 전역 캐시를 타게 되어 DB 쿼리 부하가 최소화된다.
 */
export const getCachedSchedules = cache(async () => {
  const now = new Date();
  const dateStr = getKstDateKey(now);

  // 매 요청마다 타이머 이름이 고유하게 생성 (중복 방지)
  const timerLabel = `Dashboard_unstable_cache_overhead_${Math.random().toString(36).slice(2, 7)}`;
  console.time(timerLabel);
  const schedules = await getCachedSchedulesData(dateStr);
  console.timeEnd(timerLabel);

  return {
    schedules,
    now,
    todayKey: dateStr,
    nowIso: now.toISOString(),
  };
});
