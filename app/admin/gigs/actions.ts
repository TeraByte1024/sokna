"use server";

import { revalidatePath } from "next/cache";
import { getIsAdmin } from "@/lib/auth-admin";
import { createClient } from "@/lib/supabase/server";

export async function deleteGigAction(gigId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await getIsAdmin())) return { ok: false, error: "관리자만 공연을 삭제할 수 있습니다." };
  if (!Number.isSafeInteger(gigId) || gigId <= 0) return { ok: false, error: "올바른 공연을 선택해 주세요." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("gigs").delete().eq("id", gigId).select("id").maybeSingle();
  if (error?.code === "23503") return { ok: false, error: "예매 또는 연결된 기록이 있는 공연은 삭제할 수 없습니다." };
  if (error || !data) return { ok: false, error: "공연을 삭제하지 못했습니다. 목록을 새로고침해 주세요." };

  revalidatePath("/");
  revalidatePath("/gigs");
  revalidatePath(`/gigs/${gigId}`, "layout");
  revalidatePath("/admin/gigs");
  revalidatePath(`/admin/gigs/${gigId}`, "layout");
  revalidatePath("/admin/approvals");
  revalidatePath("/reservations", "layout");
  return { ok: true };
}
