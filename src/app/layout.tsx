/**
 * 루트 레이아웃
 *
 * 전체 앱에 적용되는 레이아웃. 폰트, 헤더, 토스터, Google AdSense 스크립트를 포함한다.
 */
import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Jua } from "next/font/google";
import Script from "next/script";
import { AppShell } from "@/components/layout/app-shell";
import { TopProgressBar } from "@/components/layout/top-progress-bar";
import { AuthProvider } from "@/components/providers/auth-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const jua = Jua({
  variable: "--font-brand-jua",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "LUNA DIAL - 스트리머 일정",
  description: "Streamer Calendar",
  verification: {
    google: "M-4hkpR42Rtc0HGmEO-Sfo1tn-YKcjgNHQQIKrwYsxE",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        {process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_PUBLISHER_ID && (
          <meta
            name="google-adsense-account"
            content={process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_PUBLISHER_ID}
          />
        )}
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${jua.variable} antialiased min-h-screen bg-background font-sans`}
      >
        <ThemeProvider>
          <AuthProvider>
            <Suspense fallback={null}>
              <TopProgressBar />
            </Suspense>
            <AppShell>{children}</AppShell>
            <Toaster />
          </AuthProvider>
        </ThemeProvider>

        {/* 광고·분석 스크립트: 핵심 콘텐츠 렌더 이후 유휴 시점에 로드 */}
        <Script
          strategy="lazyOnload"
          src="https://www.googletagmanager.com/gtag/js?id=G-1MEXXLESCG"
        />
        <Script
          id="google-analytics"
          strategy="lazyOnload"
          dangerouslySetInnerHTML={{
            __html: `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-1MEXXLESCG');
`,
          }}
        />
        {process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_PUBLISHER_ID && (
          <Script
            id="google-adsense"
            strategy="lazyOnload"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_PUBLISHER_ID}`}
            crossOrigin="anonymous"
          />
        )}
      </body>
    </html>
  );
}
