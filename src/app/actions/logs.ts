"use server";

/**
 * 스케쥴 업데이트 로그 조회
 *
 * @param page 페이지
 * @param limit 페이지당 개수
 * @param actionType 액션 타입
 * @param inputMethod 입력 방식
 * @param fetchAdminData 관리자 데이터 여부
 * @returns 스케쥴 업데이트 로그
 */

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCurrentUserAdmin } from "@/lib/auth/admin-check";
import type { Database } from "@/types/supabase";

export type ScheduleUpdateLog = Database["public"]["Tables"]["schedule_update_logs"]["Row"];

// 원본 IP(actor_ip)와 변경 전후 데이터(before_data, after_data)는 DB에서 anon·authenticated의 컬럼 권한을 막아 두었다.
// 공개 조회는 아래 컬럼만 읽고, 관리자 조회만 서버 전용 키로 전체를 읽는다.
const PUBLIC_LOG_COLUMNS =
  "id, schedule_id, action_type, input_method, actor_user_id, actor_nickname, actor_role, actor_ip_masked, change_summary, streamer_name_snapshot, title_snapshot, start_at_snapshot, logged_at";

export async function getScheduleUpdateLogs({
  page = 1,
  limit = 20,
  actionType,
  inputMethod,
  fetchAdminData = false,
}: {
  page?: number;
  limit?: number;
  actionType?: string;
  inputMethod?: string;
  fetchAdminData?: boolean;
} = {}) {
  // Server Action은 직접 호출할 수 있으므로 fetchAdminData 요청도 서버에서 관리자인지 다시 확인한다.
  if (fetchAdminData && !(await isCurrentUserAdmin())) {
    return { data: null, totalPages: 0, error: "관리자 권한이 필요합니다." };
  }

  const supabase = fetchAdminData ? createAdminClient() : await createClient();

  // 로그 최대 조회 개수
  const MAX_TOTAL_LOGS = 1000;

  // 최대 조회 개수 초과 시 빈 데이터 반환
  if ((page - 1) * limit >= MAX_TOTAL_LOGS) {
    return { data: [], totalPages: Math.ceil(MAX_TOTAL_LOGS / limit), error: null };
  }

  const from = (page - 1) * limit;
  const to = Math.min(from + limit - 1, MAX_TOTAL_LOGS - 1);

  // 공개 조회 결과에는 민감 컬럼이 없고, 아래에서 null로 채워 ScheduleUpdateLog 형태를 맞춘다.
  const columns = (fetchAdminData ? "*" : PUBLIC_LOG_COLUMNS) as "*";

  let query = supabase
    .from("schedule_update_logs")
    .select(columns, { count: "exact" })
    .order("logged_at", { ascending: false })
    .range(from, to);

  if (actionType && actionType !== "all") {
    query = query.eq("action_type", actionType);
  }

  if (inputMethod && inputMethod !== "all") {
    query = query.eq("input_method", inputMethod);
  }

  const { data, count, error } = await query;
  if (error) {
    console.error("업데이트 로그 조회 에러:", error);
    return { data: null, totalPages: 0, error: error.message };
  }

  const effectiveCount = count ? Math.min(count, MAX_TOTAL_LOGS) : 0;
  const totalPages = Math.ceil(effectiveCount / limit);

  if (!fetchAdminData && data) {
    const publicData: ScheduleUpdateLog[] = data.map(log => ({
      ...log,
      before_data: null,
      after_data: null,
      actor_ip: null
    }));
    return { data: publicData, totalPages, error: null };
  }

  return { data, totalPages, error: null };
}
