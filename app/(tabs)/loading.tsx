"use client";

import { usePathname } from "next/navigation";
import { PageContainer } from "@/components/page-container";
import { LoadingIndicator } from "@/components/ui/loading-indicator";

const loadingLabels: Record<string, string> = {
  "/": "홈을 불러오는 중…",
  "/gigs": "공연 목록을 불러오는 중…",
  "/reservations": "예매 화면을 불러오는 중…",
};

export default function Loading() {
  const pathname = usePathname();

  return (
    <PageContainer>
      <LoadingIndicator label={loadingLabels[pathname] ?? "화면을 불러오는 중…"} />
    </PageContainer>
  );
}
