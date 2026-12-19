-- 일정 공지 링크를 http/https 주소로 제한
--
-- 로그인한 사용자는 API를 직접 호출해 서버 검증을 건너뛸 수 있다.
-- `javascript:` 링크가 저장되면 일정 상세 화면에서 클릭한 다른 사용자의 브라우저에서 스크립트가 실행되므로 DB에서도 막는다.
-- 기존 데이터에는 앞에 공백이 붙은 링크가 있어 btrim 후 검사한다.

alter table public.schedules
  add constraint schedules_link_http_only
  check (link is null or btrim(link) = '' or btrim(link) ~* '^https?://');
