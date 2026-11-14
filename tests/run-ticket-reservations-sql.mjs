import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Fresh PostgreSQL/PGlite, synthetic accounts only; never contacts a live API.
const { PGlite } = await import(process.env.PGLITE_MODULE_PATH ? pathToFileURL(process.env.PGLITE_MODULE_PATH).href : "@electric-sql/pglite");
const db = new PGlite(); let checks = 0;
const admin = "10000000-0000-4000-8000-000000000001", audience = "10000000-0000-4000-8000-000000000002", other = "10000000-0000-4000-8000-000000000003";
const check = (actual, expected) => { assert.deepEqual(actual, expected); checks++; };
const deny = async (sql, args = []) => { await assert.rejects(db.query(sql, args)); checks++; };
const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const login = async (id, role = "authenticated") => db.exec(`RESET ROLE; SET ROLE ${role}; SELECT set_config('request.jwt.claim.sub','${id}',false)`);
const row = async (id) => (await db.query("SELECT * FROM public.ticket_reservations WHERE id=$1", [id])).rows[0];
const offer = async () => scalar("SELECT public.get_ticket_booking_offer(1)");
const key = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const create = async (n, quantity = 1, hash) => scalar("SELECT public.create_ticket_reservation(1,$1,'Test audience','01012345678','Test payer',$2,$3,true,true)", [key(n), quantity, hash ?? (await offer()).offer_hash]);
const update = async (id, action, payload = {}, version) => db.query("SELECT public.update_ticket_reservation($1,$2,$3,$4)", [id, version ?? (await row(id)).version, action, JSON.stringify(payload)]);
try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE public.users(id uuid PRIMARY KEY REFERENCES auth.users(id), marketing_opt_in boolean DEFAULT false);
    CREATE TABLE public.admins(id uuid PRIMARY KEY REFERENCES auth.users(id), email text);
    CREATE TABLE public.performers(user_id uuid REFERENCES public.users(id), name text, photo_url text);
    CREATE TABLE public.profiles(user_id uuid REFERENCES public.users(id));
    CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.admins WHERE id=auth.uid()) $$;
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
    GRANT EXECUTE ON FUNCTION auth.uid(),public.is_admin() TO authenticated;
    ALTER DEFAULT PRIVILEGES REVOKE ALL ON TABLES FROM anon,authenticated,service_role;
    CREATE TABLE public.gigs(id bigint PRIMARY KEY,title text,perform_date date,perform_time text,location text,poster_url text,advance_ticket_price integer,visibility text);
    CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
      event_type text CONSTRAINT notifications_event_type_check CHECK(event_type IN ('legacy','gig_rsvp_requested')),event_key text,title text,body text,link text,
      push_status text,push_error text,created_at timestamptz DEFAULT now(),UNIQUE(user_id,event_type,event_key));
    INSERT INTO auth.users(id) VALUES('${admin}'),('${audience}'),('${other}');
    INSERT INTO public.users VALUES('${admin}',false); INSERT INTO public.admins(id) VALUES('${admin}');
    INSERT INTO public.notifications(user_id,event_type,event_key,title) VALUES('${admin}','legacy','legacy','Keep existing'),('${admin}','gig_rsvp_requested','rsvp-1','Keep rsvp');
    INSERT INTO public.gigs VALUES(1,'Synthetic show','2099-12-31','19:00','Test venue',null,10000,'public');`);
  await db.exec(await readFile(new URL("../supabase/migrations/20261024010000_ticket_reservations.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261103020000_add_advance_booking_starts_at.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261108010000_add_gig_admission_starts_at.sql", import.meta.url), "utf8"));
  check(await scalar("SELECT admission_starts_at FROM public.gigs WHERE id=1"), null);
  await db.exec("UPDATE public.gigs SET admission_starts_at='2099-12-31 18:30+09' WHERE id=1");
  check(await scalar("SELECT admission_starts_at='2099-12-31 09:30+00' FROM public.gigs WHERE id=1"), true);
  await deny("UPDATE public.gigs SET admission_starts_at='2099-12-31 19:01+09' WHERE id=1");
  await deny("UPDATE public.gigs SET perform_time='invalid' WHERE id=1");
  await db.exec("UPDATE public.gigs SET admission_starts_at=NULL WHERE id=1");
  check(await scalar("SELECT count(*)::int FROM public.users"), 1);
  check(await scalar("SELECT count(*)::int FROM public.notifications WHERE title='Keep existing'"), 1);
  await db.exec("UPDATE public.gigs SET ticket_booking_enabled=true,ticket_capacity=5,ticket_refund_policy='Synthetic refund instructions',notice=E'First line\\nSecond line' WHERE id=1");
  await login("", "anon");
  await deny("SELECT public.get_ticket_booking_offer(1)"); await deny("SELECT * FROM public.ticket_reservations"); await deny("SELECT * FROM public.payment_accounts");
  await login(admin);
  const accountId = await scalar("SELECT public.set_ticket_payment_account('Test bank','123456789','Test holder','Test instruction')");
  await login(audience);
  const initialOffer = await offer(); check(initialOffer.open, true); check(initialOffer.remaining, 5);
  check(new Date(initialOffer.deadline).toISOString(), "2099-12-30T14:59:00.000Z");
  const first = await create(1, 2); check((await row(first)).total_amount, 20000); check((await row(first)).account_id, accountId);
  check(await create(1, 4), first); check((await offer()).remaining, 3);
  await deny("UPDATE public.ticket_reservations SET quantity=100 WHERE id=$1", [first]);
  await deny("DELETE FROM public.ticket_reservations WHERE id=$1", [first]);
  await deny("SELECT public.update_ticket_reservation($1,1,'approved','{}')", [first]);
  await deny("SELECT public.set_ticket_payment_account('B','123456','H','')");
  await deny("SELECT * FROM public.list_ticket_reservations(null,'',0,true)");
  await login(other); check(await scalar("SELECT count(*)::int FROM public.ticket_reservations"), 0);
  await deny("SELECT public.update_ticket_reservation($1,1,'payment_reported','{}')", [first]);
  await login(audience); const second = await create(2, 3); check((await offer()).remaining, 0);
  await assert.rejects(create(3), /예매가 마감/); checks++;
  await update(first, "cancel_requested", { reason: "Unpaid cancellation", unpaid: true });
  check((await row(first)).status, "cancelled"); check((await offer()).remaining, 2);
  await assert.rejects(update(first, "cancel_requested", { reason: "Again", unpaid: true })); checks++;
  await update(second, "payment_reported");
  await update(second, "cancel_requested", { reason: "Refund request", unpaid: false, bank: "B", account_number: "123456789", holder: "H" });
  check((await offer()).remaining, 2);
  await login(admin);
  await assert.rejects(update(second, "approved", { amount: 30000, reference: "deposit-1" }), /승인 가능한/); checks++;
  await update(second, "payment_recorded", { amount: 30000, reference: "deposit-1" });
  await assert.rejects(update(second, "payment_recorded", { amount: 30000, reference: "deposit-1" })); checks++;
  await assert.rejects(update(second, "cancelled", { amount: 40000, reason: "Too much" }), /환불액/); checks++;
  await update(second, "cancelled", { amount: 30000, reason: "Approved refund" });
  check((await row(second)).refund_status, "processing"); check((await offer()).remaining, 5);
  await update(second, "refund_completed", { reference: "refund-1" }); check((await row(second)).refund_status, "completed");
  await assert.rejects(update(second, "refund_completed", { reference: "refund-2" })); checks++;
  await login(audience); const third = await create(3, 2); const oldRow = await row(third); const staleOffer = await offer();
  await login(admin); await scalar("SELECT public.set_ticket_payment_account('New bank','987654321','New holder','New instructions')");
  await db.exec("RESET ROLE; UPDATE public.gigs SET advance_ticket_price=12000,notice='Changed notice' WHERE id=1");
  await login(audience); await assert.rejects(create(4, 1, staleOffer.offer_hash), /공연·가격·안내/); checks++;
  check((await row(third)).account_snapshot.account_number, oldRow.account_snapshot.account_number);
  check((await row(third)).unit_price, 10000); check((await row(third)).notice_snapshot, oldRow.notice_snapshot);
  await login(admin); await update(third, "approved", { amount: 20000, reference: "deposit-3" });
  await update(third, "check_in", { quantity: 1 }); const beforeFinalAdmission = (await row(third)).version;
  await update(third, "check_in", { quantity: 1 });
  await assert.rejects(update(third, "check_in", { quantity: 1 }, beforeFinalAdmission), /처리 상태가 변경/); checks++;
  await assert.rejects(update(third, "check_in", { quantity: 1 }), /남은 입장/); checks++;
  await db.exec("RESET ROLE"); await deny("UPDATE public.gigs SET ticket_capacity=1 WHERE id=1");
  await db.exec("UPDATE public.gigs SET advance_booking_deadline=now() WHERE id=1");
  await login(audience); check((await offer()).open, true);
  await db.exec("RESET ROLE; UPDATE public.gigs SET advance_booking_deadline=date_trunc('minute',now())-interval '1 minute' WHERE id=1");
  await login(audience); check((await offer()).open, false);
  await assert.rejects(create(5), /예매가 마감/); checks++;
  await db.exec("RESET ROLE; UPDATE public.gigs SET advance_booking_deadline=null,advance_ticket_price=0 WHERE id=1");
  await login(audience); const free = await create(6); check((await row(free)).status, "approved");
  await login(admin); await assert.rejects(update(free, "payment_recorded", { amount: 10000, reference: "free-deposit" }), /무료 예매/); checks++;
  await db.exec("RESET ROLE; UPDATE public.gigs SET perform_date=null WHERE id=1");
  await login(audience); await assert.rejects(create(7), /예매가 마감/); checks++;
  await db.exec("RESET ROLE; UPDATE public.gigs SET perform_date='2099-12-31',advance_ticket_price=10000 WHERE id=1");
  await login(admin); await update(first, "payment_recorded", { amount: 10000, reference: "late-deposit-1" });
  check((await row(first)).refund_status, "requested");
  await login(audience); await update(first, "cancel_requested", { reason: "Late payment refund", bank: "B", account_number: "123456789", holder: "H" });
  await login(admin); await update(first, "cancelled", { amount: 10000, reason: "Return late payment" });
  await update(first, "refund_completed", { reference: "late-refund-1" }); check((await row(first)).refund_status, "completed");
  await update(first, "payment_recorded", { amount: 5000, reference: "late-deposit-2" });
  await assert.rejects(update(first, "cancelled", { amount: 6000, reason: "Cannot return previous refund again" }), /환불액/); checks++;
  await update(first, "cancelled", { amount: 5000, reason: "Return additional payment" });
  await update(first, "refund_completed", { reference: "late-refund-2" });
  check(await scalar("SELECT sum(amount)::int FROM public.ticket_fund_entries WHERE reservation_id=$1 AND direction='refund'", [first]), 15000);
  await db.exec("RESET ROLE");
  for (const migration of [
    "20261104010000_ticket_admin_checkin_and_notifications.sql",
    "20261104020000_add_checked_in_at_and_simplify_admin_actions.sql",
    "20261109010000_admin_ticket_reservation_quantity.sql",
  ]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  const resizeSql = "SELECT public.update_ticket_reservation_quantity($1,$2,$3)";
  const resize = async (id, quantity, version) => db.query(resizeSql, [id, version ?? (await row(id)).version, quantity]);
  await login("", "anon"); await deny(resizeSql, [third, 1, 3]);
  await login(audience); await assert.rejects(resize(third, 3), /관리자만/); checks++;
  await login(admin);
  await assert.rejects(resize(first, 1), /취소·환불/); checks++;
  await assert.rejects(resize(third, 1), /이미 입장/); checks++;
  await assert.rejects(resize(third, null), /매수/); checks++;
  await assert.rejects(resize(third, 5), /남은 예매 가능 매수/); checks++;
  const oldVersion = (await row(third)).version;
  await resize(third, 2); check((await row(third)).version, oldVersion);
  await resize(third, 4, oldVersion);
  const resized = await row(third);
  check([resized.quantity, resized.total_amount, resized.paid_amount, resized.admitted_quantity, resized.version], [4, 40000, 20000, 2, oldVersion + 1]);
  check(await scalar("SELECT sum(amount)::int FROM public.ticket_fund_entries WHERE reservation_id=$1 AND direction='deposit'", [third]), 20000);
  check(await scalar("SELECT detail FROM public.ticket_reservation_events WHERE reservation_id=$1 AND action='quantity_updated'", [third]), "2매 → 4매");
  await assert.rejects(resize(third, 3, oldVersion), /처리 상태가 변경/); checks++;
  await update(third, "check_in", { quantity: 1 });
  check((await row(third)).admitted_quantity, 3);
  await assert.rejects(update(third, "check_in", { quantity: 2 }), /남은 입장/); checks++;
  await resize(third, 3);
  check((await row(third)).quantity, 3);
  await login(audience);
  await update(third, "cancel_requested", { reason: "Refund request", bank: "B", account_number: "123456789", holder: "H" });
  await login(admin);
  await assert.rejects(resize(third, 4), /취소·환불/); checks++;
  await db.exec("RESET ROLE; UPDATE public.gigs SET advance_booking_deadline=null,visibility='members',ticket_capacity=10 WHERE id=1");
  await login(audience); await assert.rejects(offer(), /공개 공연/); checks++;
  await db.exec(`RESET ROLE;
    ALTER TABLE public.users ADD COLUMN status text DEFAULT 'pending';
    INSERT INTO public.users(id,status) VALUES ('${other}','approved');
    CREATE FUNCTION public.is_approved_member() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
      SELECT EXISTS (SELECT 1 FROM public.users WHERE id=auth.uid() AND status='approved')
    $$;`);
  await db.exec(await readFile(new URL("../supabase/migrations/20261109020000_ticket_booking_modes_and_visibility.sql", import.meta.url), "utf8"));
  await login("", "anon"); await deny("SELECT public.get_ticket_booking_offer(1)");
  await login(other);
  const memberOffer = await offer();
  check(memberOffer.open, true);
  check(new Date(memberOffer.deadline).toISOString(), "2099-12-30T14:59:00.000Z");
  await login(audience);
  await assert.rejects(offer(), /예매 가능한 공연을 찾을 수 없습니다/); checks++;
  await assert.rejects(create(8, 1, memberOffer.offer_hash), /예매 가능한 공연을 찾을 수 없습니다/); checks++;
  await db.exec("RESET ROLE; UPDATE public.gigs SET ticket_booking_mode='manual',advance_booking_deadline=now()-interval '1 day' WHERE id=1");
  await login(other);
  const manualOffer = await offer();
  check([manualOffer.open, manualOffer.starts_at, manualOffer.deadline], [true, null, null]);
  const memberReservation = await create(8);
  check((await row(memberReservation)).user_id, other);
  await db.exec("RESET ROLE; UPDATE public.gigs SET ticket_booking_enabled=false WHERE id=1");
  await login(other); check((await offer()).open, false);
  await assert.rejects(create(9), /예매가 마감/); checks++;
  await db.exec("RESET ROLE; UPDATE public.gigs SET ticket_booking_enabled=true,visibility='private' WHERE id=1");
  await login(other); await assert.rejects(offer(), /예매 가능한 공연을 찾을 수 없습니다/); checks++;
  await login(admin); check((await offer()).open, true);
  await db.exec("RESET ROLE");
  await deny("UPDATE public.gigs SET ticket_booking_mode='scheduled' WHERE id=1");
  await db.exec("UPDATE public.gigs SET ticket_booking_mode='scheduled',advance_booking_starts_at=now()+interval '1 day',advance_booking_deadline=now()+interval '2 days' WHERE id=1");
  await login(admin); check((await offer()).open, false);
  await db.exec("RESET ROLE; UPDATE public.gigs SET advance_booking_starts_at=now()-interval '1 day' WHERE id=1");
  await login(admin); check((await offer()).open, true);
  await db.exec("RESET ROLE; UPDATE public.gigs SET advance_booking_deadline=now()-interval '5 minutes' WHERE id=1");
  await login(admin); check((await offer()).open, false);
  await db.exec("RESET ROLE; UPDATE public.gigs SET ticket_booking_mode='manual',advance_booking_deadline=null,perform_date=current_date-1 WHERE id=1");
  await login(admin); check((await offer()).open, false);
  await db.exec("RESET ROLE");
  for (const migration of [
    "20260926080436_add_account_withdrawal.sql",
    "20261114005000_preserve_ticket_records_on_account_deletion.sql",
    "20261114010000_guest_ticket_reservations.sql",
  ]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  await login(other);
  check(await scalar("SELECT public.delete_my_account('탈퇴')"), true);
  await db.exec("RESET ROLE");
  check((await row(memberReservation)).user_id, null);
  check((await row(memberReservation)).booked_as_guest, false);
  check(await scalar("SELECT count(*)::int FROM public.notifications WHERE user_id=$1 AND event_type='ticket_reservation'", [audience]) > 0, true);
  check(await scalar("SELECT count(*)::int FROM public.notifications WHERE event_type='ticket_reservation' AND push_status<>'skipped'"), 0);
  check(await scalar("SELECT count(*)::int FROM public.users"), 1);
  await login("", "service_role"); await deny("UPDATE public.ticket_reservations SET buyer_name='changed'");
  await db.exec("RESET ROLE"); await deny("DELETE FROM public.gigs WHERE id=1");
  await db.exec("UPDATE public.gigs SET visibility='public', perform_date='2099-12-31' WHERE id=1");
  await login("", "service_role");
  const guestOffer = await offer();
  const guest = await scalar("SELECT public.create_guest_ticket_reservation(1,$1,'Test audience','01012345678','Guest payer',1,$2,true,true)", [key(3), guestOffer.offer_hash]);
  const guestLookup = () => scalar("SELECT public.lookup_guest_ticket_reservations('Test audience','01012345678')");
  check((await guestLookup()).map((reservation) => reservation.id), [guest.id]);

  await db.exec("RESET ROLE");
  const reservationsBefore = (await db.query("SELECT * FROM public.ticket_reservations WHERE user_id=$1 ORDER BY id", [audience])).rows;
  const fundsBefore = (await db.query("SELECT * FROM public.ticket_fund_entries ORDER BY id")).rows;
  const eventCountBefore = await scalar("SELECT count(*)::int FROM public.ticket_reservation_events");
  await login(audience);
  check(await scalar("SELECT public.delete_my_account('탈퇴')"), true);
  await db.exec("RESET ROLE");
  check(await scalar("SELECT count(*)::int FROM auth.users WHERE id=$1", [audience]), 0);
  for (const reservation of reservationsBefore) {
    check(await row(reservation.id), { ...reservation, user_id: null });
  }
  check((await db.query("SELECT * FROM public.ticket_fund_entries ORDER BY id")).rows, fundsBefore);
  check(await scalar("SELECT count(*)::int FROM public.ticket_reservation_events"), eventCountBefore);
  await login(audience);
  check(await scalar("SELECT count(*)::int FROM public.ticket_reservations"), 0);
  await assert.rejects(
    db.query("SELECT public.update_ticket_reservation($1,$2,'payment_reported','{}')", [
      third, reservationsBefore.find((reservation) => reservation.id === third).version,
    ]),
    { code: "42501" },
  );
  checks++;
  await login("", "service_role");
  check((await guestLookup()).map((reservation) => reservation.id), [guest.id]);
  await login(admin);
  check((await row(third)).paid_amount, reservationsBefore.find((reservation) => reservation.id === third).paid_amount);
  await db.exec("RESET ROLE");
  check(await scalar("SELECT count(*)::int FROM public.notifications WHERE user_id=$1", [admin]) > 0, true);
  console.log(`${checks} ticket reservation SQL checks passed in isolated PostgreSQL/PGlite.`);
} finally { await db.close(); }
