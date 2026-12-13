BEGIN;

DROP FUNCTION public.assign_christmas_gifts(integer);
DROP FUNCTION public.get_christmas_draw_status(integer);
DROP FUNCTION public.christmas_draw_pool(integer);
DROP FUNCTION public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz, timestamptz, timestamptz);

ALTER TABLE public.christmas_gift_events
  DROP COLUMN draw_starts_at,
  DROP COLUMN draw_ends_at;

CREATE TABLE public.christmas_gift_picks (
  year integer NOT NULL,
  author_id uuid NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  video_id text NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  message text NOT NULL CHECK (char_length(message) <= 500),
  PRIMARY KEY (year, author_id),
  UNIQUE (year, position),
  FOREIGN KEY (year, author_id) REFERENCES public.christmas_gift_entries (year, author_id) ON DELETE CASCADE
);

ALTER TABLE public.christmas_gift_picks ENABLE ROW LEVEL SECURITY;
CREATE POLICY christmas_gift_picks_rpc_only ON public.christmas_gift_picks
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON public.christmas_gift_picks FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_christmas_gift_state(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  ends_at timestamptz;
BEGIN
  IF NOT public.is_approved_member() THEN RAISE insufficient_privilege; END IF;
  SELECT event_ends_at INTO ends_at FROM public.christmas_gift_events WHERE year = p_year;
  IF NOT FOUND OR NOT public.get_christmas_event_visibility(p_year) THEN RAISE no_data_found; END IF;

  RETURN jsonb_build_object(
    'eventEndsAt', ends_at,
    'entry', (SELECT jsonb_build_object('videoId', entry.video_id, 'message', entry.message)
      FROM public.christmas_gift_entries entry WHERE entry.year = p_year AND entry.author_id = actor)
  );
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
    'eventEndsAt', event.event_ends_at
  );
END;
$$;

CREATE FUNCTION public.update_christmas_event_settings(
  p_year integer, p_enabled boolean, p_event_starts_at timestamptz, p_event_ends_at timestamptz
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  UPDATE public.christmas_gift_events SET
    enabled = p_enabled, event_starts_at = p_event_starts_at, event_ends_at = p_event_ends_at
  WHERE year = p_year;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  RETURN public.get_christmas_event_settings(p_year);
END;
$$;

CREATE FUNCTION public.get_christmas_draw_status(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM public.christmas_gift_events WHERE year = p_year;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  RETURN jsonb_build_object(
    'remaining', (SELECT count(*) FROM public.christmas_gift_entries entry
      JOIN public.users member ON member.id = entry.author_id AND member.status = 'approved'
      WHERE entry.year = p_year AND NOT EXISTS (SELECT 1 FROM public.christmas_gift_picks pick
        WHERE pick.year = entry.year AND pick.author_id = entry.author_id)),
    'drawn', (SELECT count(*) FROM public.christmas_gift_picks WHERE year = p_year),
    'latestPick', (SELECT jsonb_build_object('position', position, 'videoId', video_id, 'message', message)
      FROM public.christmas_gift_picks WHERE year = p_year ORDER BY position DESC LIMIT 1)
  );
END;
$$;

CREATE FUNCTION public.pick_christmas_gift(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  chosen public.christmas_gift_entries%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  -- Picks, resets and entry edits lock the same event row.
  PERFORM 1 FROM public.christmas_gift_events WHERE year = p_year FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  SELECT entry.* INTO chosen FROM public.christmas_gift_entries entry
  JOIN public.users member ON member.id = entry.author_id AND member.status = 'approved'
  WHERE entry.year = p_year AND NOT EXISTS (SELECT 1 FROM public.christmas_gift_picks pick
    WHERE pick.year = entry.year AND pick.author_id = entry.author_id)
  ORDER BY random() LIMIT 1 FOR KEY SHARE OF entry;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'no_gift_available'; END IF;

  INSERT INTO public.christmas_gift_picks (year, author_id, position, video_id, message)
  SELECT p_year, chosen.author_id, coalesce(max(position), 0) + 1, chosen.video_id, chosen.message
  FROM public.christmas_gift_picks WHERE year = p_year;
  RETURN public.get_christmas_draw_status(p_year);
END;
$$;

CREATE FUNCTION public.reset_christmas_draw(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM public.christmas_gift_events WHERE year = p_year FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  DELETE FROM public.christmas_gift_picks WHERE year = p_year;
  RETURN public.get_christmas_draw_status(p_year);
END;
$$;

REVOKE ALL ON FUNCTION public.get_christmas_draw_status(integer), public.pick_christmas_gift(integer),
  public.reset_christmas_draw(integer), public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_christmas_draw_status(integer), public.pick_christmas_gift(integer),
  public.reset_christmas_draw(integer), public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz)
TO authenticated;

COMMIT;
