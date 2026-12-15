import path from "node:path";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const members = [
  { id: "10000000-0000-4000-8000-000000006001", email: "member-a@example.test", name: "도담", status: "approved" },
  { id: "10000000-0000-4000-8000-000000006002", email: "member-b@example.test", name: "가람", status: "approved" },
  { id: "10000000-0000-4000-8000-000000006003", email: "member-c@example.test", name: "하람", status: "approved" },
  { id: "10000000-0000-4000-8000-000000006004", email: "pending@example.test", name: "새봄", status: "pending" },
  { id: "10000000-0000-4000-8000-000000006005", email: "member-test@example.test", name: "이든", status: "approved" },
  { id: "10000000-0000-4000-8000-000000006006", email: "admin@example.test", name: "테스트 관리자", status: "approved", admin: true },
];

const readMigration = (filename) => readFile(new URL(`../../supabase/migrations/${filename}`, import.meta.url), "utf8");

export async function openChristmasDatabase(dataDir) {
  const modulePath = process.env.PGLITE_MODULE_PATH;
  const target = modulePath ? pathToFileURL(path.resolve(modulePath)).href : "@electric-sql/pglite";
  const { PGlite } = await import(target);
  const db = new PGlite(dataDir);
  try {
    const { rows: [schema] } = await db.query(`SELECT to_regclass('public.christmas_gift_events') AS event_table,
      to_regprocedure('public.get_christmas_event_settings(integer)') AS settings_function,
      to_regprocedure('public.assign_christmas_gifts(integer)') AS assignment_function,
      to_regclass('public.christmas_gift_picks') AS picks_table,
      to_regprocedure('public.set_christmas_submissions_open(integer,boolean)') AS submissions_function`);
    if (!schema.event_table) {
      await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE TABLE public.users (id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE, status text NOT NULL);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      `);
      const membership = await readMigration("20260927010000_require_approved_gig_membership.sql");
      const memberFunction = membership.match(/CREATE FUNCTION public\.is_approved_member\(\)[\s\S]*?TO anon, authenticated, service_role;/)?.[0];
      if (!memberFunction) throw new Error("Could not read the approved membership function");
      await db.exec(memberFunction);
      await db.exec(await readMigration("20261210000000_christmas_gifts.sql"));
    }
    for (const member of members) {
      await db.query("INSERT INTO auth.users (id) VALUES ($1) ON CONFLICT DO NOTHING", [member.id]);
      await db.query("INSERT INTO public.users (id, status) VALUES ($1, $2) ON CONFLICT DO NOTHING", [member.id, member.status]);
    }
    if (!schema.settings_function) {
      await db.exec("CREATE TABLE IF NOT EXISTS public.admins (id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE)");
      for (const member of members.filter(({ admin }) => admin)) {
        await db.query("INSERT INTO public.admins (id) VALUES ($1) ON CONFLICT DO NOTHING", [member.id]);
      }
      const identities = await readMigration("20260927030000_manage_login_identities.sql");
      const adminFunction = identities.match(/CREATE OR REPLACE FUNCTION public\.is_admin\(\)[\s\S]*?TO anon, authenticated, service_role;/)?.[0];
      if (!adminFunction) throw new Error("Could not read the administrator function");
      await db.exec(adminFunction);
      await db.exec(await readMigration("20261210010000_manage_christmas_event.sql"));
    }
    if (!schema.picks_table) {
      if (!schema.assignment_function) await db.exec(await readMigration("20261211000000_admin_christmas_draw.sql"));
      await db.exec(await readMigration("20261212000000_christmas_gift_picks.sql"));
    }
    if (!schema.submissions_function) await db.exec(await readMigration("20261213000000_control_christmas_submissions.sql"));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export async function prepareChristmasAdminFixture(db) {
  const { rows: [functions] } = await db.query(`
    SELECT to_regprocedure('public.save_christmas_management_settings(integer,integer,boolean,timestamptz,timestamptz,boolean)') AS management,
      to_regprocedure('public.save_christmas_admin_gift(integer,text,text)') AS submission,
      to_regprocedure('christmas_private.require_tester()') AS tester
  `);
  if (!functions.tester) {
    // The fixture uses test accounts without the production allowlist.
    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS christmas_private;
      CREATE FUNCTION christmas_private.require_tester()
      RETURNS void LANGUAGE plpgsql STABLE SET search_path = '' AS $$
      BEGIN
        IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE insufficient_privilege; END IF;
      END;
      $$;
    `);
  }
  if (!functions.submission) await db.exec(await readMigration("20261213025000_allow_private_christmas_admin_submissions.sql"));
  if (!functions.management) await db.exec(await readMigration("20261213030000_save_christmas_management_settings.sql"));
  await db.exec(await readMigration("20261215010000_include_christmas_draw_history.sql"));
}

export function asChristmasRole(db, role, actor, operation) {
  if (!["anon", "authenticated", "service_role"].includes(role)) throw new Error("Unexpected fixture role");
  return db.transaction(async (tx) => {
    await tx.exec(`SET LOCAL ROLE ${role}`);
    await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [actor ?? ""]);
    return await operation(tx);
  });
}
