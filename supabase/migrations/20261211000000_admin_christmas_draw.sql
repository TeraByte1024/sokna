BEGIN;

ALTER TABLE public.christmas_gift_draws ADD COLUMN video_id text, ADD COLUMN message text;
UPDATE public.christmas_gift_draws draw
SET video_id = entry.video_id, message = entry.message
FROM public.christmas_gift_entries entry
WHERE entry.year = draw.year AND entry.author_id = draw.author_id;
ALTER TABLE public.christmas_gift_draws
  ALTER COLUMN video_id SET NOT NULL,
  ALTER COLUMN message SET NOT NULL,
  ADD CONSTRAINT christmas_draw_video_id CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  ADD CONSTRAINT christmas_draw_message_length CHECK (char_length(message) <= 500);

DROP FUNCTION public.draw_christmas_gift(integer);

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
    'entry', (SELECT jsonb_build_object('videoId', entry.video_id, 'message', entry.message)
      FROM public.christmas_gift_entries entry WHERE entry.year = p_year AND entry.author_id = actor),
    'gift', (SELECT jsonb_build_object('videoId', draw.video_id, 'message', draw.message)
      FROM public.christmas_gift_draws draw WHERE draw.year = p_year AND draw.recipient_id = actor)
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
  ON CONFLICT (year, author_id) DO UPDATE SET video_id = excluded.video_id, message = excluded.message;

  RETURN public.get_christmas_gift_state(p_year);
END;
$$;

CREATE FUNCTION public.christmas_draw_pool(p_year integer)
RETURNS TABLE (participants integer, recipients uuid[], authors uuid[])
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT count(*)::integer,
    coalesce(array_agg(entry.author_id) FILTER (WHERE received.recipient_id IS NULL), ARRAY[]::uuid[]),
    coalesce(array_agg(entry.author_id) FILTER (WHERE sent.author_id IS NULL), ARRAY[]::uuid[])
  FROM public.christmas_gift_entries entry
  JOIN public.users member ON member.id = entry.author_id AND member.status = 'approved'
  LEFT JOIN public.christmas_gift_draws received ON received.year = entry.year AND received.recipient_id = entry.author_id
  LEFT JOIN public.christmas_gift_draws sent ON sent.year = entry.year AND sent.author_id = entry.author_id
  WHERE entry.year = p_year;
$$;

CREATE FUNCTION public.get_christmas_draw_status(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  event public.christmas_gift_events%ROWTYPE;
  pool record;
  draw_time timestamptz := clock_timestamp();
  draw_open boolean;
  waiting integer;
  available integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  SELECT * INTO pool FROM public.christmas_draw_pool(p_year);
  waiting := cardinality(pool.recipients);
  available := cardinality(pool.authors);
  draw_open := public.get_christmas_event_visibility(p_year) AND event.draw_starts_at IS NOT NULL
    AND draw_time >= event.draw_starts_at AND draw_time < event.draw_ends_at;

  RETURN jsonb_build_object(
    'participants', pool.participants,
    'waiting', waiting,
    'drawOpen', draw_open,
    'canAssign', waiting > 0 AND available > 0 AND NOT (waiting = 1 AND available = 1 AND pool.recipients[1] = pool.authors[1])
  );
END;
$$;

CREATE FUNCTION public.assign_christmas_gifts(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  event public.christmas_gift_events%ROWTYPE;
  pool record;
  recipients uuid[];
  authors uuid[];
  matches integer;
  draw_time timestamptz;
  i integer;
  j integer;
  swapped uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  draw_time := clock_timestamp();
  IF NOT public.get_christmas_event_visibility(p_year) OR event.draw_starts_at IS NULL
    OR draw_time < event.draw_starts_at OR draw_time >= event.draw_ends_at THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'draw_closed';
  END IF;

  SELECT * INTO pool FROM public.christmas_draw_pool(p_year);
  SELECT ARRAY(SELECT id FROM unnest(pool.recipients) AS recipient(id) ORDER BY random()),
    ARRAY(SELECT id FROM unnest(pool.authors) AS author(id) ORDER BY random()) INTO recipients, authors;
  matches := least(cardinality(recipients), cardinality(authors));

  IF matches = 1 AND recipients[1] = authors[1] THEN
    IF cardinality(recipients) > 1 THEN recipients[1] := recipients[2];
    ELSIF cardinality(authors) > 1 THEN authors[1] := authors[2];
    ELSE matches := 0;
    END IF;
  END IF;

  IF matches >= 2 THEN
    -- Both lists contain distinct members. Swapping a self-match with any other
    -- position makes both of those pairings non-self without losing a match.
    FOR i IN 1..matches LOOP
      IF recipients[i] = authors[i] THEN
        j := CASE WHEN i = 1 THEN 2 ELSE 1 END;
        swapped := authors[i];
        authors[i] := authors[j];
        authors[j] := swapped;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.christmas_gift_draws (year, recipient_id, author_id, drawn_at, video_id, message)
  SELECT p_year, recipients[target.slot], entry.author_id, draw_time, entry.video_id, entry.message
  FROM generate_series(1, matches) AS target(slot)
  JOIN public.christmas_gift_entries entry ON entry.year = p_year AND entry.author_id = authors[target.slot];

  RETURN public.get_christmas_draw_status(p_year) || jsonb_build_object('assigned', matches);
END;
$$;

REVOKE ALL ON FUNCTION public.christmas_draw_pool(integer), public.get_christmas_draw_status(integer),
  public.assign_christmas_gifts(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_christmas_draw_status(integer), public.assign_christmas_gifts(integer) TO authenticated;

COMMIT;
