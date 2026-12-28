/** 일정 폼의 시작 시간 입력값("YYYY-MM-DD" 또는 "YYYY-MM-DDTHH:mm")을 다루는 순수 함수 */

const TIME_PATTERN = /T(\d{2}:\d{2})/;

/** 입력값에서 "HH:mm"을 꺼낸다. 시간이 없으면 null을 반환한다. */
export function getTimeFromInput(value: string): string | null {
  return TIME_PATTERN.exec(value)?.[1] ?? null;
}

/**
 * "하루 종일" 전환 시 이미 입력된 날짜는 그대로 두고 시간 부분만 떼거나 붙인다.
 * 날짜가 비어 있으면 임의의 날짜를 채우지 않고 빈 값을 유지한다.
 */
export function toggleAllDayInput(value: string, isAllDay: boolean, timeWhenTimed: string): string {
  const datePart = value.split("T")[0];
  if (!datePart) return "";
  return isAllDay ? datePart : `${datePart}T${timeWhenTimed}`;
}
