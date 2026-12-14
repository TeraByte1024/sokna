import Link from "next/link";
import { notFound } from "next/navigation";
import { ChristmasGiftExchange } from "@/components/christmas-gift-exchange";
import { ChristmasPostage, ChristmasPostcardFront } from "@/components/christmas-postcard";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import styles from "@/components/christmas-gift-exchange.module.css";
import { getChristmasAdminAccess, getChristmasGiftThemeEnabled, getChristmasManagementYear, getChristmasSubmissionClient, getChristmasSubmissionYear } from "@/lib/christmas-gift-server";
import { CHRISTMAS_SUBMISSIONS_CLOSED, type ChristmasGiftState } from "@/lib/christmas-gifts";
import { CHRISTMAS_EVENT_PATH } from "@/lib/holiday-preview";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

const recommendationPrompt = "한 해를 돌아보며 함께 듣고 싶은 곡을 추천해주세요.";
const emptyDraft: ChristmasGiftState = { entry: null, eventEndsAt: null, submissionsOpen: false };

function giftDraft(year: number, themed: boolean, draftNotice: string, initialState = emptyDraft) {
  return {
    content: <ChristmasGiftExchange key={year} year={year} initialState={initialState} themed={themed} draftNotice={draftNotice} />,
    hasAction: false,
  };
}

async function getGiftExchangeView(year: number, themed: boolean, adminOutsideEvent: boolean) {
  const notice = themed ? styles.notice : "space-y-3 text-sm text-muted-foreground";
  const unavailable = { content: <p className={notice}>크리스마스 이벤트를 지금 이용할 수 없어요.</p>, hasAction: false };
  const client = await getChristmasSubmissionClient();
  if (!client) return unavailable;

  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    return {
      hasAction: true,
      content: (
        <div className={notice}>
          <p>소크나 부원으로 로그인하면 곡을 추천할 수 있어요.</p>
          <Button asChild className={`min-h-11 ${styles.mobileAction} ${styles.mobileActionButton} ${themed ? `rounded-full px-5 ${styles.berryButton}` : ""}`}>
            <Link href={`/auth/login?${new URLSearchParams({ redirect: CHRISTMAS_EVENT_PATH })}`}>로그인</Link>
          </Button>
        </div>
      ),
    };
  }
  const rpc = adminOutsideEvent ? "get_christmas_admin_gift_state" : "get_christmas_gift_state";
  const { data, error } = await client.rpc(rpc, { p_year: year });
  if (error?.code === "42501") {
    if (adminOutsideEvent || await getChristmasAdminAccess()) {
      return giftDraft(year, themed, "승인된 소크나 부원은 입력한 추천곡을 저장할 수 있어요.");
    }
    return { content: <p className={notice}>승인된 소크나 부원만 크리스마스 이벤트에 참여할 수 있어요.</p>, hasAction: false };
  }
  if (error || !data) return unavailable;
  if (!data.submissionsOpen && (adminOutsideEvent || await getChristmasAdminAccess())) {
    return giftDraft(year, themed, CHRISTMAS_SUBMISSIONS_CLOSED, data);
  }
  return {
    content: <ChristmasGiftExchange key={year} year={year} initialState={data} themed={themed} />,
    hasAction: data.submissionsOpen,
  };
}

export default async function ChristmasGiftsPage() {
  const [visibleYear, themed] = await Promise.all([getChristmasSubmissionYear(), getChristmasGiftThemeEnabled()]);
  const year = visibleYear ?? await getChristmasManagementYear();
  if (year === null) notFound();
  const { content: exchange, hasAction } = await getGiftExchangeView(year, themed, visibleYear === null);

  return (
    <SiteLayout className={hasAction ? styles.mobileActionLayout : undefined}>
      {themed ? <div className={styles.page}>
        <div className="mx-auto w-full max-w-6xl px-4 pb-9 pt-4 sm:px-8 sm:pb-16 sm:pt-10">
          <div className={`${styles.postcardPalette} ${styles.postcardPaper} ${styles.postcard}`}>
            <ChristmasPostcardFront year={year} description={recommendationPrompt} />
            <div className={styles.postcardBack}>
              <ChristmasPostage />
              {exchange}
            </div>
          </div>
        </div>
      </div> : (
        <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8 sm:px-8 sm:py-12">
          <header className="space-y-2 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:tracking-tight [&_p]:text-sm [&_p]:text-muted-foreground">
            <h1>Goodbye {year}</h1>
            <p>{recommendationPrompt}</p>
          </header>
          <section className="rounded-xl border bg-card p-4 sm:p-6" aria-label="추천곡">
            {exchange}
          </section>
        </div>
      )}
    </SiteLayout>
  );
}
