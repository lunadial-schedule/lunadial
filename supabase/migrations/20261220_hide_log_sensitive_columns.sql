-- 일정 업데이트 로그의 민감 컬럼을 공개 조회에서 제외
--
-- "Anyone can read logs" 정책(USING true) 때문에 공개 anon 키만으로 원본 IP(actor_ip)와
-- 변경 전후 데이터(before_data, after_data)를 누구나 읽을 수 있었다.
-- /updates 페이지는 아래 공개 컬럼만 쓰고, 관리자 로그 화면은 서버에서 관리자를 확인한 뒤 service_role로 읽는다.
-- 일정 저장 시 로그 INSERT 권한은 그대로 둔다.

revoke select on public.schedule_update_logs from anon, authenticated;

grant select (
  id, schedule_id, action_type, input_method,
  actor_user_id, actor_nickname, actor_role, actor_ip_masked,
  change_summary, streamer_name_snapshot, title_snapshot, start_at_snapshot,
  logged_at
) on public.schedule_update_logs to anon, authenticated;
