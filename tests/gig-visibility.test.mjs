import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup, renderToReadableStream } from "react-dom/server";
import ts from "typescript";
import { loadTs } from "./helpers/load-ts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDependency = createRequire(import.meta.url);

// Exercise the real page components while isolating authentication and DB access.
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

const publicGig = { id: 1, title: "전체 공개 공연", visibility: "public", is_public: true, perform_date: "2099-01-02", location: "공개 공연장" };
const membersGig = { id: 2, title: "회원 전용 공연", visibility: "members", is_public: false, perform_date: "2099-01-03", location: "회원 공연장" };
const privateGig = { id: 3, title: "관리자 전용 공연", visibility: "private", is_public: false, perform_date: "2099-01-04", location: "관리자 공연장" };
const legacyMembersGig = { id: 4, title: "기존 회원 공연", is_public: false, perform_date: "2099-01-05", location: "기존 회원 공연장" };
const legacyPublicGig = { id: 5, title: "기존 공개 공연", is_public: true, perform_date: "2099-01-06", location: "기존 공개 공연장" };
const allGigs = [publicGig, membersGig, privateGig, legacyMembersGig, legacyPublicGig];
const viewerCases = [
  { name: "guests", options: { signedOut: true }, visibleIds: [1, 5] },
  { name: "approved members", options: {}, visibleIds: [1, 2, 4, 5] },
  { name: "approved members with no session", options: { profile: { status: "approved", generation: 40, part: null } }, visibleIds: [1, 2, 4, 5] },
  { name: "unsubmitted OAuth accounts", options: { profile: { status: "pending", generation: null, part: null } }, visibleIds: [1, 5] },
  { name: "completed but pending applicants", options: { profile: { status: "pending", generation: 40, part: "기타" } }, visibleIds: [1, 5] },
  { name: "rejected accounts", options: { profile: { status: "rejected", generation: 40, part: "기타" } }, visibleIds: [1, 5] },
  { name: "accounts without a member profile", options: { profile: null }, visibleIds: [1, 5] },
  { name: "accounts whose membership lookup failed", options: { profileError: { message: "unavailable" } }, visibleIds: [1, 5] },
  { name: "unapproved performers", options: { performer: true, profile: { status: "pending", generation: null, part: null } }, visibleIds: [1, 5] },
  { name: "performers", options: { performer: true }, visibleIds: [1, 2, 4, 5] },
  { name: "administrators without a member profile", options: { admin: true, profile: null }, visibleIds: [1, 2, 3, 4, 5] },
];

const bookingGig = {
  ...publicGig,
  perform_date: "2026-11-20",
  perform_time: "19:00",
  meeting_date: "2026-11-10",
  meeting_time: "10:00",
  ticket_booking_enabled: true,
  advance_booking_starts_at: "2026-11-11T03:00:00Z",
  advance_booking_deadline: "2026-11-19T14:59:00Z",
};

function loadHome(mocks, globals = {}) {
  return loadTs("app/(tabs)/page.tsx", {
    "next/link": { __esModule: true, default: (props) => React.createElement("a", props) },
    "@/components/christmas-theme-provider": { useChristmasTheme: () => ({ enabled: false }) },
    "@/components/christmas-landing-decoration": { ChristmasSnow: () => null, ChristmasTree: () => null },
    ...mocks,
  }, globals).default;
}

test("landing selects the nearest visible presale and changes the destination when it opens", async () => {
  for (const [now, expectedHref] of [
    ["2026-11-10T15:30:00Z", "/gigs/1"],
    ["2026-11-11T03:00:00Z", "/gigs/1/reserve"],
    ["2026-11-19T15:00:00Z", null],
  ]) {
    class FixedDate extends Date { static now() { return Date.parse(now); } }
    const filters = [];
    const query = {
      select: () => query,
      eq(field, value) { filters.push(["eq", field, value]); return query; },
      gte(field, value) { filters.push(["gte", field, value]); return query; },
      order: () => query,
      then(resolve) {
        return Promise.resolve({ error: null, data: [
          { ...bookingGig, id: 7, advance_booking_deadline: "2026-11-08T14:59:00Z", advance_booking_starts_at: null },
          { ...bookingGig, id: 9, visibility: "private", is_public: false },
          bookingGig,
          { ...bookingGig, id: 8, perform_date: "2026-11-21" },
        ] }).then(resolve);
      },
    };
    const Home = loadHome({
      "@/lib/gig-viewer": { getGigViewer: async () => ({ user: null, isLoggedIn: false }) },
      "@/lib/supabase/server": { createClient: async () => ({ from: () => query }) },
    }, { Date: FixedDate });
    const stream = await renderToReadableStream(React.createElement(Home));
    await stream.allReady;
    const html = await new Response(stream).text();
    assert.equal(html.match(/href="([^"]+)"[^>]*aria-label="공연 예매하기/)?.[1] ?? null, expectedHref);
    assert.deepEqual(filters, [
      ["eq", "ticket_booking_enabled", true],
      ["gte", "perform_date", now.includes("11-19") ? "2026-11-20" : "2026-11-11"],
    ]);
  }
});

