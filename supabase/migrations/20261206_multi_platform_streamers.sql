-- 멀티 플랫폼(치지직 · SOOP · 씨미) 스트리머 지원을 위한 스키마 확장

-- 1. streamers 테이블에 platform 및 channel_handle 컬럼 추가
alter table public.streamers
  add column if not exists platform text not null default 'chzzk',
  add column if not exists channel_handle text;

-- platform CHECK 제약조건 (재실행 안전)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'streamers_platform_check'
      and conrelid = 'public.streamers'::regclass
  ) then
    alter table public.streamers
      add constraint streamers_platform_check
      check (platform in ('chzzk', 'soop', 'cime'));
  end if;
end $$;

-- 2. 기존 레코드 URL 기반 플랫폼 백필
update public.streamers
set platform = 'soop'
where platform = 'chzzk'
  and (
    channel_url ilike '%sooplive.co.kr%'
    or channel_url ilike '%sooplive.com%'
    or channel_url ilike '%afreecatv.com%'
  );

update public.streamers
set platform = 'cime'
where platform = 'chzzk'
  and channel_url ilike '%ci.me%';

-- 3. 기존 단독 channel_id 유니크 제거 및 (platform, channel_id) 복합 유니크 생성
-- (upsert onConflict: 'platform,channel_id'와 호환되도록 일반 UNIQUE 제약조건 사용; PostgreSQL UNIQUE는 NULL 다중 허용)
alter table public.streamers
  drop constraint if exists streamers_channel_id_key;

drop index if exists public.streamers_channel_id_key;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'streamers_platform_channel_id_key'
      and conrelid = 'public.streamers'::regclass
  ) then
    alter table public.streamers
      add constraint streamers_platform_channel_id_key
      unique (platform, channel_id);
  end if;
end $$;

-- 4. 플랫폼별 필터링 및 검색 최적화 인덱스
create index if not exists streamers_platform_active_followers_idx
  on public.streamers (platform, is_active, follower_count desc nulls last);

create index if not exists streamers_platform_normalized_name_idx
  on public.streamers (platform, normalized_name);
