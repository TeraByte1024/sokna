import { redirect } from "next/navigation";
import { SiteLayout } from "@/components/site-layout";
import { PageContainer } from "@/components/page-container";
import { createClient } from "@/lib/supabase/server";
import { getIsAdmin } from "@/lib/auth-admin";
import { getChristmasLandingTheme } from "@/lib/christmas-gift-server";
import { getLoginIdentities } from "@/lib/auth/login-methods";
import { hasCompletedMemberProfile } from "@/lib/member-application";
import { ProfileForm, ProfileUser } from "./profile-form";
import { AudienceAccount } from "@/components/audience-account";
import { ChristmasThemeSetting } from "./christmas-theme-setting";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "프로필 | 소크나",
  description: "소크나 계정 정보 및 회원 프로필 조회",
};

function formatConsentTime(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ identity_link?: string | string[] }>;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login");
  }

  // 1. users 테이블에서 본인 프로필 조회
  const { data: userRow } = await supabase
    .from("users")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  // 2. 관리자 권한 확인
  const [isAdmin, christmasTheme] = await Promise.all([getIsAdmin(), getChristmasLandingTheme()]);
  const personalSettings = christmasTheme === null ? null : <ChristmasThemeSetting enabled={christmasTheme} />;

  if (
    !isAdmin &&
    (!userRow || userRow.status === "pending") &&
    !hasCompletedMemberProfile(userRow)
  ) {
    return (
      <SiteLayout>
        <PageContainer>
          <AudienceAccount email={user.email} personalSettings={personalSettings} />
        </PageContainer>
      </SiteLayout>
    );
  }

  const profileUser: ProfileUser = {
    id: user.id,
    email: user.email ?? userRow?.email ?? null,
    name: userRow?.name ?? (user.user_metadata?.full_name || user.user_metadata?.name || ""),
    generation: userRow?.generation ? Number(userRow.generation) : null,
    part: userRow?.part ?? null,
    status: userRow?.status ?? "pending",
    applied_at: userRow?.applied_at ?? user.created_at,
    approved_at: userRow?.approved_at ?? null,
    marketing_opt_in: userRow?.marketing_opt_in ?? false,
    marketing_opted_in_label: formatConsentTime(userRow?.marketing_opted_in_at),
  };

  const identities = getLoginIdentities(user);
  const { identity_link: identityLinkResult } = await searchParams;

  return (
    <SiteLayout>
      <PageContainer>
        <ProfileForm
          user={profileUser}
          isAdmin={isAdmin}
          identities={identities}
          identityLinkResult={typeof identityLinkResult === "string" ? identityLinkResult : undefined}
          personalSettings={personalSettings}
        />
      </PageContainer>
    </SiteLayout>
  );
}
