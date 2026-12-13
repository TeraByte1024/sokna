BEGIN;

CREATE SCHEMA christmas_private;
REVOKE ALL ON SCHEMA christmas_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE christmas_private.testers (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE
);
ALTER TABLE christmas_private.testers ENABLE ROW LEVEL SECURITY;
CREATE POLICY christmas_testers_owner_only ON christmas_private.testers
  AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE christmas_private.testers FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.can_access_christmas_private_test()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL
    AND public.is_admin()
    AND EXISTS (SELECT 1 FROM christmas_private.testers WHERE user_id = auth.uid());
$$;

CREATE FUNCTION christmas_private.require_tester()
RETURNS void LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF NOT public.can_access_christmas_private_test() THEN RAISE insufficient_privilege; END IF;
END;
$$;

ALTER FUNCTION public.get_christmas_active_year() SET SCHEMA christmas_private;
ALTER FUNCTION public.get_christmas_event_visibility(integer) SET SCHEMA christmas_private;
ALTER FUNCTION public.get_christmas_gift_state(integer) SET SCHEMA christmas_private;
ALTER FUNCTION public.save_christmas_gift(integer, text, text) SET SCHEMA christmas_private;
ALTER FUNCTION public.get_christmas_event_years() SET SCHEMA christmas_private;
ALTER FUNCTION public.manage_christmas_event_year(integer, boolean) SET SCHEMA christmas_private;
ALTER FUNCTION public.get_christmas_event_settings(integer) SET SCHEMA christmas_private;
ALTER FUNCTION public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz) SET SCHEMA christmas_private;
ALTER FUNCTION public.set_christmas_submissions_open(integer, boolean) SET SCHEMA christmas_private;
ALTER FUNCTION public.get_christmas_draw_status(integer) SET SCHEMA christmas_private;
ALTER FUNCTION public.pick_christmas_gift(integer) SET SCHEMA christmas_private;
ALTER FUNCTION public.reset_christmas_draw(integer) SET SCHEMA christmas_private;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA christmas_private FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.get_christmas_active_year()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.get_christmas_active_year();
END;
$$;

CREATE FUNCTION public.get_christmas_event_visibility(p_year integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.get_christmas_event_visibility(p_year);
END;
$$;

CREATE FUNCTION public.get_christmas_gift_state(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.get_christmas_gift_state(p_year);
END;
$$;

CREATE FUNCTION public.save_christmas_gift(p_year integer, p_video_id text, p_message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.save_christmas_gift(p_year, p_video_id, p_message);
END;
$$;

CREATE FUNCTION public.get_christmas_event_years()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.get_christmas_event_years();
END;
$$;

CREATE FUNCTION public.manage_christmas_event_year(p_year integer, p_activate boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.manage_christmas_event_year(p_year, p_activate);
END;
$$;

CREATE FUNCTION public.get_christmas_event_settings(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.get_christmas_event_settings(p_year);
END;
$$;

CREATE FUNCTION public.update_christmas_event_settings(
  p_year integer, p_enabled boolean, p_event_starts_at timestamptz, p_event_ends_at timestamptz
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.update_christmas_event_settings(p_year, p_enabled, p_event_starts_at, p_event_ends_at);
END;
$$;

CREATE FUNCTION public.set_christmas_submissions_open(p_year integer, p_submissions_open boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.set_christmas_submissions_open(p_year, p_submissions_open);
END;
$$;

CREATE FUNCTION public.get_christmas_draw_status(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.get_christmas_draw_status(p_year);
END;
$$;

CREATE FUNCTION public.pick_christmas_gift(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.pick_christmas_gift(p_year);
END;
$$;

CREATE FUNCTION public.reset_christmas_draw(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM christmas_private.require_tester();
  RETURN christmas_private.reset_christmas_draw(p_year);
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_christmas_private_test(), public.get_christmas_active_year(),
  public.get_christmas_event_visibility(integer), public.get_christmas_gift_state(integer),
  public.save_christmas_gift(integer, text, text), public.get_christmas_event_years(),
  public.manage_christmas_event_year(integer, boolean), public.get_christmas_event_settings(integer),
  public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz),
  public.set_christmas_submissions_open(integer, boolean), public.get_christmas_draw_status(integer),
  public.pick_christmas_gift(integer), public.reset_christmas_draw(integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_access_christmas_private_test(), public.get_christmas_active_year(),
  public.get_christmas_event_visibility(integer), public.get_christmas_gift_state(integer),
  public.save_christmas_gift(integer, text, text), public.get_christmas_event_years(),
  public.manage_christmas_event_year(integer, boolean), public.get_christmas_event_settings(integer),
  public.update_christmas_event_settings(integer, boolean, timestamptz, timestamptz),
  public.set_christmas_submissions_open(integer, boolean), public.get_christmas_draw_status(integer),
  public.pick_christmas_gift(integer), public.reset_christmas_draw(integer)
TO authenticated;

COMMIT;
