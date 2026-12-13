BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

INSERT INTO christmas_private.testers (user_id)
SELECT administrator.id
FROM public.admins administrator
JOIN auth.users account ON account.id = administrator.id
ON CONFLICT (user_id) DO NOTHING;

COMMIT;
