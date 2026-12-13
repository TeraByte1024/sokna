import { notFound } from "next/navigation";
import { ChristmasDrawPanel } from "@/components/admin/christmas-draw-panel";
import { getChristmasAdminAccess, getChristmasManagementYear } from "@/lib/christmas-gift-server";

export default async function AdminChristmasPage() {
  const access = await getChristmasAdminAccess();
  if (!access) notFound();
  const { client, readOnly } = access;
  const year = await getChristmasManagementYear();
  const [settings, draw] = year !== null ? await Promise.all([
    client.rpc("get_christmas_event_settings", { p_year: year }),
    client.rpc("get_christmas_draw_status", { p_year: year }),
  ]) : [null, null];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">크리스마스 이벤트</h1>
      {readOnly && <p className="text-sm text-muted-foreground">운영 설정과 뽑기 현황을 읽기 전용으로 표시합니다.</p>}
      {year !== null
        ? <ChristmasDrawPanel key={year} year={year} initialSettings={settings?.data ?? null} initialStatus={draw?.data ?? null} readOnly={readOnly} />
        : <p role="alert">이벤트 연도를 불러오지 못했어요.</p>}
    </div>
  );
}
