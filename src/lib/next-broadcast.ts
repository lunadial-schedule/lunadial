import {
  addKstDays,
  formatKstShortDate,
  formatKstTime,
  getKstDateKey,
  parseDateInputMs,
} from "@/lib/kst-date";

export interface NextBroadcastCandidate {
  id: string;
  streamer_id: string | null;
  start_time: string;
  is_all_day: boolean | null;
}

export const NO_NEXT_BROADCAST_LABEL = "예정 없음";

/**
 * "다음 방송"으로 보여줄 수 있는 일정인지 판단한다.
 * 종일 일정은 KST 00:00으로 저장되므로 시작 시각 대신 날짜로 본다: 그날(KST)이 끝날 때까지 대상이다.
 * 시간 일정은 아직 시작하지 않은 것만 대상이다.
 */
export function isNextBroadcastCandidate(
  schedule: Pick<NextBroadcastCandidate, "start_time" | "is_all_day">,
  nowMs: number
): boolean {
  const startMs = parseDateInputMs(schedule.start_time);
  if (startMs === null) return false;

  if (schedule.is_all_day) {
    const startKey = getKstDateKey(startMs);
    // "YYYY-MM-DD"는 사전순 비교가 날짜순 비교와 같다
    return startKey !== "" && startKey >= getKstDateKey(nowMs);
  }
  return startMs >= nowMs;
}

/**
 * 스트리머별로 "다음 방송" 하나를 고른다.
 * 대상 일정 중 시작 시각이 가장 이른 것을 고르므로, 오늘 종일 일정(오늘 00:00)은 오늘의 시간 일정보다 앞선다.
 * 같은 일정이 여러 번 들어와도(id 중복) 결과는 같다.
 */
export function pickNextBroadcasts<T extends NextBroadcastCandidate>(
  schedules: readonly T[],
  nowMs: number
): Map<string, T> {
  const picked = new Map<string, T>();
  for (const schedule of schedules) {
    if (!schedule.streamer_id || !isNextBroadcastCandidate(schedule, nowMs)) continue;

    const current = picked.get(schedule.streamer_id);
    if (!current || compareByStart(schedule, current) < 0) {
      picked.set(schedule.streamer_id, schedule);
    }
  }
  return picked;
}

function compareByStart(a: NextBroadcastCandidate, b: NextBroadcastCandidate): number {
  const diff = (parseDateInputMs(a.start_time) ?? Infinity) - (parseDateInputMs(b.start_time) ?? Infinity);
  if (diff !== 0) return diff;
  // 같은 시각이면 id로 정해 조회 순서와 관계없이 같은 결과를 낸다
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * 즐겨찾기 목록의 "다음 방송" 문구를 만든다. KST 기준이라 서버와 브라우저 결과가 같다.
 */
export function formatNextBroadcast(
  schedule: Pick<NextBroadcastCandidate, "start_time" | "is_all_day"> | null | undefined,
  nowMs: number
): string {
  if (!schedule) return NO_NEXT_BROADCAST_LABEL;
  // 페이지를 연 채 자정이 지나면 전날 종일 일정이 남아 있으므로 표시하지 않는다
  if (schedule.is_all_day && !isNextBroadcastCandidate(schedule, nowMs)) return NO_NEXT_BROADCAST_LABEL;

  const startMs = parseDateInputMs(schedule.start_time);
  const startKey = getKstDateKey(schedule.start_time);
  if (startMs === null || !startKey) return NO_NEXT_BROADCAST_LABEL;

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
