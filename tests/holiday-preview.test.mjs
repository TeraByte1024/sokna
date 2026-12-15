import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTs } from "./helpers/load-ts.mjs";

function setup(env) {
  let sessionChecks = 0;
  const { updateSession } = loadTs("lib/supabase/proxy.ts", {
    "@supabase/ssr": {
      createServerClient: () => {
        sessionChecks++;
        return { auth: { getClaims: async () => ({ data: null }) } };
      },
    },
  }, { process: { env: {
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55491",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key",
    ...env,
  } } });
  return { updateSession, getSessionChecks: () => sessionChecks };
}

function request(path, host) {
  return new NextRequest(`http://127.0.0.1:3085${path}`, { headers: { host } });
}

const previousPreviewPaths = [
  ["/event/christmas/landing", "/"],
  ["/dev/christmas", "/"],
  ["/dev/holiday-preview?season=christmas", "/"],
  ["/christmas/app-icon?size=192&v=2", "/event/christmas/app-icon?size=192&v=2"],
];
const previousGiftPaths = ["/christmas", "/christmas/gifts", "/event/christmas/gifts"];

test("legacy preview pages stay closed while the theme icon can reach its route in production", async () => {
  for (const [env, host] of [
    [{ NODE_ENV: "production", SOKNA_HOLIDAY_PREVIEW: "1" }, "127.0.0.1:3085"],
    [{ NODE_ENV: "development" }, "127.0.0.1:3085"],
    [{ NODE_ENV: "development", SOKNA_HOLIDAY_PREVIEW: "1" }, "preview.example.test"],
  ]) {
    const { updateSession, getSessionChecks } = setup(env);
    for (const [path] of previousPreviewPaths.filter(([path]) => !path.startsWith("/christmas/app-icon"))) {
      const response = await updateSession(request(path, host));
      assert.equal(response.status, 404);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    }
    const icon = await updateSession(request("/event/christmas/app-icon?size=192", host));
    const legacyIcon = await updateSession(request("/christmas/app-icon?size=192&v=2", host));
    const iconRouteAvailable = host !== "preview.example.test";
    assert.equal(icon.status, iconRouteAvailable ? 200 : 404);
    assert.equal(legacyIcon.status, iconRouteAvailable ? 307 : 404);
    if (iconRouteAvailable) {
      const destination = new URL(legacyIcon.headers.get("Location"));
      assert.equal(destination.pathname + destination.search, "/event/christmas/app-icon?size=192&v=2");
    }
    for (const path of ["/admin/events", "/admin/events/christmas", "/event/christmas"]) {
      const response = await updateSession(request(path, host));
      assert.equal(response.status, host === "preview.example.test" ? 404 : 200);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
      assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow");
    }
    for (const path of previousGiftPaths) {
      const legacyGifts = await updateSession(request(path, host));
      assert.equal(legacyGifts.status, host === "preview.example.test" ? 404 : 307);
      if (legacyGifts.status === 307) assert.equal(new URL(legacyGifts.headers.get("Location")).pathname, "/event/christmas");
    }
    assert.equal(getSessionChecks(), 0);
  }
});

test("the production Christmas icon can be fetched without a theme cookie or Supabase session", async () => {
  const path = "app/event/christmas/app-icon/route.tsx";
  const { GET } = loadTs(path, {
    "@/lib/christmas-gift-server": { getChristmasSiteTheme() { throw new Error("unexpected preference lookup"); } },
  }, { process: { env: { NODE_ENV: "production" } } });
  for (const size of [192, 512]) {
    const response = await GET(new Request(`https://sokna.example.test/event/christmas/app-icon?size=${size}`));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "image/png");
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  const dev = loadTs(path, {
    "@/lib/christmas-gift-server": { getChristmasSiteTheme: async () => null },
  }, { process: { env: { NODE_ENV: "development" } } });
  assert.equal((await dev.GET(new Request("http://localhost/event/christmas/app-icon"))).status, 404);
});

