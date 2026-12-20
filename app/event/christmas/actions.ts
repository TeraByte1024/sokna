"use server";

import { CHRISTMAS_MESSAGE_LIMIT, CHRISTMAS_SUBMISSIONS_CLOSED, isChristmasYear, parseChristmasVideoId, type ChristmasActionResult } from "@/lib/christmas-gifts";
import { getChristmasAdminAccess, getChristmasSubmissionClient } from "@/lib/christmas-gift-server";

const unavailable = { ok: false, message: "지금은 크리스마스 이벤트에 참여할 수 없어요." } as const;

export async function saveChristmasGift(year: number, form: FormData): Promise<ChristmasActionResult> {
  const client = await getChristmasSubmissionClient();
  if (!client || !isChristmasYear(year)) return unavailable;

  const link = form.get("youtube");
  const videoId = typeof link === "string" && link.length <= 2048 ? parseChristmasVideoId(link) : null;
  if (!videoId) return { ok: false, message: "유효한 유튜브 영상 링크를 입력해 주세요." };

  const rawMessage = form.get("message");
  const normalizedMessage = typeof rawMessage === "string"
    ? rawMessage.replace(/\r\n?/g, "\n").replace(/^[^\S\n]+|[^\S\n]+$/g, "")
    : "";
  const message = normalizedMessage.trim() ? normalizedMessage : "";
  if (Array.from(message).length > CHRISTMAS_MESSAGE_LIMIT) {
    return { ok: false, message: `메시지는 ${CHRISTMAS_MESSAGE_LIMIT}자까지 남길 수 있어요.` };
  }

  const args = { p_year: year, p_video_id: videoId, p_message: message };
  const memberResult = await client.rpc("save_christmas_gift", args);
  const { data, error } = memberResult.error?.code === "P0002" && await getChristmasAdminAccess()
    ? await client.rpc("save_christmas_admin_gift", args)
    : memberResult;
  if (error?.code === "P0002") return { ...unavailable, refresh: true };
  if (error?.code === "P0001" && error.message === "submissions_closed") {
    return { ok: false, message: CHRISTMAS_SUBMISSIONS_CLOSED, refresh: true };
  }
  return data && !error ? { ok: true, state: data } : unavailable;
}
