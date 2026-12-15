import { NextResponse } from "next/server";
import { getChristmasSiteTheme } from "@/lib/christmas-gift-server";
import { CHRISTMAS_THEME_COOKIE } from "@/lib/holiday-preview";

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) return new Response(null, { status: 403 });

  const enabled: unknown = await request.json().catch(() => null);
  if (typeof enabled !== "boolean") return new Response(null, { status: 400 });
  if ((await getChristmasSiteTheme()) === null) return new Response(null, { status: 404 });

  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  response.cookies.set(CHRISTMAS_THEME_COOKIE, enabled ? "on" : "off", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