test("the manifest keeps the splash background green and lists snowy icons only for the Christmas theme", async () => {
  for (const christmas of [true, false]) {
    const { GET } = loadTs("app/manifest.webmanifest/route.ts", {
      "@/lib/christmas-gift-server": { getChristmasThemeEnabled: async () => christmas },
    });
    const response = await GET();
    assert.equal(response.headers.get("Content-Type"), "application/manifest+json");
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    const result = await response.json();
    assert.equal(result.id, "/");
    assert.equal(result.start_url, "/");
    assert.equal(result.background_color, "#344B39");
    assert.equal(result.theme_color, "#344B39");
    assert.deepEqual(result.icons, christmas ? [
      { src: "/event/christmas/app-icon?size=192&v=2", sizes: "192x192", type: "image/png" },
      { src: "/event/christmas/app-icon?size=512&v=2", sizes: "512x512", type: "image/png" },
    ] : [{ src: "/logos/logo_app_icon.png", sizes: "684x684", type: "image/png" }]);
  }
});

test("the Apple icon follows the Christmas theme and the startup images stay in the initial head", async () => {
  for (const christmas of [true, false]) {
    const { default: RootLayout, generateMetadata } = loadTs("app/layout.tsx", {
      "next/font/google": { Geist: () => ({ className: "mock-font" }) },
      "next-themes": { ThemeProvider: () => null },
      "@/components/ui/sonner": { Toaster: () => null },
      "@/components/site-session-effects": { SiteSessionEffects: () => null },
      "@/lib/christmas-gift-server": { getChristmasThemeEnabled: async () => christmas },
      "./globals.css": {},
    });
    const { icons } = await generateMetadata();
    assert.deepEqual(icons, { apple: christmas ? "/event/christmas/app-icon?size=192&v=2" : "/logos/logo_app_icon.png" });
    const html = renderToStaticMarkup(createElement(RootLayout, null, "SOKNA"));
    const head = html.match(/<head>(.*?)<\/head>/s)?.[1];
    assert.ok(head);
    assert.equal((head.match(/rel="manifest"/g) ?? []).length, 1);
    assert.match(head, /rel="manifest" href="\/manifest.webmanifest" (?:crossorigin|crossOrigin)="use-credentials"/);
    assert.match(head, /rel="apple-touch-startup-image" href="\/app-startup\/1170x2532\.png" media="screen and \(device-width: 390px\) and \(device-height: 844px\) and \(-webkit-device-pixel-ratio: 3\) and \(orientation: portrait\)"/);
    assert.match(head, /rel="apple-touch-startup-image" href="\/app-startup\/1334x750\.png" media="screen and \(device-width: 375px\) and \(device-height: 667px\) and \(-webkit-device-pixel-ratio: 2\) and \(orientation: landscape\)"/);
  }
});

test("the iPhone startup route renders the requested screen size and rejects unlisted images", async () => {
  const { GET, generateStaticParams } = loadTs("app/app-startup/[filename]/route.tsx");
  const images = generateStaticParams().map(({ filename }) => filename);
  assert.equal(new Set(images).size, images.length);
  const requestImage = (filename) => GET(new Request(`http://localhost/app-startup/${filename}`), {
    params: Promise.resolve({ filename }),
  });

  for (const [width, height] of [[1170, 2532], [1334, 750]]) {
    const filename = `${width}x${height}.png`;
    assert.ok(images.includes(filename));
    const response = await requestImage(filename);
    assert.equal(response.headers.get("Content-Type"), "image/png");
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }
  assert.equal((await requestImage("12000x12000.png")).status, 404);
});

test("local preview bypasses Supabase while an existing route still checks the session", async () => {
  const { updateSession, getSessionChecks } = setup({ NODE_ENV: "development", SOKNA_HOLIDAY_PREVIEW: "1" });
  for (const host of ["localhost:3085", "127.0.0.1:3085", "[::1]:3085"]) {
    const response = await updateSession(request("/event/christmas/app-icon", host));
    assert.equal(response.headers.get("x-middleware-next"), "1");
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow");
  }
  for (const [path, expected] of previousPreviewPaths) {
    const previous = await updateSession(request(path, "127.0.0.1:3085"));
    assert.equal(previous.status, 307);
    const destination = new URL(previous.headers.get("Location"));
    assert.equal(destination.pathname + destination.search, expected);
    assert.equal(previous.headers.get("Cache-Control"), "private, no-store");
  }
  assert.equal(getSessionChecks(), 0);
  const protectedRoute = await updateSession(request("/profile", "localhost:3085"));
  assert.equal(protectedRoute.status, 307);
  assert.equal(getSessionChecks(), 1);
});

