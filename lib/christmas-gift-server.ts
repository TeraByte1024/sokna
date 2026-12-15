import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getIsAdmin } from "@/lib/auth-admin";
import { canViewHolidayPreviewRequest } from "@/lib/holiday-preview-request";
import { CHRISTMAS_THEME_COOKIE, isLocalChristmasDatabase, isLoopbackHost } from "@/lib/holiday-preview";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { isChristmasYear, type ChristmasDrawStatus, type ChristmasEventSettings, type ChristmasEventYears, type ChristmasGiftState } from "@/lib/christmas-gifts";

type PublicFunctions = Database["public"]["Functions"];

type ChristmasRpc = {
  can_access_christmas_private_test: { Args: Record<PropertyKey, never>; Returns: boolean };
  get_christmas_gift_state: { Args: { p_year: number }; Returns: ChristmasGiftState };
  save_christmas_gift: { Args: { p_year: number; p_video_id: string; p_message: string }; Returns: ChristmasGiftState };
  get_christmas_admin_gift_state: { Args: PublicFunctions["get_christmas_admin_gift_state"]["Args"]; Returns: ChristmasGiftState };
  save_christmas_admin_gift: { Args: PublicFunctions["save_christmas_admin_gift"]["Args"]; Returns: ChristmasGiftState };
  get_christmas_draw_status: { Args: { p_year: number }; Returns: ChristmasDrawStatus };
  pick_christmas_gift: { Args: { p_year: number }; Returns: ChristmasDrawStatus };
  reset_christmas_draw: { Args: { p_year: number }; Returns: ChristmasDrawStatus };
  get_christmas_active_year: { Args: Record<PropertyKey, never>; Returns: number | null };
  get_christmas_event_years: { Args: Record<PropertyKey, never>; Returns: ChristmasEventYears };
  get_christmas_event_settings: { Args: { p_year: number }; Returns: ChristmasEventSettings };
  save_christmas_management_settings: {
    Args: {
      p_expected_year: number;
      p_year: number;
      p_enabled: boolean;
      p_event_starts_at: string | null;
      p_event_ends_at: string | null;
      p_submissions_open: boolean;
    };
    Returns: ChristmasEventSettings;
  };
};

// Use concrete Christmas JSON response types and include the settings RPC used by the local fixture.
type ChristmasDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & { Functions: ChristmasRpc };
};

export function canUseChristmasDatabase() {
  return isLocalChristmasDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export const canUseLocalChristmasEvent = cache(async () => canUseChristmasDatabase() && await canViewHolidayPreviewRequest());

export const getChristmasAdminAccess = cache(async () => {
  if (!(await getIsAdmin())) return null;
  if (await canUseLocalChristmasEvent()) return await createClient() as unknown as SupabaseClient<ChristmasDatabase>;

  const hostedAccess = process.env.NODE_ENV === "production" || (
    process.env.NODE_ENV === "development" && !canUseChristmasDatabase() && isLoopbackHost((await headers()).get("host"))
  );
  if (!hostedAccess) return null;

  const client = await createClient() as unknown as SupabaseClient<ChristmasDatabase>;
  const { data, error } = await client.rpc("can_access_christmas_private_test");
  return !error && data === true ? client : null;
});

export const getChristmasSubmissionClient = cache(async () => {
  if (process.env.NODE_ENV === "production" || await canUseLocalChristmasEvent()) {
    return await createClient() as unknown as SupabaseClient<ChristmasDatabase>;
  }
  return getChristmasAdminAccess();
});

async function readChristmasActiveYear(client: SupabaseClient<ChristmasDatabase> | null) {
  if (!client) return null;
  const { data, error } = await client.rpc("get_christmas_active_year");
  return !error && isChristmasYear(data) ? data : null;
}

export const getChristmasActiveYear = cache(async () => readChristmasActiveYear(await getChristmasSubmissionClient()));

export const getChristmasManagementYear = cache(async () => {
  const client = await getChristmasAdminAccess();
  if (!client) return null;
  const { data, error } = await client.rpc("get_christmas_event_years");
  return !error && isChristmasYear(data?.activeYear) ? data.activeYear : null;
});

export const getChristmasEventVisibility = cache(async () => await getChristmasActiveYear() !== null);

export const getChristmasSiteTheme = cache(async () => {
  const production = process.env.NODE_ENV === "production";
  const localEvent = !production && await canUseLocalChristmasEvent();
  if (!production && !localEvent && !(await getChristmasAdminAccess())) return null;

  const preference = (await cookies()).get(CHRISTMAS_THEME_COOKIE)?.value;
  return preference === "on" || (preference !== "off" && localEvent && await getChristmasEventVisibility());
});

export const getChristmasGiftThemeEnabled = cache(async () =>
  (await getChristmasEventVisibility() || await getChristmasManagementYear() !== null) &&
  (await cookies()).get(CHRISTMAS_THEME_COOKIE)?.value !== "off"
);
