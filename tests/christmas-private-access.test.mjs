import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTs } from "./helpers/load-ts.mjs";

function fixture({
  nodeEnv = "production", admin = false, allowed = false, rpcError = null, local = false, host = "localhost:3000",
  managementYear = 2026, visibleYear = null, giftState = null, giftError = null,
} = {}) {
  const checks = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "member" } } }) },
    rpc: async (name) => {
      checks.push(name);
      if (name === "get_christmas_event_years") return { data: { activeYear: managementYear, years: [managementYear] }, error: null };
      if (name === "get_christmas_active_year") return { data: visibleYear, error: null };
      if (name === "get_christmas_gift_state" || name === "get_christmas_admin_gift_state") return { data: giftState, error: giftError };
      if (name === "get_christmas_event_settings") return { data: { visibleNow: false, enabled: true, submissionsOpen: true, eventStartsAt: null, eventEndsAt: null }, error: null };
      if (name === "get_christmas_draw_status") return { data: { remaining: 2, drawn: 1, latestPick: null }, error: null };
      return { data: allowed, error: rpcError };
    },
  };
  const { getChristmasAdminAccess, getChristmasGiftClient, getChristmasActiveYear, getChristmasManagementYear, getChristmasSubmissionClient, getChristmasSubmissionYear } = loadTs("lib/christmas-gift-server.ts", {
    react: { cache: (fn) => fn },
    "next/headers": { cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ host }) },
    "@/lib/holiday-preview-request": { canViewHolidayPreviewRequest: async () => local },
    "@/lib/auth-admin": {
      getIsAdmin: async () => {
        checks.push("admin");
        return admin;
      },
    },
    "@/lib/supabase/server": {
      createClient: async () => {
        checks.push("client");
        return client;
      },
    },
  }, {
    process: { env: { NODE_ENV: nodeEnv, NEXT_PUBLIC_SUPABASE_URL: local ? "http://127.0.0.1:55493" : "https://project.supabase.co" } },
  });
  return { getChristmasAdminAccess, getChristmasGiftClient, getChristmasActiveYear, getChristmasManagementYear, getChristmasSubmissionClient, getChristmasSubmissionYear, client, checks };
}

test("the production route requires both an admin session and an exact database allowlist match without a feature flag", async () => {
  const nonadmin = fixture({ allowed: true });
  assert.equal(await nonadmin.getChristmasGiftClient(), null);
  assert.deepEqual(nonadmin.checks, ["admin"]);
  for (const options of [{ allowed: false }, { allowed: true, rpcError: { code: "PGRST202" } }]) {
    const state = fixture({ admin: true, ...options });
    assert.equal(await state.getChristmasGiftClient(), null);
    assert.deepEqual(state.checks, ["admin", "client", "can_access_christmas_private_test"]);
  }
  const state = fixture({ admin: true, allowed: true });
  assert.equal(await state.getChristmasGiftClient(), state.client);
  assert.deepEqual(state.checks, ["admin", "client", "can_access_christmas_private_test"]);
});

test("the existing loopback fixture remains available separately from production access", async () => {
  const local = fixture({ nodeEnv: "development", local: true });
  assert.equal(await local.getChristmasGiftClient(), local.client);
  const external = fixture({ nodeEnv: "development", admin: true, allowed: true });
  assert.equal(await external.getChristmasGiftClient(), null);
  assert.deepEqual(external.checks, []);
});

test("an authorized administrator can resolve the management year outside the visible event window", async () => {
  const state = fixture({ admin: true, allowed: true });
  assert.equal(await state.getChristmasActiveYear(), null);
  assert.equal(await state.getChristmasManagementYear(), 2026);
  assert.equal(await fixture({ admin: false, allowed: true, local: true }).getChristmasManagementYear(), null);
  assert.equal(await fixture({ admin: true, allowed: false }).getChristmasManagementYear(), null);
});

test("localhost can use the hosted submission client only for allowlisted administrators", async () => {
  const options = { nodeEnv: "development", admin: true, allowed: true, visibleYear: 2026 };
  const localhost = fixture(options);
  assert.equal(await localhost.getChristmasGiftClient(), null);
  assert.equal(await localhost.getChristmasActiveYear(), null);
  assert.equal(await localhost.getChristmasManagementYear(), 2026);
  assert.deepEqual(localhost.checks.filter(check => check !== "admin"), ["client", "can_access_christmas_private_test", "get_christmas_event_years"]);

  const external = fixture({ ...options, host: "sokna.example" });
  assert.equal(await external.getChristmasManagementYear(), null);
  assert.deepEqual(external.checks, ["admin"]);
  assert.equal(await fixture({ ...options, admin: false }).getChristmasManagementYear(), null);
  assert.equal(await fixture({ ...options, allowed: false }).getChristmasManagementYear(), null);

  assert.equal(await localhost.getChristmasSubmissionYear(), 2026);
  assert.equal((await localhost.getChristmasAdminAccess()).readOnly, true);
  assert.equal(await external.getChristmasSubmissionClient(), null);
  assert.equal(await fixture({ ...options, admin: false }).getChristmasSubmissionClient(), null);
  assert.equal(await fixture({ ...options, allowed: false }).getChristmasSubmissionClient(), null);
});

