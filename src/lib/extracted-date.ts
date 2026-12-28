import { inferScheduleKstYear, parseKstDateKey } from "@/lib/kst-date";

/** year_inferred: 이미지에 연도가 없어 추정함 / year_far: 이미지의 연도가 추정 연도와 다름 */
export type ExtractedDateNote = "year_inferred" | "year_far";

export interface ExtractedDate {
  date: string | null; // "YYYY-MM-DD"
  dateNote?: ExtractedDateNote;
}

function toInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

/**
 * AI가 읽은 연·월·일을 저장 가능한 날짜로 바꾼다. 없는 날짜는 null로 비운다.
 * 이미지에 적힌 연도는 고치지 않고, 추정 연도와 다르면 확인 대상으로만 표시한다.
 */
export function resolveExtractedDate(
  raw: { year?: unknown; month?: unknown; day?: unknown },
  todayKey: string
): ExtractedDate {
  const month = toInteger(raw.month);
  const day = toInteger(raw.day);
  if (month === null || day === null) return { date: null };

  const shownYear = toInteger(raw.year);
  const inferredYear = inferScheduleKstYear(month, day, todayKey);
  const year = shownYear ?? inferredYear;
  if (year === null) return { date: null };

  const date = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (!parseKstDateKey(date)) return { date: null };

  if (shownYear === null) return { date, dateNote: "year_inferred" };
  return shownYear === inferredYear ? { date } : { date, dateNote: "year_far" };
}
