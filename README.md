# LUNA DIAL (루나 다이얼)

**치지직(CHZZK)·SOOP·씨미(ci.me) 스트리머의 방송 및 콘텐츠 일정을 시청자와 팬이 한눈에 조회·등록·공유할 수 있는 멀티 플랫폼 웹 캘린더 서비스입니다.**

---

## 1. 프로젝트 개요

### 핵심 기능 (현재 서비스 중)
- **멀티 플랫폼 통합 조회**: 치지직(CHZZK), SOOP, 씨미(ci.me) 스트리머의 공개 프로필, 공식 인증 배지, 실시간 라이브 방송 상태 및 방송 상세 정보 표시
- **홈 대시보드 & 전체 캘린더**:
  - 홈 대시보드: 오늘의 일정, 곧 시작할 일정, 현재 라이브 방송 현황
  - 전체 캘린더: 월간/주간 탐색, 플랫폼·카테고리 필터링, 스트리머·일정 통합 검색
- **일정 관리 및 AI 일괄 추출**:
  - 직접 입력을 통한 일정 등록·수정·삭제 및 중복 일정 검사
  - **AI 이미지 일정 추출**: 방송 일정표 이미지를 업로드하면 Google Gemini가 일정을 파싱하여 일괄 등록 지원
- **일정 상세 드로어 & 딥링크 공유**: `/?event=[스케줄ID]`, `/calendar?event=[스케줄ID]` 직접 진입 및 원클릭 일정 링크 복사 지원
- **즐겨찾기 모아보기**: 관심 스트리머 즐겨찾기 등록·관리(최대 100명)
- **반응형 UI & 테마**: 데스크톱 접이식 사이드바, 모바일·태블릿 전체화면 메뉴, 라이트/다크 모드 전환
- **계정 및 공지**: Google OAuth 로그인, 계정 삭제(개인 데이터 영구 삭제 + 공용 일정/로그 익명화), 공지사항 및 업데이트 로그
- **관리자 기능**: 공지사항 작성·수정·삭제, 시스템 업데이트 로그 조회, 플랫폼 스트리머 관리 및 세션 유지

### 기술 스택
- **Framework & UI**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Lucide React
- **Back-end & DB**: Supabase (PostgreSQL, Auth / Google OAuth, Row Level Security, Storage)
- **AI**: Google Gemini API (`@google/genai`)
- **Form / Validation / Utility**: `react-hook-form`, `zod`, `date-fns`, `next-themes`, `react-markdown`, `sonner`
- **CI / 자동화**: GitHub Actions (Lint, Typecheck, Build 검증, 수동 배치 실행), Upstash QStash (스트리머 수집·Keep-Alive 정기 실행)

---

## 2. 로컬 실행 방법

저장소를 클론한 뒤 아래 순서대로 로컬 개발 환경을 구성합니다.

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 설정
# .env.example을 참고해 루트 경로에 .env.local 파일을 생성하고 값을 입력합니다.

# 3. 로컬 개발 서버 실행
npm run dev

# 4. 코드 품질 및 빌드 점검
npm run lint
npm run typecheck
npm run build
```

### 주요 라우트

| 경로 | 설명 | 접근 권한 |
| :--- | :--- | :--- |
| `/` | 홈 대시보드 (오늘의 일정, 곧 시작, 현재 라이브) | 전체 |
| `/calendar` | 전체 캘린더 뷰 (검색, 플랫폼·카테고리 필터) | 전체 |
| `/favorites` | 즐겨찾기 스트리머 관리 및 모아보기 | 로그인 회원 |
| `/notices` | 공지사항 목록 및 상세(`/notices/[id]`) | 전체 |
| `/updates` | 일정 업데이트 로그 | 전체 |
| `/settings/account` | 계정 설정 (즐겨찾기 현황, 계정 삭제) | 로그인 회원 |
| `/terms`, `/privacy` | 이용약관, 개인정보처리방침 (`/policy`는 `/terms`로 영구 리다이렉트) | 전체 |
| `/admin/logs` | 시스템 로그 조회 | 관리자 |
| `/admin/notices` | 공지사항 관리 (등록·수정) | 관리자 |
| `/admin/system/chzzk-session` | 플랫폼 스트리머 관리 및 세션 유지 대시보드 | 관리자 |

---

## 3. 환경변수 설정 (`.env.local`)

프로젝트 루트에 `.env.local` 파일을 생성해 환경변수를 설정합니다. 전체 참고 템플릿은 [.env.example](./.env.example)에서도 확인할 수 있습니다.

### `.env.local` 템플릿

```env
# 애플리케이션 호스트 (로컬 개발 시 http://localhost:3000)
NEXT_PUBLIC_APP_URL=

# [필수] Supabase 연결 설정
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=

# [필수] 시스템 관리자 배치 API 인증 토큰 및 OAuth 토큰 암호화 키 (서버 전용)
ADMIN_OPS_TOKEN=
OAUTH_ENCRYPTION_KEY=