test("the gifts page keeps the administrator form available and only enables eligible submissions", async () => {
  const css = { mobileAction: "floating-action", mobileActionLayout: "floating-layout", letterFooter: "letter-footer" };
  const fragment = ({ children }) => createElement("main", null, children);
  const productionAdmin = { admin: true, allowed: true };
  const closed = { entry: { videoId: "dQw4w9WgXcQ", message: "저장된 추천곡" }, eventEndsAt: null, submissionsOpen: false };
  const open = { ...closed, submissionsOpen: true };
  for (const { options, form, save, message } of [
    { options: { ...productionAdmin, giftState: open }, form: true, save: true, message: /선택한 곡과 작성한 내용/ },
    { options: { ...productionAdmin, nodeEnv: "development", giftState: open }, form: true, save: true, message: /선택한 곡과 작성한 내용/ },
    { options: { ...productionAdmin, local: true, nodeEnv: "development", giftState: open }, form: true, save: true, message: /선택한 곡과 작성한 내용/ },
    { options: { ...productionAdmin, giftState: closed }, form: true, save: false, message: /추천곡 등록과 수정이 마감/ },
    { options: { ...productionAdmin, visibleYear: 2026, giftState: open }, form: true, save: true, message: /선택한 곡과 작성한 내용/ },
    { options: { ...productionAdmin, giftError: { code: "42501" } }, form: true, save: false, message: /승인된 소크나 부원은 입력한 추천곡을 저장/ },
    { options: { local: true, nodeEnv: "development", visibleYear: 2026, giftState: closed }, form: false, message: /내 추천곡/ },
    { options: { local: true, nodeEnv: "development" } },
    { options: { admin: true, allowed: false } },
    { options: { admin: false, allowed: true } },
  ]) {
    const server = fixture(options);
    const { default: Page } = loadTs("app/event/christmas/page.tsx", {
      "next/navigation": { useRouter: () => ({}), notFound() { throw new Error("not found"); } },
      "@/components/christmas-landing-decoration": { ChristmasSnow: () => null, ChristmasTree: () => null },
      "@/components/christmas-logo-decoration": { ChristmasTreeMark: () => null },
      "@/components/christmas-gift-exchange.module.css": { default: css },
      "./christmas-gift-exchange.module.css": css,
      "@/components/site-layout": { SiteLayout: fragment },
      "@/lib/christmas-gift-server": {
        ...server,
        getChristmasGiftThemeEnabled: async () => false,
      },
    });
    if (form === undefined) {
      await assert.rejects(Page(), /not found/);
      continue;
    }
    const html = renderToStaticMarkup(await Page());
    assert.ok(server.checks.includes(options.visibleYear ? "get_christmas_gift_state" : "get_christmas_admin_gift_state"));
    assert.match(html, /Goodbye 2026/);
    assert.match(html, message);
    assert.doesNotMatch(html, /접수가 열리면 추천곡을 저장/);
    assert.equal(html.includes('aria-label="추천곡 응모"'), form);
    if (!form) continue;
    assert.match(html, /name="youtube"/);
    assert.match(html, /name="message"/);
    const submit = [...html.matchAll(/<button\b([^>]*)>/g)].find(([, attrs]) => attrs.includes('type="submit"'));
    assert.ok(submit);
    assert.match(html, /<form[^>]+method="post"/);
    assert.match(submit[1], /disabled=""/);
    assert.equal(html.includes("floating-action"), save);
  }
});

