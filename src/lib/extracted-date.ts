import { findKstYearByWeekday, inferScheduleKstYear, parseKstDateKey } from "@/lib/kst-date";

/**
 * year_inferred: 이미지의 연도나 요일로 연도를 특정하지 못해 추정함
 * year_far: 이미지에 적힌 연도가 추정 연도와 다름
 */
export type ExtractedDateNote = "year_inferred" | "year_far";

export interface ExtractedDate {
  date: string | null; // "YYYY-MM-DD"
  dateNote?: ExtractedDateNote;
}

interface RawExtractedDate {
  year?: unknown;
  month?: unknown;
  day?: unknown;
  weekday?: unknown;
}

// 인덱스가 요일 번호 0(일)..6(토)와 같다
const KOREAN_WEEKDAYS = "일월화수목금토";
const HANJA_WEEKDAYS = "日月火水木金土";
const ENGLISH_WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function toInteger(value: unknown): number | null {
  if (isBlank(value)) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

/** "금", "(금)", "금요일", "金", "金曜日", "Fri.", "FRIDAY" 등을 0(일)..6(토)로 바꾼다. 알 수 없으면 null */
export function parseWeekday(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const text = value.normalize("NFKC").toLowerCase().replace(/[^a-z가-힣一-龥]/g, "");

  const korean = /^([일월화수목금토])(요일)?$/.exec(text);
  if (korean) return KOREAN_WEEKDAYS.indexOf(korean[1]);

  const hanja = /^([日月火水木金土])(曜日?)?$/.exec(text);
  if (hanja) return HANJA_WEEKDAYS.indexOf(hanja[1]);

  // 한 글자(T, S)는 두 요일에 해당할 수 있어 두 글자부터 인정한다
  if (text.length < 2) return null;
  const english = ENGLISH_WEEKDAYS.findIndex((name) => name.startsWith(text));
  return english === -1 ? null : english;
}

function toValidDateKey(year: number, month: number, day: number): string | null {
  const key = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return parseKstDateKey(key) ? key : null;
}

/**
 * AI가 읽은 연·월·일·요일을 저장 가능한 날짜로 바꾼다. 없는 날짜는 null로 비운다.
 * 연도는 이미지에 적힌 연도 → 요일이 맞는 연도 → 추정(확인 필요 표시) 순으로 정한다.
 * 적힌 연도는 고치지 않고, 추정 연도와 다르면 확인 대상으로만 표시한다.
 * 날짜 정보가 하나도 없으면 추출한 날(오늘)로 본다.
 */
export function resolveExtractedDate(raw: RawExtractedDate, todayKey: string): ExtractedDate {
  if ([raw.year, raw.month, raw.day, raw.weekday].every(isBlank)) return { date: todayKey };

  const month = toInteger(raw.month);
  const day = toInteger(raw.day);
  if (month === null || day === null) return { date: null };

  const inferredYear = inferScheduleKstYear(month, day, todayKey);
  const shownYear = toInteger(raw.year);
  if (shownYear !== null) {
    const shownDate = toValidDateKey(shownYear, month, day);
    return shownDate && shownYear !== inferredYear ? { date: shownDate, dateNote: "year_far" } : { date: shownDate };
  }

  const weekday = parseWeekday(raw.weekday);
  const matchedYear = weekday === null ? null : findKstYearByWeekday(month, day, weekday, todayKey);
  if (matchedYear !== null) return { date: toValidDateKey(matchedYear, month, day) };

  const date = inferredYear === null ? null : toValidDateKey(inferredYear, month, day);
  return date ? { date, dateNote: "year_inferred" } : { date: null };
}
