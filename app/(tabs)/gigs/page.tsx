import { Suspense } from "react";
import type { Metadata } from "next";
import { GigsInner } from "@/app/gigs/gigs-inner";
import { PageContainer } from "@/components/page-container";
import { LoadingIndicator } from "@/components/ui/loading-indicator";

export const metadata: Metadata = {
  title: "공연 정보",
  description: "공연 일정 및 참여자 안내",
};

export default function GigsPage() {
  return (
    <PageContainer>
      <div className="border-b pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">공연 정보</h1>
        <p className="text-muted-foreground mt-1.5 text-sm">소리로 크는 나무가 준비한 공연을 확인하세요.</p>
      </div>
      <Suspense fallback={<LoadingIndicator />}>
        <GigsInner />
      </Suspense>
    </PageContainer>
  );
}
