import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDependency = createRequire(import.meta.url);

function loadSource(relativePath, mocks, cache = new Map()) {
  const filename = path.join(root, relativePath);
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} };
  cache.set(filename, loadedModule);
  const source = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const localRequire = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith("@/") || name.startsWith(".")) {
      const base = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.resolve(path.dirname(filename), name);
      const resolved = [base, `${base}.ts`, `${base}.tsx`].find(existsSync);
      if (resolved) return loadSource(path.relative(root, resolved), mocks, cache);
    }
    return requireDependency(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`, { filename })(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

const member = (id, overrides = {}) => ({
  id, name: id, generation: 40, part: "기타", status: "pending",
  email: `${id}@example.com`, applied_at: "2026-09-26T00:00:00Z",
  approved_at: null, marketing_opt_in: false, ...overrides,
});
const draft = () => member("social-draft", { generation: null, part: null });
const fragment = ({ children }) => React.createElement(React.Fragment, null, children);

function fixture(rows, { isAdmin = true, userId = "admin", queryError = null, saveError = null, hiddenSave = false, christmasYear = null } = {}) {
  const notifications = [];
  const invalidations = [];
  const pushBatches = [];
  const writes = [];
  const profileMenus = [];
  const client = {
    auth: {
      getClaims: async () => ({ data: { claims: userId ? { sub: userId, email: `${userId}@example.com` } : null } }),
      getUser: async () => ({ data: { user: userId ? { id: userId, email: `${userId}@example.com`, user_metadata: {} } : null } }),
      exchangeCodeForSession: async () => ({ data: { user: { id: userId } }, error: null }),
    },
    from(table) {
      let items = table === "users" ? rows : table === "admins" ? [{ id: "admin" }] : [];
      const predicates = [];
      let pendingUpsert = null;
      const result = () => ({ data: queryError ? null : items.filter((item) => predicates.every((predicate) => predicate(item))), error: queryError });
      const query = {
        select() { return query; },
        eq(key, value) { predicates.push((item) => item[key] === value); return query; },
        gte(key, value) { predicates.push((item) => item[key] != null && item[key] >= value); return query; },
        not(key, operator, value) { assert.equal(operator, "is"); predicates.push((item) => item[key] !== value); return query; },
        neq(key, value) { predicates.push((item) => item[key] != null && item[key] !== value); return query; },
        in(key, values) { predicates.push((item) => values.includes(item[key])); return query; },
        order() { return query; },
        maybeSingle: async () => ({ ...result(), data: result().data?.[0] ?? null }),
        then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
        async single() {
          if (saveError || hiddenSave) {
            return { data: null, error: saveError ?? { code: "PGRST116", message: "No visible row" } };
          }
          assert.ok(pendingUpsert, "A profile upsert must precede its single-row confirmation");
          const existing = rows.find((item) => item.id === pendingUpsert.id);
          if (existing) Object.assign(existing, pendingUpsert);
          else rows.push(pendingUpsert);
          return { data: { id: pendingUpsert.id }, error: null };
        },
        upsert(payload) {
          assert.equal(table, "users");
          pendingUpsert = payload;
          writes.push({ table, payload });
          return query;
        },
        insert(payload) {
          assert.equal(table, "notifications");
          items = payload.map((item, index) => ({ ...item, id: index + 1 }));
          notifications.push(...items);
          return query;
        },
      };
      return query;
    },
  };
  const mocks = {
    "@/lib/record-signup-consent": { recordSignupConsent: async () => null },
    "@/lib/signup-consent": { readSignupConsent: () => null },
    "next/cache": { revalidatePath: (...args) => invalidations.push(args) },
    "next/navigation": { redirect: (url) => { throw new Error(`redirect:${url}`); } },
    "@/lib/auth-admin": { getIsAdmin: async () => isAdmin },
    "@/lib/christmas-gift-server": {
      canUseLocalChristmasEvent: async () => false,
      getChristmasEventVisibility: async () => false,
      getChristmasManagementYear: async () => christmasYear,
    },
    "@/lib/supabase/server": { createClient: async () => client },
    "@/lib/supabase/service": { createServiceClient: () => client },
    "@/lib/push-notifications": {
      processPendingPushNotifications: async (options) => pushBatches.push(options),
    },
    "./user-profile-menu": { UserProfileMenu: (props) => { profileMenus.push(props); return null; } },
    "./logout-button": { LogoutButton: () => React.createElement("button", null, "로그아웃") },
    "./christmas-gift-button.module.css": {},
    "@/components/logout-button": { LogoutButton: () => React.createElement("button", null, "로그아웃") },
    "./notification-menu": { NotificationMenu: () => null },
    "@/lib/notifications": { getUnreadNotificationCount: async () => 0 },
    "@/components/site-layout": { SiteLayout: fragment },
    "@/components/page-container": { PageContainer: fragment },
    "@/components/admin/admin-page-heading": { AdminPageHeading: () => null },
    "./approvals-client": { ApprovalsClient: ({ initialMembers }) => React.createElement("div", null, initialMembers.map((item) => item.id).join(",")) },
    "./admin-members-client": {
      AdminMembersClient: ({ initialPendingMembers }) => React.createElement("div", null, initialPendingMembers.map((item) => item.id).join(",")),
    },
    "@/components/gigs/gig-rsvp-manager": { GigRsvpManager: () => null },
    "./complete-profile-form": { CompleteProfileForm: () => React.createElement("div", null, "registration-form") },
    "./profile-form": { ProfileForm: () => React.createElement("div", null, "profile-form") },
    "../personal-settings": { PersonalSettings: fragment },
    "./push-settings": { PushSettings: ({ consented }) => React.createElement("div", null, `push-settings:${consented}`) },
  };
  return { client, notifications, invalidations, pushBatches, writes, profileMenus, load: (file) => loadSource(file, mocks) };
}

test("the private header recommendation link needs an administrator with a management year", async () => {
  for (const [userId, isAdmin, christmasYear, expected] of [
    ["admin", true, 2026, true],
    ["admin", true, null, false],
    ["member", false, 2026, false],
    [null, false, null, false],
  ]) {
    const f = fixture([member(userId, { status: "approved" })], { userId, isAdmin, christmasYear });
    const html = renderToStaticMarkup(await f.load("components/auth-button.tsx").AuthButton());
    assert.equal(html.includes('href="/event/christmas"'), expected);
    assert.equal(html.includes('aria-label="크리스마스 추천곡 응모"'), expected);
  }
});

test("admin initial and refreshed lists exclude social drafts and malformed profiles", async () => {
  const f = fixture([
    draft(), member("email-applicant"), member("custom-session", { part: "바이올린" }),
    member("missing-part", { part: null }), member("blank-part", { part: "  " }),
    member("missing-generation", { generation: null }), member("zero-generation", { generation: 0 }),
    member("approved", { status: "approved" }), member("rejected", { status: "rejected" }),
  ]);
  const response = await f.load("app/admin/members/actions.ts").getPendingMembersAction();
  assert.equal(response.ok, true);
  assert.deepEqual(response.data.map((item) => item.id), ["email-applicant", "custom-session"]);
  const page = await f.load("app/admin/approvals/page.tsx").default({ searchParams: Promise.resolve({}) });
  assert.match(renderToStaticMarkup(page), /email-applicant,custom-session/);
});

test("admin header count includes only submitted applications", async () => {
  const f = fixture([draft(), member("applicant")]);
  const html = renderToStaticMarkup(await f.load("components/auth-button.tsx").AuthButton());
  assert.match(html, />1</);
  assert.doesNotMatch(html, />2</);
  assert.equal(f.notifications.length, 0);
});

test("social login alone produces no admin count or applicant pending badge", async () => {
  for (const isAdmin of [true, false]) {
    const f = fixture([draft()], { isAdmin, userId: "social-draft" });
    const html = renderToStaticMarkup(await f.load("components/auth-button.tsx").AuthButton());
    assert.doesNotMatch(html, /승인 대기 중|animate-pulse|>1</);
    assert.equal(f.notifications.length, 0);
  }
});

test("member menu visibility follows approved database status or verified admin access", async () => {
  for (const [profile, isAdmin, expected] of [
    [draft(), false, false],
    [member("social-draft"), false, false],
    [member("social-draft", { status: "rejected" }), false, false],
    [member("social-draft", { status: "approved", part: null }), false, true],
    [draft(), true, true],
  ]) {
    const f = fixture([profile], { isAdmin, userId: "social-draft" });
    renderToStaticMarkup(await f.load("components/auth-button.tsx").AuthButton());
    assert.equal(f.profileMenus[0].isMember, expected);
  }
});

test("submitting a valid social application saves the profile and dispatches its database-created notifications", async () => {
  const rows = [draft()];
  const applicant = fixture(rows, { isAdmin: false, userId: "social-draft" });
  const result = await applicant.load("app/auth/complete-profile/actions.ts").completeProfileAction("Applicant", 40, " 바이올린 ", false);
  assert.equal(result.ok, true);
  assert.equal(rows[0].part, "바이올린");
  assert.equal(applicant.notifications.length, 0); // The database trigger owns insertion.
  assert.deepEqual(applicant.pushBatches, [{ eventType: "member_approval_requested", eventKey: `member-application:social-draft:${rows[0].applied_at}` }]);
  assert.ok(applicant.invalidations.some(([url, type]) => url === "/" && type === "layout"));
  const html = renderToStaticMarkup(await applicant.load("components/auth-button.tsx").AuthButton());
  assert.match(html, /승인 대기 중/);
  const admin = fixture(rows);
  const response = await admin.load("app/admin/members/actions.ts").getPendingMembersAction();
  assert.deepEqual(response.data.map((item) => item.id), ["social-draft"]);
});

test("invalid profile submissions never enter the approval queue or send notifications", async () => {
  for (const generation of [0, -1, NaN, Infinity, 1.5]) {
    const rows = [draft()];
    const f = fixture(rows, { isAdmin: false, userId: "social-draft" });
    const result = await f.load("app/auth/complete-profile/actions.ts").completeProfileAction("Applicant", generation, "기타", false);
    assert.equal(result.ok, false);
    assert.equal(rows[0].generation, null);
    assert.equal(f.notifications.length, 0);
  }
});

test("failed profile saves leave the draft hidden and do not notify admins", async () => {
  const rows = [draft()];
  const f = fixture(rows, { isAdmin: false, userId: "social-draft", saveError: { message: "save failed" } });
  const result = await f.load("app/auth/complete-profile/actions.ts").completeProfileAction("Applicant", 40, "기타", false);
  assert.equal(result.ok, false);
  assert.equal(rows[0].generation, null);
  assert.equal(f.notifications.length, 0);
  assert.deepEqual(f.pushBatches, []);
  assert.equal(f.invalidations.length, 0);
});

test("incomplete accounts can opt into registration while their profile shows an audience account", async () => {
  const f = fixture([draft()], { isAdmin: false, userId: "social-draft" });
  const registration = await f.load("app/auth/complete-profile/page.tsx").default();
  assert.match(renderToStaticMarkup(registration), /registration-form/);
  const account = renderToStaticMarkup(await f.load("app/profile/page.tsx").default({ searchParams: Promise.resolve({}) }));
  assert.match(account, /공연 보러 가기/);
  assert.match(account, /href="\/auth\/complete-profile"/);
  assert.match(account, /회원 권한 요청/);
  assert.match(account, /href="\/profile\/settings"/);
  assert.match(account, /로그아웃/);
  assert.doesNotMatch(account, /profile-form|registration-form/);
});

test("approved members with optional missing sessions keep profile access", async () => {
  const f = fixture([member("approved", { status: "approved", part: null })], { isAdmin: false, userId: "approved" });
  assert.match(renderToStaticMarkup(await f.load("app/profile/page.tsx").default({ searchParams: Promise.resolve({}) })), /profile-form/);
});

test("the separate settings route requires sign-in and shows push settings for eligible members", async () => {
  const guest = fixture([], { isAdmin: false, userId: null });
  await assert.rejects(guest.load("app/profile/settings/page.tsx").default(), /redirect:\/auth\/login\?redirect=\/profile\/settings/);

  for (const [profile, hasPushSettings] of [
    [member("approved", { status: "approved", part: null, marketing_opt_in: true }), true],
    [draft(), false],
  ]) {
    const f = fixture([profile], { isAdmin: false, userId: profile.id });
    const html = renderToStaticMarkup(await f.load("app/profile/settings/page.tsx").default());
    assert.match(html, /<header[^>]*><a[^>]*href="\/profile"[^>]*>.*?lucide-arrow-left.*?<\/svg>프로필<\/a><h1[^>]*>개인 설정<\/h1>/s);
    assert.equal(html.includes("push-settings:true"), hasPushSettings);
  }
});

test("explicit club signup uses the same completion rule as the approval queue", async () => {
  for (const [profile, destination] of [
    [draft(), "/auth/complete-profile"],
    [member("blank", { part: "  " }), "/auth/complete-profile"],
    [member("submitted"), "/"],
  ]) {
    const f = fixture([profile], { isAdmin: false, userId: profile.id });
    const response = await f.load("app/auth/callback/route.ts").GET(new Request("http://localhost/auth/callback?code=test&intent=join"));
    assert.equal(response.headers.get("location"), `http://localhost${destination}`);
  }
});

