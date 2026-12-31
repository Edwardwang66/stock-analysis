import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { resolvePublicSiteUrl } from "@/lib/public-site-url.mjs";
import "./globals.css";
import HotKeys from "@/components/HotKeys";
import ErrorCollector from "@/components/ErrorCollector";
import AppShell from "@/components/shell/AppShell";
import { PREFS_BOOT_SCRIPT } from "@/lib/prefs";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
const PUBLIC_SITE_URL = resolvePublicSiteUrl();
const SHARE_TITLE = "Edward Wang · Multi-Market Workbench";
const SHARE_DESCRIPTION =
  "Markets, signals and evidence across global assets.";
const SHARE_IMAGE_ALT =
  "Edward Wang Multi-Market Workbench: markets, signals, and evidence across US, Hong Kong, mainland China, digital assets, and benchmarks.";
const SHARE_IMAGE = {
  url: new URL("og-card-v1.png", PUBLIC_SITE_URL),
  width: 1200,
  height: 630,
  type: "image/png",
  alt: SHARE_IMAGE_ALT,
};

export const metadata: Metadata = {
  title: "Multi-Market Workbench",
  description: "Quotes for US, Hong Kong, mainland China, crypto and indices, with rule-based technical analysis, price alerts and a static, zero-cost deployment.",
  manifest: `${BASE_PATH}/manifest.json`,
  metadataBase: PUBLIC_SITE_URL,
  openGraph: {
    type: "website",
    siteName: SHARE_TITLE,
    locale: "en_US",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    url: PUBLIC_SITE_URL,
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    images: [SHARE_IMAGE],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f5" },
    { media: "(prefers-color-scheme: dark)", color: "#1f1e1c" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // 主题、涨跌配色和语言由内联脚本在首次绘制前写到 <html> 上,所以这里的属性允许与服务端输出不同
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT_SCRIPT }} />
      </head>
      <body>
        <HotKeys />
        <ErrorCollector />
        <AppShell>{children}</AppShell>
        {process.env.VERCEL === "1" && <Analytics />}
      </body>
    </html>
  );
}
