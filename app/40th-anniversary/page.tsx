import { Suspense } from "react";
import { SiteLayout } from "@/components/site-layout";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { AnniversaryInner } from "./anniversary-inner";
import { ANNIVERSARY_CONFIG } from "@/lib/anniversary";
import type { Metadata } from "next";


export const metadata: Metadata = {
  title: ANNIVERSARY_CONFIG.metadata.title,
  description: ANNIVERSARY_CONFIG.metadata.description,
};

export default function AnniversaryPage() {
  return (
    <SiteLayout>
      <Suspense fallback={<LoadingIndicator />}>
        <AnniversaryInner />
      </Suspense>
    </SiteLayout>
  );
}
