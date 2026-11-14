import Link from "next/link";
import { ChevronRight, LogIn, Ticket } from "lucide-react";
import { PageContainer } from "@/components/page-container";
import { ReservationList } from "@/components/tickets/reservation-list";
import { Button } from "@/components/ui/button";
import { ticketClient } from "@/lib/ticket-server";
import { parseTicketListFilter } from "@/lib/ticket-reservations";

export const metadata = { title: "예매 내역", robots: { index: false, follow: false } };

const reservationOptions = [
  {
    href: "/reservations/guest",
    title: "비회원 예매 조회",
    icon: Ticket,
  },
  {
    href: "/auth/login?redirect=%2Freservations",
    title: "로그인",
    icon: LogIn,
  },
];

export default async function ReservationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string | string[]; filter?: string }>;
}) {
  const { data: { user } } = await (await ticketClient()).auth.getUser();
  if (!user) {
    return (
      <PageContainer>
        <div className="w-full space-y-5">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">예매 내역</h1>
          <div className="grid gap-4 sm:grid-cols-2">
            {reservationOptions.map(({ href, title, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="group flex min-h-28 flex-col justify-center gap-2 rounded-xl border bg-card p-5 text-card-foreground shadow-sm transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-36 sm:p-6"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  <h2 className="flex-1 text-base font-semibold group-hover:underline group-focus-visible:underline sm:text-lg">
                    {title}
                  </h2>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </div>
                <p className="break-keep text-sm leading-relaxed text-muted-foreground">예매 내역을 조회합니다.</p>
              </Link>
            ))}
          </div>
        </div>
      </PageContainer>
    );
  }
  const params = await searchParams;

  return (
    <PageContainer>
      <div className="w-full space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">내 예매</h1>
          <Button asChild variant="outline" size="sm"><Link href="/reservations/guest">비회원 예매 조회</Link></Button>
        </div>
        <ReservationList
          page={Number(params.page ?? 1)}
          query={typeof params.q === "string" ? params.q : undefined}
          filter={parseTicketListFilter(params.filter)}
          basePath="/reservations"
        />
      </div>
    </PageContainer>
  );
}
