-- 멀티 플랫폼 동명이인 및 특수문자 제거 후 정규화 이름 충돌 해소를 위해
-- 전역 normalized_name 유니크 제약을 제거하고, channel_id가 없는 수동 등록 행에만 플랫폼별 부분 유니크를 적용한다.

alter table public.streamers
  drop constraint if exists uq_streamers_normalized_name;

drop index if exists public.uq_streamers_normalized_name;

create unique index if not exists uq_streamers_platform_normalized_name_manual
  on public.streamers (platform, normalized_name)
  where channel_id is null;
