export const CHRISTMAS_GIFTS_PATH = "/christmas/gifts";
export const CHRISTMAS_THEME_COOKIE = "sokna_christmas_theme";
export const ADMIN_EVENTS_PATH = "/admin/events";
export const ADMIN_CHRISTMAS_PATH = `${ADMIN_EVENTS_PATH}/christmas`;

export function isHolidayPreviewEnabled() {
  return process.env.NODE_ENV === "development" && process.env.SOKNA_HOLIDAY_PREVIEW === "1";
}

export function canViewHolidayPreview(host: string | null) {
  return isHolidayPreviewEnabled() && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host ?? "");
}

export function isLocalChristmasDatabase(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}
