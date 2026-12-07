import { permanentRedirect } from "next/navigation";

/**
 * 구 운영정책 경로 — 이용약관에 통합됨에 따라 영구 리다이렉트 처리한다.
 */
export default function PolicyRedirectPage() {
  permanentRedirect("/terms");
}
