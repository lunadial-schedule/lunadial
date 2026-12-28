import { cn } from "@/lib/utils"

/**
 * 로그인 확인 중에 "로그인" 버튼 자리를 채우는 자리표시.
 * 같은 글자를 숨겨 넣어야 글꼴이 달라도 버튼과 폭이 같다. 높이와 여백은 className으로 버튼에 맞춘다.
 */
export function AuthPlaceholder({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="로그인 확인 중"
      className={cn(
        "flex items-center bg-muted text-sm font-medium whitespace-nowrap animate-pulse",
        className
      )}
    >
      <span className="invisible" aria-hidden="true">
        로그인
      </span>
    </div>
  )
}
