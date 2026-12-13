export const HOLIDAY_PREVIEW_PATH = "/christmas";
export const CHRISTMAS_GIFTS_PATH = `${HOLIDAY_PREVIEW_PATH}/gifts`;
export const CHRISTMAS_APP_ICON_PATH = `${HOLIDAY_PREVIEW_PATH}/app-icon`;
export const CHRISTMAS_APP_ICON_BACKGROUND = "#E1E4E6";
export const CHRISTMAS_THEME_COOKIE = "sokna_christmas_theme";
export const ADMIN_EVENTS_PATH = "/admin/events";
export const ADMIN_CHRISTMAS_PATH = `${ADMIN_EVENTS_PATH}/christmas`;

export function christmasAppIconUrl(size: 192 | 512) {
  return `${CHRISTMAS_APP_ICON_PATH}?size=${size}&v=2`;
}

export function isHolidayPreviewPath(pathname: string) {
  return pathname === HOLIDAY_PREVIEW_PATH || pathname === CHRISTMAS_GIFTS_PATH || pathname === CHRISTMAS_APP_ICON_PATH;
}

export function isHolidayPreviewEnabled() {
  return process.env.NODE_ENV === "development" && process.env.SOKNA_HOLIDAY_PREVIEW === "1";
}

export function canViewHolidayPreview(host: string | null) {
  return isHolidayPreviewEnabled() && isLoopbackHost(host);
}

export function isLoopbackHost(host: string | null) {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host ?? "");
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
