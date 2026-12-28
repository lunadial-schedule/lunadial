/**
 * 자정이 지나 "오늘"이 바뀌었을 때 홈에서 보여줄 날짜를 정한다.
 * 오늘을 보고 있던 경우에만 새 오늘로 따라가고, 다른 날짜로 옮겨 둔 경우에는 그대로 둔다.
 */
export function followTodayKey(currentKey: string, prevTodayKey: string, nextTodayKey: string): string {
  return currentKey === prevTodayKey ? nextTodayKey : currentKey;
}

/** 아직 시작하지 않은 일정만 남긴다. */
export function filterNotStarted<T extends { start_time: string }>(events: T[], nowMs: number): T[] {
  return events.filter((event) => Date.parse(event.start_time) > nowMs);
}