# [운영 필수] Upstash QStash 예약 실행 서명 검증 키 (서버 전용)
QSTASH_CURRENT_SIGNING_KEY=
QSTASH_NEXT_SIGNING_KEY=
# [선택] QStash 호출 대상 origin. 비우면 https://lunadial.app
QSTASH_DESTINATION_ORIGIN=

# [필수 - AI 일정 추출] Google Gemini API 키 (서버 전용)
GEMINI_API_KEY=

# [플랫폼 Open API - 공개 프로필/라이브 조회 및 선택적 OAuth 연동]
CHZZK_CLIENT_ID=
CHZZK_CLIENT_SECRET=
CHZZK_REDIRECT_URI=
CHZZK_OPENAPI_BASE_URL=https://openapi.chzzk.naver.com
NEXT_PUBLIC_ENABLE_CHZZK_CONNECT=false

SOOP_CLIENT_ID=
SOOP_CLIENT_SECRET=
SOOP_REDIRECT_URI=
SOOP_OPENAPI_BASE_URL=https://openapi.sooplive.com
NEXT_PUBLIC_ENABLE_SOOP_CONNECT=false

CIME_CLIENT_ID=
CIME_CLIENT_SECRET=
CIME_REDIRECT_URI=
CIME_OPENAPI_BASE_URL=https://ci.me/api/openapi
NEXT_PUBLIC_ENABLE_CIME_CONNECT=false
```

### 환경변수 설명
1. **기본 & Supabase**
   - `NEXT_PUBLIC_APP_URL`: OAuth 콜백 및 공유 링크 기준 호스트 주소.
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: 브라우저 및 일반 서버 요청용 공개 키.
   - `SUPABASE_SECRET_KEY` *(서버 전용)*: RLS 우회가 필요한 계정 연동 저장·해제, 계정 삭제, 시스템 관리 작업(`src/lib/supabase/admin.ts`) 전용 키.
2. **운영 보안 & AI**
   - `ADMIN_OPS_TOKEN` *(서버 전용)*: `/api/admin/system/*` 내부 배치/운영 API의 `x-admin-token` 헤더 검증용 토큰.
   - `OAUTH_ENCRYPTION_KEY` *(서버 전용)*: 플랫폼 연동 토큰 저장 시 암호화에 사용하는 키.
   - `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` *(서버 전용)*: QStash 예약 요청의 `Upstash-Signature` 검증 키. 스트리머 수집·Keep-Alive API에서만 인정합니다. 로컬 개발에는 필요 없습니다.
   - `QSTASH_DESTINATION_ORIGIN` *(서버 전용, 선택)*: 서명의 호출 대상 URL 검증 기준. 등록 스크립트와 같은 값을 써야 합니다.
   - `QSTASH_TOKEN`은 스케줄 등록 스크립트를 실행할 때만 셸 환경 변수로 넣고, `.env.local`·Vercel에는 저장하지 않습니다. 자세한 절차는 [docs/qstash-scheduler.md](./docs/qstash-scheduler.md).
   - `GEMINI_API_KEY` *(서버 전용)*: 이미지 기반 AI 일정 일괄 추출(`src/app/actions/ai-extract.ts`) 호출용 키.
3. **방송 플랫폼 Open API (치지직 · SOOP · 씨미)**
   - 각 플랫폼의 `*_CLIENT_ID`, `*_CLIENT_SECRET`, `*_OPENAPI_BASE_URL`은 서버에서 스트리머 공개 프로필 및 라이브 상태를 조회하는 데 사용됩니다.
   - `NEXT_PUBLIC_ENABLE_CHZZK_CONNECT`, `NEXT_PUBLIC_ENABLE_SOOP_CONNECT`, `NEXT_PUBLIC_ENABLE_CIME_CONNECT`는 **선택적 플랫폼 계정 OAuth 연동 Feature Flag**이며 현재 운영 환경에서는 기본 비활성(`false`) 상태입니다.

---

## 4. 주요 폴더 구조

```text
src/
├── app/                         # Next.js App Router 페이지 및 API
│   ├── actions/                 # Server Actions (일정, AI 추출, 즐겨찾기, 스트리머, 공지, 로그)
│   ├── api/                     # Route Handlers (라이브 조회, 계정 삭제, OAuth, 관리자 배치)
│   │   └── admin/system/        # 관리자 전용 내부 API (ADMIN_OPS_TOKEN 보호)
│   ├── admin/                   # 관리자 전용 화면 (/admin/logs, /admin/notices 등)
│   ├── calendar/                # 전체 캘린더 화면
│   ├── favorites/               # 즐겨찾기 화면
│   ├── notices/ & updates/      # 공지사항 및 업데이트 로그
│   ├── settings/account/        # 계정 설정 및 삭제
│   └── terms/ & privacy/        # 이용약관, 개인정보처리방침 (/policy → /terms 리다이렉트)
├── components/
│   ├── layout/                  # AppShell, AppSidebar, MobileHeader, MobileMenuOverlay, BrandLogo, SiteFooter
│   ├── dashboard/               # 대시보드 카드, 일정 생성·수정 다이얼로그, AI 추출 폼
│   ├── mypage/                  # 계정 삭제, 플랫폼 연동 카드
│   ├── admin/system/            # 관리자 유지보수 대시보드 UI
│   ├── providers/               # AuthProvider, ThemeProvider
│   └── ui/                      # shadcn/ui 기반 공용 디자인 시스템 컴포넌트
├── config/                      # 플랫폼 정책(platforms.ts), 카테고리, 네비게이션, 환경변수/레이트리밋(env.ts)
├── hooks/                       # 공용 클라이언트 훅 (드로어 히스토리, 모달 히스토리, 라이브 상태 등)
├── lib/
│   ├── supabase/                # client.ts / server.ts / admin.ts / middleware.ts 클라이언트 분리
│   ├── server/                  # 서버 전용 OAuth 핸들러, 암호화, 플랫폼 API 유틸
│   └── ...                      # 대시보드·캘린더 데이터 로더, 링크 검증, 플랫폼 판별 유틸
├── repositories/                # DB 데이터 접근 계층 (connected-accounts.ts)
├── services/                    # 외부 API 연동 및 플랫폼 어댑터 (chzzk / soop / cime)
└── types/                       # 공통 도메인 및 Supabase 타입 정의

supabase/                        # DB 스키마 및 마이그레이션 파일
scripts/qstash/                  # QStash 스케줄 등록 스크립트 (npm run qstash:schedules)
docs/                            # 운영 가이드 (qstash-scheduler.md)
```

---

## 5. 인증·권한 및 데이터 흐름

- **사용자 인증**: Supabase Auth(Google OAuth) 기반 세션 쿠키로 로그인 상태를 유지합니다.
- **권한 구조**: 비회원 / 일반 회원(`user`) / 관리자(`admin`) 3단계로 구분하며, 모든 쓰기·삭제·관리자 작업은 UI 표시 여부와 무관하게 **서버(Server Action / Route Handler / RLS)에서 최종 검증**합니다.
- **내부 배치 인증**: `/api/admin/system/*` 라우트는 브라우저 세션과 별개로 `x-admin-token` 헤더와 `ADMIN_OPS_TOKEN`을 대조해 검증합니다(`src/lib/admin-auth.ts`).
  - 스트리머 수집(`maintenance/load-streamers`)과 Keep-Alive(`chzzk-session/keep-alive`)는 추가로 QStash 서명(`Upstash-Signature`)을 받습니다(`assertScheduledJobAuthorized`).
- **데이터 통신 흐름**: `UI 컴포넌트` → `Server Actions (src/app/actions/) 또는 Route Handlers (src/app/api/)` → `Repository / Platform Adapter` → `Supabase / 외부 Open API`
- **Supabase 클라이언트 분리**:
  - 브라우저: `src/lib/supabase/client.ts`
  - 서버(일반 요청, RLS 적용): `src/lib/supabase/server.ts`
  - 서버(관리자·계정 연동 쓰기·계정 삭제·배치 전용, RLS 우회): `src/lib/supabase/admin.ts`

---

## 6. 운영 및 배포 시 주의사항

- **시크릿 키 관리**: `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `ADMIN_OPS_TOKEN`, `OAUTH_ENCRYPTION_KEY`, 각 플랫폼 `*_CLIENT_SECRET`은 서버 전용 환경변수로만 관리하며 절대 `NEXT_PUBLIC_*`로 노출하지 않습니다.
- **정기 작업 스케줄**: `src/config/qstash-schedules.json`에서 관리하고 Upstash QStash가 실행합니다(치지직·SOOP·씨미 수집 2시간마다 KST 홀수 시 17·19·21분, Keep-Alive 매주 월 09:10 KST). 변경 후에는 `npm run qstash:schedules`로 다시 등록합니다. 절차: [docs/qstash-scheduler.md](./docs/qstash-scheduler.md)
- **레이트리밋 정책**: `src/config/env.ts`의 `RATE_LIMIT`에서 중앙 관리합니다 (일정 생성 `30초`, 일정 수정 `30초`).
- **플랫폼별 운영 정책**: `src/config/platforms.ts`에서 중앙 관리합니다.
  - 자동 수집 최소 팔로워(애청자) 컷라인: 치지직 `5,000` / SOOP `5,000` / 씨미 `500`
  - 인증 배지 정책: 치지직(`PARTNER`, `CHALLENGER`), SOOP(미표시), 씨미(`CIME_PARTNER`, `CIME_BETA` — 관리자 지정 후 자동 수집 시 보존)
- **계정 삭제 데이터 무결성**: `/api/account/delete`는 인증 계정·프로필·즐겨찾기·아바타 파일을 즉시 영구 삭제하고, 공용 일정(`user_id`) 및 업데이트 로그·공지 작성자는 `탈퇴한 사용자`로 익명화한 뒤 최소 운영 로그를 기록합니다.
- **비공식 서비스 고지**: LUNA DIAL은 NAVER Chzzk, SOOP, 씨미(ci.me)의 공식 서비스가 아니며, 공개 데이터만을 활용해 정보를 제공합니다.
