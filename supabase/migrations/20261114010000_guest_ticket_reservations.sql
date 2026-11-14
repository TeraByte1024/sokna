BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE UNIQUE INDEX ticket_reservations_guest_request_key ON public.ticket_reservations (request_key)
  WHERE booked_as_guest;
CREATE INDEX ticket_reservations_guest_lookup ON public.ticket_reservations (phone, buyer_name, created_at DESC, id DESC)
  WHERE booked_as_guest;

CREATE SCHEMA sokna_ticket_private;
REVOKE ALL ON SCHEMA sokna_ticket_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE sokna_ticket_private.guest_attempts (
  bucket_key text PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);
ALTER TABLE sokna_ticket_private.guest_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE sokna_ticket_private.guest_attempts FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX guest_attempts_expires_at ON sokna_ticket_private.guest_attempts (expires_at);

CREATE FUNCTION sokna_ticket_private.guest_privacy_notice() RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT '공연 관람 예매·입금 확인·예매 조회·취소/환불·입장 안내를 위해 예매자 이름, 휴대전화 번호, 입금자명, 예매 내역과 동의 시각을 수집·이용합니다. 예매 시 입력한 이름과 휴대전화 번호를 함께 입력하면 예매 상태와 입금 안내를 확인할 수 있습니다. 공연과 관련 정산·취소·환불 처리가 끝난 뒤 파기하며, 별도 보존 의무가 있는 기록은 해당 기간 동안 보관합니다. 동의를 거부할 수 있으나 이 경우 온라인 공연 예매가 제한됩니다. 문의: sokna1986hanyang@gmail.com';
$$;
REVOKE ALL ON FUNCTION sokna_ticket_private.guest_privacy_notice() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.get_ticket_booking_offer(p_gig_id bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.gigs;
  account public.payment_accounts;
  starts_at timestamptz;
  deadline timestamptz;
  performance_start timestamptz;
  remaining integer;
  result jsonb;
BEGIN
  -- Match the gigs read policy because SECURITY DEFINER bypasses table RLS.
  SELECT * INTO g FROM public.gigs
  WHERE id = p_gig_id AND (
    visibility = 'public' OR (
      auth.uid() IS NOT NULL AND (public.is_admin() OR (visibility = 'members' AND public.is_approved_member()))
    )
  );
  IF NOT FOUND THEN RAISE EXCEPTION '예매 가능한 공연을 찾을 수 없습니다.' USING ERRCODE='22023'; END IF;

  performance_start := (g.perform_date::date + coalesce(g.perform_time::time, time '23:59')) AT TIME ZONE 'Asia/Seoul';
  IF g.ticket_booking_mode IS DISTINCT FROM 'manual' THEN
    starts_at := g.advance_booking_starts_at;
    deadline := coalesce(g.advance_booking_deadline, (g.perform_date::date::timestamp - interval '1 minute') AT TIME ZONE 'Asia/Seoul');
  END IF;

  SELECT * INTO account FROM public.payment_accounts WHERE active;
  SELECT coalesce(g.ticket_capacity,0) - coalesce(sum(quantity),0)::integer INTO remaining
    FROM public.ticket_reservations WHERE gig_id=g.id AND status <> 'cancelled';
  result := jsonb_build_object('gig_id',g.id,'title',g.title,'date',g.perform_date,'time',g.perform_time,
    'location',g.location,'poster_url',g.poster_url,'unit_price',g.advance_ticket_price,
    'starts_at',starts_at,'deadline',deadline,'remaining',remaining,
    'notice',coalesce(g.notice,''),'refund_policy',coalesce(g.ticket_refund_policy,''),
    'privacy_notice',CASE WHEN auth.uid() IS NULL THEN sokna_ticket_private.guest_privacy_notice()
      ELSE public.ticket_privacy_notice() END,
    'account',CASE WHEN account.id IS NOT NULL THEN
      jsonb_build_object('id',account.id,'bank',account.bank,'account_number',account.account_number,'holder',account.holder,'instruction',account.instruction) ELSE NULL END,
    'enabled',g.ticket_booking_enabled,'server_time',now(),
    'open',g.ticket_booking_enabled AND g.ticket_capacity IS NOT NULL AND g.advance_ticket_price IS NOT NULL
      AND g.advance_ticket_price >= 0
      AND (g.advance_ticket_price=0 OR account.id IS NOT NULL) AND remaining > 0
      AND performance_start IS NOT NULL AND now() < performance_start
      AND (g.ticket_booking_mode IS NOT DISTINCT FROM 'manual' OR (
        (starts_at IS NULL OR now() >= date_trunc('minute',starts_at))
        AND deadline IS NOT NULL AND now() < date_trunc('minute',deadline) + interval '1 minute'
      )));
  RETURN result || jsonb_build_object('offer_hash',md5((result - 'remaining' - 'server_time' - 'open')::text));
END;
$$;
REVOKE ALL ON FUNCTION public.get_ticket_booking_offer(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ticket_booking_offer(bigint) TO authenticated, service_role;

CREATE FUNCTION sokna_ticket_private.create_reservation(p_user_id uuid, p_gig_id bigint,p_request_key uuid,p_name text,p_phone text,p_depositor text,
  p_quantity integer,p_offer_hash text,p_privacy_agreed boolean,p_policy_agreed boolean) RETURNS uuid
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE offer jsonb; existing uuid; result uuid; price bigint;
BEGIN
  IF p_request_key IS NULL THEN RAISE EXCEPTION '요청 정보를 확인해 주세요.' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(p_user_id::text, 'guest') || p_request_key::text, 0));

  IF p_user_id IS NULL THEN
    SELECT id INTO existing FROM public.ticket_reservations
      WHERE booked_as_guest AND request_key = p_request_key
        AND gig_id = p_gig_id AND buyer_name = btrim(p_name) AND phone = p_phone;
    IF existing IS NULL AND EXISTS (
      SELECT 1 FROM public.ticket_reservations WHERE booked_as_guest AND request_key = p_request_key
    ) THEN
      RAISE EXCEPTION '예매 정보가 변경되었습니다. 새로고침 후 다시 확인해 주세요.' USING ERRCODE = '22023';
    END IF;
  ELSE
    SELECT id INTO existing FROM public.ticket_reservations WHERE user_id = p_user_id AND request_key = p_request_key;
  END IF;
  IF existing IS NOT NULL THEN RETURN existing; END IF;
  PERFORM 1 FROM public.gigs WHERE id=p_gig_id FOR UPDATE;
  PERFORM pg_advisory_xact_lock(684290124);
  offer := public.get_ticket_booking_offer(p_gig_id);
  IF (offer->>'open')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION '예매가 마감되었거나 판매 설정이 준비되지 않았습니다.' USING ERRCODE='22023'; END IF;
  IF p_offer_hash IS DISTINCT FROM offer->>'offer_hash' THEN RAISE EXCEPTION '공연·가격·안내가 변경되었습니다. 새로고침 후 다시 확인해 주세요.' USING ERRCODE='22023'; END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > (offer->>'remaining')::integer THEN
    RAISE EXCEPTION '잔여 매수 내에서 수량을 선택해 주세요.' USING ERRCODE='22023'; END IF;
  IF p_privacy_agreed IS DISTINCT FROM true OR p_policy_agreed IS DISTINCT FROM true THEN
    RAISE EXCEPTION '필수 안내에 동의해 주세요.' USING ERRCODE='22023'; END IF;
  IF length(btrim(coalesce(p_name,''))) NOT BETWEEN 1 AND 80 OR length(btrim(coalesce(p_depositor,''))) NOT BETWEEN 1 AND 80
    OR coalesce(p_phone,'') !~ '^01[016789][0-9]{7,8}$' THEN
    RAISE EXCEPTION '이름·휴대전화 번호·입금자명을 확인해 주세요.' USING ERRCODE='22023'; END IF;
  price := (offer->>'unit_price')::bigint;
  INSERT INTO public.ticket_reservations (user_id,booked_as_guest,gig_id,request_key,buyer_name,phone,depositor,quantity,unit_price,total_amount,
    gig_snapshot,account_id,account_snapshot,notice_snapshot,refund_policy_snapshot,privacy_snapshot,status,approved_at)
  VALUES (p_user_id,p_user_id IS NULL,p_gig_id,p_request_key,btrim(p_name),p_phone,btrim(p_depositor),p_quantity,price,price*p_quantity,
    offer - 'account' - 'remaining' - 'offer_hash' - 'privacy_notice' - 'open' - 'server_time',
    (offer->'account'->>'id')::uuid,nullif(offer->'account','null'::jsonb),offer->>'notice',offer->>'refund_policy',offer->>'privacy_notice',
    CASE WHEN price=0 THEN 'approved' ELSE 'awaiting_payment' END,CASE WHEN price=0 THEN now() ELSE NULL END)
  RETURNING id INTO result;
  PERFORM public.ticket_notify(result,'created');
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION sokna_ticket_private.create_reservation(uuid,bigint,uuid,text,text,text,integer,text,boolean,boolean)
  FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.create_ticket_reservation(
  p_gig_id bigint, p_request_key uuid, p_name text, p_phone text, p_depositor text,
  p_quantity integer, p_offer_hash text, p_privacy_agreed boolean, p_policy_agreed boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION '로그인이 필요합니다.' USING ERRCODE = '42501'; END IF;
  RETURN sokna_ticket_private.create_reservation(auth.uid(), p_gig_id, p_request_key, p_name, p_phone, p_depositor,
    p_quantity, p_offer_hash, p_privacy_agreed, p_policy_agreed);
END;
$$;

-- Only fields needed by the guest receipt and lookup leave the database.
CREATE FUNCTION sokna_ticket_private.guest_summary(r public.ticket_reservations) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', r.id, 'code', r.code,
    'gig_snapshot', jsonb_build_object(
      'title', r.gig_snapshot->'title', 'date', r.gig_snapshot->'date',
      'time', r.gig_snapshot->'time', 'location', r.gig_snapshot->'location'
    ),
    'quantity', r.quantity, 'total_amount', r.total_amount, 'status', r.status,
    'paid_amount', r.paid_amount, 'payment_reported_at', r.payment_reported_at,
    'cancellation_requested_at', r.cancellation_requested_at, 'refund_status', r.refund_status,
    'admitted_quantity', r.admitted_quantity,
    'account_snapshot', CASE WHEN r.status = 'awaiting_payment' AND r.paid_amount < r.total_amount
      AND r.cancellation_requested_at IS NULL AND r.refund_status = 'none' THEN r.account_snapshot END
  );
