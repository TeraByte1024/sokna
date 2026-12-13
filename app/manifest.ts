import type { MetadataRoute } from "next";
import { getChristmasThemeEnabled } from "@/lib/christmas-gift-server";
import { christmasAppIconUrl } from "@/lib/holiday-preview";

const appThemeColor = "#344B39";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const christmas = await getChristmasThemeEnabled();
  return {
    id: "/",
    name: "소리로 크는 나무",
    short_name: "소크나",
    description: "동아리 공연과 선곡회의 안내",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: appThemeColor,
    theme_color: appThemeColor,
    icons: christmas ? ([192, 512] as const).map((size) => ({
      src: christmasAppIconUrl(size),
      sizes: `${size}x${size}`,
      type: "image/png",
    })) : [
      {
        src: "/logos/logo_app_icon.png",
        sizes: "684x684",
        type: "image/png",
      },
    ],
  };
}
