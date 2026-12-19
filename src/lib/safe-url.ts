/**
 * 외부 링크 안전성 검사
 *
 * `<input type="url">`과 직접 API 호출은 `javascript:` 같은 스킴을 막지 못하므로,
 * 링크를 저장하거나 `href`로 렌더링하기 전에 http/https만 통과시킨다.
 */

const ALLOWED_LINK_PROTOCOLS = new Set(["http:", "https:"])

/**
 * http/https URL이면 앞뒤 공백을 제거한 정규화 URL을, 아니면 null을 반환한다.
 */
export function toSafeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    return ALLOWED_LINK_PROTOCOLS.has(parsed.protocol) ? parsed.href : null
  } catch {
    return null
  }
}
