BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION public.get_christmas_admin_gift_state(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  event public.christmas_gift_events%ROWTYPE;
BEGIN
  PERFORM christmas_private.require_tester();
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;

  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year AND active;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  RETURN jsonb_build_object(
    'eventEndsAt', event.event_ends_at,
    'submissionsOpen', event.submissions_open,
    'entry', (SELECT jsonb_build_object('videoId', entry.video_id, 'message', entry.message)
      FROM public.christmas_gift_entries entry WHERE entry.year = p_year AND entry.author_id = auth.uid())
  );
END;
$$;

CREATE FUNCTION public.save_christmas_admin_gift(p_year integer, p_video_id text, p_message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  accepts_submissions boolean;
BEGIN
  PERFORM christmas_private.require_tester();
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;

  SELECT submissions_open INTO accepts_submissions
  FROM public.christmas_gift_events WHERE year = p_year AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  IF NOT accepts_submissions THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'submissions_closed'; END IF;

  INSERT INTO public.christmas_gift_entries (year, author_id, video_id, message)
  VALUES (p_year, auth.uid(), p_video_id, coalesce(btrim(p_message), ''))
  ON CONFLICT (year, author_id) DO UPDATE SET video_id = excluded.video_id, message = excluded.message;

  RETURN public.get_christmas_admin_gift_state(p_year);
END;
$$;

REVOKE ALL ON FUNCTION public.get_christmas_admin_gift_state(integer), public.save_christmas_admin_gift(integer, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_christmas_admin_gift_state(integer), public.save_christmas_admin_gift(integer, text, text)
  TO authenticated;

COMMIT;
