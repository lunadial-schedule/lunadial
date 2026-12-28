/** AI 추출 검토 화면에서 쓰는 순수 함수 */
import { formatKstTime, getKstDateKey, parseKstDateKey } from "@/lib/kst-date"
import type { ExtractedScheduleDraft } from "./ai-extraction-form"

export interface ExistingSchedule {
  streamer_id: string | null
  start_time: string
  is_all_day: boolean | null
}

type DraftDate = Pick<ExtractedScheduleDraft, "date">
type DraftTime = Pick<ExtractedScheduleDraft, "date" | "startTime" | "isAllDay">
type DraftMatch = DraftTime & Pick<ExtractedScheduleDraft, "title" | "streamerId">

/** 유효한 날짜들의 최소~최대 범위. 유효한 날짜가 없으면 null */
export function getDraftDateRange(drafts: DraftDate[]): { startKey: string; endKey: string } | null {
  const keys = drafts.flatMap(d => (d.date && parseKstDateKey(d.date) ? [d.date] : [])).sort()
  if (keys.length === 0) return null
  return { startKey: keys[0], endKey: keys[keys.length - 1] }
}

/** 같은 스트리머의 같은 날짜·시간(또는 같은 날 종일) 일정이 이미 있는지 확인한다. */
export function isDuplicateDraft(draft: DraftMatch, schedules: ExistingSchedule[]): boolean {
  if (!draft.title || !draft.date || !draft.streamerId) return false
  return schedules.some(s => {
    if (s.streamer_id !== draft.streamerId || getKstDateKey(s.start_time) !== draft.date) return false
    if (draft.isAllDay) return s.is_all_day === true
    return s.is_all_day === false && formatKstTime(s.start_time) === draft.startTime
  })
}

/** 저장할 시작 시각(ISO). 날짜나 시간이 올바르지 않으면 예외 대신 null을 반환한다. */
export function toStartTimeIso(draft: DraftTime): string | null {
  if (!draft.date || !parseKstDateKey(draft.date)) return null
  const time = draft.isAllDay ? "00:00" : draft.startTime || "00:00"
  const start = new Date(`${draft.date}T${time}:00`)
  return Number.isNaN(start.getTime()) ? null : start.toISOString()
}
