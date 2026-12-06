import { type NextRequest, NextResponse } from "next/server"
import { isSupportedPlatform } from "@/config/platforms"
import { handleOAuthCallback } from "@/lib/server/oauth/handlers"

export const dynamic = "force-dynamic"

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params
  if (!isSupportedPlatform(provider)) {
    return NextResponse.json({ error: "지원하지 않는 연동 플랫폼입니다." }, { status: 404 })
  }
  return handleOAuthCallback(request, provider)
}
