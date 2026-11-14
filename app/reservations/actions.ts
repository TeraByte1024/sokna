"use server";
import { createHmac } from "node:crypto";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { readTicketReservationPage, ticketClient, ticketDatabaseError, ticketServiceClient } from "@/lib/ticket-server";
import { getIsAdmin } from "@/lib/auth-admin";
import { getLegalConsentStateAction } from "@/app/auth/legal-actions";
import type { TicketAction } from "@/lib/ticket-reservations";

const guestPageSize = 20;
const guestRateLimitMessage = "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";
const mobileNumber = /^01[016789][0-9]{7,8}$/;
const normalizePhone = (phone: string) => phone.replace(/[-\s]/g, "");

async function allowGuestAttempt(client: ReturnType<typeof ticketServiceClient>, action: "create" | "lookup", phone: string) {
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Missing guest ticket rate limit signing key");
  // The Vercel edge supplies this header. Local requests share a single bucket.
  const clientAddress = (process.env.VERCEL === "1" && (await headers()).get("x-vercel-forwarded-for")) || "local";
  const hash = (kind: string, value: string) =>
    createHmac("sha256", secret).update(`guest-ticket:${kind}:${value}`).digest("hex");
  const { data, error } = await client.rpc("consume_guest_ticket_attempt", {
    p_action: action,
    p_client_key: hash("address", clientAddress),
    p_phone_key: hash("phone", phone),
  });
  if (error) throw error;
  return data === true;
}

export async function createTicketReservation(input: { gigId: number; key: string; name: string; phone: string; depositor: string;
  quantity: number; offerHash: string; privacyAgreed: boolean; policyAgreed: boolean }, expectedGuest: boolean) {
  try {
    const client = await ticketClient();
    const { data: auth, error: authError } = await client.auth.getClaims();
    if (authError && !isAuthSessionMissingError(authError)) {
      return { ok: false as const, error: "로그인 상태를 확인하지 못했습니다. 새로고침 후 다시 시도해 주세요." };
    }
    const isGuest = !auth?.claims;
    if (isGuest !== expectedGuest) {
      return { ok: false as const, error: "로그인 상태가 변경되었습니다. 새로고침 후 다시 시도해 주세요." };
    }
    const phone = normalizePhone(input.phone);
    if (!mobileNumber.test(phone)) return { ok: false as const, error: "휴대전화 번호를 확인해 주세요." };
    const args = {
      p_gig_id: input.gigId, p_request_key: input.key, p_name: isGuest ? input.name.trim() : input.name, p_phone: phone,
      p_depositor: input.depositor, p_quantity: input.quantity, p_offer_hash: input.offerHash,
      p_privacy_agreed: input.privacyAgreed, p_policy_agreed: input.policyAgreed,
    };
    if (isGuest) {
      const service = ticketServiceClient();
      if (!(await allowGuestAttempt(service, "create", phone))) return { ok: false as const, error: guestRateLimitMessage };
      const { data, error } = await service.rpc("create_guest_ticket_reservation", args);
      if (error || !data) return { ok: false as const, error: ticketDatabaseError(error) };
      return { ok: true as const, kind: "guest" as const, receipt: data };
    }
    if ((await getLegalConsentStateAction()).status !== "current") return { ok: false as const, error: "먼저 서비스 이용약관에 동의해 주세요." };
    const { data, error } = await client.rpc("create_ticket_reservation", args);
    if (error || !data) return { ok: false as const, error: ticketDatabaseError(error) };
    revalidatePath("/reservations");
    revalidatePath(`/gigs/${input.gigId}`);
    revalidatePath("/admin/reservations");
    return { ok: true as const, kind: "account" as const, id: data };
  } catch { return { ok: false as const, error: "예매를 접수하지 못했습니다. 다시 시도해 주세요." }; }
}

