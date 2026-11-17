import { CalendarClock, ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminPageHeading } from "@/components/admin/admin-page-heading";
import { getIsAdmin } from "@/lib/auth-admin";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "시간표 생성", robots: { index: false, follow: false } };

export default async function AdminTimetablePage() {
  if (!(await getIsAdmin())) redirect("/");
  const supabase = await createClient();
  const { data: gigs, error } = await supabase.from("gigs")
    .select("id, title, perform_date, setlists(count)")
    .order("perform_date", { ascending: false, nullsFirst: false }).order("id", { ascending: false });

  return (
    <div className="w-full space-y-6">
      <AdminPageHeading title="시간표 생성" description="공연을 선택하면 확정 SETLIST와 세션 배정을 가져옵니다." />
      {error ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">공연 목록을 불러오지 못했습니다. 새로고침해 주세요.</p>
        : !gigs?.length ? <p className="rounded-xl border p-5 text-sm text-muted-foreground">등록된 공연이 없습니다.</p>
          : <ul className="grid gap-2">
            {gigs.map((gig) => (
              <li key={gig.id}>
                <Link href={`/admin/timetable/${gig.id}`} className="flex items-center gap-3 rounded-xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="rounded-lg bg-muted p-2.5 text-primary"><CalendarClock className="size-5" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">{gig.title || "제목 없는 공연"}</span>
                    <span className="text-sm text-muted-foreground">{gig.perform_date || "공연일 미정"} · 확정곡 {gig.setlists[0]?.count ?? 0}곡</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>}
    </div>
  );
}
