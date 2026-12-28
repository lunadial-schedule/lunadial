/** 화면에 보여줄 로그인 상태. checking은 세션이 있는지 아직 모르는 동안이다. */
export type AuthViewStatus = "checking" | "signed-in" | "signed-out"

/**
 * 세션 확인이 끝나기 전이라도 사용자를 알면 바로 로그인 상태로 본다.
 * 토큰 갱신 이벤트가 getSession() 응답보다 먼저 사용자를 알려줄 수 있기 때문이다.
 */
export function getAuthViewStatus(input: {
  hasUser: boolean
  isSessionLoading: boolean
}): AuthViewStatus {
  if (input.hasUser) return "signed-in"
  return input.isSessionLoading ? "checking" : "signed-out"
}

const DEFAULT_DISPLAY_NAME = "사용자"

/** 프로필이 아직 없거나 조회에 실패해도 쓸 수 있는 표시 이름을 고른다. */
export function getUserDisplayName(input: {
  nickname?: string | null
  metadataName?: unknown
  email?: string | null
}): string {
  const emailLocalPart = input.email?.split("@")[0]
  const candidates = [input.nickname, input.metadataName, emailLocalPart]

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim()
  }
  return DEFAULT_DISPLAY_NAME
}
