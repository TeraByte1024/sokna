import { PageContainer } from "@/components/page-container";
import { GuestReservationLookup } from "@/components/tickets/guest-reservation-lookup";

export const metadata = { title: "비회원 예매 조회", robots: { index: false, follow: false } };

export default function GuestReservationsPage() {
  return (
    <PageContainer>
      <div className="w-full space-y-5">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">비회원 예매 조회</h1>
        <GuestReservationLookup />
      </div>
    </PageContainer>
  );
}