test("landing streams the visible introduction and starts the booking query before viewer verification ends", async () => {
  let finishViewer;
  let startBooking;
  let finishBooking;
  const viewer = new Promise((resolve) => { finishViewer = resolve; });
  const bookingStarted = new Promise((resolve) => { startBooking = resolve; });
  const booking = new Promise((resolve) => { finishBooking = resolve; });
  const query = {
    select: () => query, eq: () => query, gte: () => query, order: () => query,
    then(resolve, reject) { startBooking(); return booking.then(resolve, reject); },
  };
  const Home = loadHome({
    "@/lib/gig-viewer": { getGigViewer: () => viewer },
    "@/lib/supabase/server": { createClient: async () => ({ from: () => query }) },
  });
  const stream = await renderToReadableStream(React.createElement(Home));
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  try {
    const { value } = await reader.read();
    const initial = decoder.decode(value);
    assert.match(initial, /<h1[^>]*>소리로 크는 나무<\/h1>/);
    assert.doesNotMatch(initial, /opacity:\s*0|회원 로그인/);
    await bookingStarted;
  } finally {
    finishViewer({ user: null, isLoggedIn: false });
    finishBooking({ data: [], error: null });
  }
  let rest = "";
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    rest += decoder.decode(chunk.value, { stream: true });
  }
  assert.match(rest + decoder.decode(), /href="\/auth\/login"[^>]*>회원 로그인/);
});

