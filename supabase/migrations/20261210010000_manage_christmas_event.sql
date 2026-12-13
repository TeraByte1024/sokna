BEGIN;

ALTER TABLE public.christmas_gift_events
  ADD COLUMN event_starts_at timestamptz,
  ADD COLUMN event_ends_at timestamptz,
  ADD CONSTRAINT christmas_event_window
    CHECK (event_starts_at IS NULL OR event_ends_at IS NULL OR event_starts_at < event_ends_at),
  ADD CONSTRAINT christmas_draw_within_event
    CHECK ((event_starts_at IS NULL OR draw_starts_at IS NULL OR draw_starts_at >= event_starts_at)
      AND (event_ends_at IS NULL OR draw_ends_at IS NULL OR draw_ends_at <= event_ends_at));

CREATE FUNCTION public.get_christmas_event_visibility(p_year integer)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.christmas_gift_events event
    WHERE event.year = p_year AND event.enabled
      AND (event.event_starts_at IS NULL OR clock_timestamp() >= event.event_starts_at)
      AND (event.event_ends_at IS NULL OR clock_timestamp() < event.event_ends_at)
  );
$$;

CREATE FUNCTION public.get_christmas_event_settings(p_year integer)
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
    'drawStartsAt', event.draw_starts_at,
    'drawEndsAt', event.draw_ends_at
  );
END;
$$;

CREATE FUNCTION public.update_christmas_event_settings(
  p_year integer, p_enabled boolean, p_event_starts_at timestamptz, p_event_ends_at timestamptz,
  p_draw_starts_at timestamptz, p_draw_ends_at timestamptz
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  UPDATE public.christmas_gift_events SET
    enabled = p_enabled,
    event_starts_at = p_event_starts_at,
    event_ends_at = p_event_ends_at,
    draw_starts_at = p_draw_starts_at,
    draw_ends_at = p_draw_ends_at
  WHERE year = p_year;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  RETURN public.get_christmas_event_settings(p_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_christmas_gift_state(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  event public.christmas_gift_events%ROWTYPE;
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year AND enabled;
  IF NOT FOUND OR NOT public.get_christmas_event_visibility(p_year) THEN RAISE no_data_found; END IF;

  RETURN jsonb_build_object(
    'eventEndsAt', event.event_ends_at,
    'drawStartsAt', event.draw_starts_at,
    'drawEndsAt', event.draw_ends_at,
    'drawOpen', coalesce(statement_timestamp() >= event.draw_starts_at AND statement_timestamp() < event.draw_ends_at, false),
    'entry', (SELECT jsonb_build_object('videoId', entry.video_id, 'message', entry.message,
        'locked', EXISTS (SELECT 1 FROM public.christmas_gift_draws WHERE year = p_year AND author_id = actor))
      FROM public.christmas_gift_entries entry WHERE entry.year = p_year AND entry.author_id = actor),
    'gift', (SELECT jsonb_build_object('videoId', entry.video_id, 'message', entry.message)
      FROM public.christmas_gift_draws draw
      JOIN public.christmas_gift_entries entry ON entry.year = draw.year AND entry.author_id = draw.author_id
      WHERE draw.year = p_year AND draw.recipient_id = actor)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.save_christmas_gift(p_year integer, p_video_id text, p_message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM public.christmas_gift_events WHERE year = p_year AND enabled FOR UPDATE;
  IF NOT FOUND OR NOT public.get_christmas_event_visibility(p_year) THEN RAISE no_data_found; END IF;

  INSERT INTO public.christmas_gift_entries (year, author_id, video_id, message)
  VALUES (p_year, actor, p_video_id, coalesce(btrim(p_message), ''))
  ON CONFLICT (year, author_id) DO UPDATE SET video_id = excluded.video_id, message = excluded.message
    WHERE (christmas_gift_entries.video_id, christmas_gift_entries.message) = (excluded.video_id, excluded.message)
      OR NOT EXISTS (SELECT 1 FROM public.christmas_gift_draws WHERE year = p_year AND author_id = actor);
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'gift_already_received'; END IF;
  RETURN public.get_christmas_gift_state(p_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.draw_christmas_gift(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  event public.christmas_gift_events%ROWTYPE;
  picked_author uuid;
  other_recipients integer;
  last_recipient uuid;
  draw_time timestamptz;
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year AND enabled FOR UPDATE;
  IF NOT FOUND OR NOT public.get_christmas_event_visibility(p_year) THEN RAISE no_data_found; END IF;
  IF EXISTS (SELECT 1 FROM public.christmas_gift_draws WHERE year = p_year AND recipient_id = actor) THEN
    RETURN public.get_christmas_gift_state(p_year);
  END IF;
  draw_time := clock_timestamp();
  IF event.draw_starts_at IS NULL OR draw_time < event.draw_starts_at OR draw_time >= event.draw_ends_at THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'draw_closed';
  END IF;
  SELECT count(*), min(member.id::text)::uuid INTO other_recipients, last_recipient
  FROM public.users member
  WHERE member.status = 'approved' AND member.id <> actor
    AND NOT EXISTS (SELECT 1 FROM public.christmas_gift_draws WHERE year = p_year AND recipient_id = member.id);

  SELECT entry.author_id INTO picked_author
  FROM public.christmas_gift_entries entry
  JOIN public.users member ON member.id = entry.author_id AND member.status = 'approved'
  WHERE entry.year = p_year AND entry.author_id <> actor
    AND NOT EXISTS (SELECT 1 FROM public.christmas_gift_draws WHERE year = p_year AND author_id = entry.author_id)
  -- Leave a non-self gift for the last remaining recipient when possible.
  ORDER BY (other_recipients = 1 AND entry.author_id = last_recipient) DESC, random()
  LIMIT 1;

  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'no_gift_available'; END IF;
  INSERT INTO public.christmas_gift_draws (year, recipient_id, author_id, drawn_at)
  VALUES (p_year, actor, picked_author, draw_time);
  RETURN public.get_christmas_gift_state(p_year);
END;
$$;

REVOKE ALL ON FUNCTION public.get_christmas_event_visibility(integer),
  public.get_christmas_event_settings(integer),
  public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz, timestamptz, timestamptz)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_christmas_event_visibility(integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_christmas_event_settings(integer),
  public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz, timestamptz, timestamptz)
TO authenticated;

COMMIT;
