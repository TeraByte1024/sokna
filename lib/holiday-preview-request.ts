import { headers } from "next/headers";
import { canViewHolidayPreview, isHolidayPreviewEnabled } from "@/lib/holiday-preview";

export async function canViewHolidayPreviewRequest() {
  return isHolidayPreviewEnabled() && canViewHolidayPreview((await headers()).get("host"));
}
