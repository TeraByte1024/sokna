import type { Ref } from "react";
import { Card } from "@/components/ui/card";
import { PaymentInstructions } from "@/components/tickets/payment-instructions";
import { TicketStatusBadge } from "@/components/tickets/ticket-status-badge";
import { formatKoreanDateTime } from "@/lib/utils";
import { won, type GuestTicketReservation } from "@/lib/ticket-reservations";

export function GuestReservationCard({
  reservation,
  receipt,
  headingRef,
}: {
  reservation: GuestTicketReservation;
  receipt?: { buyerName: string; depositor: string };
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const gig = reservation.gig_snapshot;

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className="scroll-mt-20 break-words text-lg font-semibold focus:outline-none"
          >
            {receipt ? "예매 정보" : gig.title}
          </h2>
          <TicketStatusBadge reservation={reservation} includeAdmission />
        </div>
        {!receipt && (
          <p className="break-words text-sm text-muted-foreground">
            {formatKoreanDateTime(gig.date, gig.time?.slice(0, 5))}
            {gig.location && ` · ${gig.location}`}
          </p>
        )}
        <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 text-sm">
          <dt className="text-muted-foreground">예매번호</dt>
          <dd className="font-mono font-semibold">{reservation.code}</dd>
          {receipt && (
            <>
              <dt className="text-muted-foreground">예매자명</dt>
              <dd className="break-words">{receipt.buyerName}</dd>
            </>
          )}
          <dt className="text-muted-foreground">수량 및 금액</dt>
          <dd>{reservation.quantity}매 · {won(reservation.total_amount)}</dd>
        </dl>
      </Card>
      <PaymentInstructions reservation={{ ...reservation, depositor: receipt?.depositor }} />
    </div>
  );
}
