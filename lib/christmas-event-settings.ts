import { bookingDeadlineInput } from "@/lib/ticket-reservations";
import type { ChristmasEventSettings } from "@/lib/christmas-gifts";

export const christmasDateFields = [
  { name: "eventStartsAt", label: "운영 시작" },
  { name: "eventEndsAt", label: "운영 종료" },
] as const;

type SettingsResult = { ok: true; settings: Omit<ChristmasEventSettings, "visibleNow" | "submissionsOpen"> } | { ok: false; error: string };

export function readChristmasEventSettings(form: FormData): SettingsResult {
  const dates = {} as Record<(typeof christmasDateFields)[number]["name"], string | null>;
  for (const { name, label } of christmasDateFields) {
    const input = form.get(name);
    if (input === "") {
      dates[name] = null;
      continue;
    }
    const parsed = typeof input === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input) ? Date.parse(`${input}:00+09:00`) : NaN;
    if (!Number.isFinite(parsed) || bookingDeadlineInput(new Date(parsed).toISOString()) !== input) {
      return { ok: false, error: `${label} 일시를 확인해 주세요.` };
    }
    dates[name] = new Date(parsed).toISOString();
  }

  const { eventStartsAt, eventEndsAt } = dates;
  if (eventStartsAt && eventEndsAt && eventStartsAt >= eventEndsAt) return { ok: false, error: "운영 종료는 시작보다 늦어야 해요." };
  return { ok: true, settings: { ...dates, enabled: form.get("enabled") === "on" } };
}
