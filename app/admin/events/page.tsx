import Link from "next/link";
import { ChevronRight, Gift } from "lucide-react";
import { AdminPageHeading } from "@/components/admin/admin-page-heading";
import { getChristmasEventVisibility } from "@/lib/christmas-gift-server";
import { ADMIN_CHRISTMAS_PATH } from "@/lib/holiday-preview";

export default async function AdminEventsPage() {
  const visible = await getChristmasEventVisibility();

  return (
    <div className="space-y-5">
      <AdminPageHeading title="이벤트" description="이벤트 종류별로 노출 여부와 일정을 관리합니다." />
      <Link href={ADMIN_CHRISTMAS_PATH} className="flex items-center gap-3 rounded-xl border px-4 py-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Gift aria-hidden="true" className="size-5 shrink-0 text-rose-600 dark:text-rose-300" />
        <h2 className="min-w-0 flex-1 text-base font-bold">크리스마스</h2>
        <span className="text-sm text-muted-foreground">{visible ? "노출 중" : "비노출"}</span>
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
      </Link>
    </div>
  );
}