test("both administrator menus expose events when the administrator can use the direct route", async () => {
  for (const [options, hasAccess] of [
    [{ admin: true, allowed: true }, true],
    [{ nodeEnv: "development", admin: true, allowed: true }, true],
    [{ nodeEnv: "development", admin: true, allowed: false }, false],
    [{ nodeEnv: "development", admin: true, allowed: true, host: "external.example" }, false],
    [{ admin: true, allowed: false }, false],
  ]) {
    const { getChristmasAdminAccess } = fixture(options);
    const dependencies = {
      "next/navigation": {
        usePathname: () => "/admin/events/christmas",
        notFound() { throw new Error("not found"); },
      },
      "@/components/site-layout": {
        SiteLayout: ({ headerLeading, children }) => createElement("main", null, headerLeading, children),
      },
      "@/lib/auth-admin": { getIsAdmin: async () => true },
      "@/lib/christmas-gift-server": { getChristmasAdminAccess },
    };
    const { default: AdminLayout } = loadTs("app/admin/layout.tsx", dependencies);
    const { default: EventsLayout } = loadTs("app/admin/events/layout.tsx", dependencies);
    const markup = renderToStaticMarkup(await AdminLayout({ children: null }));
    assert.equal(markup.match(/href="\/admin\/events"/g)?.length ?? 0, hasAccess ? 2 : 0);
    assert.equal(markup.match(/href="\/admin\/events\/christmas"/g)?.length ?? 0, hasAccess ? 2 : 0);
    assert.equal(markup.match(/aria-current="page"/g)?.length ?? 0, hasAccess ? 2 : 0);
    assert.equal(markup.match(/href="\/admin\/gigs"/g)?.length ?? 0, 2);
    if (hasAccess) assert.equal(await EventsLayout({ children: "event content" }), "event content");
    else await assert.rejects(EventsLayout({ children: "event content" }), /not found/);
  }
});

test("localhost administrators can browse live event settings while mutation controls and actions are blocked", async () => {
  for (const [options, readOnly] of [
    [{ nodeEnv: "development", admin: true, allowed: true }, true],
    [{ nodeEnv: "development", admin: true, local: true }, false],
    [{ admin: true, allowed: true }, false],
  ]) {
    const server = fixture(options);
    const dependencies = {
      "next/navigation": { useRouter: () => ({ refresh() {}, push() {} }) },
      "@/lib/auth-admin": { getIsAdmin: async () => true },
      "@/lib/christmas-gift-server": server,
      "@/components/christmas-gift-exchange.module.css": { postcardPaper: "shared-paper", postcardPalette: "shared-palette" },
      "./christmas-gift-exchange.module.css": {},
      "@/components/christmas-landing-decoration": { ChristmasSnow: () => null, ChristmasTree: () => null },
      "./christmas-draw-panel.module.css": { postcard: "postcard", settingsPanel: "settings-panel" },
      "@/components/admin/christmas-draw-result": { ChristmasDrawResult: () => null },
    };
    assert.equal((await server.getChristmasAdminAccess()).readOnly, readOnly);
    const { default: Page } = loadTs("app/admin/events/christmas/page.tsx", dependencies);
    const html = renderToStaticMarkup(await Page());
    assert.equal(html.includes("뽑기 현황을 읽기 전용으로 표시합니다"), readOnly);
    assert.match(html, /class="shared-paper postcard"/);
    assert.match(html, /<dialog[^>]+class="settings-panel"/);
    assert.match(html, /Goodbye/);
    assert.doesNotMatch(html, /뽑은 곡|남은 곡|연도 추가/);
    for (const label of ["설정", "뽑기", "초기화", "새로고침"]) {
      const control = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].find(([, , content]) => content.replace(/<[^>]*>/g, "") === label);
      assert.ok(control, label);
      assert.equal(control[1].includes('disabled=""'), readOnly && ["뽑기", "초기화"].includes(label), label);
    }
    const { ChristmasEventForm } = loadTs("components/admin/christmas-event-form.tsx", dependencies);
    const { client } = await server.getChristmasAdminAccess();
    const { data: initialSettings } = await client.rpc("get_christmas_event_settings");
    const settingsHtml = renderToStaticMarkup(createElement(ChristmasEventForm, { year: 2026, initialSettings, readOnly, onSaved() {} }));
    assert.equal(/<fieldset[^>]*disabled/.test(settingsHtml), readOnly);
    assert.match(settingsHtml, /name="year"/);
    assert.equal(settingsHtml.match(/role="switch"/g)?.length, 2);
    if (!readOnly) continue;
    const { saveChristmasEventSettings, pickChristmasGift, resetChristmasDraw } = loadTs("app/admin/events/christmas/actions.ts", dependencies);
    assert.equal((await saveChristmasEventSettings(2026, new FormData())).ok, false);
    assert.equal((await pickChristmasGift(2026)).ok, false);
    assert.equal((await resetChristmasDraw(2026)).ok, false);
    assert.ok(server.checks.includes("get_christmas_event_settings"));
    assert.ok(server.checks.includes("get_christmas_draw_status"));
    assert.ok(server.checks.every(name => !/^(save|update|pick|reset)_/.test(name)));
  }
});
