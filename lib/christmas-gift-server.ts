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
type ChristmasDatabase<Functions = ChristmasRpc> = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & { Functions: Functions };
};

type ChristmasAdminReadRpc = Pick<ChristmasRpc,
  "get_christmas_active_year" | "get_christmas_event_years" | "get_christmas_event_settings" | "get_christmas_draw_status"
>;
type ChristmasAdminAccess = {
  client: Pick<SupabaseClient<ChristmasDatabase<ChristmasAdminReadRpc>>, "rpc">;
  readOnly: boolean;
};

export function canUseChristmasDatabase() {
  return isLocalChristmasDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export const canUseLocalChristmasEvent = cache(async () => canUseChristmasDatabase() && await canViewHolidayPreviewRequest());

const getPrivateChristmasGiftClient = cache(async () => {
  if (!(await getIsAdmin())) return null;

  const client = await createClient() as unknown as SupabaseClient<ChristmasDatabase>;
  const { data, error } = await client.rpc("can_access_christmas_private_test");
  return !error && data === true ? client : null;
});

export const getChristmasGiftClient = cache(async () => {
  if (await canUseLocalChristmasEvent()) return await createClient() as unknown as SupabaseClient<ChristmasDatabase>;
  if (process.env.NODE_ENV !== "production") return null;
  return getPrivateChristmasGiftClient();
});

const getLocalhostChristmasClient = cache(async () => {
  if (process.env.NODE_ENV !== "development" || canUseChristmasDatabase()) return null;
  if (!isLoopbackHost((await headers()).get("host"))) return null;
  return getPrivateChristmasGiftClient();
});

export const getChristmasSubmissionClient = cache(async () => {
  if (process.env.NODE_ENV === "production" || await canUseLocalChristmasEvent()) {
    return await createClient() as unknown as SupabaseClient<ChristmasDatabase>;
  }
  return getLocalhostChristmasClient();
});

export const getChristmasAdminAccess = cache(async (): Promise<ChristmasAdminAccess | null> => {
  if (!(await getIsAdmin())) return null;

  const client = await getChristmasGiftClient();
  if (client) return { client, readOnly: false };

  const privateClient = await getLocalhostChristmasClient();
  return privateClient ? { client: privateClient, readOnly: true } : null;
});

async function readChristmasActiveYear(client: SupabaseClient<ChristmasDatabase> | null) {
  if (!client) return null;
  const { data, error } = await client.rpc("get_christmas_active_year");
  return !error && isChristmasYear(data) ? data : null;
}

export const getChristmasActiveYear = cache(async () => readChristmasActiveYear(await getChristmasSubmissionClient()));

export const getChristmasManagementYear = cache(async () => {
  const access = await getChristmasAdminAccess();
  if (!access) return null;
  const { data, error } = await access.client.rpc("get_christmas_event_years");
  return !error && isChristmasYear(data?.activeYear) ? data.activeYear : null;
});

export const getChristmasEventVisibility = cache(async () => await getChristmasActiveYear() !== null);

export const getChristmasLandingTheme = cache(async () => {
  const localEvent = await canUseLocalChristmasEvent();
  if (!localEvent && !(await getLocalhostChristmasClient())) return null;

  const preference = (await cookies()).get(CHRISTMAS_THEME_COOKIE)?.value;
  return preference === "on" || (preference !== "off" && localEvent && await getChristmasEventVisibility());
});

export const getChristmasThemeEnabled = cache(async () =>
  await canUseLocalChristmasEvent() && await getChristmasEventVisibility() &&
  (await cookies()).get(CHRISTMAS_THEME_COOKIE)?.value !== "off"
);

export const getChristmasGiftThemeEnabled = cache(async () =>
  (await getChristmasEventVisibility() || await getChristmasManagementYear() !== null) &&
  (await cookies()).get(CHRISTMAS_THEME_COOKIE)?.value !== "off"
);
