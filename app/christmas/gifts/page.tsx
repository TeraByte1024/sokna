import Link from "next/link";
import { notFound } from "next/navigation";
import { Waves } from "lucide-react";
import { ChristmasGiftExchange } from "@/components/christmas-gift-exchange";
import { ChristmasSnow, ChristmasTree } from "@/components/christmas-landing-decoration";
import { ChristmasTreeMark } from "@/components/christmas-logo-decoration";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import styles from "@/components/christmas-gift-exchange.module.css";
import { getChristmasActiveYear, getChristmasGiftClient, getChristmasManagementYear, getChristmasThemeEnabled } from "@/lib/christmas-gift-server";
import { CHRISTMAS_GIFTS_PATH } from "@/lib/holiday-preview";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

async function getGiftExchangeView(year: number, themed: boolean) {
  const notice = themed ? styles.notice : "space-y-3 text-sm text-muted-foreground";
  const unavailable = { content: <p className={notice}>크리스마스 이벤트를 지금 이용할 수 없어요.</p>, hasAction: false };
  const client = await getChristmasGiftClient();
  if (!client) return unavailable;

  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    return {
      hasAction: true,
      content: (
        <div className={notice}>
          <p>소크나 부원으로 로그인하면 곡을 추천할 수 있어요.</p>
          <Button asChild className={`min-h-11 ${styles.mobileAction} ${styles.mobileActionButton} ${themed ? `rounded-full px-5 ${styles.berryButton}` : ""}`}>
            <Link href={`/auth/login?${new URLSearchParams({ redirect: CHRISTMAS_GIFTS_PATH })}`}>로그인</Link>
          </Button>
        </div>
      ),
    };
  }
  const { data, error } = await client.rpc("get_christmas_gift_state", { p_year: year });
  if (error?.code === "42501") {
    return { content: <p className={notice}>승인된 소크나 부원만 크리스마스 이벤트에 참여할 수 있어요.</p>, hasAction: false };
  }
  if (error || !data) return unavailable;
  return {
    content: <ChristmasGiftExchange key={year} year={year} initialState={data} themed={themed} />,
    hasAction: data.submissionsOpen,
  };
}

export default async function ChristmasGiftsPage() {
  const [visibleYear, themed] = await Promise.all([getChristmasActiveYear(), getChristmasThemeEnabled()]);
  const year = visibleYear ?? await getChristmasManagementYear();
  if (year === null) notFound();
  const introduction = (
    <>
      <h1>Goodbye {year}</h1>
      <p>한 해를 돌아보며 함께 듣고 싶은 곡을 추천해주세요.</p>
    </>
  );
  const { content: exchange, hasAction } = visibleYear === null
    ? {
      content: <p className={themed ? styles.notice : "text-sm text-muted-foreground"}>현재는 추천곡을 등록하거나 수정할 수 없어요.</p>,
      hasAction: false,
    }
    : await getGiftExchangeView(year, themed);

  return (
    <div className={hasAction ? styles.mobileActionLayout : undefined}>
    <SiteLayout>
      {themed ? <div className={styles.page}>
        <div className="mx-auto w-full max-w-6xl px-4 pb-9 pt-4 sm:px-8 sm:pb-16 sm:pt-10">
          <div className={styles.postcard}>
            <header className={styles.postcardFront}>
              <ChristmasSnow />
              <div className={styles.postcardIntro}>
                {introduction}
              </div>
              <div className={styles.postcardTree}><ChristmasTree /></div>
            </header>
            <div className={styles.postcardBack}>
              <span className={styles.postage} aria-hidden="true">
                <span className={styles.postageStamp}><ChristmasTreeMark className={styles.postageTree} /></span>
                <span className={styles.postmark}><Waves size={19} strokeWidth={1.5} /></span>
              </span>
              {exchange}
            </div>
          </div>
        </div>
      </div> : (
        <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8 sm:px-8 sm:py-12">
          <header className="space-y-2 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:tracking-tight [&_p]:text-sm [&_p]:text-muted-foreground">
            {introduction}
          </header>
          <section className="rounded-xl border bg-card p-4 sm:p-6" aria-label="추천곡">
            {exchange}
          </section>
        </div>
      )}
    </SiteLayout>
    </div>
  );
}
