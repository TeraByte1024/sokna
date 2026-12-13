import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./helpers/load-ts.mjs";

function fixture({ nodeEnv = "production", flag, admin = false, allowed = false, rpcError = null, local = false } = {}) {
  const checks = [];
  const client = {
    rpc: async (name) => {
      checks.push(name);
      return { data: allowed, error: rpcError };
    },
  };
  const { getChristmasGiftClient } = loadTs("lib/christmas-gift-server.ts", {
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
    process: { env: { NODE_ENV: nodeEnv, NEXT_PUBLIC_SUPABASE_URL: local ? "http://127.0.0.1:55493" : "https://project.supabase.co", SOKNA_CHRISTMAS_PRIVATE_TEST: flag } },
  });
  return { getChristmasGiftClient, client, checks };
}

test("the production route stays disabled by default, before authentication or RPC", async () => {
  for (const flag of [undefined, "0", "true"]) {
    const state = fixture({ flag, admin: true, allowed: true });
    assert.equal(await state.getChristmasGiftClient(), null);
    assert.deepEqual(state.checks, []);
  }
});

test("the production route requires both an admin session and an exact database allowlist match", async () => {
  const nonadmin = fixture({ flag: "1", allowed: true });
  assert.equal(await nonadmin.getChristmasGiftClient(), null);
  assert.deepEqual(nonadmin.checks, ["admin"]);
  for (const options of [{ allowed: false }, { allowed: true, rpcError: { code: "PGRST202" } }]) {
    const state = fixture({ flag: "1", admin: true, ...options });
    assert.equal(await state.getChristmasGiftClient(), null);
    assert.deepEqual(state.checks, ["admin", "client", "can_access_christmas_private_test"]);
  }
  const state = fixture({ flag: "1", admin: true, allowed: true });
  assert.equal(await state.getChristmasGiftClient(), state.client);
  assert.deepEqual(state.checks, ["admin", "client", "can_access_christmas_private_test"]);
});

test("the existing loopback fixture remains available separately from production opt-in", async () => {
  const local = fixture({ nodeEnv: "development", local: true });
  assert.equal(await local.getChristmasGiftClient(), local.client);
  const external = fixture({ nodeEnv: "development", flag: "1", admin: true, allowed: true });
  assert.equal(await external.getChristmasGiftClient(), null);
  assert.deepEqual(external.checks, []);
});
