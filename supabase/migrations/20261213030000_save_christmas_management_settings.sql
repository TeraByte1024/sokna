BEGIN;

CREATE FUNCTION public.save_christmas_management_settings(
  p_expected_year integer,
  p_year integer,
  p_enabled boolean,
  p_event_starts_at timestamptz,
  p_event_ends_at timestamptz,
  p_submissions_open boolean
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  current_year integer;
BEGIN
  PERFORM christmas_private.require_tester();
  IF p_year IS NULL OR p_year NOT BETWEEN 1000 AND 9999
    OR p_enabled IS NULL OR p_submissions_open IS NULL THEN
    RAISE invalid_parameter_value;
  END IF;

  -- Serialize changes with the existing administrator year switch.
  PERFORM pg_advisory_xact_lock(2026, 130001);
  SELECT year INTO current_year FROM public.christmas_gift_events WHERE active FOR UPDATE;
  IF current_year IS DISTINCT FROM p_expected_year THEN
    RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'christmas_year_changed';
  END IF;

  UPDATE public.christmas_gift_events SET active = false WHERE active AND year <> p_year;
  INSERT INTO public.christmas_gift_events (year, active, enabled, event_starts_at, event_ends_at, submissions_open)
  VALUES (p_year, true, p_enabled, p_event_starts_at, p_event_ends_at, p_submissions_open)
  ON CONFLICT (year) DO UPDATE SET
    active = true,
    enabled = excluded.enabled,
    event_starts_at = excluded.event_starts_at,
    event_ends_at = excluded.event_ends_at,
    submissions_open = excluded.submissions_open;

  RETURN public.get_christmas_event_settings(p_year);
END;
$$;

REVOKE ALL ON FUNCTION public.save_christmas_management_settings(integer, integer, boolean, timestamptz, timestamptz, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_christmas_management_settings(integer, integer, boolean, timestamptz, timestamptz, boolean)
  TO authenticated;

COMMIT;