test("pending member queries retain admin authorization and report database errors", async () => {
  const visitor = fixture([member("applicant")], { isAdmin: false });
  assert.equal((await visitor.load("app/admin/members/actions.ts").getPendingMembersAction()).ok, false);
  const failed = fixture([], { queryError: { message: "query failed" } });
  const response = await failed.load("app/admin/members/actions.ts").getPendingMembersAction();
  assert.equal(response.ok, false);
  assert.equal(response.error, "query failed");
});


test("social application saves explicit consent with pending status and all application fields", async () => {
  for (const choice of [false, true]) {
    const rows = [draft()];
    const f = fixture(rows, { isAdmin: false, userId: "social-draft" });
    const result = await f.load("app/auth/complete-profile/actions.ts").completeProfileAction(" Applicant ", 42, " Guitar ", choice);
    assert.deepEqual(result, { ok: true });
    assert.deepEqual(f.writes, [{ table: "users", payload: {
      email: "social-draft@example.com", name: "Applicant", generation: 42,
      part: "Guitar", applied_at: rows[0].applied_at,
      id: "social-draft", status: "pending", marketing_opt_in: choice,
    } }]);
    assert.ok(Number.isFinite(Date.parse(rows[0].applied_at)));
    assert.equal(rows[0].marketing_opt_in, choice);
    assert.equal(f.pushBatches.length, 1);
    assert.equal(f.pushBatches[0].eventKey, "member-application:social-draft:" + rows[0].applied_at);
  }
});

test("social application rejects omitted or malformed consent before saving or dispatching", async () => {
  for (const choice of [undefined, null, "false", "true", 0, 1]) {
    const rows = [draft()];
    const before = structuredClone(rows);
    const f = fixture(rows, { isAdmin: false, userId: "social-draft" });
    const result = await f.load("app/auth/complete-profile/actions.ts").completeProfileAction("Applicant", 42, "Guitar", choice);
    assert.equal(result.ok, false);
    assert.deepEqual(rows, before);
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.pushBatches, []);
    assert.deepEqual(f.invalidations, []);
  }
});

test("an application save without a visible affected row cannot dispatch admin notifications", async () => {
  const rows = [draft()];
  const before = structuredClone(rows);
  const f = fixture(rows, { isAdmin: false, userId: "social-draft", hiddenSave: true });
  const result = await f.load("app/auth/complete-profile/actions.ts").completeProfileAction("Applicant", 42, "Guitar", true);
  assert.deepEqual(result, { ok: false, error: "No visible row" });
  assert.deepEqual(rows, before);
  assert.deepEqual(f.pushBatches, []);
  assert.deepEqual(f.invalidations, []);
});
