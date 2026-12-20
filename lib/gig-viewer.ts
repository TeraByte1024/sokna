import "server-only";

import { cache } from "react";
import { getIsAdmin } from "@/lib/auth-admin";
import { getAuthUser } from "@/lib/auth-server-data";
import { createClient } from "@/lib/supabase/server";

/** Authentication alone does not grant membership. Share the verified viewer within this request. */
export const getGigViewer = cache(async () => {
  const { data: { user }, error: authError } = await getAuthUser();
  if (authError || !user) {
    return { user: null, isLoggedIn: false, isAdmin: false, isApprovedMember: false };
  }

  const supabase = await createClient();
  const [{ data: profile, error: profileError }, isAdmin] = await Promise.all([
    supabase.from("users").select("status").eq("id", user.id).maybeSingle(),
    getIsAdmin(),
  ]);
  return {
    user,
    isLoggedIn: true,
    isAdmin,
    isApprovedMember: !profileError && profile?.status === "approved",
  };
});
