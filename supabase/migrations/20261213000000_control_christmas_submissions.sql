BEGIN;

ALTER TABLE public.christmas_gift_events
  ADD COLUMN submissions_open boolean NOT NULL DEFAULT true,
  ADD COLUMN active boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT christmas_event_year_range CHECK (year BETWEEN 1000 AND 9999);

UPDATE public.christmas_gift_events SET active = true WHERE year = 2026;
CREATE UNIQUE INDEX christmas_one_active_event ON public.christmas_gift_events (active) WHERE active;

CREATE OR REPLACE FUNCTION public.get_christmas_event_visibility(p_year integer)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.christmas_gift_events event
    WHERE event.year = p_year AND event.active AND event.enabled
      AND (event.event_starts_at IS NULL OR clock_timestamp() >= event.event_starts_at)
      AND (event.event_ends_at IS NULL OR clock_timestamp() < event.event_ends_at)
  );
$$;

CREATE FUNCTION public.get_christmas_active_year()
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT year FROM public.christmas_gift_events
  WHERE active AND public.get_christmas_event_visibility(year);
$$;

CREATE OR REPLACE FUNCTION public.get_christmas_gift_state(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  event public.christmas_gift_events%ROWTYPE;
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year AND active;
  IF NOT FOUND OR NOT public.get_christmas_event_visibility(p_year) THEN RAISE no_data_found; END IF;

  RETURN jsonb_build_object(
    'eventEndsAt', event.event_ends_at,
    'submissionsOpen', event.submissions_open,
    'entry', (SELECT jsonb_build_object('videoId', entry.video_id, 'message', entry.message)
      FROM public.christmas_gift_entries entry WHERE entry.year = p_year AND entry.author_id = actor)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.save_christmas_gift(p_year integer, p_video_id text, p_message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  accepts_submissions boolean;
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  SELECT submissions_open INTO accepts_submissions
  FROM public.christmas_gift_events WHERE year = p_year AND enabled AND active FOR UPDATE;
  IF NOT FOUND OR NOT public.get_christmas_event_visibility(p_year) THEN RAISE no_data_found; END IF;
  IF NOT accepts_submissions THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'submissions_closed'; END IF;

  INSERT INTO public.christmas_gift_entries (year, author_id, video_id, message)
  VALUES (p_year, actor, p_video_id, coalesce(btrim(p_message), ''))
  ON CONFLICT (year, author_id) DO UPDATE SET video_id = excluded.video_id, message = excluded.message;

  RETURN public.get_christmas_gift_state(p_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_christmas_event_settings(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  event public.christmas_gift_events%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  RETURN jsonb_build_object(
    'enabled', event.enabled,
    'visibleNow', public.get_christmas_event_visibility(p_year),
    'eventStartsAt', event.event_starts_at,
    'eventEndsAt', event.event_ends_at,
    'submissionsOpen', event.submissions_open
  );
END;
$$;

CREATE FUNCTION public.set_christmas_submissions_open(p_year integer, p_submissions_open boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  UPDATE public.christmas_gift_events SET submissions_open = p_submissions_open WHERE year = p_year;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  RETURN public.get_christmas_event_settings(p_year);
END;
$$;

CREATE FUNCTION public.get_christmas_event_years()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  RETURN (SELECT jsonb_build_object(
    'activeYear', max(year) FILTER (WHERE active),
    'years', coalesce(array_agg(year ORDER BY year DESC), ARRAY[]::integer[])
  ) FROM public.christmas_gift_events);
END;
$$;

CREATE FUNCTION public.manage_christmas_event_year(p_year integer, p_activate boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;

  IF p_activate THEN
    -- Serialize switches so only one year can accept member traffic at a time.
    PERFORM pg_advisory_xact_lock(2026, 130001);
    PERFORM 1 FROM public.christmas_gift_events WHERE year = p_year;
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    UPDATE public.christmas_gift_events SET active = false WHERE active AND year <> p_year;
    UPDATE public.christmas_gift_events SET active = true WHERE year = p_year;
  ELSE
    INSERT INTO public.christmas_gift_events (year) VALUES (p_year) ON CONFLICT (year) DO NOTHING;
  END IF;

  RETURN public.get_christmas_event_years();
END;
$$;

REVOKE ALL ON FUNCTION public.set_christmas_submissions_open(integer, boolean), public.get_christmas_active_year(),
  public.get_christmas_event_years(), public.manage_christmas_event_year(integer, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_christmas_submissions_open(integer, boolean), public.get_christmas_event_years(),
  public.manage_christmas_event_year(integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_christmas_active_year() TO anon, authenticated;

COMMIT;
