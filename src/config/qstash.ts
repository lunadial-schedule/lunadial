/**
 * Upstash QStash 예약 실행 설정 (서버 전용)
 *
 * 스케줄 정의는 등록 스크립트(scripts/qstash/register-schedules.mjs)와 같은 원본을 쓰도록
 * qstash-schedules.json 한 곳에서 관리한다.
 */
import qstashScheduleConfig from "./qstash-schedules.json"

/** QStash가 요청마다 붙이는 서명(JWT) 헤더 */
export const QSTASH_SIGNATURE_HEADER = "upstash-signature"

/**
 * 서명의 sub(호출 대상 URL) 검증 기준 origin.
 * Vercel 뒤에서는 req.url이 등록된 URL과 다를 수 있으므로 요청 URL 대신 고정 origin을 쓴다.
 * 등록 스크립트도 같은 환경 변수/기본값으로 destination을 만든다.
 */
export const QSTASH_DESTINATION_ORIGIN = (
  process.env.QSTASH_DESTINATION_ORIGIN || qstashScheduleConfig.appOrigin
).replace(/\/+$/, "")

export const QSTASH_CURRENT_SIGNING_KEY = process.env.QSTASH_CURRENT_SIGNING_KEY || ""
export const QSTASH_NEXT_SIGNING_KEY = process.env.QSTASH_NEXT_SIGNING_KEY || ""
