"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { usePushNotificationDevice } from "@/components/push-notification-settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/sonner";
import { disablePushDevice } from "@/lib/firebase/push-device";
import { saveMarketingOptInAction } from "../notification-actions";

export function PushSettings({ userId, consented }: { userId: string; consented: boolean }) {
  const router = useRouter();
  const consentDialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [requestedConsent, setRequestedConsent] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const push = usePushNotificationDevice(userId, consented);
  const busy = saving || push.isPending;
  const canEnableDevice = consented && push.hasMarketingConsent;
  const unavailable = push.permission === "unsupported" || push.permission === "denied";
  const deviceHint = !consented ? "앱 푸시 알림 수신에 동의하면 켤 수 있어요." :
    push.permission === "unsupported" ? "이 브라우저에서는 기기 알림을 사용할 수 없습니다." :
    push.permission === "denied" ? "브라우저 설정에서 알림 권한을 허용해 주세요." : null;

  function requestConsentChange() {
    setRequestedConsent(!consented);
    setError(null);
    consentDialog.current?.showModal();
  }

  function confirmConsent() {
    if (requestedConsent === null || submitting.current) return;
    const choice = requestedConsent;
    submitting.current = true;
    setError(null);

    startSaving(async () => {
      try {
        const result = await saveMarketingOptInAction(choice);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        consentDialog.current?.close();
        toast.success(choice ? "알림 수신에 동의했어요." : "알림 수신 동의를 철회했어요.");
        if (!choice && push.hasRegisteredToken) {
          await disablePushDevice().catch(() => toast.error("이 기기의 알림 등록을 정리하지 못했어요."));
        }
        router.refresh();
      } catch {
        setError("알림 수신 동의를 저장하지 못했어요. 다시 시도해 주세요.");
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <section aria-label="앱 푸시 알림" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p id="push-consent-label" className="text-sm font-medium">앱 푸시 알림 수신 동의 <span className="text-xs font-normal text-muted-foreground">(선택)</span></p>
          <p id="push-consent-description" className="break-keep text-xs leading-relaxed text-muted-foreground">소크나 공연, 행사, 가입 승인 및 선곡회의 소식을 앱 푸시로 받아봅니다.</p>
        </div>
        <Switch
          checked={consented}
          aria-labelledby="push-consent-label"
          aria-describedby="push-consent-description"
          aria-haspopup="dialog"
          disabled={busy}
          onClick={requestConsentChange}
        />
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border/40 pt-4">
        <div className="min-w-0 space-y-1">
          <p id="devicePushLabel" className={`text-sm font-medium${canEnableDevice ? "" : " text-muted-foreground"}`}>이 기기에서 알림 받기</p>
          {deviceHint && <p id="devicePushDescription" className="break-keep text-xs leading-relaxed text-muted-foreground">{deviceHint}</p>}
        </div>
        <Switch
          checked={canEnableDevice && push.enabled}
          aria-labelledby="devicePushLabel"
          aria-describedby={deviceHint ? "devicePushDescription" : undefined}
          disabled={busy || !canEnableDevice || unavailable}
          onClick={() => void (push.enabled ? push.disablePush() : push.enablePush())}
        />
      </div>

      <dialog
        ref={consentDialog}
        aria-labelledby="push-consent-dialog-title"
        aria-describedby="push-consent-dialog-description"
        aria-busy={saving}
        onCancel={(event) => { if (submitting.current) event.preventDefault(); }}
        onClose={() => setRequestedConsent(null)}
        className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md space-y-5 overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <div className="space-y-2">
          <h2 id="push-consent-dialog-title" className="text-base font-bold">
            {requestedConsent ? "앱 푸시 알림 수신에 동의할까요?" : "앱 푸시 알림 수신 동의를 철회할까요?"}
          </h2>
          <p id="push-consent-dialog-description" className="break-keep text-xs leading-relaxed text-muted-foreground">
            {requestedConsent
              ? "동의 후 알림을 받을 기기에서 ‘이 기기에서 알림 받기’를 켤 수 있어요."
              : "연결된 모든 기기에서 소크나 앱 푸시 알림을 끕니다."}
          </p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2.5 border-t border-border/60 pt-4">
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => consentDialog.current?.close()}>취소</Button>
          <Button type="button" variant={requestedConsent ? "default" : "destructive"} size="sm" pending={saving} onClick={confirmConsent}>
            {requestedConsent ? "동의하기" : "철회하기"}
          </Button>
        </div>
      </dialog>
    </section>
  );
}
