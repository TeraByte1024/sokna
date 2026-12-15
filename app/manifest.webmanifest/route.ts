import type { MetadataRoute } from "next";
import { getChristmasThemeEnabled } from "@/lib/christmas-gift-server";
import { christmasAppIconUrl } from "@/lib/holiday-preview";
import { PWA_APP_ICON, PWA_BACKGROUND_COLOR } from "@/lib/pwa-appearance";

export async function GET() {
  const christmas = await getChristmasThemeEnabled();
  const manifest: MetadataRoute.Manifest = {
    id: "/",
    name: "소리로 크는 나무",
    short_name: "소크나",
    description: "동아리 공연과 선곡회의 안내",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: PWA_BACKGROUND_COLOR,
    theme_color: PWA_BACKGROUND_COLOR,
    icons: christmas ? ([192, 512] as const).map((size) => ({
      src: christmasAppIconUrl(size),
      sizes: `${size}x${size}`,
      type: "image/png",
    })) : [
      {
        src: PWA_APP_ICON,
        sizes: "684x684",
        type: "image/png",
      },
    ],
  };
  return Response.json(manifest, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/manifest+json",
    },
  });
}
