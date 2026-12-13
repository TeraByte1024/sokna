import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { ReservationList } from "@/components/tickets/reservation-list";
import { AdminPageHeading } from "@/components/admin/admin-page-heading";
import { GigManagementMenu } from "@/components/admin/gig-management-menu";
import { Button } from "@/components/ui/button";
import { getGigRow } from "@/lib/gig-server-data";
import { parseTicketListFilter } from "@/lib/ticket-reservations";

export const metadata = { title: "공연 예매 관리", robots: { index: false, follow: false } };

export default async function GigReservationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; q?: string | string[]; filter?: string }>;
}) {
  const { id } = await params;
  const gigId = Number(id);
  if (!Number.isSafeInteger(gigId) || gigId < 1) notFound();
  const [search, gig] = await Promise.all([searchParams, getGigRow(gigId)]);
  if (!gig.data && !gig.error) notFound();
  const filter = parseTicketListFilter(search.filter);

  return (
    <div className="w-full max-w-4xl space-y-6">
      <AdminPageHeading
        title="예매 관리"
        description={gig.data?.title || "예매 명단과 입금·환불·현장 입장 관리"}
        aside={<>
          <GigManagementMenu gigId={gigId} />
          <Button asChild variant="outline">
            <a href={`/admin/reservations/export?gigId=${gigId}`}>
              <Download aria-hidden="true" />
              예매자 엑셀 다운로드
            </a>
          </Button>
        </>}
      />
      <ReservationList
        admin
        gigId={gigId}
        page={Number(search.page ?? 1)}
        query={typeof search.q === "string" ? search.q : undefined}
        filter={filter}
        basePath={`/admin/gigs/${gigId}/reservations`}
      />
    </div>
  );
}
