"use server";

import { revalidatePath } from "next/cache";
import { getIsAdmin } from "@/lib/auth-admin";
import { getChristmasGiftClient } from "@/lib/christmas-gift-server";
import { readChristmasEventSettings } from "@/lib/christmas-event-settings";
import { isChristmasYear } from "@/lib/christmas-gifts";
import { ADMIN_CHRISTMAS_PATH, ADMIN_EVENTS_PATH, CHRISTMAS_GIFTS_PATH } from "@/lib/holiday-preview";

function refreshChristmasPages() {
  revalidatePath(CHRISTMAS_GIFTS_PATH);
  revalidatePath(ADMIN_EVENTS_PATH);
  revalidatePath(ADMIN_CHRISTMAS_PATH);
}

export async function saveChristmasEventSettings(year: number, form: FormData) {
  const client = await getChristmasGiftClient();
  if (!client || !(await getIsAdmin())) return { ok: false, message: "이벤트를 설정할 권한이 없습니다." } as const;
  if (!isChristmasYear(year)) return { ok: false, message: "이벤트 연도를 확인해 주세요." } as const;
  const parsed = readChristmasEventSettings(form);
  if (!parsed.ok) return { ok: false, message: parsed.error } as const;
  const settings = parsed.settings;
  const { data, error } = await client.rpc("update_christmas_event_settings", {
    p_year: year,
    p_enabled: settings.enabled,
    p_event_starts_at: settings.eventStartsAt,
    p_event_ends_at: settings.eventEndsAt,
  });
  if (error || !data) return { ok: false, message: "이벤트 설정을 저장하지 못했습니다." } as const;

  refreshChristmasPages();
  return { ok: true, settings: data } as const;
}

export async function setChristmasSubmissionsOpen(year: number, open: boolean) {
  const client = await getChristmasGiftClient();
  if (!client || !(await getIsAdmin())) return { ok: false, message: "이벤트를 설정할 권한이 없습니다." } as const;
  if (!isChristmasYear(year) || typeof open !== "boolean") return { ok: false, message: "응모 설정을 확인해 주세요." } as const;

  const { data, error } = await client.rpc("set_christmas_submissions_open", { p_year: year, p_submissions_open: open });
  if (error || !data) return { ok: false, message: "응모 설정을 저장하지 못했습니다." } as const;
  revalidatePath(CHRISTMAS_GIFTS_PATH);
  revalidatePath(ADMIN_CHRISTMAS_PATH);
  return { ok: true, settings: data } as const;
}

export async function saveChristmasEventYear(year: number, activate: boolean) {
  const client = await getChristmasGiftClient();
  if (!client || !(await getIsAdmin())) return { ok: false, message: "이벤트를 설정할 권한이 없습니다." } as const;
  if (!isChristmasYear(year) || typeof activate !== "boolean") return { ok: false, message: "연도를 네 자리 숫자로 입력해 주세요." } as const;

  const { data, error } = await client.rpc("manage_christmas_event_year", { p_year: year, p_activate: activate });
  if (error || !data) return { ok: false, message: "이벤트 연도를 저장하지 못했습니다." } as const;
  refreshChristmasPages();
  return { ok: true } as const;
}

async function runChristmasDraw(year: number, rpc: "pick_christmas_gift" | "reset_christmas_draw", failureMessage: string) {
  const client = await getChristmasGiftClient();
  if (!client || !(await getIsAdmin())) return { ok: false, message: "선물 뽑기 권한이 없습니다." } as const;
  if (!isChristmasYear(year)) return { ok: false, message: "이벤트 연도를 확인해 주세요." } as const;

  const { data, error } = await client.rpc(rpc, { p_year: year });
  if (error?.message === "no_gift_available") return { ok: false, message: "뽑을 수 있는 추천곡이 없습니다." } as const;
  if (error || !data) return { ok: false, message: failureMessage } as const;

  revalidatePath(ADMIN_CHRISTMAS_PATH);
  return { ok: true, result: data } as const;
}

export async function pickChristmasGift(year: number) {
  return runChristmasDraw(year, "pick_christmas_gift", "추천곡을 뽑지 못했습니다. 다시 시도해 주세요.");
}

export async function resetChristmasDraw(year: number) {
  return runChristmasDraw(year, "reset_christmas_draw", "뽑기 기록을 초기화하지 못했습니다. 다시 시도해 주세요.");
}
