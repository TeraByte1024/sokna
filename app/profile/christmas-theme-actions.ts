"use server";

import { cookies } from "next/headers";
import { getChristmasLandingTheme } from "@/lib/christmas-gift-server";
import { CHRISTMAS_THEME_COOKIE } from "@/lib/holiday-preview";

export async function setChristmasThemePreference(enabled: boolean) {
  if (typeof enabled !== "boolean" || (await getChristmasLandingTheme()) === null) return false;

  (await cookies()).set(CHRISTMAS_THEME_COOKIE, enabled ? "on" : "off", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  return true;
}