test("the gift link follows event visibility and its decoration follows the saved theme preference", async () => {
  for (const [nodeEnv, host, eventVisible, status, visible, preference] of [
    ["development", "localhost:3085", true, "approved", true],
    ["development", "localhost:3085", true, "approved", true, "off"],
    ["development", "preview.example.test", true, "approved", false],
    ["production", "sokna.example.test", true, "approved", true],
    ["production", "sokna.example.test", true, "approved", true, "off"],
    ["production", "sokna.example.test", false, "approved", false],
    ["production", "sokna.example.test", true, "pending", false],
  ]) {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: { name: "테스트 부원", status, generation: 40, part: "기타" } }),
    };
    const { AuthButton } = loadTs("components/auth-button.tsx", {
      "next/headers": { headers: async () => new Headers({ host }), cookies: async () => ({ get: () => ({ value: preference }) }) },
      "@/lib/supabase/server": {
        createClient: async () => ({
          auth: { getClaims: async () => ({ data: { claims: { sub: "member" } } }) },
          from: () => query,
          rpc: async () => ({ data: eventVisible ? 2026 : null, error: null }),
        }),
      },
      "@/lib/auth-admin": { getIsAdmin: async () => false },
      "@/lib/notifications": { getUnreadNotificationCount: async () => 0 },
      "./user-profile-menu": { UserProfileMenu: () => null },
      "./logout-button": { LogoutButton: () => null },
      "./notification-menu": { NotificationMenu: () => "[notifications]" },
      "./christmas-gift-button": { ChristmasGiftButton: ({ themed }) => `[gift:${themed}]` },
    }, { process: { env: { NODE_ENV: nodeEnv, SOKNA_HOLIDAY_PREVIEW: "1", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55493" } } });

    const html = renderToStaticMarkup(await AuthButton());
    assert.match(html, /\[notifications\]/);
    if (visible) assert.ok(html.includes(`[gift:${preference !== "off"}][notifications]`));
    else assert.doesNotMatch(html, /\[gift:/);
  }
});

test("the shared header and footer use the same Christmas preference as the landing page", async () => {
  for (const [nodeEnv, host, decorated, preference] of [
    ["development", "127.0.0.1:3085", true],
    ["development", "127.0.0.1:3085", false, "off"],
    ["development", "preview.example.test", false],
    ["production", "sokna.example.test", false],
    ["production", "sokna.example.test", true, "on"],
    ["production", "sokna.example.test", false, "off"],
  ]) {
    const { SiteLayout } = loadTs("components/site-layout.tsx", {
      "next/headers": { headers: async () => new Headers({ host }), cookies: async () => ({ get: () => ({ value: preference }) }) },
      "@/components/site-header": { SiteHeader: ({ christmasLogo }) => `header:${christmasLogo}` },
      "@/components/site-footer": { SiteFooter: ({ christmasLogo }) => `footer:${christmasLogo}` },
      "@/lib/supabase/server": { createClient: async () => ({ rpc: async () => ({ data: 2026, error: null }) }) },
    }, { process: { env: { NODE_ENV: nodeEnv, SOKNA_HOLIDAY_PREVIEW: "1", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55493" } } });

    const html = renderToStaticMarkup(await SiteLayout({ children: "content" }));
    assert.ok(html.includes(`header:${decorated}`));
    assert.ok(html.includes(`footer:${decorated}`));
  }
});

test("the browser theme preference can be saved wherever the landing toggle is available", async () => {
  for (const theme of [null, false, true]) {
    const writes = [];
    const { setChristmasThemePreference } = loadTs("app/profile/christmas-theme-actions.ts", {
      "next/headers": { cookies: async () => ({ set: (...args) => writes.push(args) }) },
      "@/lib/christmas-gift-server": {
        getChristmasSiteTheme: async () => theme,
      },
    });
    assert.equal(await setChristmasThemePreference("off"), false);
    assert.equal(await setChristmasThemePreference(false), theme !== null);
    assert.equal(await setChristmasThemePreference(true), theme !== null);
    assert.deepEqual(writes.map(([name, value]) => [name, value]), theme !== null ? [
      ["sokna_christmas_theme", "off"], ["sokna_christmas_theme", "on"],
    ] : []);
  }
});

test("the site theme is a browser preference independent of event submission access", async () => {
  for (const [nodeEnv, host, fixture, allowed, visible, preference, expected] of [
    ["development", "localhost:3085", true, false, true, undefined, true],
    ["development", "localhost:3085", true, false, false, undefined, false],
    ["development", "localhost:3085", true, false, false, "on", true],
    ["development", "localhost:3085", true, false, true, "off", false],
    ["development", "localhost:3000", false, true, true, undefined, false],
    ["development", "localhost:3000", false, true, false, "on", true],
    ["development", "localhost:3000", false, false, true, "on", null],
    ["development", "external.example", false, true, true, "on", null],
    ["production", "sokna.example.test", false, false, false, "on", true],
    ["production", "sokna.example.test", false, false, true, "off", false],
    ["production", "sokna.example.test", false, false, true, undefined, false],
  ]) {
    let dbRequests = 0;
    const { getChristmasSiteTheme, getChristmasThemeEnabled } = loadTs("lib/christmas-gift-server.ts", {
      react: { cache: (fn) => fn },
      "next/headers": { headers: async () => new Headers({ host }), cookies: async () => ({ get: () => ({ value: preference }) }) },
      "@/lib/holiday-preview-request": { canViewHolidayPreviewRequest: async () => fixture },
      "@/lib/auth-admin": { getIsAdmin: async () => allowed },
      "@/lib/supabase/server": {
        createClient: async () => {
          dbRequests++;
          return { rpc: async (name) => ({ data: name === "can_access_christmas_private_test" ? allowed : visible ? 2026 : null }) };
        },
      },
    }, {
      process: { env: { NODE_ENV: nodeEnv, NEXT_PUBLIC_SUPABASE_URL: fixture ? "http://127.0.0.1:55493" : "https://project.supabase.co" } },
    });
    assert.equal(await getChristmasSiteTheme(), expected, [nodeEnv, host, fixture, allowed, visible, preference].join(", "));
    assert.equal(await getChristmasThemeEnabled(), expected === true);
    if (nodeEnv === "production") assert.equal(dbRequests, 0);
  }
});

test("gift recommendations accept YouTube video URLs and the feature refuses a shared database URL", () => {
  const { parseChristmasVideoId } = loadTs("lib/christmas-gifts.ts");
  const { isLocalChristmasDatabase } = loadTs("lib/holiday-preview.ts");
  const id = "E8gmARGvPlI";
  for (const url of [
    `https://youtu.be/${id}?si=example`, `https://m.youtube.com/watch?t=15&v=${id}`,
    `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`,
  ]) assert.equal(parseChristmasVideoId(url), id);
  for (const url of [
    `https://youtube.com.example.test/watch?v=${id}`, `https://youtube.com@example.test/watch?v=${id}`,
    `https://example.test/?next=https://youtu.be/${id}`, `https://youtu.be/${id}too-long`, `ftp://youtu.be/${id}`,
  ]) assert.equal(parseChristmasVideoId(url), null);
  assert.equal(isLocalChristmasDatabase("http://127.0.0.1:54321"), true);
  assert.equal(isLocalChristmasDatabase("http://[::1]:54321"), true);
  assert.equal(isLocalChristmasDatabase("https://sokna.supabase.co"), false);
});

test("Christmas settings interpret Seoul time and validate the member event window", () => {
  const { readChristmasEventSettings } = loadTs("lib/christmas-event-settings.ts");
  const form = new FormData();
  for (const [name, value] of Object.entries({
    year: "2027", enabled: "on", eventStartsAt: "2026-12-19T14:00", eventEndsAt: "2026-12-31T23:59",
  })) form.set(name, value);
  assert.deepEqual(readChristmasEventSettings(form), { ok: true, settings: {
    year: 2027, enabled: true, submissionsOpen: false, eventStartsAt: "2026-12-19T05:00:00.000Z", eventEndsAt: "2026-12-31T14:59:00.000Z",
  } });
  form.set("eventEndsAt", "2026-12-19T13:59");
  assert.match(readChristmasEventSettings(form).error, /운영 종료/);
  form.set("eventEndsAt", "");
  assert.equal(readChristmasEventSettings(form).settings.eventEndsAt, null);
  form.set("eventStartsAt", "2026-02-30T10:00");
  assert.match(readChristmasEventSettings(form).error, /운영 시작/);
});

test("Christmas submissions carry the form year, respect the switch, and let administrators save outside the event", async () => {
  const calls = [];
  let isAdmin = false;
  const saved = { entry: { videoId: "dQw4w9WgXcQ", message: "추천 메시지" }, eventEndsAt: null, submissionsOpen: true };
  const { saveChristmasGift } = loadTs("app/event/christmas/actions.ts", {
    "@/lib/christmas-gift-server": {
      getChristmasAdminAccess: async () => isAdmin ? { readOnly: true } : null,
      getChristmasSubmissionClient: async () => ({
        rpc: async (name, args) => {
          calls.push([name, args]);
          if (name === "save_christmas_admin_gift") return { data: saved };
          if (isAdmin) return { error: { code: "P0002" } };
          return { error: { code: "P0001", message: "submissions_closed" } };
        },
      }),
    },
  });
  const form = new FormData();
  form.set("youtube", "https://youtu.be/dQw4w9WgXcQ");
  form.set("message", "  추천 메시지  ");
  assert.deepEqual(await saveChristmasGift(2027, form), { ok: false, message: "추천곡 등록과 수정이 마감됐어요.", refresh: true });
  isAdmin = true;
  assert.deepEqual(await saveChristmasGift(2027, form), { ok: true, state: saved });
  const args = { p_year: 2027, p_video_id: "dQw4w9WgXcQ", p_message: "추천 메시지" };
  assert.deepEqual(calls, [["save_christmas_gift", args], ["save_christmas_gift", args], ["save_christmas_admin_gift", args]]);
});

test("Christmas admin settings save together and draw controls reject a stale event year", async () => {
  const calls = [];
  let databaseError = null;
  const { saveChristmasEventSettings, pickChristmasGift, resetChristmasDraw } = loadTs("app/admin/events/christmas/actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "@/lib/auth-admin": { getIsAdmin: async () => true },
    "@/lib/christmas-gift-server": {
      getChristmasManagementYear: async () => 2026,
      getChristmasGiftClient: async () => ({
        rpc: async (...args) => {
          calls.push(args);
          return { data: {}, error: databaseError };
        },
      }),
    },
  });
  const form = new FormData();
  for (const [name, value] of Object.entries({ year: "2028", enabled: "on", eventStartsAt: "", eventEndsAt: "" })) form.set(name, value);
  assert.equal((await saveChristmasEventSettings(2026, form)).ok, true);
  assert.equal((await pickChristmasGift(2027)).ok, false);
  assert.equal((await pickChristmasGift(2026)).ok, true);
  assert.equal((await resetChristmasDraw(2026)).ok, true);
  assert.deepEqual(calls, [
    ["save_christmas_management_settings", {
      p_expected_year: 2026, p_year: 2028, p_enabled: true, p_event_starts_at: null, p_event_ends_at: null, p_submissions_open: false,
    }],
    ["pick_christmas_gift", { p_year: 2026 }],
    ["reset_christmas_draw", { p_year: 2026 }],
  ]);
  databaseError = { code: "40001" };
  const stale = await saveChristmasEventSettings(2026, form);
  assert.equal(stale.ok, false);
  assert.match(stale.message, /이벤트 연도가 변경/);
});
