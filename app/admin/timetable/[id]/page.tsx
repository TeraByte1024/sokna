import { createHash } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TimetableEditor } from "@/components/admin/timetable/editor";
import { Button } from "@/components/ui/button";
import { getIsAdmin } from "@/lib/auth-admin";
import { getAuthUser } from "@/lib/auth-server-data";
import { buildTimetableSource } from "@/lib/rehearsal-timetable";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "공연 시간표 편집", robots: { index: false, follow: false } };

export default async function AdminTimetableDetail({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getIsAdmin())) redirect("/");
  const { data: { user } } = await getAuthUser();
  if (!user) redirect("/");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const supabase = await createClient();
  const [gig, performers, setlists] = await Promise.all([
    supabase.from("gigs").select("title").eq("id", id).maybeSingle(),
    supabase.from("performers").select("id, name, part, users(name, generation)").eq("gig_id", id).order("id"),
    supabase.from("setlists").select("id, title, artist, session_members").eq("gig_id", id)
      .order("order_num").order("created_at").order("id"),
  ]);

  if (!gig.data && !gig.error) notFound();
  const title = gig.data?.title?.trim() || "제목 없는 공연";
  const source = buildTimetableSource(performers.data ?? [], setlists.data ?? []);
  const key = `sokna-timetable-v1:${user.id}:${id}`;
  const signature = createHash("sha256").update(JSON.stringify([
    source.songs.map(({ id, assignments }) => [id, assignments]),
    source.people.map(({ id, name, parts }) => [id, name, parts]),
  ])).digest("hex");

  return (
    <div className="w-full space-y-2 sm:space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/60 pb-1.5 sm:pb-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">시간표 생성</h1>
          <p className="break-words text-sm text-muted-foreground">{title}</p>
        </div>
        <Link href="/admin/timetable" className="shrink-0 text-sm text-muted-foreground hover:text-foreground hover:underline">← 공연 선택</Link>
      </header>
      {gig.error || performers.error || setlists.error
        ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">공연·세션 정보를 불러오지 못했습니다. 새로고침해 주세요.</p>
        : source.songs.length === 0
          ? <div className="space-y-3 rounded-xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">확정된 곡이 없습니다. 공연 관리에서 SETLIST를 먼저 등록해 주세요.</p>
            <Button asChild variant="outline"><Link href={`/admin/gigs/${id}#gig-setlist`}>SETLIST 관리</Link></Button>
          </div>
          : <TimetableEditor key={`${key}:${signature}`} storageKey={key} signature={signature} title={title} {...source} />}
    </div>
  );
}