$$;
REVOKE ALL ON FUNCTION sokna_ticket_private.guest_summary(public.ticket_reservations) FROM PUBLIC;

CREATE FUNCTION public.create_guest_ticket_reservation(
  p_gig_id bigint, p_request_key uuid, p_name text, p_phone text, p_depositor text,
  p_quantity integer, p_offer_hash text, p_privacy_agreed boolean, p_policy_agreed boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  reservation_id uuid;
BEGIN
  reservation_id := sokna_ticket_private.create_reservation(NULL, p_gig_id, p_request_key, p_name, p_phone, p_depositor,
    p_quantity, p_offer_hash, p_privacy_agreed, p_policy_agreed);
  RETURN (
    SELECT sokna_ticket_private.guest_summary(r) || jsonb_build_object('depositor', r.depositor)
      FROM public.ticket_reservations r WHERE r.id = reservation_id AND r.booked_as_guest
  );
END;
$$;
REVOKE ALL ON FUNCTION public.create_guest_ticket_reservation(bigint,uuid,text,text,text,integer,text,boolean,boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_guest_ticket_reservation(bigint,uuid,text,text,text,integer,text,boolean,boolean)
  TO service_role;

CREATE FUNCTION public.lookup_guest_ticket_reservations(p_name text, p_phone text, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(matches.summary ORDER BY matches.created_at DESC, matches.id DESC), '[]'::jsonb)
    FROM (
      SELECT sokna_ticket_private.guest_summary(r) AS summary, r.created_at, r.id
        FROM public.ticket_reservations r
        WHERE r.booked_as_guest AND r.phone = p_phone AND r.buyer_name = btrim(p_name)
        ORDER BY r.created_at DESC, r.id DESC LIMIT 21 OFFSET greatest(0, p_offset)
    ) AS matches;
$$;
REVOKE ALL ON FUNCTION public.lookup_guest_ticket_reservations(text,text,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lookup_guest_ticket_reservations(text,text,integer) TO service_role;

CREATE FUNCTION public.consume_guest_ticket_attempt(p_action text, p_client_key text, p_phone_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  client_bucket text := p_action || ':client:' || p_client_key;
  phone_bucket text := p_action || ':phone:' || p_phone_key;
  attempt_time timestamptz := clock_timestamp();
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('create', 'lookup')
    OR coalesce(p_client_key, '') !~ '^[a-f0-9]{64}$' OR coalesce(p_phone_key, '') !~ '^[a-f0-9]{64}$' THEN
    RETURN false;
  END IF;

  DELETE FROM sokna_ticket_private.guest_attempts
    WHERE bucket_key IN (
      SELECT bucket_key FROM sokna_ticket_private.guest_attempts
        WHERE expires_at <= attempt_time AND bucket_key NOT IN (client_bucket, phone_bucket)
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
    );

  INSERT INTO sokna_ticket_private.guest_attempts AS a (bucket_key, attempts, expires_at)
    VALUES (client_bucket, 1, attempt_time + interval '10 minutes')
    ON CONFLICT (bucket_key) DO UPDATE
      SET attempts = CASE WHEN a.expires_at <= attempt_time THEN 1 ELSE a.attempts + 1 END,
          expires_at = CASE WHEN a.expires_at <= attempt_time THEN excluded.expires_at ELSE a.expires_at END
      WHERE a.expires_at <= attempt_time OR a.attempts < CASE WHEN p_action = 'create' THEN 20 ELSE 30 END;
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO sokna_ticket_private.guest_attempts AS a (bucket_key, attempts, expires_at)
    VALUES (phone_bucket, 1, attempt_time + interval '10 minutes')
    ON CONFLICT (bucket_key) DO UPDATE
      SET attempts = CASE WHEN a.expires_at <= attempt_time THEN 1 ELSE a.attempts + 1 END,
          expires_at = CASE WHEN a.expires_at <= attempt_time THEN excluded.expires_at ELSE a.expires_at END
      WHERE a.expires_at <= attempt_time OR a.attempts < CASE WHEN p_action = 'create' THEN 5 ELSE 15 END;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_guest_ticket_attempt(text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_guest_ticket_attempt(text,text,text) TO service_role;

COMMIT;
