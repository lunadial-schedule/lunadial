import type { AuthViewStatus } from "@/lib/auth-view"

/**
 * 일정 상세의 즐겨찾기 하트가 보여줄 상태.
 * - hidden: 스트리머가 연결되지 않은 일정이라 누를 대상이 없다
 * - checking: 로그인 여부를 아직 모른다
 * - signed-out: 로그인하지 않았다
 * - loading: 로그인했지만 즐겨찾기 여부를 아직 모른다
 * - ready: 즐겨찾기 여부를 알고 있어 추가/해제할 수 있다
 */
export type FavoriteHeartState = "hidden" | "checking" | "signed-out" | "loading" | "ready"

export interface ScheduleStreamerRef {
  streamer_id?: string | null
  streamers?: { id?: string | null } | null
}

/** 일정에 연결된 스트리머 ID를 고른다. 목록 데이터에는 streamer_id 대신 streamers.id만 있을 수 있다. */
export function getScheduleStreamerId(schedule: ScheduleStreamerRef | null | undefined): string | null {
  if (!schedule) return null
  const candidates = [schedule.streamer_id, schedule.streamers?.id]
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim()
  }
  return null
}

export function getFavoriteHeartState(input: {
  streamerId: string | null
  authStatus: AuthViewStatus
  /** 즐겨찾기 여부. 아직 조회하지 않았으면 null */
  isFavorited: boolean | null
}): FavoriteHeartState {
  if (!input.streamerId) return "hidden"
  if (input.authStatus === "checking") return "checking"
  if (input.authStatus === "signed-out") return "signed-out"
  return input.isFavorited === null ? "loading" : "ready"
}

/** 하트 버튼의 aria-label/title. 누르면 일어날 일을 적는다. */
export function getFavoriteHeartLabel(state: FavoriteHeartState, isFavorited: boolean): string {
  if (state === "checking") return "로그인 확인 중"
  if (state === "loading") return "즐겨찾기 상태 확인 중"
  return isFavorited ? "즐겨찾기 해제" : "즐겨찾기 추가"
}
