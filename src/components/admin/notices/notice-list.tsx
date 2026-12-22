import Link from "next/link";
import { Pin, AlertCircle } from "lucide-react";
import type { Notice } from "@/app/actions/notices";
import { Badge } from "@/components/ui/badge";
import { formatKstDate } from "@/lib/kst-date";

export type NoticeListItem = Pick<
  Notice,
  "id" | "title" | "author_nickname" | "created_at" | "is_published" | "is_pinned" | "is_important"
>;

interface NoticeListProps {
  notices: NoticeListItem[];
}

function NoticeBadges({ notice }: { notice: NoticeListItem }) {
  return (
    <div className="flex flex-wrap gap-1">
      {notice.is_published ? (
        <Badge variant="outline" className="text-emerald-500 border-emerald-200 bg-emerald-50">게시중</Badge>
      ) : (
        <Badge variant="secondary">임시저장</Badge>
      )}
      {notice.is_pinned && (
        <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20">
          <Pin className="w-3 h-3" aria-label="상단 고정" />
        </Badge>
      )}
      {notice.is_important && (
        <Badge variant="destructive" className="bg-destructive/10 text-destructive border-destructive/20">
          <AlertCircle className="w-3 h-3" aria-label="중요" />
        </Badge>
      )}
    </div>
  );
}

function NoticeEditLink({ id }: { id: string }) {
  return (
    <Link href={`/admin/notices/${id}/edit`} className="text-primary hover:underline whitespace-nowrap">
      수정
    </Link>
  );
}

export function NoticeList({ notices }: NoticeListProps) {
  return (
    // 뷰포트가 아닌 본문 폭으로 전환한다: 1024px 이상에서도 전역 사이드바(248px, 접으면 68px)와
    // 관리자 메뉴 칸(256px + 간격 32px)이 붙어 본문이 ~410px까지 좁아지고, 사이드바 접힘 여부로도 폭이 바뀐다.
    // 표의 고정 열(128 + 128 + 128 + 80 = 464px)과 테두리를 빼도 제목 열이 200px 이상 남는 42rem(672px)부터 표로 보여 준다.
    <div className="@container">
      <ul className="space-y-3 @2xl:hidden">
        {notices.map((notice) => (
          <li key={notice.id} className="rounded-lg border bg-card p-4 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <NoticeBadges notice={notice} />
              <NoticeEditLink id={notice.id} />
            </div>
            <p className="text-sm font-medium text-foreground break-all">{notice.title}</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="break-all">{notice.author_nickname}</span>
              <span className="whitespace-nowrap">{formatKstDate(notice.created_at)}</span>
            </div>
          </li>
        ))}
      </ul>

      <div className="hidden @2xl:block rounded-md border bg-card">
        <div className="w-full overflow-auto">
          {/* table-fixed: auto 레이아웃은 긴 제목(nowrap)이 열 너비를 밀어내 표 전체가 넘치므로 열 너비를 고정한다 */}
          <table className="w-full table-fixed text-sm text-left">
            <thead className="bg-muted border-b">
              <tr>
                <th className="w-32 px-4 py-3 font-medium text-foreground whitespace-nowrap">상태/배지</th>
                <th className="px-4 py-3 font-medium text-foreground">제목</th>
                <th className="w-32 px-4 py-3 font-medium text-foreground whitespace-nowrap">작성자</th>
                <th className="w-32 px-4 py-3 font-medium text-foreground whitespace-nowrap">작성일</th>
                <th className="w-20 px-4 py-3 font-medium text-foreground text-right whitespace-nowrap">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y text-muted-foreground">
              {notices.map((notice) => (
                <tr key={notice.id} className="hover:bg-muted/50 transition-colors">
                  <td className="px-4 py-3">
                    <NoticeBadges notice={notice} />
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground truncate" title={notice.title}>
                    {notice.title}
                  </td>
                  <td className="px-4 py-3 truncate" title={notice.author_nickname}>
                    {notice.author_nickname}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatKstDate(notice.created_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <NoticeEditLink id={notice.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
