"use client"

/**
 * 일정 상세 드로어용 라이브 방송 섹션
 *
 * 현재 방송 중인 스트리머의 실시간 썸네일 프리뷰(좌상단 LIVE, 우하단 시청자 수),
 * 방송 제목, 카테고리, 방송 경과 시간, 태그 및 연령 제한 블러 보호를 컴팩트하게 제공한다.
 * 4가지 상태(loading / error / empty / success)를 모두 지원한다.
 */

import * as React from "react"
import {
  AlertCircle,
  ExternalLink,
  Eye,
  Radio,
  RefreshCw,
  ShieldAlert,
  Tag,
  Tv,
} from "lucide-react"

import { cn, formatViewerCount } from "@/lib/utils"
import { useLiveDetail } from "@/hooks/use-live-detail"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

interface ScheduleLiveSectionProps {
  channelId: string
  liveHref?: string | null
  enabled: boolean
}

/** 방송 시작 시각(ISO 8601)으로부터 현재까지의 방송 경과 시간을 한국어로 포맷한다. */
function formatElapsedLiveTime(openDateIso?: string | null): string | null {
  if (!openDateIso) return null
  const openedAt = new Date(openDateIso).getTime()
  if (Number.isNaN(openedAt)) return null

  const diffMinutes = Math.floor(Math.max(0, Date.now() - openedAt) / 60000)
  if (diffMinutes < 1) return "방금 시작"

  const hours = Math.floor(diffMinutes / 60)
  const minutes = diffMinutes % 60
  if (hours === 0) return `${minutes}분째 방송 중`
  if (minutes === 0) return `${hours}시간째 방송 중`
  return `${hours}시간 ${minutes}분째 방송 중`
}

function appendCacheBuster(url: string, nonce: number): string {
  try {
    const parsed = new URL(url)
    parsed.searchParams.set("t", String(nonce))
    return parsed.toString()
  } catch {
    return url
  }
}

