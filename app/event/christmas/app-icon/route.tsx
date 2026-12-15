import { ImageResponse } from "next/og";
import { SnowyAppTreeMark } from "@/components/christmas-logo-decoration";
import { getChristmasSiteTheme } from "@/lib/christmas-gift-server";
import { CHRISTMAS_APP_ICON_BACKGROUND } from "@/lib/holiday-preview";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (process.env.NODE_ENV !== "production" && (await getChristmasSiteTheme()) === null) {
    return new Response(null, { status: 404, headers });
  }

  const size = new URL(request.url).searchParams.get("size") === "192" ? 192 : 512;
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", background: CHRISTMAS_APP_ICON_BACKGROUND }}>
      <SnowyAppTreeMark size={size} />
    </div>,
    { width: size, height: size, headers },
  );
}
