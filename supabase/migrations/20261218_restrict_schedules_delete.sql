-- 로그인한 일반 사용자의 schedules 직접 삭제 차단
--
-- 앱의 일정 삭제는 is_deleted 표시와 schedule_update_logs 기록을 남기는 방식(updateSchedule/deleteSchedule)이고,
-- 실제 행 삭제는 회원 탈퇴 등 서버 전용 키(service_role)로만 한다. service_role은 RLS를 우회한다.
-- 이 정책이 있으면 누구나 로그인만 하면 API를 직접 호출해 모든 일정을 기록 없이 지울 수 있었다.

drop policy if exists "Authenticated users can delete schedules" on public.schedules;
