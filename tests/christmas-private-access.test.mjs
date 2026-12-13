import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTs } from "./helpers/load-ts.mjs";

function fixture({ nodeEnv = "production", admin = false, allowed = false, rpcError = null, local = false, managementYear = 2026 } = {}) {
  const checks = [];
  const client = {
    rpc: async (name) => {
      checks.push(name);
      if (name === "get_christmas_event_years") return { data: { activeYear: managementYear, years: [managementYear] }, error: null };
      if (name === "get_christmas_active_year") return { data: null, error: null };
      return { data: allowed, error: rpcError };
    },
  };
  const { getChristmasGiftClient, getChristmasActiveYear, getChristmasManagementYear } = loadTs("lib/christmas-gift-server.ts", {
    react: { cache: (fn) => fn },
    "next/headers": { cookies: async () => ({ get: () => undefined }) },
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
  return { getChristmasGiftClient, getChristmasActiveYear, getChristmasManagementYear, client, checks };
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

test("the gifts page can open out of season only for an authorized administrator and hides the form", async () => {
  const css = {};
  const fragment = ({ children }) => createElement("main", null, children);
  for (const options of [{ admin: true, allowed: true }, { admin: true, allowed: false }, { admin: false, allowed: true }]) {
    const server = fixture(options);
    const { default: Page } = loadTs("app/christmas/gifts/page.tsx", {
      "next/navigation": { notFound() { throw new Error("not found"); } },
      "@/components/christmas-gift-exchange": { ChristmasGiftExchange: () => createElement("form") },
      "@/components/christmas-landing-decoration": { ChristmasSnow: () => null, ChristmasTree: () => null },
      "@/components/christmas-logo-decoration": { ChristmasTreeMark: () => null },
      "@/components/christmas-gift-exchange.module.css": { default: css },
      "@/components/site-layout": { SiteLayout: fragment },
      "@/lib/christmas-gift-server": {
        ...server,
        getChristmasThemeEnabled: async () => false,
      },
    });
    if (options.admin && options.allowed) {
      const html = renderToStaticMarkup(await Page());
      assert.match(html, /Goodbye 2026/);
      assert.match(html, /현재는 추천곡을 등록하거나 수정할 수 없어요/);
      assert.doesNotMatch(html, /<form/);
    } else {
      await assert.rejects(Page(), /not found/);
    }
  }
});

test("both administrator menus expose events when the administrator can use the direct route", async () => {
  for (const allowed of [true, false]) {
    const { getChristmasGiftClient } = fixture({ admin: true, allowed });
    const dependencies = {
      "next/navigation": { usePathname: () => "/admin/events/christmas" },
      "@/components/site-layout": {
        SiteLayout: ({ headerLeading, children }) => createElement("main", null, headerLeading, children),
      },
      "@/lib/auth-admin": { getIsAdmin: async () => true },
      "@/lib/christmas-gift-server": { getChristmasGiftClient },
    };
    const { default: AdminLayout } = loadTs("app/admin/layout.tsx", dependencies);
    const markup = renderToStaticMarkup(await AdminLayout({ children: null }));
    assert.equal(markup.match(/href="\/admin\/events"/g)?.length ?? 0, allowed ? 2 : 0);
    assert.equal(markup.match(/href="\/admin\/events\/christmas"/g)?.length ?? 0, allowed ? 2 : 0);
    assert.equal(markup.match(/aria-current="page"/g)?.length ?? 0, allowed ? 2 : 0);
    assert.equal(markup.match(/href="\/admin\/gigs"/g)?.length ?? 0, 2);
  }
});
