"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { getLegalConsentStateAction } from "@/app/auth/legal-actions";
import { LegalConsentDialog } from "@/components/legal-consent-dialog";
import type { LegalConsentState } from "@/lib/legal-consent-model";
import { createClient } from "@/lib/supabase/client";
import { hasEnvVars } from "@/lib/utils";
import { isPublicLegalPath } from "@/lib/legal-paths";

const recoveryPaths = new Set(["/auth/update-password", "/auth/forgot-password", "/auth/confirm", "/auth/callback", "/auth/error"]);
const consentRefreshInterval = 60_000;
const consentErrorState = { status: "error", message: "약관 동의 내역을 확인하지 못했습니다. 다시 시도해 주세요." } as const;

type ConsentCheck = { promise: Promise<void>; recheckAt: number };

export function LegalConsentGate() {
  const pathname = usePathname();
  const enabled = hasEnvVars && !isPublicLegalPath(pathname) && !recoveryPaths.has(pathname);
  const [sessionAccount, setSessionAccount] = useState<{ id: string } | null>(null);
  const [state, setState] = useState<LegalConsentState | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const account = useRef<string | null>(null);
  const check = useRef<ConsentCheck | null>(null);

  const refresh = useCallback((force = false) => {
    const expectedUserId = account.current;
    if (!enabled || !expectedUserId) return Promise.resolve();
    if (!force && check.current && Date.now() < check.current.recheckAt) return check.current.promise;
    const request: ConsentCheck = {
      recheckAt: Infinity,
      promise: Promise.resolve().then(() => getLegalConsentStateAction()).catch(() => consentErrorState).then((result) => {
        if (check.current !== request) return;
        if ("userId" in result && result.userId !== expectedUserId) {
          check.current = null;
          return;
        }
        request.recheckAt = Date.now() + (result.status === "error" || result.status === "signed_out" ? 1_000 : consentRefreshInterval);
        setState(result);
      }),
    };
    check.current = request;
    return request.promise;
  }, [enabled]);

  useEffect(() => {
    if (!hasEnvVars) return;
    // Session events schedule the UI check. The server still verifies the account.
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (account.current === nextUserId) return;
      account.current = nextUserId;
      check.current = null;
      setState(null);
      setDismissed(null);
      setSessionAccount(nextUserId ? { id: nextUserId } : null);
    });
    return () => {
      subscription.unsubscribe();
      check.current = null;
    };
  }, []);

  useEffect(() => {
    void refresh();
  }, [pathname, sessionAccount, refresh]);

  useEffect(() => {
    if (!enabled) return;
    const onFocus = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [enabled, refresh]);

  if (!enabled || !sessionAccount || !state || state.status === "signed_out" || state.status === "not_configured" || state.status === "current") return null;
  const key = state.status === "error" ? "error" : `${state.userId}:${state.revision}`;
  if (state.status === "draft" && dismissed === key) return null;
  return <LegalConsentDialog key={key} state={state} onRefresh={() => refresh(true)} onDismissDraft={() => setDismissed(key)} />;
}
