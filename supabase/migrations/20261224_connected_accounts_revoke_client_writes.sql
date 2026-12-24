-- connected_accounts의 최종 사용자(anon, authenticated) 쓰기 차단
--
-- 적용 순서: 저장·해제를 service_role로 바꾼 코드가 운영에 배포된 뒤에 적용한다.
-- 먼저 적용하면 이전 코드의 계정 연동과 연동 해제가 권한 오류로 실패한다.
--
-- 기존 정책은 auth.uid() = user_id만 확인해서, 로그인한 사용자가 공개 키로 임의의 provider_user_id를 넣어
-- 남의 채널을 선점하거나 updated_at을 미래로 두어 토큰 갱신 대상을 가로챌 수 있었다.
-- 본인 행 SELECT 정책과 SELECT 권한, service_role 권한은 바꾸지 않는다.

begin;

set local lock_timeout = '5s';

revoke insert, update, delete, truncate, references, trigger
  on table public.connected_accounts
  from anon, authenticated;

drop policy if exists "Users can insert their own connected accounts" on public.connected_accounts;
drop policy if exists "Users can update their own connected accounts" on public.connected_accounts;
drop policy if exists "Users can delete their own connected accounts" on public.connected_accounts;

commit;