test("gig viewer, admin check, and unread tally share user verification in each render", async () => {
  const authRequests = [];
  for (const [userId, admin] of [["member-a", false], ["admin-b", true]]) {
    const modules = new Map();
    const client = {
      auth: { async getUser() {
        authRequests.push(userId);
        return { data: { user: { id: userId } }, error: null };
      } },
      from(table) {
        const query = {
          select: () => query,
          eq(field, value) { assert.equal(value, userId, `${table}.${field}`); return query; },
          is: () => query,
          maybeSingle: async () => ({ data: table === "admins" ? (admin ? { id: userId } : null) : { status: "approved" }, error: null }),
          then(resolve, reject) { return Promise.resolve({ count: 2, error: null }).then(resolve, reject); },
        };
        return query;
      },
    };
    const mocks = {
      "server-only": {},
      "react": { cache(fn) {
        let result;
        return () => result ??= fn();
      } },
      "@/lib/supabase/admin": { SUPABASE_ADMINS_TABLE: "admins" },
      "@/lib/supabase/server": { createClient: async () => client },
    };
    const globals = { process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://supabase.example.test" } } };
    const { getGigViewer } = loadTs("lib/gig-viewer.ts", mocks, globals, modules);
    const { getIsAdmin } = loadTs("lib/auth-admin.ts", mocks, globals, modules);
    const { getUnreadNotificationCount } = loadTs("lib/notifications.ts", mocks, globals, modules);
    const [viewer, isAdmin, count] = await Promise.all([getGigViewer(), getIsAdmin(), getUnreadNotificationCount(userId)]);
    assert.equal(viewer.user.id, userId);
    assert.equal(viewer.isApprovedMember, true);
    assert.equal(viewer.isAdmin, admin);
    assert.equal(isAdmin, admin);
    assert.equal(count, 2);
  }
  assert.deepEqual(authRequests, ["member-a", "admin-b"]);
});

test("gig detail shows presale notice, checks the Korea meeting cutoff, and gives open booking priority", async () => {
  for (const [now, signedOut, performer, expected, visibility = "public"] of [
    ["2026-11-10T00:59:59Z", false, false, "join"],
    ["2026-11-10T01:00:00Z", false, false, "notice"],
    ["2026-11-10T01:00:00Z", false, true, "nomination"],
    ["2026-11-11T03:00:00Z", false, true, "booking"],
    ["2026-11-11T03:00:00Z", true, false, "booking"],
    ["2026-11-11T03:00:00Z", false, false, "booking", "members"],
  ]) {
    class FixedDate extends Date { static now() { return Date.parse(now); } }
    const fixture = visibilityFixture({ gig: { ...bookingGig, visibility, is_public: visibility === "public" }, signedOut, performer });
    fixture.mocks["@/components/gigs/gig-detail-actions"].GigDetailActions =
      function MemberActionMock({ canJoin, isCurrentUserPerformer }) {
        return isCurrentUserPerformer ? "nomination-action" : canJoin ? "join-action" : null;
      };
    const { GigDetailInner } = loadTs("app/gigs/[id]/gig-detail-inner.tsx", fixture.mocks, { Date: FixedDate });
    const stream = await renderToReadableStream(await GigDetailInner({ gigId: "1" }));
    await stream.allReady;
    const html = await new Response(stream).text();
    assert.equal(html.includes("사전예매 시작 전"), expected !== "booking");
    assert.equal(html.includes('href="/gigs/1/reserve"'), expected === "booking");
    assert.equal(html.includes("join-action"), expected === "join");
    assert.equal(html.includes("nomination-action"), expected === "nomination");
  }
});

function visibilityFixture({
  signedOut = false, admin = false, performer = false, gig = membersGig,
  profile = { name: "일반 회원", status: "approved", generation: 40, part: "기타" }, profileError = null,
} = {}) {
  const queries = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: signedOut ? null : { id: "ordinary-member" } }, error: null }) },
    from(table) {
      const entry = { table, fields: null, filters: [] };
      queries.push(entry);
      const query = {
        select(fields) { entry.fields = fields; return query; },
        eq(field, value) { entry.filters.push([field, value]); return query; },
        order() { return query; },
        limit() { return query; },
        maybeSingle: async () => ({
          data: table === "users" ? profile
            : table === "performers" && performer ? { id: 4 } : null,
          error: table === "users" ? profileError : null,
        }),
        then(resolve, reject) {
          const data = table === "gigs" ? allGigs
            : table === "setlists" ? [{ id: 3, title: "공연 수록곡", artist: "공연 아티스트", session_members: null, order_num: 1 }]
              : table === "performers" ? [{ id: 4, part: "기타", user_id: "other-member", name: "출연 회원", photo_url: null, users: null }]
                : [];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const mocks = {
    "server-only": {},
    "@/lib/auth-admin": { getIsAdmin: async () => admin },
    "@/lib/supabase/server": { createClient: async () => client },
    "@/lib/gig-server-data": { getGigRow: async () => ({ data: gig, error: null }) },
    "next/link": { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) },
    "@/components/site-layout": { SiteLayout: ({ children }) => children },
    "@/components/page-container": { PageContainer: ({ children }) => children },
    "@/components/gigs/share-gig-button": { ShareGigButton: () => null },
    "@/components/gigs/performer-card-grid": {
      PerformerCardGrid: ({ performers }) => React.createElement("div", null, performers.map((performer) => performer.name).join(", ")),
    },
    "@/components/gigs/gig-detail-actions": { GigDetailActions: () => React.createElement("div", { "data-member-actions": true }) },
  };
  return { mocks, queries };
}

test("visibility preserves legacy audiences and explicit settings take precedence", () => {
  const { getGigVisibility, canViewGig } = loadSource("lib/gig-visibility.ts", {});
  assert.equal(getGigVisibility({ is_public: false }), "members");
  assert.equal(getGigVisibility({ is_public: true }), "public");
  assert.equal(getGigVisibility({}), "members");
  assert.equal(getGigVisibility({ visibility: "private", is_public: true }), "private");
  assert.equal(getGigVisibility({ visibility: "public", is_public: false }), "public");
  assert.equal(getGigVisibility({ visibility: "unknown", is_public: true }), "private");
  assert.equal(canViewGig("private", { isLoggedIn: true, isAdmin: false, isApprovedMember: true, isPerformer: true }), false);
  assert.equal(canViewGig("private", { isLoggedIn: false, isAdmin: true, isApprovedMember: true }), false);
  assert.equal(canViewGig("members", { isLoggedIn: true, isAdmin: false, isApprovedMember: false }), false);
  assert.equal(canViewGig("members", { isLoggedIn: false, isAdmin: false, isApprovedMember: true }), false);
  assert.equal(canViewGig("members", { isLoggedIn: true, isAdmin: false, isApprovedMember: true }), true);
  assert.equal(canViewGig("members", { isLoggedIn: true, isAdmin: true, isApprovedMember: false }), true);
});

for (const viewer of viewerCases) {
  test(`${viewer.name} see only permitted gigs in the list with correct visibility badges`, async () => {
    const fixture = visibilityFixture(viewer.options);
    const { GigsInner } = loadSource("app/gigs/gigs-inner.tsx", fixture.mocks);
    const html = renderToStaticMarkup(await GigsInner());
    for (const gig of allGigs) {
      const allowed = viewer.visibleIds.includes(gig.id);
      assert.equal(html.includes(gig.title), allowed, `${viewer.name}: ${gig.title}`);
      assert.equal(html.includes(`href="/gigs/${gig.id}"`), allowed);
    }
    assert.equal(html.includes("회원 공개</div>"), viewer.visibleIds.includes(membersGig.id));
    assert.equal(html.includes("비공개</div>"), Boolean(viewer.options.admin));
    const { AddGigButton } = loadSource("components/add-gig-button.tsx", fixture.mocks);
    const adminButton = renderToStaticMarkup(await AddGigButton());
    assert.equal(adminButton.includes('href="/gigs/new"'), Boolean(viewer.options.admin));
  });

  test(`${viewer.name} can read only permitted gig details, including legacy gigs`, async () => {
    for (const gig of allGigs) {
      const fixture = visibilityFixture({ ...viewer.options, gig });
      const { GigDetailInner } = loadSource("app/gigs/[id]/gig-detail-inner.tsx", fixture.mocks);
      const stream = await renderToReadableStream(await GigDetailInner({ gigId: String(gig.id) }));
      await stream.allReady;
      const html = await new Response(stream).text();
      const allowed = viewer.visibleIds.includes(gig.id);
      assert.equal(html.includes(gig.title), allowed, `${viewer.name}: ${gig.title}`);
      assert.equal(html.includes(gig.location), allowed);
      assert.equal(html.includes("공연 수록곡"), allowed);
      assert.equal(html.includes("출연 회원"), allowed);
      assert.equal(html.includes(`href="/admin/gigs/${gig.id}"`), allowed && Boolean(viewer.options.admin));
      if (allowed) {
        assert.doesNotMatch(html, /공연입니다/);
        assert.equal(html.includes("회원 공개</div>"), [2, 4].includes(gig.id));
        assert.equal(html.includes("비공개</div>"), gig.id === 3);
        const canParticipate = viewer.visibleIds.includes(membersGig.id);
        assert.equal(html.includes("data-member-actions"), canParticipate);
        if (!canParticipate) {
          assert.equal(fixture.queries.some((query) => query.table === "gig_rsvps"), false);
          assert.equal(fixture.queries.some((query) => query.table === "performers" && query.filters.some(([field]) => field === "user_id")), false);
          assert.equal(fixture.queries.some((query) => query.table === "users" && query.fields?.includes("name")), false);
        }
      } else {
        assert.match(html, gig.id === 3 ? /비공개 공연입니다/ : /회원 공개 공연입니다/);
        assert.doesNotMatch(html, /data-member-actions/);
        assert.deepEqual(fixture.queries.filter((query) => query.table !== "users"), [], "denied requests must not query performers, setlists or RSVP data");
        if (gig.id !== privateGig.id) assert.match(html, /가입 승인이 완료된 회원만/);
        assert.equal(html.includes(`href="/auth/login?redirect=/gigs/${gig.id}"`), Boolean(viewer.options.signedOut));
      }
    }
  });

  test(`${viewer.name} receive titles in metadata only for permitted gigs`, async () => {
    for (const gig of allGigs) {
      const fixture = visibilityFixture({ ...viewer.options, gig });
      const { generateMetadata } = loadSource("app/gigs/[id]/page.tsx", fixture.mocks);
      const metadata = await generateMetadata({ params: Promise.resolve({ id: String(gig.id) }) });
      if (viewer.visibleIds.includes(gig.id)) {
        assert.equal(metadata.title, `${gig.title} | 공연 정보`);
      } else {
        assert.equal(metadata.title, `${gig.id === 3 ? "비공개 공연" : "회원 공개 공연"} | 공연 정보`);
        assert.equal(JSON.stringify(metadata).includes(gig.title), false);
        assert.equal(JSON.stringify(metadata).includes(gig.location), false);
      }
    }
  });
}
