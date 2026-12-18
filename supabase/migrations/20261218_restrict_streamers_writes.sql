-- 로그인한 일반 사용자의 streamers 직접 추가·수정 차단
--
-- PERMISSIVE 정책은 하나만 통과해도 허용되므로, 아래 두 정책이 있으면
-- "no direct update ..." 차단 정책이 무력화되어 누구나 로그인만 하면
-- 브라우저에서 모든 스트리머의 이름, 채널 링크, 인증 배지를 바꿀 수 있었다.
-- 스트리머 등록과 수집은 서버 전용 키(service_role)로만 처리하며, service_role은 RLS를 우회한다.

drop policy if exists "Authenticated users can update streamers" on public.streamers;
drop policy if exists "authenticated users can insert streamers" on public.streamers;
