import { Suspense } from "react";
import Link from "next/link";
import { Ticket } from "lucide-react";
import { Landing } from "@/components/landing";
import { Button } from "@/components/ui/button";
import { getGigViewer } from "@/lib/gig-viewer";
import { canViewGig, getGigVisibility } from "@/lib/gig-visibility";
import { isNominationClosed } from "@/lib/nomination-deadline";
import { createClient } from "@/lib/supabase/server";
import { getAdvanceBookingStatus } from "@/lib/ticket-reservations";

type GigViewer = Awaited<ReturnType<typeof getGigViewer>>;
const actionClassName = "h-12 w-full rounded-xl px-4 text-sm font-bold sm:h-11 sm:w-auto sm:px-6";

async function getActiveNominationGig(viewer: GigViewer) {
  if (!viewer.user) return null;

  const supabase = await createClient();
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const [gigsResult, performersResult] = await Promise.all([
    supabase
      .from("gigs")
      .select("id, title, meeting_date, nomination_deadline, visibility, is_public")
      .or(`meeting_date.gt.${today},nomination_deadline.gt.${new Date(now).toISOString()}`)
      .order("meeting_date", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true }),
    viewer.isAdmin
      ? Promise.resolve(null)
      : supabase.from("performers").select("gig_id").eq("user_id", viewer.user.id),
  ]);

  if (gigsResult.error || performersResult?.error) return null;

  const performerGigIds = new Set(
    (performersResult?.data ?? []).map(({ gig_id }) => gig_id),
  );

  return (
    gigsResult.data?.find(
      (gig) =>
        !isNominationClosed(gig.nomination_deadline, now) &&
        canViewGig(getGigVisibility(gig), viewer) &&
        (viewer.isAdmin || performerGigIds.has(gig.id)),
    ) ?? null
  );
}

async function getUpcomingBookingGig(viewerPromise: Promise<GigViewer>) {
  const supabase = await createClient();
  const now = Date.now();
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    dateStyle: "short",
  }).format(now);
  const [{ data, error }, viewer] = await Promise.all([
    supabase
      .from("gigs")
      .select("id, title, visibility, is_public, perform_date, perform_time, ticket_booking_mode, advance_booking_starts_at, advance_booking_deadline")
      .eq("ticket_booking_enabled", true)
      .gte("perform_date", today)
      .order("perform_date")
      .order("perform_time", { nullsFirst: false })
      .order("id"),
    viewerPromise,
  ]);

  if (error) return null;
  for (const gig of data ?? []) {
    if (!canViewGig(getGigVisibility(gig), viewer)) continue;
    const status = getAdvanceBookingStatus(gig, now);
    if (status !== "closed") {
      return {
        title: gig.title,
        href: status === "open" ? `/gigs/${gig.id}/reserve` : `/gigs/${gig.id}`,
      };
    }
  }
  return null;
}

async function LandingActions() {
  const viewerPromise = getGigViewer();
  const [viewer, activeNominationGig, upcomingBookingGig] = await Promise.all([
    viewerPromise,
    viewerPromise.then(getActiveNominationGig),
    getUpcomingBookingGig(viewerPromise),
  ]);

  return (
    <>
      {upcomingBookingGig && (
        <Button asChild size="lg" className={actionClassName}>
          <Link
            href={upcomingBookingGig.href}
            aria-label={upcomingBookingGig.title ? `공연 예매하기 · ${upcomingBookingGig.title}` : undefined}
          >
            <Ticket aria-hidden="true" className="size-4" />
            공연 예매하기
          </Link>
        </Button>
      )}
      {activeNominationGig && (
        <Button asChild size="lg" variant="outline" className={actionClassName}>
          <Link
            href={`/gigs/${activeNominationGig.id}/nominations`}
            aria-label={`${activeNominationGig.title || "공연"} 선곡회의 바로가기`}
          >
            선곡회의 바로가기
          </Link>
        </Button>
      )}
      {!viewer.isLoggedIn && (
        <Button asChild size="lg" variant="outline" className={actionClassName}>
          <Link href="/auth/login">회원 로그인</Link>
        </Button>
      )}
    </>
  );
}

export default function Home() {
  return (
    <Landing>
      <Suspense fallback={null}>
        <LandingActions />
      </Suspense>
    </Landing>
  );
}
