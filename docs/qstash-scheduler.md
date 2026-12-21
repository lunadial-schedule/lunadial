# 예약 작업을 Upstash QStash로 옮기기 (운영자 가이드)

**문제 → 해결 → 성공 기준**
GitHub Actions 예약 실행이 자주 빠진다(스트리머 수집 하루 12회 중 12/19 5회, 12/20 4회 실행, 12/21 월요일 Keep-Alive 미실행).
→ Upstash QStash가 운영 API를 직접 호출하게 한다.
→ 7일 동안 수집 스케줄 3개가 하루 12회씩, Keep-Alive가 매주 월요일 1회 성공(HTTP 200)하면 이전 완료로 본다.

---

## 1. 무엇이 바뀌나

| 작업 | 호출 API | 기존(GitHub Actions, UTC cron) | QStash(KST cron) |
| :--- | :--- | :--- | :--- |
| 치지직 수집 | `POST /api/admin/system/maintenance/load-streamers` `{"platform":"chzzk"}` | `17 */2 * * *` (KST 홀수 시 17분) | `CRON_TZ=Asia/Seoul 17 1-23/2 * * *` |
| SOOP 수집 | 같은 API `{"platform":"soop"}` | 같음 | `CRON_TZ=Asia/Seoul 19 1-23/2 * * *` |
| 씨미 수집 | 같은 API `{"platform":"cime"}` | 같음 | `CRON_TZ=Asia/Seoul 21 1-23/2 * * *` |
| Keep-Alive | `POST /api/admin/system/chzzk-session/keep-alive` | `0 0 * * 1` (월 09:00 KST) | `CRON_TZ=Asia/Seoul 10 9 * * 1` (월 09:10 KST) |

- 스케줄 정의 원본: `src/config/qstash-schedules.json` (등록 스크립트와 서버 서명 검증이 같은 값을 쓴다)
- 수집 3개는 2분 간격으로 나눠 동시에 DB를 쓰지 않게 했다. 실행 시간(치지직 15~18초, SOOP 29~39초, 씨미 3~4초)보다 간격이 길다.

### 인증
- QStash 요청: `Upstash-Signature` 헤더(JWT)를 `@upstash/qstash`의 `Receiver`로 검증한다(`src/lib/server/qstash-auth.ts`).
  - 검증 항목: 서명 키(현재/다음 키), 만료 5분, 본문 SHA-256 해시, 호출 대상 URL(`sub`).
  - 서명은 위 2개 예약 API에서만 인정한다(`assertScheduledJobAuthorized`, `src/lib/admin-auth.ts`). 다른 관리자 API는 그대로 `x-admin-token`/관리자 세션만 받는다.
  - QStash에는 `ADMIN_OPS_TOKEN`을 넘기지 않는다.
- 수동 실행: 기존과 같이 `x-admin-token: <ADMIN_OPS_TOKEN>` 헤더 또는 관리자 세션으로 호출할 수 있다. GitHub Actions `workflow_dispatch`도 계속 쓸 수 있다.

### 재시도와 중복 실행
- 각 스케줄은 `retries: 2`(최대 3번 전달), `timeout: 300s`다. 2xx가 아니거나 300초 안에 응답이 없을 때만 재시도한다.
- 스트리머 수집: `platform,channel_id` 기준 upsert라 같은 작업이 두 번 돌아도 데이터가 중복되지 않는다. 플랫폼 API 호출만 한 번 더 늘어난다.
- Keep-Alive: 치지직 Client API 3개가 모두 실패하거나 401/500일 때만 재시도된다. 이미 토큰 갱신·DB 저장이 끝난 뒤의 재시도는 새 리프레시 토큰으로 한 번 더 갱신할 뿐이다. `chzzk_keep_alive_logs`에 시도 기록이 한 줄 더 남을 수 있다.
- 타임아웃(300초)을 Vercel 함수 최대 실행 시간(Fluid compute 기본 300초) 이상으로 잡아, 앞 실행이 끝나기 전에 재시도가 겹쳐 돌지 않게 했다.
- 하루 메시지 수: 수집 36회 + 주 1회 Keep-Alive. 재시도를 모두 써도 무료 한도(하루 1,000건) 안이다. 활성 스케줄 4개(무료 한도 10개).

### Vercel 실행 시간
- 두 API는 GitHub Actions에서 부를 때와 같은 Vercel 함수에서 같은 코드로 돈다. 호출 주체만 바뀌므로 실행 시간 제한 조건은 지금과 같다(SOOP 최대 39초가 지금도 성공 중).
- 라우트에 `maxDuration`을 따로 지정하지 않았다. 프로젝트 기본값을 따른다.

---

## 2. 주인이 할 일 (순서대로)

