BEGIN;

CREATE OR REPLACE FUNCTION public.get_christmas_active_year()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_approved_member() AND NOT public.can_access_christmas_private_test() THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN christmas_private.get_christmas_active_year();
END;
$$;

CREATE OR REPLACE FUNCTION public.get_christmas_event_visibility(p_year integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_approved_member() AND NOT public.can_access_christmas_private_test() THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN christmas_private.get_christmas_event_visibility(p_year);
END;
$$;

-- These existing functions enforce member approval, the active year, and the event window.
-- Saving also checks the registration switch while holding the event row lock.
CREATE OR REPLACE FUNCTION public.get_christmas_gift_state(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN christmas_private.get_christmas_gift_state(p_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.save_christmas_gift(p_year integer, p_video_id text, p_message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN christmas_private.save_christmas_gift(p_year, p_video_id, p_message);
END;
$$;

COMMIT;