export async function lookupGuestTicketReservations(name: string, phone: string, page = 1) {
  if (typeof name !== "string" || typeof phone !== "string" || name.length > 100 || phone.length > 32 ||
      !Number.isSafeInteger(page) || page < 1 || page >= 100000) {
    return { ok: false as const, error: "예매자 이름과 휴대전화 번호를 확인해 주세요." };
  }
  const buyerName = name.trim();
  const normalizedPhone = normalizePhone(phone);
  if (!buyerName || buyerName.length > 80 || !mobileNumber.test(normalizedPhone)) {
    return { ok: false as const, error: "예매자 이름과 휴대전화 번호를 확인해 주세요." };
  }
  try {
    const service = ticketServiceClient();
    if (!(await allowGuestAttempt(service, "lookup", normalizedPhone))) return { ok: false as const, error: guestRateLimitMessage };
    const { data, error } = await service.rpc("lookup_guest_ticket_reservations", {
      p_name: buyerName,
      p_phone: normalizedPhone,
      p_offset: (page - 1) * guestPageSize,
    });
    if (error) return { ok: false as const, error: ticketDatabaseError(error) };
    const rows = data ?? [];
    return { ok: true as const, rows: rows.slice(0, guestPageSize), hasMore: rows.length > guestPageSize };
  } catch {
    return { ok: false as const, error: "예매 내역을 불러오지 못했습니다. 다시 시도해 주세요." };
  }
}

export async function loadAdminReservationPage(page: number, query: string, gigId?: number) {
  try {
    if (!(await getIsAdmin())) return { ok: false as const, error: "관리자만 접근할 수 있습니다." };
    if (!Number.isSafeInteger(page) || page < 1 || page >= 100000 || typeof query !== "string" ||
      (gigId !== undefined && (!Number.isSafeInteger(gigId) || gigId < 1))) {
      return { ok: false as const, error: "검색 조건을 확인해 주세요." };
    }
    return await readTicketReservationPage({ admin: true, page, query, gigId });
  } catch {
    return { ok: false as const, error: "예매 목록을 불러오지 못했습니다. 다시 시도해 주세요." };
  }
}

export async function updateTicketReservation(id: string, version: number, action: TicketAction, payload: Record<string, string | number | boolean> = {}, includeReservation = false) {
  try {
    const adminAction = !["payment_reported", "cancel_requested"].includes(action);
    if (adminAction && !(await getIsAdmin())) return { ok: false as const, error: "관리자만 처리할 수 있습니다." };
    const client = await ticketClient();
    let error;
    if (action === "quantity_updated") {
      const quantity = payload.quantity;
      if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) {
        return { ok: false as const, error: "예매 매수를 확인해 주세요." };
      }
      ({ error } = await client.rpc("update_ticket_reservation_quantity", { p_id: id, p_version: version, p_quantity: quantity }));
    } else {
      ({ error } = await client.rpc("update_ticket_reservation", { p_id: id, p_version: version, p_action: action, p_payload: payload }));
    }
    if (error) return { ok: false as const, error: ticketDatabaseError(error) };
    revalidatePath("/reservations", "layout"); revalidatePath("/admin/reservations"); revalidatePath("/admin/gigs", "layout");
    revalidatePath(`/admin/reservations/${id}`);
    if (includeReservation && adminAction) {
      try {
        const { data } = await client.from("ticket_reservations").select("*").eq("id", id).maybeSingle();
        return { ok: true as const, reservation: data };
      } catch {
        return { ok: true as const, reservation: null };
      }
    }
    return { ok: true as const };
  } catch { return { ok: false as const, error: "예매 처리에 실패했습니다. 새로고침해 주세요." }; }
}

export async function savePaymentAccount(input: { bank: string; number: string; holder: string; instruction: string }) {
  try {
    if (!(await getIsAdmin())) return { ok: false as const, error: "관리자만 접근할 수 있습니다." };
    if (!input.bank.trim() || !input.holder.trim() || !/^[0-9]{6,32}$/.test(input.number.replace(/[-\s]/g, ""))) return { ok: false as const, error: "은행·계좌번호·예금주를 확인해 주세요." };
    const { error } = await (await ticketClient()).rpc("set_ticket_payment_account", { p_bank: input.bank, p_number: input.number.replace(/[-\s]/g, ""), p_holder: input.holder, p_instruction: input.instruction });
    if (error) return { ok: false as const, error: ticketDatabaseError(error) };
    revalidatePath("/admin/payment-accounts");
    return { ok: true as const };
  } catch { return { ok: false as const, error: "납부 계좌를 저장하지 못했습니다." }; }
}
