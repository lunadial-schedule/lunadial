/**
 * 커스텀 404 페이지
 *
 * Next.js 기본 404가 주입하는 unlayered <style>(prefers-color-scheme 기반 body 색상 덮어쓰기)이
 * 앱의 라이트/다크 테마 토큰과 충돌하는 것을 방지하고, 한국어 안내와 홈 복귀 경로를 제공한다.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { Home, SearchX } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "페이지를 찾을 수 없습니다 - LUNA DIAL",
};

export default function NotFound() {
  return (
    <PageContainer className="flex flex-col items-center justify-center min-h-[70vh] text-center p-4">
      <div
        className="bg-muted text-muted-foreground p-3.5 rounded-full mb-5"
        aria-hidden="true"
      >
        <SearchX className="h-8 w-8" />
      </div>

      <p className="text-sm font-semibold tracking-widest text-muted-foreground mb-2">
        404
      </p>
      <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground mb-2">
        페이지를 찾을 수 없습니다
      </h1>
      <p className="text-muted-foreground text-sm md:text-base mb-8 max-w-md break-keep">
        요청하신 페이지가 삭제되었거나 주소가 변경되었을 수 있습니다.
        <br />
        입력하신 주소를 다시 확인하거나 홈으로 이동해 주세요.
      </p>

      <Button asChild className="gap-2 font-medium px-6 h-10">
        <Link href="/">
          <Home className="h-4 w-4" />
          홈으로 가기
        </Link>
      </Button>
    </PageContainer>
  );
}
