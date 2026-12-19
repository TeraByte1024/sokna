import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageContainer } from "@/components/page-container";
import { SiteLayout } from "@/components/site-layout";
import { createClient } from "@/lib/supabase/server";
import { getIsAdmin } from "@/lib/auth-admin";
import { canEditMemberProfile } from "@/lib/member-application";
import { PersonalSettings } from "../personal-settings";
import { PushSettings } from "./push-settings";

export const metadata: Metadata = {
  title: "개인 설정 | 소크나",
  description: "테마와 알림 설정 관리",
};

export default async function PersonalSettingsPage() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/auth/login?redirect=/profile/settings");

  const [{ data: profile, error }, isAdmin] = await Promise.all([
    supabase.from("users").select("status, generation, part, marketing_opt_in").eq("id", user.id).maybeSingle(),
    getIsAdmin(),
  ]);

  return (
    <SiteLayout>
      <PageContainer>
        <div className="mx-auto w-full max-w-2xl space-y-6 pb-16">
          <header className="space-y-2">
            <Link
              href="/profile"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              프로필
            </Link>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">개인 설정</h1>
          </header>

          <PersonalSettings>
            {error ? (
              <p role="alert" className="text-sm text-destructive">알림 설정을 불러오지 못했어요.</p>
            ) : profile && canEditMemberProfile(profile, isAdmin) ? (
              <PushSettings key={user.id} userId={user.id} consented={profile.marketing_opt_in === true} />
            ) : null}
          </PersonalSettings>
        </div>
      </PageContainer>
    </SiteLayout>
  );
}
