import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { SiteSessionEffects } from "@/components/site-session-effects";
import { getChristmasThemeEnabled } from "@/lib/christmas-gift-server";
import { christmasAppIconUrl } from "@/lib/holiday-preview";
import "./globals.css";

const defaultUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : "http://localhost:3000";

const baseMetadata: Metadata = {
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

export async function generateMetadata(): Promise<Metadata> {
  const christmas = await getChristmasThemeEnabled();
  return {
    ...baseMetadata,
    icons: { apple: christmas ? christmasAppIconUrl(192) : "/logos/logo_app_icon.png" },
  };
}

const geistSans = Geist({
  variable: "--font-geist-sans",
  display: "swap",
  subsets: ["latin"],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body className={`${geistSans.className} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <SiteSessionEffects />
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
