import { AdminPageHeading } from "@/components/admin/admin-page-heading";
import { ChristmasDrawPanel } from "@/components/admin/christmas-draw-panel";
import { ChristmasEventForm } from "@/components/admin/christmas-event-form";
import { ChristmasEventYearsForm } from "@/components/admin/christmas-event-years";
import { getChristmasGiftClient, getChristmasThemeEnabled } from "@/lib/christmas-gift-server";

export default async function AdminChristmasPage({ searchParams }: { searchParams: Promise<{ year?: string | string[] }> }) {
  const client = await getChristmasGiftClient();
  const [catalogResult, query, themed] = await Promise.all([
    client?.rpc("get_christmas_event_years"),
    searchParams,
    getChristmasThemeEnabled(),
  ]);
  const catalog = catalogResult?.data;
  const requestedYear = typeof query.year === "string" && /^\d{4}$/.test(query.year) ? Number(query.year) : null;
  const year = requestedYear !== null && catalog?.years.includes(requestedYear)
    ? requestedYear
    : catalog?.activeYear ?? catalog?.years[0] ?? null;
  const [settings, draw] = year !== null ? await Promise.all([
    client?.rpc("get_christmas_event_settings", { p_year: year }),
    client?.rpc("get_christmas_draw_status", { p_year: year }),
  ]) : [null, null];

  return (
    <div className="space-y-5">
      <AdminPageHeading title="크리스마스 이벤트" description="연도별로 응모를 관리하고 추천곡을 뽑습니다." />
      {catalog ? <ChristmasEventYearsForm key={year} catalog={catalog} year={year} /> : <p role="alert">이벤트 연도를 불러오지 못했습니다.</p>}
      {year !== null && (
        <>
          {draw?.data ? <ChristmasDrawPanel key={`draw-${year}`} year={year} initialStatus={draw.data} themed={themed} /> : <p role="alert">선물 뽑기 상태를 불러오지 못했습니다.</p>}
          {settings?.data ? <ChristmasEventForm key={`settings-${year}`} year={year} initialSettings={settings.data} /> : <p role="alert">이벤트 설정을 불러오지 못했습니다.</p>}
        </>
      )}
    </div>
  );
}
