BEGIN;

CREATE OR REPLACE FUNCTION christmas_private.get_christmas_draw_status(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM public.christmas_gift_events WHERE year = p_year;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  RETURN (
    SELECT jsonb_build_object(
      'remaining', (SELECT count(*) FROM public.christmas_gift_entries entry
        JOIN public.users member ON member.id = entry.author_id AND member.status = 'approved'
        WHERE entry.year = p_year AND NOT EXISTS (SELECT 1 FROM public.christmas_gift_picks pick
          WHERE pick.year = entry.year AND pick.author_id = entry.author_id)),
      'drawn', history.drawn,
      'latestPick', history.picks -> 0,
      'picks', coalesce(history.picks, '[]'::jsonb)
    )
    FROM (
      SELECT count(*) AS drawn,
        jsonb_agg(jsonb_build_object('position', position, 'videoId', video_id, 'message', message)
          ORDER BY position DESC) AS picks
      FROM public.christmas_gift_picks
      WHERE year = p_year
    ) history
  );
END;
$$;

REVOKE ALL ON FUNCTION christmas_private.get_christmas_draw_status(integer) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_christmas_draw_status(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.get_christmas_draw_status(p_year);
END;
$$;

COMMIT;
