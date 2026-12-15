export const CHRISTMAS_MESSAGE_LIMIT = 500;

export type ChristmasRecommendation = { videoId: string; message: string };
export type ChristmasGiftState = {
  entry: ChristmasRecommendation | null;
  eventEndsAt: string | null;
  submissionsOpen: boolean;
};
export type ChristmasDrawPick = ChristmasRecommendation & { position: number };
export type ChristmasDrawStatus = {
  remaining: number;
  drawn: number;
  latestPick: ChristmasDrawPick | null;
  picks?: ChristmasDrawPick[];
};
export type ChristmasEventSettings = {
  enabled: boolean;
  visibleNow: boolean;
  eventStartsAt: string | null;
  eventEndsAt: string | null;
  submissionsOpen: boolean;
};
export type ChristmasEventYears = { activeYear: number | null; years: number[] };

export const CHRISTMAS_SUBMISSIONS_CLOSED = "추천곡 등록과 수정이 마감됐어요.";

export function isChristmasYear(year: unknown): year is number {
  return typeof year === "number" && Number.isInteger(year) && year >= 1000 && year <= 9999;
}
export type ChristmasActionResult = { ok: true; state: ChristmasGiftState } | { ok: false; message: string; refresh?: boolean };

const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;

export function parseChristmasVideoId(value: string) {
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;

    let id: string | null = null;
    if (url.hostname === "youtu.be") {
      id = /^\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      id = url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:shorts|live|embed|v)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
    }
    return id && videoIdPattern.test(id) ? id : null;
  } catch {
    return null;
  }
}

export const christmasVideoUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
