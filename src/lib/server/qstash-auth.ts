/**
 * Upstash QStash 서명 검증 (서버 전용)
 *
 * 예약 실행 요청이 실제 QStash에서 왔는지 Upstash-Signature(JWT)로 확인한다.
 * 서명에는 본문 SHA-256 해시와 호출 대상 URL(sub)이 들어 있어 본문 변조나 다른 엔드포인트 재사용을 막는다.
 */
import { Receiver } from "@upstash/qstash"
import {
  QSTASH_CURRENT_SIGNING_KEY,
  QSTASH_DESTINATION_ORIGIN,
  QSTASH_NEXT_SIGNING_KEY,
  QSTASH_SIGNATURE_HEADER,
} from "@/config/qstash"

export type QStashVerificationResult =
  | "verified"
  | "no_signature"
  | "not_configured"
  | "invalid"

let receiver: Receiver | null = null

function getReceiver(): Receiver | null {
  if (!QSTASH_CURRENT_SIGNING_KEY || !QSTASH_NEXT_SIGNING_KEY) return null
  receiver ??= new Receiver({
    currentSigningKey: QSTASH_CURRENT_SIGNING_KEY,
    nextSigningKey: QSTASH_NEXT_SIGNING_KEY,
  })
  return receiver
}

export async function verifyQStashRequest(req: Request): Promise<QStashVerificationResult> {
  const signature = req.headers.get(QSTASH_SIGNATURE_HEADER)
  if (!signature) return "no_signature"

  const activeReceiver = getReceiver()
  if (!activeReceiver) {
    console.error(
      "[qstash-auth] 서명된 요청을 받았지만 QSTASH_CURRENT_SIGNING_KEY/QSTASH_NEXT_SIGNING_KEY가 설정되지 않았습니다."
    )
    return "not_configured"
  }

  const requestUrl = new URL(req.url)
  const expectedUrl = `${QSTASH_DESTINATION_ORIGIN}${requestUrl.pathname}${requestUrl.search}`

  try {
    // 라우트 핸들러가 이후 req.json()을 다시 읽어야 하므로 복제본에서 원문을 읽는다.
    const body = await req.clone().text()
    await activeReceiver.verify({ signature, body, url: expectedUrl })
    return "verified"
  } catch (err: unknown) {
    // 서명 값 자체는 로그에 남기지 않는다.
    const message = err instanceof Error ? err.message : "Unknown error"
    console.error("[qstash-auth] QStash 서명 검증 실패:", message)
    return "invalid"
  }
}
