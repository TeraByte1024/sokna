import Link from "next/link";
import { ChevronRight, LogIn, Ticket } from "lucide-react";
import { PageContainer } from "@/components/page-container";
import { ReservationList } from "@/components/tickets/reservation-list";
import { Button } from "@/components/ui/button";
import { ticketClient } from "@/lib/ticket-server";
import { parseTicketListFilter } from "@/lib/ticket-reservations";
import { cn } from "@/lib/utils";

export const metadata = { title: "예매 내역", robots: { index: false, follow: false } };

const reservationOptions = [
  {
    href: "/reservations/guest",
    title: "비회원 예매 조회",
    description: "예매할 때 입력한 이름과 전화번호로 예매 내역을 조회합니다.",
    icon: Ticket,
  },
  {
    href: "/auth/login?redirect=%2Freservations",
    title: "로그인",
    description: "로그인한 계정의 예매 내역을 조회합니다.",
    primary: true,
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
      <PageContainer className="flex-1 justify-center">
        <div className="w-full space-y-5">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">예매 내역</h1>
          <div className="grid gap-4 sm:grid-cols-2">
            {reservationOptions.map(({ href, title, description, primary, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "group flex min-h-28 flex-col justify-center gap-2 rounded-xl border p-5 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-36 sm:p-6",
                  primary
                    ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                    : "bg-card text-card-foreground hover:border-foreground/30 hover:bg-muted/40",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  <h2 className="flex-1 text-base font-semibold group-hover:underline group-focus-visible:underline sm:text-lg">
                    {title}
                  </h2>
                  <ChevronRight className={cn("size-5 shrink-0", primary ? "opacity-80" : "text-muted-foreground")} aria-hidden="true" />
                </div>
                <p className={cn("break-keep text-sm leading-relaxed", primary ? "text-primary-foreground/80" : "text-muted-foreground")}>{description}</p>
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
