BEGIN;

CREATE TABLE public.christmas_gift_events (
  year integer PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  draw_starts_at timestamptz,
  draw_ends_at timestamptz,
  CHECK ((draw_starts_at IS NULL AND draw_ends_at IS NULL) OR
    (draw_starts_at IS NOT NULL AND draw_ends_at IS NOT NULL AND draw_starts_at < draw_ends_at))
);

CREATE TABLE public.christmas_gift_entries (
  year integer NOT NULL REFERENCES public.christmas_gift_events (year),
  author_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  video_id text NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  message text NOT NULL DEFAULT '' CHECK (char_length(message) <= 500),
  PRIMARY KEY (year, author_id)
);

CREATE TABLE public.christmas_gift_draws (
  year integer NOT NULL,
  recipient_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  author_id uuid NOT NULL,
  drawn_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, recipient_id),
  UNIQUE (year, author_id),
  FOREIGN KEY (year, author_id) REFERENCES public.christmas_gift_entries (year, author_id) ON DELETE CASCADE,
  CHECK (recipient_id <> author_id)
);

ALTER TABLE public.christmas_gift_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.christmas_gift_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.christmas_gift_draws ENABLE ROW LEVEL SECURITY;
CREATE POLICY christmas_gift_events_rpc_only ON public.christmas_gift_events AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY christmas_gift_entries_rpc_only ON public.christmas_gift_entries AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY christmas_gift_draws_rpc_only ON public.christmas_gift_draws AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON public.christmas_gift_events, public.christmas_gift_entries, public.christmas_gift_draws FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO public.christmas_gift_events (year) VALUES (2026);

CREATE FUNCTION public.get_christmas_gift_state(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  event public.christmas_gift_events%ROWTYPE;
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO event FROM public.christmas_gift_events WHERE year = p_year AND enabled;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  RETURN jsonb_build_object(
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

CREATE FUNCTION public.save_christmas_gift(p_year integer, p_video_id text, p_message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM public.christmas_gift_events WHERE year = p_year AND enabled FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  INSERT INTO public.christmas_gift_entries (year, author_id, video_id, message)
  VALUES (p_year, actor, p_video_id, coalesce(btrim(p_message), ''))
  ON CONFLICT (year, author_id) DO UPDATE SET video_id = excluded.video_id, message = excluded.message
    WHERE (christmas_gift_entries.video_id, christmas_gift_entries.message) = (excluded.video_id, excluded.message)
      OR NOT EXISTS (SELECT 1 FROM public.christmas_gift_draws WHERE year = p_year AND author_id = actor);
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'gift_already_received'; END IF;
  RETURN public.get_christmas_gift_state(p_year);
END;
$$;

CREATE FUNCTION public.draw_christmas_gift(p_year integer)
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
  IF NOT FOUND THEN RAISE no_data_found; END IF;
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

REVOKE ALL ON FUNCTION public.get_christmas_gift_state(integer), public.save_christmas_gift(integer, text, text), public.draw_christmas_gift(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_christmas_gift_state(integer), public.save_christmas_gift(integer, text, text), public.draw_christmas_gift(integer) TO authenticated;

COMMIT;
