#!/usr/bin/env node
/**
 * LUNA DIAL 예약 작업을 Upstash QStash 스케줄로 등록·조회한다.
 *
 * 사용법:
 *   QSTASH_TOKEN=... node scripts/qstash/register-schedules.mjs --dry-run   # 등록할 내용만 출력
 *   QSTASH_TOKEN=... node scripts/qstash/register-schedules.mjs             # 등록(같은 scheduleId면 덮어씀)
 *   QSTASH_TOKEN=... node scripts/qstash/register-schedules.mjs --list      # 현재 등록된 스케줄 조회
 *
 * 환경 변수:
 *   QSTASH_TOKEN               (필수) Upstash 콘솔의 QStash 토큰. 인자로 받지 않는 이유는 셸 기록에 남지 않게 하기 위해서다.
 *   QSTASH_URL                 (선택) 리전별 QStash 주소. 비우면 EU 기본 주소(https://qstash.upstash.io).
 *   QSTASH_DESTINATION_ORIGIN  (선택) 호출 대상 origin. 비우면 src/config/qstash-schedules.json의 appOrigin.
 *                              Vercel의 같은 이름 환경 변수와 반드시 같아야 서명 검증(sub)이 통과한다.
 */
import { readFile } from "node:fs/promises"
import { Client } from "@upstash/qstash"

const CONFIG_URL = new URL("../../src/config/qstash-schedules.json", import.meta.url)

function print(line = "") {
  process.stdout.write(`${line}\n`)
}

function fail(message) {
  process.stderr.write(`오류: ${message}\n`)
  process.exit(1)
}

async function loadConfig() {
  const raw = await readFile(CONFIG_URL, "utf8")
  const config = JSON.parse(raw)
  if (!config || !Array.isArray(config.schedules) || config.schedules.length === 0) {
    fail("qstash-schedules.json에 schedules가 없습니다.")
  }
  return config
}

function buildRequests(config) {
  const origin = (process.env.QSTASH_DESTINATION_ORIGIN || config.appOrigin).replace(/\/+$/, "")
  if (!/^https:\/\//.test(origin)) {
    fail(`호출 대상 origin은 https여야 합니다: ${origin}`)
  }

  return config.schedules.map((schedule) => ({
    scheduleId: schedule.scheduleId,
    destination: `${origin}${schedule.path}`,
    cron: schedule.cron,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(schedule.body ?? {}),
    retries: schedule.retries,
    timeout: schedule.timeoutSeconds,
  }))
}

function describe(request) {
  return `- ${request.scheduleId}\n    cron: ${request.cron}\n    POST ${request.destination}\n    body: ${request.body}\n    retries: ${request.retries}, timeout: ${request.timeout}s`
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const dryRun = args.has("--dry-run")
  const listOnly = args.has("--list")

  const config = await loadConfig()
  const requests = buildRequests(config)

  if (dryRun) {
    print("[dry-run] 아래 스케줄을 등록합니다(실제 요청 없음).")
    requests.forEach((request) => print(describe(request)))
    return
  }

  const token = process.env.QSTASH_TOKEN
  if (!token) fail("QSTASH_TOKEN 환경 변수가 필요합니다.")

  const client = new Client({
    token,
    ...(process.env.QSTASH_URL ? { baseUrl: process.env.QSTASH_URL } : {}),
  })

  if (listOnly) {
    const schedules = await client.schedules.list()
    print(`등록된 스케줄 ${schedules.length}개`)
    for (const schedule of schedules) {
      print(
        `- ${schedule.scheduleId}  cron="${schedule.cron}"  ${schedule.method ?? "POST"} ${schedule.destination}${schedule.isPaused ? "  (일시정지)" : ""}`
      )
    }
    return
  }

  for (const request of requests) {
    await client.schedules.create(request)
    print(`등록 완료\n${describe(request)}`)
  }
  print("\n모든 스케줄을 등록했습니다. 첫 실행까지 최대 1분 정도 걸릴 수 있습니다.")
}

main().catch((err) => {
  // 토큰이 메시지에 섞일 수 있는 요청 객체 전체 대신 메시지만 출력한다.
  fail(err instanceof Error ? err.message : String(err))
})
