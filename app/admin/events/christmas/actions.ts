"use server";

import { revalidatePath } from "next/cache";
import { getIsAdmin } from "@/lib/auth-admin";
import { getChristmasGiftClient, getChristmasManagementYear } from "@/lib/christmas-gift-server";
import { readChristmasEventSettings } from "@/lib/christmas-event-settings";
import { isChristmasYear } from "@/lib/christmas-gifts";
import { ADMIN_CHRISTMAS_PATH, ADMIN_EVENTS_PATH, CHRISTMAS_EVENT_PATH } from "@/lib/holiday-preview";

function refreshChristmasPages() {
  for (const page of ["/", CHRISTMAS_EVENT_PATH, ADMIN_EVENTS_PATH, ADMIN_CHRISTMAS_PATH]) revalidatePath(page);
}

export async function saveChristmasEventSettings(expectedYear: number, form: FormData) {
  const client = await getChristmasGiftClient();
  if (!client || !(await getIsAdmin())) return { ok: false, message: "이벤트를 설정할 권한이 없습니다." } as const;
  if (!isChristmasYear(expectedYear)) return { ok: false, message: "이벤트 연도를 확인해 주세요." } as const;
  const parsed = readChristmasEventSettings(form);
  if (!parsed.ok) return { ok: false, message: parsed.error } as const;
  const settings = parsed.settings;
  const { data, error } = await client.rpc("save_christmas_management_settings", {
    p_expected_year: expectedYear,
    p_year: settings.year,
    p_enabled: settings.enabled,
    p_event_starts_at: settings.eventStartsAt,
    p_event_ends_at: settings.eventEndsAt,
    p_submissions_open: settings.submissionsOpen,
  });
  if (error?.code === "40001") return { ok: false, message: "이벤트 연도가 변경됐어요. 새로고침한 뒤 다시 저장해 주세요." } as const;
  if (error || !data) return { ok: false, message: "이벤트 설정을 저장하지 못했습니다." } as const;

  refreshChristmasPages();
  return { ok: true, settings: data } as const;
}

async function runChristmasDraw(year: number, rpc: "pick_christmas_gift" | "reset_christmas_draw", failureMessage: string) {
  const client = await getChristmasGiftClient();
  if (!client || !(await getIsAdmin())) return { ok: false, message: "선물 뽑기 권한이 없습니다." } as const;
  if (!isChristmasYear(year) || year !== await getChristmasManagementYear()) {
    return { ok: false, message: "이벤트 연도가 변경됐어요. 새로고침 후 다시 시도해 주세요." } as const;
  }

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
