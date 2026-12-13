import { ImageResponse } from "next/og";
import { SnowyAppTreeMark } from "@/components/christmas-logo-decoration";
import { canUseLocalChristmasEvent, getChristmasEventVisibility } from "@/lib/christmas-gift-server";
import { CHRISTMAS_APP_ICON_BACKGROUND } from "@/lib/holiday-preview";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (!(await canUseLocalChristmasEvent()) || !(await getChristmasEventVisibility())) return new Response(null, { status: 404, headers });

  const size = new URL(request.url).searchParams.get("size") === "192" ? 192 : 512;
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", background: CHRISTMAS_APP_ICON_BACKGROUND }}>
      <SnowyAppTreeMark size={size} />
    </div>,
    { width: size, height: size, headers },
  );
}