### 1) Upstash 계정과 QStash 키 준비
1. https://console.upstash.com 에 로그인(또는 가입)한다.
2. 왼쪽 메뉴 **QStash**로 들어간다. 리전은 기본값(EU) 그대로 둔다. 다른 리전을 고르면 그 리전 주소를 `QSTASH_URL`로 넘겨야 한다.
3. **Request Builder / Environment Keys** 영역에서 세 값을 확인한다(화면에 표시만 하고 어디에도 붙여 넣어 공유하지 않는다).
   - `QSTASH_TOKEN` — 스케줄 등록 스크립트용(내 PC에서만 사용, Vercel에 넣지 않아도 된다)
   - `QSTASH_CURRENT_SIGNING_KEY` — 서버 서명 검증용
   - `QSTASH_NEXT_SIGNING_KEY` — 서버 서명 검증용(키 교체 대비)

### 2) Vercel 환경 변수 등록
Vercel → 프로젝트 → Settings → Environment Variables에서 **Production**에 추가한다.

| 이름 | 값 | 비고 |
| :--- | :--- | :--- |
| `QSTASH_CURRENT_SIGNING_KEY` | 콘솔의 Current Signing Key | 필수 |
| `QSTASH_NEXT_SIGNING_KEY` | 콘솔의 Next Signing Key | 필수 |
| `QSTASH_DESTINATION_ORIGIN` | 비워 둠 | 운영 도메인이 `https://lunadial.app`이 아닐 때만 설정 |

환경 변수는 새 배포부터 적용된다. 이 PR이 병합되어 배포되면 같이 반영된다(이미 병합된 뒤 등록했다면 Deployments에서 최신 배포를 **Redeploy** 한다).

### 3) 이 PR(QStash 지원 코드) 병합 → 배포 확인
- 이 단계까지는 GitHub Actions 예약도 그대로 돈다.

### 4) 스케줄 등록 스크립트 실행 (내 PC)
저장소 루트에서 `npm install` 후:

```bash
# Git Bash / macOS / Linux
export QSTASH_TOKEN='콘솔에서 복사한 토큰'
npm run qstash:schedules -- --dry-run   # 등록할 4개 확인(요청 없음)
npm run qstash:schedules                # 등록(같은 scheduleId면 덮어쓰므로 여러 번 실행해도 4개 유지)
npm run qstash:schedules -- --list      # 등록 결과 조회
unset QSTASH_TOKEN
```

```powershell
# Windows PowerShell
$env:QSTASH_TOKEN = '콘솔에서 복사한 토큰'
npm run qstash:schedules -- --dry-run
npm run qstash:schedules
npm run qstash:schedules -- --list
Remove-Item Env:QSTASH_TOKEN
```

### 5) 첫 실행 확인
1. 바로 확인하려면 Upstash 콘솔 → QStash → **Schedules**에서 `lunadial-load-streamers-cime`(실행 3~4초)의 메뉴에서 수동 트리거(**Trigger**)를 누른다. 버튼이 없으면 다음 정시(KST 홀수 시 21분)를 기다린다.
2. QStash → **Logs**에서 해당 메시지가 `DELIVERED`, 응답 코드 200인지 본다.
   - 401이면: Vercel 서명 키 2개가 Production에 들어갔는지, 등록 후 재배포했는지, 등록 URL이 `https://lunadial.app/...`인지 확인한다. Vercel 함수 로그에 `[qstash-auth]` 메시지가 남는다.
3. Supabase `streamers` 테이블에서 해당 플랫폼 행의 `updated_at`이 실행 시각으로 바뀌었는지(변경이 있는 행만) 조회로 확인한다.
4. Keep-Alive는 첫 월요일 09:10 KST 실행 뒤 Logs와 `chzzk_keep_alive_logs`의 새 행으로 확인한다(급하면 콘솔에서 수동 트리거).

### 6) GitHub Actions 예약 끄기 (별도 PR)
- 5)에서 수집 3개가 각각 1회 이상 200으로 끝난 것을 확인한 뒤에 "schedule 트리거 제거" PR을 병합한다.
- 먼저 병합하면 QStash가 없는 상태로 예약이 끊긴다.
- 두 방식이 함께 도는 동안에는 같은 수집이 두 번 돌 수 있지만 upsert라 데이터는 중복되지 않는다.

---

## 3. 운영 메모
- 스케줄을 바꾸려면 `src/config/qstash-schedules.json`을 고치고 4)의 등록 명령을 다시 실행한다. 목록에서 빠진 스케줄은 자동으로 지워지지 않으니 콘솔에서 삭제한다.
- 일시 중지: 콘솔 Schedules에서 Pause. 전체 중단: 해당 스케줄 Delete.
- 서명 키 교체(Rotate) 시: 콘솔에서 교체 → Vercel의 두 값을 새 값으로 바꾸고 재배포한다.
- `QSTASH_TOKEN`은 커밋하거나 채팅·이슈에 붙여 넣지 않는다. 노출되면 콘솔에서 즉시 Rotate 한다.
- QStash Logs에는 API 응답 본문이 남는다. 두 API 응답에는 토큰·채널 이름을 넣지 않도록 되어 있다.
