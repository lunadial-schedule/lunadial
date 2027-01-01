/**
 * 한국 표준시(KST, Asia/Seoul, 고정 UTC+9) 날짜·시각 공용 유틸리티
 *
 * Vercel 서버(UTC)와 한국 브라우저(KST) 간 SSR/하이드레이션 불일치를 막기 위해
 * 런타임 로컬 타임존에 의존하지 않고 KST 오프셋 시프트 + UTC 게터(getUTC*)만 사용한다.
 * 한국은 서머타임(DST)을 시행하지 않으므로 연중 UTC+9 고정 오프셋이 정확하다.
 */

export const KST_TIME_ZONE = "Asia/Seoul" as const;
export const KST_OFFSET_HOURS = 9;
export const KST_OFFSET_MS = KST_OFFSET_HOURS * 60 * 60 * 1000;

export type DateInput = Date | string | number | null | undefined;

export interface KstDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0(일)..6(토)
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

export interface KstCalendarCell {
  dateKey: string; // "YYYY-MM-DD"
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0(일)..6(토)
  isCurrentMonth: boolean;
}

export interface KstDayBoundsIso {
  startIso: string; // KST 00:00:00.000의 UTC ISO 문자열
  endIso: string; // KST 23:59:59.999의 UTC ISO 문자열
}

const WEEKDAY_SHORT_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;
const WEEKDAY_LONG_KO = [
  "일요일",
  "월요일",
  "화요일",
  "수요일",
  "목요일",
  "금요일",
  "토요일",
] as const;

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_PATTERN = /^(\d{4})-(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isValidCalendarYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * "YYYY-MM-DD" 형식의 유효한 달력 날짜 문자열인지 검증하고 연·월·일을 반환한다.
 */
export function parseKstDateKey(
  dateKey: string | null | undefined
): { year: number; month: number; day: number } | null {
  if (!dateKey || typeof dateKey !== "string") return null;
  const trimmed = dateKey.trim();
  const match = DATE_KEY_PATTERN.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarYmd(year, month, day)) return null;

  return { year, month, day };
}

/**
 * 다양한 날짜 입력(ISO 문자열, "YYYY-MM-DD", Date, epoch ms)을 UTC epoch ms로 파싱한다.
 * 날짜 전용 문자열("YYYY-MM-DD")은 KST 자정(00:00:00+09:00)으로 해석한다.
 */
export function parseDateInputMs(input: DateInput): number | null {
  if (input === null || input === undefined) return null;

  if (input instanceof Date) {
    const ms = input.getTime();
    return Number.isNaN(ms) ? null : ms;
  }

  if (typeof input === "number") {
    return Number.isFinite(input) ? input : null;
  }

  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return null;

    // 날짜 전용 문자열은 JS 기본 파싱(UTC 자정) 대신 KST 자정으로 해석해 일관성 유지
    if (DATE_KEY_PATTERN.test(trimmed)) {
      const parsed = parseKstDateKey(trimmed);
      if (!parsed) return null;
      return Date.UTC(parsed.year, parsed.month - 1, parsed.day) - KST_OFFSET_MS;
    }

    const ms = Date.parse(trimmed);
    return Number.isNaN(ms) ? null : ms;
  }

  return null;
}

/**
 * 입력 시각의 KST 기준 연·월·일·요일·시·분·초를 반환한다.
 * 유효하지 않은 입력이면 null을 반환한다.
 */
