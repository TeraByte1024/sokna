import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, forwardRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTs } from "./helpers/load-ts.mjs";

function fixture({
  nodeEnv = "production", admin = false, allowed = false, rpcError = null, local = false, host = "localhost:3000",
  managementYear = 2026, visibleYear = null, visibilityError = null, giftState = null, giftError = null,
} = {}) {
  const checks = [];
  const eventSettings = { visibleNow: false, enabled: true, submissionsOpen: true, eventStartsAt: null, eventEndsAt: null };
  const drawStatus = { remaining: 2, drawn: 1, latestPick: null };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "member" } } }) },
    rpc: async (name) => {
      checks.push(name);
      if (name === "get_christmas_event_years") return { data: { activeYear: managementYear, years: [managementYear] }, error: null };
      if (name === "get_christmas_active_year") return { data: visibleYear, error: visibilityError };
      if (name === "get_christmas_gift_state" || name === "get_christmas_admin_gift_state") return { data: giftState, error: giftError };
      if (name === "get_christmas_event_settings" || name === "save_christmas_management_settings") return { data: eventSettings, error: null };
      if (name === "get_christmas_draw_status" || name === "pick_christmas_gift" || name === "reset_christmas_draw") return { data: drawStatus, error: null };
      return { data: allowed, error: rpcError };
    },
  };
  const { getChristmasAdminAccess, getChristmasActiveYear, getChristmasManagementYear, getChristmasSubmissionClient } = loadTs("lib/christmas-gift-server.ts", {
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
  return { getChristmasAdminAccess, getChristmasActiveYear, getChristmasManagementYear, getChristmasSubmissionClient, client, checks };
}

test("production and localhost management require both an admin session and an exact database allowlist match", async () => {
  for (const nodeEnv of ["production", "development"]) {
    const nonadmin = fixture({ nodeEnv, allowed: true });
    assert.equal(await nonadmin.getChristmasAdminAccess(), null);
    assert.deepEqual(nonadmin.checks, ["admin"]);
    for (const options of [{ allowed: false }, { allowed: true, rpcError: { code: "PGRST202" } }]) {
      const state = fixture({ nodeEnv, admin: true, ...options });
      assert.equal(await state.getChristmasAdminAccess(), null);
      assert.deepEqual(state.checks, ["admin", "client", "can_access_christmas_private_test"]);
      const { saveChristmasEventSettings, pickChristmasGift, resetChristmasDraw } = loadTs("app/admin/events/christmas/actions.ts", {
        "next/cache": { revalidatePath: () => {} },
        "@/lib/christmas-gift-server": state,
      });
      assert.equal((await saveChristmasEventSettings(2026, new FormData())).ok, false);
      assert.equal((await pickChristmasGift(2026)).ok, false);
      assert.equal((await resetChristmasDraw(2026)).ok, false);
      assert.ok(state.checks.every((name) => !/^(save|pick|reset)_/.test(name)));
    }
    const state = fixture({ nodeEnv, admin: true, allowed: true });
    assert.equal(await state.getChristmasAdminAccess(), state.client);
    assert.deepEqual(state.checks, ["admin", "client", "can_access_christmas_private_test"]);
  }
});

test("production submissions use the signed-in member's RPC access without checking the administrator allowlist", async () => {
  const member = fixture({ visibleYear: 2026 });
  assert.equal(await member.getChristmasActiveYear(), 2026);
  assert.deepEqual(member.checks, ["client", "get_christmas_active_year"]);
  assert.equal(await member.getChristmasAdminAccess(), null);

  const unapproved = fixture({ visibilityError: { code: "42501" } });
  assert.equal(await unapproved.getChristmasActiveYear(), null);
});

test("the existing loopback fixture remains available separately from production access", async () => {
  const local = fixture({ nodeEnv: "development", local: true, admin: true });
  assert.equal(await local.getChristmasAdminAccess(), local.client);
  assert.deepEqual(local.checks, ["admin", "client"]);
  const external = fixture({ nodeEnv: "development", admin: true, allowed: true, host: "sokna.example" });
  assert.equal(await external.getChristmasAdminAccess(), null);
  assert.deepEqual(external.checks, ["admin"]);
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
  assert.equal(await localhost.getChristmasActiveYear(), 2026);
  localhost.checks.length = 0;
  assert.equal(await localhost.getChristmasManagementYear(), 2026);
  assert.deepEqual(localhost.checks.filter(check => check !== "admin"), ["client", "can_access_christmas_private_test", "get_christmas_event_years"]);

  const external = fixture({ ...options, host: "sokna.example" });
  assert.equal(await external.getChristmasManagementYear(), null);
  assert.deepEqual(external.checks, ["admin"]);
  assert.equal(await fixture({ ...options, admin: false }).getChristmasManagementYear(), null);
  assert.equal(await fixture({ ...options, allowed: false }).getChristmasManagementYear(), null);

  assert.equal(await localhost.getChristmasSubmissionClient(), localhost.client);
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
    { options: { visibleYear: 2026, giftState: open }, form: true, save: true, message: /선택한 곡과 작성한 내용/ },
    { options: { visibleYear: 2026, giftState: closed }, form: false, message: /내 추천곡/ },
    { options: { visibilityError: { code: "42501" } } },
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

test("Christmas recommendations warn about unsaved edits and keep the form open after saving", async () => {
  const initialState = { entry: null, eventEndsAt: null, submissionsOpen: true };
  const savedState = { ...initialState, entry: { videoId: "dQw4w9WgXcQ", message: "저장된 엽서" } };
  const states = [];
  const operations = [];
  const form = new FormData();
  let stateIndex = 0;
  let saving;
  let result = { ok: true, state: savedState };
  let dirty;
  const leaveDialog = () => null;
  const noop = () => {};
  const { ChristmasGiftExchange } = loadTs("components/christmas-gift-exchange.tsx", {
    react: {
      forwardRef,
      useEffect: noop,
      useLayoutEffect: noop,
      useRef: () => ({ current: null }),
      useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
      useState() {
        const index = stateIndex++;
        return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
      },
      useTransition: () => [false, (save) => { saving = save(); }],
    },
    "next/navigation": { useRouter: () => ({ refresh: () => operations.push(["refresh"]) }) },
    sonner: { toast: {
      success: (message) => operations.push(["success", message]),
      error: (message) => operations.push(["error", message]),
    } },
    "@/app/event/christmas/actions": { saveChristmasGift: async (...args) => {
      operations.push(["submit", ...args]);
      return result;
    } },
    "@/components/ui/leave-confirm-dialog": {
      LeaveConfirmDialog: leaveDialog,
      useUnsavedChangesWarning({ isDirty }) {
        dirty = isDirty;
        return { showLeaveModal: isDirty, cancelLeave: noop, confirmLeave: noop };
      },
    },
    "./christmas-gift-exchange.module.css": {},
  }, { FormData: function SubmittedForm() { return form; } });

  function render() {
    stateIndex = 0;
    return ChristmasGiftExchange({ year: 2026, initialState, themed: false });
  }

  async function submit() {
    render().props.children[0].props.onSubmit({ preventDefault: noop });
    await saving;
  }

  function changeField(name, value) {
    function find(element) {
      if (element?.props?.name === name) return element;
      for (const child of [element?.props?.children].flat()) {
        if (child?.props) {
          const field = find(child);
          if (field) return field;
        }
      }
    }
    find(render()).props.onChange({ target: { value } });
  }

  assert.equal(render().props.children[1].props.isOpen, false);
  changeField("youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(render().props.children[1].props.isOpen, true);
  changeField("youtube", "");
  assert.equal(render().props.children[1].props.isOpen, false);
  changeField("message", "저장된 엽서  ");
  const warning = render().props.children[1];
  assert.equal(warning.type, leaveDialog);
  assert.equal(warning.props.isOpen, true);
  assert.match(warning.props.description, /입력한 내용이 사라집니다/);

  await submit();
  const html = renderToStaticMarkup(render());
  assert.match(html, /<form.*추천곡 수정/s);
  assert.match(html, /저장된 엽서/);
  assert.match(html, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  assert.doesNotMatch(html, /추천곡을 저장했어요\.|추천곡이 등록됐어요/);
  assert.equal(dirty, false);
  assert.deepEqual(operations, [["submit", 2026, form], ["success", "추천곡을 저장했어요."]]);

  changeField("message", "저장하지 못한 수정");
  result = { ok: false, message: "추천곡 등록과 수정이 마감됐어요.", refresh: true };
  await submit();
  const afterFailedEdit = renderToStaticMarkup(render());
  assert.match(afterFailedEdit, /저장하지 못한 수정/);
  assert.doesNotMatch(afterFailedEdit, /등록과 수정이 마감/);
  assert.equal(dirty, true);
  assert.deepEqual(operations.slice(-2), [["error", result.message], ["refresh"]]);

  result = { ok: true, state: { ...savedState, entry: { ...savedState.entry, message: "저장하지 못한 수정" } } };
  await submit();
  render();
  assert.equal(dirty, false);
  assert.deepEqual(operations.at(-1), ["success", "추천곡을 수정했어요."]);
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

test("draw history uses ascending numbers, selects the latest pick, and switches the player, message, and share link", async () => {
  const newest = { position: 10, videoId: "dQw4w9WgXcQ", message: "새로 뽑은 곡" };
  const earlier = { position: 2, videoId: "E8gmARGvPlI", message: "앞서 뽑은 곡\n즐겁게 들어주세요." };
  let selection;
  const copied = [];
  const { ChristmasDrawResult } = loadTs("components/admin/christmas-draw-result.tsx", {
    react: {
      useEffect() {},
      useId: () => "draw-result",
      useRef: () => ({ current: null }),
      useState: () => [selection, (value) => { selection = value; }],
    },
    "@/components/ui/button": {
      Button: ({ children, type, "aria-label": label, "aria-pressed": pressed, "aria-controls": controls }) =>
        createElement("button", { type, "aria-label": label, "aria-pressed": pressed, "aria-controls": controls }, children),
    },
    sonner: { toast: { success() {}, error() {} } },
    "@/components/christmas-gift-exchange.module.css": { letterMessage: "letter-message", letterLines: "letter-lines" },
    "./christmas-draw-panel.module.css": {},
  }, { navigator: { clipboard: { writeText: async (url) => copied.push(url) } } });

  const single = renderToStaticMarkup(ChristmasDrawResult({ picks: [newest], latestPick: newest }));
  assert.doesNotMatch(single, /뽑은 추천곡 목록|유튜브 바로가기/);

  const picks = [newest, earlier];
  const current = ChristmasDrawResult({ picks, latestPick: newest });
  const initialHtml = renderToStaticMarkup(current);
  assert.match(initialHtml, /aria-label="2번째 곡" aria-pressed="false"[^>]*>2<\/button>.*?aria-label="10번째 곡" aria-pressed="true"[^>]*>10<\/button>/s);
  assert.match(initialHtml, /embed\/dQw4w9WgXcQ/);
  assert.match(initialHtml, /새로 뽑은 곡/);
  const [earlierItem] = current.props.children[0].props.children;
  earlierItem.props.children.props.onClick();
  const selected = ChristmasDrawResult({ picks, latestPick: newest });
  const selectedHtml = renderToStaticMarkup(selected);
  assert.match(selectedHtml, /embed\/E8gmARGvPlI/);
  assert.match(selectedHtml, /<blockquote class="letter-message letter-lines max-w-xl">앞서 뽑은 곡\n즐겁게 들어주세요\.<\/blockquote>/);
  assert.doesNotMatch(selectedHtml, /새로 뽑은 곡|유튜브 바로가기/);
  await selected.props.children[1].props.children.at(-1).props.onClick();
  assert.deepEqual(copied, ["https://www.youtube.com/watch?v=E8gmARGvPlI"]);
  assert.deepEqual(picks, [newest, earlier]);
});

test("the draw reveal pairs the selected thumbnail with its optional message", () => {
  const { ChristmasDrawReveal } = loadTs("components/admin/christmas-draw-reveal.tsx", {
    "@/components/christmas-landing-decoration": { ChristmasPresent: () => createElement("span", { "data-present": "" }) },
    "@/components/christmas-gift-exchange.module.css": { letterMessage: "letter-message", letterLines: "letter-lines" },
    "./christmas-draw-reveal.module.css": { message: "reveal-message" },
  });
  const render = (pick) => renderToStaticMarkup(createElement(ChristmasDrawReveal, {
    dialogRef: { current: null }, pick, onClose() {},
  }));
  const waiting = render(null);
  assert.match(waiting, /data-present.*선물을 여는 중/s);
  assert.doesNotMatch(waiting, /<img|<blockquote/);
  const pick = { position: 2, videoId: "E8gmARGvPlI", message: "따뜻한 연말 보내세요!" };
  const opened = render(pick);
  assert.match(opened, /data-revealed=.*<img[^>]+img\.youtube\.com\/vi\/E8gmARGvPlI\/mqdefault\.jpg.*<blockquote class="letter-message letter-lines reveal-message">따뜻한 연말 보내세요!<\/blockquote>/s);
  assert.doesNotMatch(render({ ...pick, message: "" }), /<blockquote/);
});

test("authorized administrators can save settings, draw and reset on localhost, the fixture, and production", async () => {
  for (const options of [
    { nodeEnv: "development", admin: true, allowed: true },
    { nodeEnv: "development", admin: true, local: true },
    { admin: true, allowed: true },
  ]) {
    const server = fixture(options);
    const dependencies = {
      "next/navigation": { useRouter: () => ({ refresh() {}, push() {} }) },
      "next/cache": { revalidatePath: () => {} },
      "@/lib/christmas-gift-server": server,
      "@/components/christmas-gift-exchange.module.css": { postcardPaper: "shared-paper", postcardPalette: "shared-palette", postcard: "postcard", postcardBack: "postcard-back" },
      "./christmas-gift-exchange.module.css": { postcardFront: "postcard-front" },
      "@/components/christmas-landing-decoration": {
        ChristmasSnow: () => createElement("div", { "data-snow": "" }),
        ChristmasTree: () => createElement("div", { "data-tree": "" }),
        ChristmasPresent: () => null,
      },
      "./christmas-draw-panel.module.css": { settingsPanel: "settings-panel", letter: "letter" },
      "./christmas-draw-reveal.module.css": {},
      "@/components/admin/christmas-draw-result": { ChristmasDrawResult: () => null },
    };
    const { default: Page } = loadTs("app/admin/events/christmas/page.tsx", dependencies);
    const { default: EventsPage } = loadTs("app/admin/events/page.tsx", dependencies);
    assert.match(renderToStaticMarkup(await EventsPage()), /href="\/admin\/events\/christmas"/);
    const html = renderToStaticMarkup(await Page());
    assert.doesNotMatch(html, /운영 설정과 뽑기 현황을 읽기 전용으로 표시합니다/);
    assert.match(html, /class="shared-paper postcard"/);
    assert.match(html, /<header class="postcard-front">.*data-snow.*Goodbye 2026.*한 해를 돌아보며 함께 듣고 싶은 곡을 추천해주세요\..*data-tree.*<\/header>/s);
    assert.match(html, /class="postcard-back letter"/);
    assert.match(html, /<dialog[^>]+class="settings-panel"/);
    assert.doesNotMatch(html, /뽑은 곡|남은 곡|연도 추가|새로고침<\/button>/);
    for (const label of ["설정", "뽑기", "초기화"]) {
      const control = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].find(([, , content]) => content.replace(/<[^>]*>/g, "") === label);
      assert.ok(control, label);
      assert.doesNotMatch(control[1], /\sdisabled=""/, label);
    }
    const { ChristmasEventForm } = loadTs("components/admin/christmas-event-form.tsx", dependencies);
    const client = await server.getChristmasAdminAccess();
    const { data: initialSettings } = await client.rpc("get_christmas_event_settings");
    const settingsHtml = renderToStaticMarkup(createElement(ChristmasEventForm, { year: 2026, initialSettings, onSaved() {} }));
    assert.doesNotMatch(settingsHtml, /<(?:fieldset|button)\b[^>]*\sdisabled=""/);
    assert.match(settingsHtml, /name="year"/);
    assert.equal(settingsHtml.match(/role="switch"/g)?.length, 2);
    const { saveChristmasEventSettings, pickChristmasGift, resetChristmasDraw } = loadTs("app/admin/events/christmas/actions.ts", dependencies);
    const form = new FormData();
    form.set("year", "2026");
    form.set("eventStartsAt", "");
    form.set("eventEndsAt", "");
    assert.equal((await saveChristmasEventSettings(2026, form)).ok, true);
    assert.equal((await pickChristmasGift(2026)).ok, true);
    assert.equal((await resetChristmasDraw(2026)).ok, true);
    assert.ok(server.checks.includes("get_christmas_event_settings"));
    assert.ok(server.checks.includes("get_christmas_draw_status"));
    assert.deepEqual(server.checks.filter((name) => /^(save|pick|reset)_/.test(name)), [
      "save_christmas_management_settings", "pick_christmas_gift", "reset_christmas_draw",
    ]);
  }
});
