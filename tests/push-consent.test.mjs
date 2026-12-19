import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import { loadTs } from "./helpers/load-ts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadSource(relativePath, mocks = {}) {
  const filename = path.join(root, relativePath);
  const source = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const loadedModule = { exports: {} };
  const localRequire = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name === "@/lib/push-consent") return loadSource("lib/push-consent.ts", mocks);
    assert.fail("Unexpected dependency: " + name);
  };
  vm.runInThisContext("(function(require,module,exports,console){" + source + "\n})", { filename })(
    localRequire, loadedModule, loadedModule.exports, { error() {} },
  );
  return loadedModule.exports;
}

const { pushConsentFields, savePushConsent } = loadSource("lib/push-consent.ts");
const invalidChoices = [undefined, null, "false", "true", 0, 1, {}, []];

function fixture({ missing = false, saveError = null, signedIn = true } = {}) {
  const queries = [];
  const invalidations = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "current-member" } }, error: null }) },
    from(table) {
      const query = { table, operation: null, payload: null, filters: [], columns: null, single: false };
      queries.push(query);
      const builder = {
        update(payload) { query.operation = "update"; query.payload = payload; return builder; },
        upsert(payload) { query.operation = "upsert"; query.payload = payload; return builder; },
        eq(column, value) { query.filters.push([column, value]); return builder; },
        select(columns) { query.columns = columns; return builder; },
        async single() {
          query.single = true;
          const error = saveError ?? (missing ? { code: "PGRST116", message: "No visible row" } : null);
          return { data: error ? null : { id: "current-member" }, error };
        },
        then(resolve, reject) {
          return Promise.resolve({ data: missing ? [] : [{ id: "current-member" }], error: saveError }).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  const action = loadSource("app/profile/actions.ts", {
    "@/lib/supabase/server": { createClient: async () => client },
    "next/cache": { revalidatePath: (...args) => invalidations.push(args) },
  }).updateMyProfileAction;
  const { saveMarketingOptInAction } = loadSource("app/profile/notification-actions.ts", {
    "next/cache": { revalidatePath: (...args) => invalidations.push(args) },
    "@/lib/firebase/push-device-diagnostics": { atPushDeviceStage: (_stage, run) => run(), logPushDeviceError() {} },
    "@/lib/firebase/push-device-binding": { getPushSession: async () => ({ supabase: client, user: signedIn ? { id: "current-member" } : null }) },
    "@/lib/firebase/push-device-service": {},
  });
  return { client, action, saveMarketingOptInAction, queries, invalidations };
}

test("consent fields preserve explicit boolean choices and leave timestamps to the database", () => {
  for (const choice of [false, true]) {
    assert.deepEqual(pushConsentFields(choice), { marketing_opt_in: choice });
  }
  for (const choice of invalidChoices) {
    assert.throws(() => pushConsentFields(choice), /수신 동의/);
  }
});

test("omitted or non-boolean consent cannot begin a write or revoke devices", async () => {
  for (const choice of invalidChoices) {
    const f = fixture();
    await assert.rejects(savePushConsent(f.client, "current-member", choice), /수신 동의/);
    assert.deepEqual(f.queries, []);
  }
});

test("a standalone consent save checks the authenticated member's affected row", async () => {
  for (const choice of [false, true]) {
    const f = fixture();
    const result = await savePushConsent(f.client, "current-member", choice);
    assert.equal(result.error, null);
    assert.deepEqual(f.queries, [{
      table: "users", operation: "update", payload: { marketing_opt_in: choice },
      filters: [["id", "current-member"]], columns: "id", single: true,
    }]);
  }
});

test("profile saves cannot overwrite a separate consent choice", async () => {
  const f = fixture();
  assert.equal((await f.action(" New name ", 42, " Guitar ")).ok, true);
  assert.deepEqual(f.queries, [
    {
      table: "users", operation: "update", payload: { name: "New name", generation: 42, part: "Guitar" },
      filters: [["id", "current-member"]], columns: "id", single: true,
    },
    {
      table: "admins", operation: "update", payload: { name: "New name" },
      filters: [["id", "current-member"]], columns: null, single: false,
    },
  ]);
  assert.ok(f.invalidations.some(([url, type]) => url === "/" && type === "layout"));
});

test("settings save only the authenticated member's explicit consent", async () => {
  for (const choice of [true, false]) {
    const f = fixture();
    assert.equal((await f.saveMarketingOptInAction(choice)).ok, true);
    assert.deepEqual(f.queries, [{
      table: "users", operation: "update", payload: { marketing_opt_in: choice },
      filters: [["id", "current-member"]], columns: "id", single: true,
    }]);
    assert.ok(f.invalidations.some(([url]) => url === "/profile/settings"));
  }
  for (const choice of invalidChoices) {
    const f = fixture();
    assert.equal((await f.saveMarketingOptInAction(choice)).ok, false);
    assert.deepEqual(f.queries, []);
    assert.deepEqual(f.invalidations, []);
  }
  const anonymous = fixture({ signedIn: false });
  assert.equal((await anonymous.saveMarketingOptInAction(true)).ok, false);
  assert.deepEqual(anonymous.queries, []);
});

test("missing or RLS-hidden profile rows cannot be reported as a successful consent save", async () => {
  const f = fixture({ missing: true });
  const result = await f.saveMarketingOptInAction(false);
  assert.equal(result.ok, false);
  assert.equal(f.queries.length, 1);
  assert.equal(f.queries[0].single, true);
  assert.deepEqual(f.invalidations, []);
});

test("a failed transactional consent save stops before cache invalidation", async () => {
  const f = fixture({ saveError: { message: "revocation transaction failed" } });
  assert.deepEqual(await f.saveMarketingOptInAction(false), {
    ok: false, error: "알림 수신 동의를 저장하지 못했습니다.",
  });
  assert.equal(f.queries.length, 1);
  assert.equal(f.queries[0].table, "users");
  assert.deepEqual(f.invalidations, []);
});

test("consent switches confirm before saving and gate this device's switch", async () => {
  function find(node, predicate) {
    if (Array.isArray(node)) return node.map((child) => find(child, predicate)).find(Boolean);
    if (!node?.props) return undefined;
    return predicate(node) ? node : find(node.props.children, predicate);
  }

  for (const consented of [false, true]) {
    const choices = [];
    const state = [];
    const submitting = { current: false };
    let confirmDialog, pending, stateIndex;
    let open = false;
    let deviceCleanup = 0;
    const dialog = { current: { showModal() { open = true; }, close() { open = false; confirmDialog.props.onClose(); } } };
    const { PushSettings } = loadTs("app/profile/settings/push-settings.tsx", {
      react: {
        useRef: (initial) => initial === false ? submitting : dialog,
        useState(initial) {
          const index = stateIndex++;
          if (!(index in state)) state[index] = initial;
          return [state[index], (value) => { state[index] = value; }];
        },
        useTransition: () => [false, (save) => { pending = save(); }],
      },
      "next/navigation": { useRouter: () => ({ refresh() {} }) },
      "@/components/ui/button": { Button: "button" },
      "@/components/ui/switch": { Switch: "switch" },
      "@/components/ui/sonner": { toast: { success() {}, error() {} } },
      "@/components/push-notification-settings": { usePushNotificationDevice: (_userId, agreed) => ({
        enabled: agreed, hasMarketingConsent: agreed, hasRegisteredToken: agreed, permission: "granted", isPending: false,
      }) },
      "@/lib/firebase/push-device": { disablePushDevice: async () => { deviceCleanup++; } },
      "../notification-actions": { saveMarketingOptInAction: async (value) => { choices.push(value); return { ok: true }; } },
    });
    const render = (agreed = consented) => {
      stateIndex = 0;
      const tree = PushSettings({ userId: "current-member", consented: agreed });
      confirmDialog = find(tree, (node) => node.type === "dialog");
      return {
        consent: find(tree, (node) => node.props["aria-labelledby"] === "push-consent-label"),
        device: find(tree, (node) => node.props["aria-labelledby"] === "devicePushLabel"),
      };
    };
    const { consent, device } = render();
    assert.equal(device.props.disabled, !consented);
    consent.props.onClick();
    assert.equal(open, true);
    assert.equal(render().consent.props.checked, consented);
    find(confirmDialog, (node) => node.props.children === "취소").props.onClick();
    assert.equal(open, false);
    assert.deepEqual(choices, []);

    render().consent.props.onClick();
    render();
    find(confirmDialog, (node) => node.props.children === (consented ? "철회하기" : "동의하기")).props.onClick();
    await pending;
    assert.equal(open, false);
    assert.deepEqual(choices, [!consented]);
    assert.equal(deviceCleanup, consented ? 1 : 0);
    assert.equal(render(!consented).device.props.disabled, consented);
  }
});
