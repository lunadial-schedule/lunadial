"use client"

import { useState, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { toast } from "sonner"
import {
  Loader2,
  Zap,
  ShieldAlert,
  Users,
  Info,
  Play,
  FileJson,
  Copy,
  UserPlus,
  Search,
  CheckCircle2,
} from "lucide-react"
import { format } from "date-fns"
import { ko } from "date-fns/locale"
import {
  getMaintenanceStats,
  revalidateAdminSystemPath,
} from "@/app/actions/admin-maintenance-stats"
import { PLATFORM_POLICIES, SUPPORTED_PLATFORMS } from "@/config/platforms"
import type { SupportedPlatform } from "@/types/live"

const SUMMARY_KEY_MAP: Record<string, string> = {
  platforms: "대상 플랫폼",
  provider_mode: "수집 모드",
  seed_count: "검색 시드 수",
  profile_hydrated_count: "프로필 조회 수",
  unknown_follower_count: "팔로워 확인불가",
  fetched_count: "전체 수집 개수",
  filtered_low_followers: "컷라인 미달(제외)",
  filtered_unknown_followers: "팔로워 불명(제외)",
  upserted_count: "DB 갱신/추가",
  unchanged_count: "변경 없음",
  errors: "오류 발생",
}

interface MaintenanceStats {
  totalActive: number
  byPlatform: Record<SupportedPlatform, number>
  lastVerifiedUpdateAt: string | null
}

interface TaskRunState {
  isLoading: boolean
  isDryRunActive: boolean
  lastResult: Record<string, unknown> | null
  lastPreview?: unknown
  lastRunAt: string | null
  lastRunMode: "dry-run" | "execution" | null
}

export function MaintenanceDashboard() {
  const [stats, setStats] = useState<MaintenanceStats | null>(null)
  const [isStatsLoading, setIsStatsLoading] = useState(true)
  const [selectedPlatform, setSelectedPlatform] = useState<"all" | SupportedPlatform>("all")
  const [taskState, setTaskState] = useState<TaskRunState>({
    isLoading: false,
    isDryRunActive: false,
    lastResult: null,
    lastPreview: null,
    lastRunAt: null,
    lastRunMode: null,
  })

  // 관리자 스트리머 수동 등록/배지 지정 상태
  const [regPlatform, setRegPlatform] = useState<SupportedPlatform>("cime")
  const [regInput, setRegInput] = useState("")
  const [isLookingUp, setIsLookingUp] = useState(false)
  const [isSavingReg, setIsSavingReg] = useState(false)
  const [lookupDone, setLookupDone] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [regForm, setRegForm] = useState<{
    platform: SupportedPlatform
    channelId: string
    channelHandle: string
    name: string
    imageUrl: string
    channelUrl: string
    followerCount: string
    verifiedMarkType: string
    apiHydrated: boolean
    isExisting: boolean
  }>({
    platform: "cime",
    channelId: "",
    channelHandle: "",
    name: "",
    imageUrl: "",
    channelUrl: "",
    followerCount: "",
    verifiedMarkType: "NONE",
    apiHydrated: false,
    isExisting: false,
  })

  useEffect(() => {
    fetchStats()
    const savedState = localStorage.getItem("lunadial_maintenance_load_streamers")
    if (savedState) {
      try {
        const parsed = JSON.parse(savedState) as TaskRunState
        setTaskState({
          ...parsed,
          isLoading: false,
          isDryRunActive: false,
        })
      } catch {
        // ignore
      }
    }
  }, [])

  const updateTaskState = (updates: Partial<TaskRunState>) => {
    setTaskState((prev) => {
      const next = { ...prev, ...updates }
      localStorage.setItem("lunadial_maintenance_load_streamers", JSON.stringify(next))
      return next
    })
  }

  const fetchStats = async () => {
    setIsStatsLoading(true)
    try {
      const data = await getMaintenanceStats()
      setStats(data)
    } catch (e) {
      console.error(e)
    } finally {
      setIsStatsLoading(false)
    }
  }

  const handleRunLoadStreamers = async (isDryRun: boolean) => {
    const platformLabel =
      selectedPlatform === "all"
        ? "전체 플랫폼(치지직·SOOP·씨미)"
        : PLATFORM_POLICIES[selectedPlatform].label
    const confirmMessage = isDryRun
      ? `[${platformLabel}] 스트리머 수집 상태 점검(Dry-run)을 시작합니다. DB 수정은 발생하지 않습니다.`
      : `[${platformLabel}] 스트리머 수집을 실행하시겠습니까? DB가 실제로 업데이트됩니다.`

    if (!confirm(confirmMessage)) return

    try {
      updateTaskState({ isLoading: true, isDryRunActive: isDryRun })

      const res = await fetch("/api/admin/system/maintenance/load-streamers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: isDryRun, platform: selectedPlatform }),
      })

      const result = await res.json()

      if (res.ok && result.success) {
        const summaryText = result.summary
          ? Object.entries(result.summary)
              .filter(([, v]) => typeof v === "number" && v > 0)
              .map(([k, v]) => `${SUMMARY_KEY_MAP[k] || k}: ${v}`)
              .join(", ")
          : ""

        toast.success(
          isDryRun ? `[${platformLabel}] 점검 완료` : `[${platformLabel}] 실행 완료`,
          {
            description: summaryText || result.message || "작업이 완료되었습니다.",
          }
        )

        updateTaskState({
          lastResult: result.summary,
          lastPreview: {
            by_platform: result.by_platform,
            preview: result.preview,
          },
          lastRunAt: new Date().toISOString(),
          lastRunMode: isDryRun ? "dry-run" : "execution",
        })

        if (!isDryRun) {
          fetchStats()
          revalidateAdminSystemPath()
        }
      } else {
        toast.error(`실패: ${result.error || "알 수 없는 에러"}`)
      }
    } catch (error) {
      console.error(error)
      toast.error("통신 오류가 발생했습니다.")
    } finally {
      updateTaskState({ isLoading: false, isDryRunActive: false })
    }
  }

  const handleLookupStreamer = async () => {
    if (!regInput.trim()) {
      toast.error("채널 URL 또는 ID/핸들을 입력해 주세요.")
      return
    }

    setIsLookingUp(true)
    setLookupError(null)

    try {
      const res = await fetch("/api/admin/system/streamers/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "lookup",
          platform: regPlatform,
          input: regInput.trim(),
        }),
      })
      const json = await res.json()

      if (!res.ok || !json.success) {
        setLookupError(json.error || "채널 정보를 조회하지 못했습니다.")
        setLookupDone(false)
        return
      }

      const detectedPlatform: SupportedPlatform = json.parsed?.platform || regPlatform
      const profile = json.profile
      const existing = json.existing

      setRegPlatform(detectedPlatform)
      setRegForm({
        platform: detectedPlatform,
        channelId: profile?.channelId || existing?.channel_id || json.parsed?.channelId || "",
        channelHandle:
          profile?.channelHandle || existing?.channel_handle || json.parsed?.channelHandle || "",
        name: profile?.channelName || existing?.name || "",
        imageUrl: profile?.channelImageUrl || existing?.image_url || "",
        channelUrl: profile?.channelUrl || existing?.channel_url || "",
        followerCount:
          profile?.followerCount !== undefined
            ? String(profile.followerCount)
            : existing?.follower_count !== null && existing?.follower_count !== undefined
              ? String(existing.follower_count)
              : "",
        verifiedMarkType:
          existing?.verified_mark_type || profile?.verifiedMarkType || "NONE",
        apiHydrated: Boolean(profile),
        isExisting: Boolean(existing),
      })
      setLookupDone(true)

      if (!profile) {
        toast.info("API 자동 조회 결과가 없어 수동 입력 모드로 전환했습니다.")
      } else {
        toast.success(`${profile.channelName} 채널 정보를 불러왔습니다.`)
      }
    } catch (error) {
      console.error(error)
      setLookupError("채널 조회 중 통신 오류가 발생했습니다.")
    } finally {
      setIsLookingUp(false)
    }
  }

  const handleSaveManualStreamer = async () => {
    if (!regForm.name.trim()) {
      toast.error("스트리머 이름을 입력해 주세요.")
      return
    }

    setIsSavingReg(true)
    try {
      const res = await fetch("/api/admin/system/streamers/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "upsert",
          platform: regForm.platform,
          channelId: regForm.channelId || null,
          channelHandle: regForm.channelHandle || null,
          name: regForm.name.trim(),
          imageUrl: regForm.imageUrl || null,
          channelUrl: regForm.channelUrl || null,
          followerCount: regForm.followerCount !== "" ? Number(regForm.followerCount) : null,
          verifiedMarkType:
            regForm.verifiedMarkType === "NONE" ? null : regForm.verifiedMarkType,
          apiHydrated: regForm.apiHydrated,
        }),
      })

      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json.error || "스트리머 저장에 실패했습니다.")
        return
      }

      toast.success(json.message || "스트리머가 등록되었습니다.")
      fetchStats()
      revalidateAdminSystemPath()
    } catch (error) {
      console.error(error)
      toast.error("저장 중 통신 오류가 발생했습니다.")
    } finally {
      setIsSavingReg(false)
    }
  }

  const badgeOptions = PLATFORM_POLICIES[regForm.platform].verifiedBadges

  return (
    // 뷰포트가 아닌 본문 폭으로 배치를 바꾼다: 전역 사이드바(248px, 접으면 68px)와 관리자 메뉴 칸(256px + 간격 32px) 때문에
    // 뷰포트 768~1100px에서도 본문이 ~390~440px뿐이라 md:/sm: 기준 가로 배치가 본문을 넘쳐 페이지 가로 스크롤이 생겼다.
    <div className="@container space-y-6">
      {/* 글로벌 통계 요약 카드 */}
      <Card className="bg-primary/5 border-primary/20 shadow-sm">
        <CardContent className="p-4 flex flex-col @xl:flex-row gap-6 justify-between items-center">
          <div className="flex items-center gap-3 min-w-0">
            <ShieldAlert className="w-8 h-8 text-primary" />
            <div>
              <h3 className="font-bold text-lg">데이터베이스 건강 상태</h3>
              <p className="text-sm text-muted-foreground font-medium">
                멀티 플랫폼 스트리머 현황과 마지막 수집 시각을 확인합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 items-center min-w-0">
            <div className="bg-background rounded-md border px-3.5 py-2 flex flex-col items-center">
              <span className="text-xs text-muted-foreground font-semibold">전체 활성</span>
              {isStatsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin mt-1" />
              ) : (
                <span className="font-bold text-lg">{stats?.totalActive || 0}</span>
              )}
            </div>
            {SUPPORTED_PLATFORMS.map((p) => (
              <div
                key={p}
                className="bg-background rounded-md border px-3 py-2 flex flex-col items-center min-w-[74px]"
              >
                <span className="text-xs text-muted-foreground font-semibold">
                  {PLATFORM_POLICIES[p].label}
                </span>
                {isStatsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin mt-1" />
                ) : (
                  <span className="font-bold text-base">
                    {stats?.byPlatform?.[p] || 0}
                  </span>
                )}
              </div>
            ))}
            <div className="bg-background rounded-md border px-3.5 py-2 flex flex-col items-center min-w-[140px]">
              <span className="text-xs text-muted-foreground font-semibold">
                마지막 공식 업데이트
              </span>
              {isStatsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin mt-1" />
              ) : (
                <span className="font-bold text-sm mt-1">
                  {stats?.lastVerifiedUpdateAt
                    ? format(new Date(stats.lastVerifiedUpdateAt), "MM.dd HH:mm", {
                        locale: ko,
                      })
                    : "기록 없음"}
                </span>
              )}
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={fetchStats}
              disabled={isStatsLoading}
            >
              <Zap
                className={`w-4 h-4 ${isStatsLoading ? "animate-pulse delay-100" : ""}`}
              />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 멀티 플랫폼 스트리머 자동 수집 */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold px-1">유지보수 액션</h2>
        <Card className="shadow-sm">
          {/* 좌측 버튼 줄과 우측 요약 2열이 모두 읽히는 폭(본문 48rem)부터 좌우로 나눈다 */}
          <div className="flex flex-col @3xl:flex-row shrink-0">
            <div className="@container min-w-0 p-5 @3xl:w-[55%] border-b @3xl:border-b-0 @3xl:border-r flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <h3 className="font-bold text-lg flex items-center gap-2">
                  <Users className="w-5 h-5 text-blue-500" />
                  최상위 스트리머 자동 수집 (멀티 플랫폼)
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  플랫폼별 컷라인(치지직 5,000 / SOOP 애청자 5,000 / 씨미 500) 기준으로
                  실시간 라이브 채널을 수집하고 팔로워·프로필을 갱신합니다.
                </p>
              </div>

              <div className="flex flex-col @sm:flex-row @sm:flex-wrap @sm:items-center gap-3 pt-2 border-t">
                <Select
                  value={selectedPlatform}
                  onValueChange={(v) => setSelectedPlatform(v as "all" | SupportedPlatform)}
                >
                  <SelectTrigger className="w-full @sm:w-[160px]">
                    <SelectValue placeholder="플랫폼 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">전체 플랫폼</SelectItem>
                    {SUPPORTED_PLATFORMS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {PLATFORM_POLICIES[p].label} (컷라인{" "}
                        {PLATFORM_POLICIES[p].minFollowers.toLocaleString()})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() => handleRunLoadStreamers(true)}
                    disabled={taskState.isLoading}
                    className="font-semibold"
                  >
                    {taskState.isLoading && taskState.isDryRunActive ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Info className="w-4 h-4 mr-2 text-blue-500" />
                    )}
                    상태 점검 (Dry-run)
                  </Button>
                  <Button
                    variant="default"
                    onClick={() => handleRunLoadStreamers(false)}
                    disabled={taskState.isLoading}
                    className="font-semibold"
                  >
                    {taskState.isLoading && !taskState.isDryRunActive ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4 mr-2" />
                    )}
                    실제 실행
                  </Button>
                </div>
              </div>
            </div>

            <div className="@container flex-1 min-w-0 p-5 bg-muted/10 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold flex items-center gap-1.5 opacity-80">
                    <FileJson className="w-4 h-4" />
                    최근 요약
                  </h4>
                  {Boolean(taskState.lastPreview) && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          JSON.stringify(taskState.lastPreview, null, 2)
                        )
                        toast.success("상세 결과(JSON)가 클립보드에 복사되었습니다.")
                      }}
                      title="상세 결과(JSON) 복사"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
                {taskState.lastRunAt && (
                  <Badge
                    variant={
                      taskState.lastRunMode === "dry-run" ? "secondary" : "default"
                    }
                    className="text-[10px] px-1.5 py-0"
                  >
                    {taskState.lastRunMode === "dry-run"
                      ? "점검 (Dry-run)"
                      : "실제 업데이트"}
                  </Badge>
                )}
              </div>

              <div className="flex-1">
                {taskState.lastResult ? (
                  <div className="grid grid-cols-1 @[16rem]:grid-cols-2 gap-2">
                    {Object.entries(taskState.lastResult).map(([k, v]) => (
                      <div
                        key={k}
                        className="min-w-0 bg-background border rounded px-2 py-1 flex items-center justify-between text-xs"
                      >
                        <span
                          className="min-w-0 text-muted-foreground truncate max-w-[130px]"
                          title={k}
                        >
                          {SUMMARY_KEY_MAP[k] || k}
                        </span>
                        <span className="min-w-0 font-bold font-mono ml-2 text-right break-all">
                          {String(v ?? "-")}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-full text-xs text-muted-foreground pb-4 pt-8">
                    저장된 요약 정보가 없습니다. 버튼을 눌러보세요.
                  </div>
                )}
              </div>

              {taskState.lastRunAt && (
                <div className="text-[10px] text-muted-foreground text-right mt-3">
                  실행 날짜:{" "}
                  {format(new Date(taskState.lastRunAt), "yyyy.MM.dd HH:mm:ss", {
                    locale: ko,
                  })}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* 관리자 URL/ID 스트리머 수동 등록 및 배지 지정 카드 */}
        <Card className="shadow-sm">
          <CardContent className="p-5 space-y-5">
            <div className="space-y-1">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-500" />
                스트리머 URL/ID 수동 등록 및 배지 지정
              </h3>
              <p className="text-sm text-muted-foreground">
                팔로워 컷라인 미만 스트리머를 예외 등록하거나 씨미 파트너/개국공신 배지를
                직접 지정합니다. URL을 넣으면 플랫폼을 자동으로 인식합니다.
              </p>
            </div>

            <div className="flex flex-col @lg:flex-row gap-2.5">
              <Select
                value={regPlatform}
                onValueChange={(v) => setRegPlatform(v as SupportedPlatform)}
              >
                <SelectTrigger className="w-full @lg:w-[130px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_PLATFORMS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {PLATFORM_POLICIES[p].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={regInput}
                onChange={(e) => setRegInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    void handleLookupStreamer()
                  }
                }}
                placeholder="채널 URL 또는 ID/핸들 입력 (예: https://ci.me/@handle, https://www.sooplive.com/station/id)"
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleLookupStreamer}
                disabled={isLookingUp}
                className="shrink-0 font-semibold"
              >
                {isLookingUp ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Search className="w-4 h-4 mr-2" />
                )}
                채널 조회
              </Button>
            </div>

            {lookupError && (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive font-medium">
                {lookupError}
              </div>
            )}

            {lookupDone ? (
              <div className="rounded-lg border bg-muted/20 p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-11 w-11 border">
                      <AvatarImage src={regForm.imageUrl || undefined} alt={regForm.name} />
                      <AvatarFallback>{regForm.name?.[0] || "?"}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 font-bold text-sm truncate">
                          {regForm.name || "(이름 입력 필요)"}
                        </span>
                        <Badge variant="secondary" className="text-[10px]">
                          {PLATFORM_POLICIES[regForm.platform].label}
                        </Badge>
                        {regForm.isExisting && (
                          <Badge variant="outline" className="text-[10px] text-emerald-600">
                            기존 등록됨 (업데이트)
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        ID: {regForm.channelId || "-"}
                        {regForm.channelHandle ? ` · @${regForm.channelHandle}` : ""}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 @lg:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">스트리머 이름 *</Label>
                    <Input
                      value={regForm.name}
                      onChange={(e) => setRegForm((p) => ({ ...p, name: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">채널 ID</Label>
                    <Input
                      value={regForm.channelId}
                      onChange={(e) =>
                        setRegForm((p) => ({ ...p, channelId: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">채널 URL</Label>
                    <Input
                      value={regForm.channelUrl}
                      onChange={(e) =>
                        setRegForm((p) => ({ ...p, channelUrl: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {PLATFORM_POLICIES[regForm.platform].followerUnitLabel} 수
                    </Label>
                    <Input
                      type="number"
                      value={regForm.followerCount}
                      onChange={(e) =>
                        setRegForm((p) => ({ ...p, followerCount: e.target.value }))
                      }
                    />
                  </div>
                  {regForm.platform === "cime" && (
                    <div className="space-y-1">
                      <Label className="text-xs">씨미 핸들 (@ 제외)</Label>
                      <Input
                        value={regForm.channelHandle}
                        onChange={(e) =>
                          setRegForm((p) => ({ ...p, channelHandle: e.target.value }))
                        }
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label className="text-xs">인증 배지</Label>
                    {badgeOptions.length === 0 ? (
                      <div className="h-9 rounded-md border bg-muted/40 px-3 flex items-center text-xs text-muted-foreground">
                        SOOP은 공식 인증 배지 미표시
                      </div>
                    ) : (
                      <Select
                        value={regForm.verifiedMarkType}
                        onValueChange={(v) =>
                          setRegForm((p) => ({ ...p, verifiedMarkType: v }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="배지 선택" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NONE">없음</SelectItem>
                          {badgeOptions.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={handleSaveManualStreamer}
                    disabled={isSavingReg}
                    className="font-semibold"
                  >
                    {isSavingReg ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                    )}
                    DB 등록 / 업데이트
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                URL 또는 채널 ID를 입력하고 <strong>채널 조회</strong>를 누르면 미리보기와 배지 설정 폼이 표시됩니다.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