export function ScheduleLiveSection({
  channelId,
  liveHref,
  enabled,
}: ScheduleLiveSectionProps) {
  const {
    status,
    data,
    errorMessage,
    thumbnailNonce,
    refresh,
  } = useLiveDetail(channelId, enabled)

  const [imageError, setImageError] = React.useState(false)
  const [elapsedText, setElapsedText] = React.useState<string | null>(null)

  // 썸네일이 갱신될 때마다 이미지 오류 상태 초기화
  React.useEffect(() => {
    setImageError(false)
  }, [data?.thumbnailUrl, thumbnailNonce])

  // 방송 경과 시간 1분마다 자동 갱신
  React.useEffect(() => {
    if (!data?.openDate) {
      setElapsedText(null)
      return
    }
    setElapsedText(formatElapsedLiveTime(data.openDate))
    const timer = window.setInterval(() => {
      setElapsedText(formatElapsedLiveTime(data.openDate))
    }, 60 * 1000)
    return () => window.clearInterval(timer)
  }, [data?.openDate])

  const targetHref =
    liveHref ||
    data?.liveUrl ||
    `https://chzzk.naver.com/live/${encodeURIComponent(channelId)}`

  // 1) loading 상태
  if (status === "idle" || status === "loading") {
    return (
      <section
        aria-label="실시간 방송 정보 로딩 중"
        className="rounded-[16px] border border-red-500/20 bg-card overflow-hidden shadow-sm"
      >
        <div className="aspect-video w-full bg-muted animate-pulse" />
        <div className="p-3 sm:p-3.5 space-y-2">
          <div className="h-4 w-5/6 rounded bg-muted animate-pulse" />
          <div className="flex items-center gap-2">
            <div className="h-5 w-16 rounded-md bg-muted animate-pulse" />
            <div className="h-3.5 w-24 rounded bg-muted animate-pulse" />
          </div>
        </div>
      </section>
    )
  }

  // 2) error 상태
  if (status === "error") {
    return (
      <section
        aria-label="실시간 방송 정보 오류"
        className="rounded-[16px] border border-border/80 bg-card p-3.5 shadow-sm flex flex-col gap-2.5"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5 min-w-0">
            <p className="text-sm font-semibold text-foreground">
              {errorMessage || "라이브 방송 정보를 불러오지 못했습니다."}
            </p>
            <p className="text-xs text-muted-foreground">
              잠시 후 다시 시도하거나 치지직 방송 페이지에서 직접 확인해 주세요.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refresh}
            className="h-8 rounded-lg text-xs font-semibold gap-1.5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            다시 시도
          </Button>
          <Button
            variant="secondary"
            size="sm"
            asChild
            className="h-8 rounded-lg text-xs font-semibold gap-1.5"
          >
            <a href={targetHref} target="_blank" rel="noopener noreferrer">
              방송 페이지로 이동
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        </div>
      </section>
    )
  }

  // 3) empty 상태 (방금 방송이 종료된 경우 등)
  if (status === "empty" || !data) {
    return (
      <section
        aria-label="방송 종료 안내"
        className="rounded-[16px] border border-border/80 bg-muted/30 px-3.5 py-3 flex items-center gap-2.5"
      >
        <Radio className="h-4 w-4 text-muted-foreground shrink-0" />
        <p className="text-xs sm:text-sm font-medium text-muted-foreground">
          현재 방송이 종료되었거나 라이브 정보를 찾을 수 없습니다.
        </p>
      </section>
    )
  }

  // 4) success 상태
  const thumbnailSrc =
    data.thumbnailUrl && !imageError
      ? appendCacheBuster(data.thumbnailUrl, thumbnailNonce)
      : null
  const visibleTags = data.tags.slice(0, 4)

  return (
    <section
      aria-label="현재 라이브 방송 정보"
      className="rounded-[16px] border border-red-500/25 bg-card overflow-hidden shadow-sm"
    >
      {/* 실시간 썸네일 프리뷰 (16:9) — 클릭 시 치지직 방송으로 이동 */}
      <a
        href={targetHref}
        target="_blank"
        rel="noopener noreferrer"
        className="group relative block aspect-video w-full overflow-hidden bg-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {thumbnailSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailSrc}
            alt={`${data.liveTitle || "실시간 방송"} 미리보기`}
            onError={() => setImageError(true)}
            className={cn(
              "h-full w-full object-cover transition-transform duration-300",
              data.adult
                ? "blur-xl scale-110 opacity-60"
                : "group-hover:scale-[1.03]"
            )}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-zinc-900 text-zinc-400">
            <Tv className="h-8 w-8 opacity-70" />
            <span className="text-xs font-medium">실시간 방송 미리보기 준비 중</span>
          </div>
        )}

        {/* 좌상단 LIVE 펄스 배지 */}
        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-sm bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow">
          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
          LIVE
        </span>

        {/* 연령 제한 방송 블러 보호 오버레이 */}
        {data.adult ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 px-4 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white shadow">
              <ShieldAlert className="h-3.5 w-3.5" />
              19 연령 제한 방송
            </span>
            <span className="text-xs font-medium text-white/85">
              클릭하여 치지직에서 확인하기
            </span>
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors duration-200">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-bold text-white opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 shadow-md">
              치지직에서 보기
              <ExternalLink className="h-3.5 w-3.5" />
            </span>
          </div>
        )}

        {/* 우하단 동시 시청자 수 pill */}
        <div className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-md bg-black/75 px-2 py-1 text-[11px] font-bold text-white backdrop-blur-xs">
          <Eye className="h-3 w-3 text-red-400" />
          <span className="tabular-nums">{formatViewerCount(data.concurrentUserCount)}</span>
        </div>
      </a>

      {/* 방송 제목 · 카테고리 + 경과 시간 · 태그 */}
      <div className="p-3 sm:p-3.5 flex flex-col gap-2">
        <h3 className="text-[14px] sm:text-[14.5px] font-bold leading-snug text-foreground line-clamp-2 break-words">
          {data.liveTitle || "실시간 방송 중"}
        </h3>

        {(data.liveCategoryValue || elapsedText) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {data.liveCategoryValue && (
              <Badge
                variant="secondary"
                className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
              >
                {data.liveCategoryValue}
              </Badge>
            )}
            {elapsedText && (
              <span className="font-medium text-muted-foreground">
                {elapsedText}
              </span>
            )}
          </div>
        )}

        {/* 방송 태그 (최대 4개) */}
        {visibleTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {visibleTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-0.5 rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
              >
                <Tag className="h-2.5 w-2.5 opacity-70" />
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
