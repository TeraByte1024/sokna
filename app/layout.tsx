import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { ChristmasThemeProvider } from "@/components/christmas-theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { SiteSessionEffects } from "@/components/site-session-effects";
import { getChristmasSiteTheme } from "@/lib/christmas-gift-server";
import { christmasAppIconUrl } from "@/lib/holiday-preview";
import { iphoneStartupImages, PWA_APP_ICON } from "@/lib/pwa-appearance";
import "./globals.css";

const defaultUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(defaultUrl),
  title: {
    default: "소리로 크는 나무",
    template: "%s | 소리로 크는 나무",
  },
  description: "한양대 X 한양여대 연합 밴드동아리",
  verification: {
    google: "BF6i3XNjuqHzSeTdRvCbCd69Qi6_dA4SO4T2BLE4cLQ",
  },
  appleWebApp: {
    capable: true,
    title: "소크나",
    statusBarStyle: "default",
  },
};

const geistSans = Geist({
  variable: "--font-geist-sans",
  display: "swap",
  subsets: ["latin"],
});

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const christmasTheme = await getChristmasSiteTheme();

  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href={christmasTheme ? christmasAppIconUrl(192) : PWA_APP_ICON} />
        {/* Safari needs these links in the initial head, independent of streamed metadata. */}
        {iphoneStartupImages.map(({ filename, media }) => (
          <link key={filename} rel="apple-touch-startup-image" href={`/app-startup/${filename}`} media={media} />
        ))}
      </head>
      <body className={`${geistSans.className} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ChristmasThemeProvider initialTheme={christmasTheme}>{children}</ChristmasThemeProvider>
          <SiteSessionEffects />
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
