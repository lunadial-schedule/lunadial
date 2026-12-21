-- Supabase advisors 경고 정리 (보안: function_search_path_mutable / 성능: duplicate_index, auth_rls_initplan, multiple_permissive_policies)
--
-- 권한 의미(누가 어떤 행을 SELECT/INSERT/UPDATE/DELETE 할 수 있는지)는 바꾸지 않는다.
-- - schedules UPDATE 정책(qual true)은 의도된 설계라 건드리지 않는다.
-- - schedule_update_logs의 컬럼 단위 GRANT(actor_ip, before_data, after_data 비공개)는 RLS와 별개라 그대로 유지된다.
-- - auth.uid()를 (select auth.uid())로 감싸면 행마다 다시 계산하지 않고 쿼리당 한 번만 계산한다(결과 값은 동일).

begin;

-- 1) search_path 고정
-- 본문이 now(), timezone(), lower(), trim(), regexp_replace()처럼 pg_catalog 함수만 써서
-- search_path를 비워도 pg_catalog는 항상 먼저 검색되므로 동작이 같다.
alter function public.handle_updated_at() set search_path = '';
alter function public.set_updated_at() set search_path = '';
alter function public.update_updated_at_column() set search_path = '';
alter function public.normalize_streamer_name(text) set search_path = '';

-- 2) favorites 중복 인덱스 정리
-- uq_favorites_user_streamer는 UNIQUE 제약이 소유한 인덱스라 남기고, 같은 정의의 별도 인덱스만 삭제한다.
drop index if exists public.idx_favorites_user_streamer;

-- 3) auth_rls_initplan: 정책 대상 역할·명령은 그대로 두고 식만 바꾼다(ALTER POLICY).
alter policy "Authenticated users can insert schedules" on public.schedules
  with check ((select auth.uid()) = user_id);

alter policy "users can view own favorites" on public.favorites
  using ((select auth.uid()) = user_id);
alter policy "users can insert own favorites" on public.favorites
  with check ((select auth.uid()) = user_id);
alter policy "users can delete own favorites" on public.favorites
  using ((select auth.uid()) = user_id);

alter policy "Users can view their own connected accounts" on public.connected_accounts
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own connected accounts" on public.connected_accounts
  with check ((select auth.uid()) = user_id);
alter policy "Users can update their own connected accounts" on public.connected_accounts
  using ((select auth.uid()) = user_id);
alter policy "Users can delete their own connected accounts" on public.connected_accounts
  using ((select auth.uid()) = user_id);

alter policy "Users can read own role" on public.user_roles
  using ((select auth.uid()) = user_id);

alter policy "Users can insert their own profile" on public.profiles
  with check ((select auth.uid()) = id);
alter policy "Users can update their own profile" on public.profiles
  using ((select auth.uid()) = id);

alter policy "Admins can view keep-alive logs" on public.chzzk_keep_alive_logs
  using (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ));
alter policy "Admins can insert keep-alive logs" on public.chzzk_keep_alive_logs
  with check (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ));

-- 4) multiple_permissive_policies: 같은 역할·명령에 겹치는 PERMISSIVE 정책을 하나로 합친다.
-- 기존 FOR ALL 정책은 WITH CHECK가 없어서 INSERT/UPDATE 검사에도 USING 식이 그대로 쓰였다.
-- 명령별로 나눌 때도 같은 관리자 식을 USING/WITH CHECK 양쪽에 둔다.

-- 4-1) notices: SELECT = 게시된 공지 OR 관리자, 쓰기 = 관리자만
drop policy if exists "Admins can do everything on notices" on public.notices;
drop policy if exists "Anyone can read published notices" on public.notices;

create policy "Read published notices or all as admin" on public.notices
  for select to public
  using (
    is_published = true
    or exists (
      select 1 from public.user_roles
      where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
    )
  );
create policy "Admins can insert notices" on public.notices
  for insert to public
  with check (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ));
create policy "Admins can update notices" on public.notices
  for update to public
  using (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ))
  with check (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ));
create policy "Admins can delete notices" on public.notices
  for delete to public
  using (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ));

-- 4-2) schedule_update_logs
-- SELECT: "Anyone can read logs"(USING true)가 이미 모든 행을 허용하므로 관리자 SELECT 분기는 중복이라 뺀다.
--         어떤 컬럼을 읽을 수 있는지는 20261220_hide_log_sensitive_columns.sql의 컬럼 GRANT가 계속 결정한다.
-- INSERT: 본인 actor_user_id 로그 OR 관리자
-- UPDATE/DELETE: 관리자만
drop policy if exists "Admins can do everything on logs" on public.schedule_update_logs;
drop policy if exists "Users can insert logs" on public.schedule_update_logs;

create policy "Users can insert own logs or admins any" on public.schedule_update_logs
  for insert to public
  with check (
    (select auth.uid()) = actor_user_id
    or exists (
      select 1 from public.user_roles
      where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
    )
  );
create policy "Admins can update logs" on public.schedule_update_logs
  for update to public
  using (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ))
  with check (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ));
create policy "Admins can delete logs" on public.schedule_update_logs
  for delete to public
  using (exists (
    select 1 from public.user_roles
    where user_roles.user_id = (select auth.uid()) and user_roles.role = 'admin'
  ));

-- 4-3) streamers: "Anyone can view streamers"(public, USING true)가 authenticated도 포함하므로 중복 정책만 삭제
drop policy if exists "authenticated users can view streamers" on public.streamers;

commit;
