"use client";

import { usePathname } from "next/navigation";
import { LegalConsentGate } from "@/components/legal-consent-gate";
import { PushMessageListener } from "@/components/push-message-listener";
import { isChristmasEventPath } from "@/lib/holiday-preview";

export function SiteSessionEffects() {
  const pathname = usePathname();
  if (process.env.NODE_ENV === "development" && isChristmasEventPath(pathname)) {
    return null;
  }

  return (
    <>
      <PushMessageListener />
      <LegalConsentGate />
    </>
  );
}