export function getKstParts(input: DateInput): KstDateParts | null {
  const ms = parseDateInputMs(input);
  if (ms === null) return null;

  const shifted = new Date(ms + KST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

/**
 * 입력 시각을 KST 기준 "YYYY-MM-DD" 날짜 키로 변환한다.
 * 유효하지 않은 입력이면 빈 문자열("")을 반환한다.
 */
export function getKstDateKey(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/**
 * 입력 시각을 KST 기준 "YYYY-MM" 월 키로 변환한다.
 * 유효하지 않은 입력이면 빈 문자열("")을 반환한다.
 */
export function getKstMonthKey(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.year}-${pad2(parts.month)}`;
}

/**
 * 두 입력이 KST 기준으로 같은 달력 날짜인지 비교한다.
 */
export function isSameKstDay(a: DateInput, b: DateInput): boolean {
  const keyA = getKstDateKey(a);
  if (!keyA) return false;
  return keyA === getKstDateKey(b);
}

/**
 * KST 날짜 키("YYYY-MM-DD") 또는 날짜 입력에 일수를 더한 "YYYY-MM-DD"를 반환한다.
 */
export function addKstDays(input: DateInput, deltaDays: number): string {
  if (!Number.isFinite(deltaDays)) return "";
  const dateKey = getKstDateKey(input);
  const parsed = parseKstDateKey(dateKey);
  if (!parsed) return "";

  const utc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + Math.trunc(deltaDays)));
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`;
}

/**
 * KST 날짜 키("YYYY-MM-DD") 또는 날짜 입력에 월수를 더한 "YYYY-MM-DD"를 반환한다.
 * 대상 월에 해당 일이 없으면(예: 1월 31일 + 1개월) 대상 월의 마지막 날로 보정한다.
 */
export function addKstMonths(input: DateInput, deltaMonths: number): string {
  if (!Number.isFinite(deltaMonths)) return "";
  const dateKey = getKstDateKey(input);
  const parsed = parseKstDateKey(dateKey);
  if (!parsed) return "";

  const totalMonths = parsed.year * 12 + (parsed.month - 1) + Math.trunc(deltaMonths);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(parsed.day, lastDay);

  return `${targetYear}-${pad2(targetMonth)}-${pad2(targetDay)}`;
}

/** 연도를 추정할 때 지난 일정으로 인정하는 최대 일수 */
const YEAR_INFERENCE_LOOKBACK_DAYS = 60;

/**
 * 연도 없이 월·일만 알 때 작년·올해·내년 중에서 연도를 고른다.
 * 일정표는 대부분 앞으로의 일정이므로, 기준일 60일 전 이후에 처음 오는 날짜의 연도를 쓴다.
 * 조건에 맞는 유효한 날짜가 없으면(예: 평년 2월 29일) null을 반환한다.
 */
export function inferScheduleKstYear(month: number, day: number, todayKey: string): number | null {
  const today = parseKstDateKey(todayKey);
  if (!today) return null;

  const earliestMs = Date.UTC(today.year, today.month - 1, today.day - YEAR_INFERENCE_LOOKBACK_DAYS);
  const year = [today.year - 1, today.year, today.year + 1].find(
    (candidate) =>
      isValidCalendarYmd(candidate, month, day) && Date.UTC(candidate, month - 1, day) >= earliestMs
  );
  return year ?? null;
}

/**
 * 작년·올해·내년 중 해당 월·일의 요일이 일치하는 연도를 찾는다.
 * 일치하는 연도가 정확히 하나가 아니면 null을 반환한다.
 * @param weekday 0(일)..6(토)
 */
export function findKstYearByWeekday(
  month: number,
  day: number,
  weekday: number,
  todayKey: string
): number | null {
  const today = parseKstDateKey(todayKey);
  if (!today) return null;

  const matches = [today.year - 1, today.year, today.year + 1].filter(
    (candidate) =>
      isValidCalendarYmd(candidate, month, day) &&
      new Date(Date.UTC(candidate, month - 1, day)).getUTCDay() === weekday
  );
  return matches.length === 1 ? matches[0] : null;
}

/**
 * 주어진 KST 날짜("YYYY-MM-DD" 또는 "YYYY-MM" 또는 ISO/Date)가 속한 월의
 * 일요일 시작 5주(35칸) 또는 6주(42칸) 월간 달력 그리드를 생성한다.
 */
export function getKstMonthGrid(input: DateInput): KstCalendarCell[] {
  let year: number;
  let month: number;

  if (typeof input === "string" && MONTH_KEY_PATTERN.test(input.trim())) {
    const match = MONTH_KEY_PATTERN.exec(input.trim())!;
    year = Number(match[1]);
    month = Number(match[2]);
    if (!isValidCalendarYmd(year, month, 1)) return [];
  } else {
    const parts = getKstParts(input);
    if (!parts) return [];
    year = parts.year;
    month = parts.month;
  }

  const firstDayUtc = new Date(Date.UTC(year, month - 1, 1));
  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startPadding = firstDayUtc.getUTCDay();
  const totalCells = startPadding + lastDayOfMonth > 35 ? 42 : 35;

  const cells: KstCalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellUtc = new Date(Date.UTC(year, month - 1, i - startPadding + 1));
    const cellYear = cellUtc.getUTCFullYear();
    const cellMonth = cellUtc.getUTCMonth() + 1;
    const cellDay = cellUtc.getUTCDate();
    cells.push({
      dateKey: `${cellYear}-${pad2(cellMonth)}-${pad2(cellDay)}`,
      year: cellYear,
      month: cellMonth,
      day: cellDay,
      weekday: cellUtc.getUTCDay(),
      isCurrentMonth: cellYear === year && cellMonth === month,
    });
  }

  return cells;
}

/**
 * 입력 시각이 속한 KST 하루(00:00:00.000 ~ 23:59:59.999 KST)의 UTC ISO 경계를 반환한다.
 */
export function getKstDayBoundsIso(input: DateInput): KstDayBoundsIso | null {
  const dateKey = getKstDateKey(input);
  const parsed = parseKstDateKey(dateKey);
  if (!parsed) return null;

  const startMs = Date.UTC(parsed.year, parsed.month - 1, parsed.day) - KST_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000 - 1;

  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

/** KST "yyyy-MM-dd" (예: "2026-12-20") */
export function formatKstDate(input: DateInput): string {
  return getKstDateKey(input);
}

/** KST "yyyy-MM-dd HH:mm" (예: "2026-12-15 17:43") */
export function formatKstDateTime(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** KST "MM/dd HH:mm" (예: "12/20 14:00") */
export function formatKstMonthDayTime(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${pad2(parts.month)}/${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** KST "HH:mm" (예: "14:00") */
export function formatKstTime(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** KST "M/d" (예: "12/20") */
export function formatKstShortDate(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.month}/${parts.day}`;
}

/** KST "M/d(E)" (예: "12/20(일)") */
export function formatKstShortDateWithWeekday(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.month}/${parts.day}(${WEEKDAY_SHORT_KO[parts.weekday]})`;
}

/** KST "MM.dd (E)" (예: "12.20 (일)") */
export function formatKstDotMonthDayWithWeekday(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${pad2(parts.month)}.${pad2(parts.day)} (${WEEKDAY_SHORT_KO[parts.weekday]})`;
}

/** KST "yyyy년 M월" (예: "2026년 12월") */
export function formatKstYearMonth(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.year}년 ${parts.month}월`;
}

/** KST "M월 d일" (예: "12월 20일") */
export function formatKstMonthDayKorean(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.month}월 ${parts.day}일`;
}

/** KST "yyyy년 M월 d일" (예: "2027년 1월 1일") */
export function formatKstYearMonthDayKorean(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.year}년 ${parts.month}월 ${parts.day}일`;
}

/** KST "yyyy년 MM월 dd일 HH:mm" (예: "2026년 03월 24일 15:36") */
export function formatKstKoreanDateTime(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return `${parts.year}년 ${pad2(parts.month)}월 ${pad2(parts.day)}일 ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** KST 요일 전체 표기 (예: "일요일") */
export function formatKstWeekdayLong(input: DateInput): string {
  const parts = getKstParts(input);
  if (!parts) return "";
  return WEEKDAY_LONG_KO[parts.weekday];
}
