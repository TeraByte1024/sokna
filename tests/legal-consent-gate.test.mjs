import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./helpers/load-ts.mjs";

function gateFixture() {
  let cursor = 0;
  let pathname = "/";
  let now = 0;
  let authChanged;
  let subscriptions = 0;
  const slots = [];
  const effects = [];
  const requests = [];
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value) => { slots[index] = value; }];
    },
    useRef(initial) {
      const index = cursor++;
      return slots[index] ??= { current: initial };
    },
    useCallback(callback, deps) {
      const index = cursor++;
      if (deps.some((dep, i) => dep !== slots[index]?.deps[i])) slots[index] = { callback, deps };
      return slots[index].callback;
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const previous = slots[index];
      if (previous && deps.every((dep, i) => dep === previous.deps[i])) return;
      effects.push(() => {
        previous?.cleanup?.();
        slots[index] = { deps, cleanup: effect() };
      });
    },
  };
  const eventTarget = () => {
    const listeners = new Map();
    return {
      addEventListener: (name, callback) => listeners.set(name, callback),
      removeEventListener: (name) => listeners.delete(name),
      dispatch: (name) => listeners.get(name)?.(),
    };
  };
  const window = eventTarget();
  const document = { ...eventTarget(), visibilityState: "visible" };
  const { LegalConsentGate } = loadTs("components/legal-consent-gate.tsx", {
    react,
    "next/navigation": { usePathname: () => pathname },
    "@/lib/utils": { hasEnvVars: true },
    "@/components/legal-consent-dialog": { LegalConsentDialog: () => null },
    "@/app/auth/legal-actions": { getLegalConsentStateAction: () => new Promise((resolve) => requests.push(resolve)) },
    "@/lib/supabase/client": { createClient: () => ({ auth: { onAuthStateChange(callback) {
      authChanged = callback;
      subscriptions++;
      return { data: { subscription: { unsubscribe() {} } } };
    } } }) },
  }, { window, document, Date: class extends Date { static now() { return now; } } });
  return {
    requests,
    subscriptions: () => subscriptions,
    render(path = pathname) {
      pathname = path;
      cursor = 0;
      const result = LegalConsentGate();
      for (const run of effects.splice(0)) run();
      return result;
    },
    session: (event, userId) => authChanged(event, userId ? { user: { id: userId } } : null),
    foreground() {
      window.dispatch("focus");
      document.dispatch("visibilitychange");
    },
    advance: (ms) => { now += ms; },
  };
}

const settled = () => new Promise(setImmediate);
const consent = (userId, status) => ({ status, userId, revision: "terms-v1", documents: [], missing: [] });

test("path changes, foreground events, and same-account auth changes share a recent consent check", async () => {
  const f = gateFixture();
  f.render();
  f.session("INITIAL_SESSION", "a");
  f.render();
  f.render("/gigs");
  f.foreground();
  await settled();
  assert.equal(f.requests.length, 1);
  f.requests[0](consent("a", "current"));
  await settled();
  f.advance(59_999);
  f.session("TOKEN_REFRESHED", "a");
  f.session("SIGNED_IN", "a");
  f.render("/reservations");
  f.foreground();
  await settled();
  assert.equal(f.requests.length, 1);
  assert.equal(f.subscriptions(), 1);

  f.advance(1);
  f.foreground();
  f.render("/profile");
  await settled();
  assert.equal(f.requests.length, 2);
  f.requests[1](consent("a", "required"));
  await settled();
  const refresh = f.render().props.onRefresh();
  await settled();
  assert.equal(f.requests.length, 3, "saving or manually retrying bypasses the fresh result");
  f.requests[2](consent("a", "current"));
  await refresh;
  assert.equal(f.render(), null);
});

test("account changes and sign-out discard stale consent responses", async () => {
  const f = gateFixture();
  f.render();
  f.session("INITIAL_SESSION", "a");
  f.render();
  await settled();
  f.session("SIGNED_IN", "b");
  f.render();
  await settled();
  f.requests[0](consent("a", "required"));
  await settled();
  assert.equal(f.render(), null);
  f.requests[1](consent("b", "required"));
  await settled();
  assert.equal(f.render().props.state.userId, "b");

  f.session("SIGNED_OUT", null);
  f.session("SIGNED_IN", "b");
  assert.equal(f.render(), null, "batched sign-out and login still start a fresh check");
  await settled();
  assert.equal(f.requests.length, 3);
  f.session("SIGNED_OUT", null);
  f.requests[2](consent("b", "required"));
  await settled();
  assert.equal(f.render(), null);
});
