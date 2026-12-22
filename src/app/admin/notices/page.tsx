import { getNotices } from "@/app/actions/notices";
import Link from "next/link";
import { Plus } from "lucide-react";
import { NoticeList } from "@/components/admin/notices/notice-list";

export const revalidate = 0; // Admin pages should be dynamic

export default async function AdminNoticesPage() {
  const { data: notices, error } = await getNotices(false); // Fetch all including unpublished

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">공지사항 관리</h1>
        <Link 
          href="/admin/notices/create" 
          className="inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
        >
          <Plus className="mr-2 h-4 w-4" />
          새 공지 작성
        </Link>
      </div>

      {error ? (
        <div className="rounded-lg bg-destructive/10 p-4 text-destructive text-sm">
          목록을 불러오는 중 오류가 발생했습니다.
        </div>
      ) : !notices || notices.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground border rounded-lg border-dashed">
          작성된 공지사항이 아직 없어요.
        </div>
      ) : (
        <NoticeList notices={notices} />
      )}
    </div>
  );
}
