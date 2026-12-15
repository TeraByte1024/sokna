import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { asChristmasRole, members, openChristmasDatabase, prepareChristmasAdminFixture } from "./fixtures/christmas-db.mjs";

const db = await openChristmasDatabase();
const [a, b, c, pending, late, admin] = members.map(({ id }) => id);
const memberState = (id, role = "authenticated", year = 2026) => yearRpc("get_christmas_gift_state", id, role, year);
const drawStatus = (id = admin, role = "authenticated", year = 2026) => yearRpc("get_christmas_draw_status", id, role, year);
const pick = (id = admin, role = "authenticated", year = 2026) => yearRpc("pick_christmas_gift", id, role, year);
const reset = (id = admin, role = "authenticated") => yearRpc("reset_christmas_draw", id, role);
const adminSettings = (id, role = "authenticated") => yearRpc("get_christmas_event_settings", id, role);
const visibility = () => yearRpc("get_christmas_event_visibility", null, "anon");
const activeYear = () => rpc("anon", null, "SELECT public.get_christmas_active_year() AS result");
const save = (id, video, message, year = 2026) => rpc("authenticated", id, "SELECT public.save_christmas_gift($1, $2, $3) AS result", [year, video, message]);
const configure = (id, enabled, starts = null, ends = null, year = 2026) => rpc("authenticated", id,
  "SELECT public.update_christmas_event_settings($1, $2, $3, $4) AS result", [year, enabled, starts, ends]);
const setSubmissions = (id, open, year = 2026, role = "authenticated") => rpc(role, id,
  "SELECT public.set_christmas_submissions_open($1, $2) AS result", [year, open]);
const manageYear = (id, year, activate) => rpc("authenticated", id,
  "SELECT public.manage_christmas_event_year($1, $2) AS result", [year, activate]);
const exhausted = (error) => error.code === "P0001" && error.message === "no_gift_available";
const closed = { code: "P0001", message: "submissions_closed" };

function yearRpc(name, actor, role, year = 2026) {
  return rpc(role, actor, `SELECT public.${name}($1) AS result`, [year]);
}

function rpc(role, actor, sql, args = []) {
  return asChristmasRole(db, role, actor, async (tx) => (await tx.query(sql, args)).rows[0].result);
}

try {
  assert.equal(await visibility(), false);
  assert.equal(await activeYear(), null);
  assert.deepEqual(await adminSettings(admin), { enabled: false, visibleNow: false, eventStartsAt: null, eventEndsAt: null, submissionsOpen: true });
  await assert.rejects(adminSettings(a), { code: "42501" });
  await assert.rejects(adminSettings(null, "anon"), { code: "42501" });
  await assert.rejects(configure(a, true), { code: "42501" });
  await assert.rejects(setSubmissions(a, false), { code: "42501" });
  await assert.rejects(setSubmissions(admin, false, 2026, "service_role"), { code: "42501" });
  await assert.rejects(setSubmissions(null, false, 2026, "anon"), { code: "42501" });
  await assert.rejects(manageYear(a, 2027, false), { code: "42501" });
  await assert.rejects(rpc("authenticated", a, "SELECT public.get_christmas_event_years() AS result"), { code: "42501" });
  await assert.rejects(memberState(a), { code: "P0002" });
  await assert.rejects(memberState(null, "anon"), { code: "42501" });
  await assert.rejects(memberState(a, "service_role"), { code: "42501" });
  await assert.rejects(memberState(pending), { code: "42501" });
  await assert.rejects(save(pending, "dQw4w9WgXcQ", "member only"), { code: "42501" });
  for (const action of [drawStatus, pick, reset]) {
    await assert.rejects(action(a), { code: "42501" });
    await assert.rejects(action(pending), { code: "42501" });
    await assert.rejects(action(admin, "service_role"), { code: "42501" });
    await assert.rejects(action(null, "anon"), { code: "42501" });
  }
  for (const oldRpc of ["draw_christmas_gift", "assign_christmas_gifts", "christmas_draw_pool"]) {
    await assert.rejects(yearRpc(oldRpc, admin, "authenticated"), { code: "42883" });
  }
  for (const role of ["anon", "authenticated", "service_role"]) {
    for (const table of ["christmas_gift_events", "christmas_gift_entries", "christmas_gift_draws", "christmas_gift_picks"]) {
      await assert.rejects(asChristmasRole(db, role, admin, (tx) => tx.query(`SELECT * FROM public.${table}`)), { code: "42501" });
    }
    await assert.rejects(asChristmasRole(db, role, admin, (tx) => tx.query("DELETE FROM public.christmas_gift_picks")), { code: "42501" });
  }

  assert.deepEqual(await drawStatus(), { drawn: 0, remaining: 0, latestPick: null });
  await assert.rejects(pick(), exhausted);
  await configure(admin, true);
  assert.equal(await activeYear(), 2026);
  await assert.rejects(save(a, "broken", "test"), { code: "23514" });
  await assert.rejects(save(a, "dQw4w9WgXcQ", "x".repeat(501)), { code: "23514" });
  assert.deepEqual((await save(a, "dQw4w9WgXcQ", "  a private message ")).entry, {
    videoId: "dQw4w9WgXcQ", message: "a private message",
  });
  await save(a, "dQw4w9WgXcQ", "a revised message");
  assert.deepEqual(await memberState(b), { entry: null, eventEndsAt: null, submissionsOpen: true });
  assert.equal((await setSubmissions(admin, false)).submissionsOpen, false);
  assert.equal(await activeYear(), 2026);
  await assert.rejects(save(a, "abcdefghijk", "blocked edit"), closed);
  await assert.rejects(save(b, "E8gmARGvPlI", "blocked entry"), closed);
  assert.equal((await memberState(a)).entry.message, "a revised message");
  assert.equal((await memberState(b)).submissionsOpen, false);
  await db.query(`INSERT INTO public.christmas_gift_draws (year, recipient_id, author_id, video_id, message)
    VALUES (2026, $1, $2, 'dQw4w9WgXcQ', 'legacy assignment')`, [b, a]);

  const past = new Date(Date.now() - 3_600_000).toISOString();
  const earlier = new Date(Date.now() - 7_200_000).toISOString();
  const future = new Date(Date.now() + 3_600_000).toISOString();
  assert.equal((await configure(admin, true, earlier, past)).visibleNow, false);
  assert.equal(await visibility(), false);
  await assert.rejects(memberState(b), { code: "P0002" });
  await assert.rejects(save(a, "dQw4w9WgXcQ", "closed"), { code: "P0002" });
  await assert.rejects(configure(admin, true, future, past), { code: "23514" });
  const first = await pick();
  assert.deepEqual(first, { drawn: 1, remaining: 0, latestPick: { position: 1, videoId: "dQw4w9WgXcQ", message: "a revised message" } });

  assert.equal((await configure(admin, true, past, future)).submissionsOpen, false);
  assert.equal((await setSubmissions(admin, true)).submissionsOpen, true);
  await save(a, "abcdefghijk", "edited after pick");
  assert.equal((await drawStatus()).latestPick.message, "a revised message");
  assert.deepEqual((await memberState(a)).entry, { videoId: "abcdefghijk", message: "edited after pick" });
  assert.equal((await memberState(b)).entry, null);
  await save(b, "E8gmARGvPlI", "b message");
  await save(c, "E8gmARGvPlI", "c message for the same song");
  await save(late, "lmnopqrstuv", "late entry");
  await db.query("UPDATE public.users SET status = 'pending' WHERE id = $1", [late]);
  await configure(admin, false);

  const attempts = await Promise.allSettled([pick(), pick(), pick()]);
  assert.equal(attempts.filter(({ status }) => status === "rejected").length, 1);
  assert.equal(exhausted(attempts.find(({ status }) => status === "rejected").reason), true);
  const picks = attempts.filter(({ status }) => status === "fulfilled").map(({ value }) => value.latestPick);
  assert.deepEqual(picks.map(({ position }) => position).sort(), [2, 3]);
  assert.deepEqual(picks.map(({ message }) => message).sort(), ["b message", "c message for the same song"]);
  assert.equal((await drawStatus()).remaining, 0);
  await assert.rejects(pick(), exhausted);
  await db.query("UPDATE public.users SET status = 'approved' WHERE id = $1", [late]);
  assert.equal((await pick()).latestPick.videoId, "lmnopqrstuv");

  assert.deepEqual(await reset(), { drawn: 0, remaining: 4, latestPick: null });
  assert.deepEqual(await reset(), await drawStatus());
  assert.equal((await db.query("SELECT count(*)::int AS count FROM public.christmas_gift_draws")).rows[0].count, 1);
  const newRound = await Promise.all([pick(), pick(), pick(), pick()]);
  assert.deepEqual(newRound.map(({ latestPick }) => latestPick.position).sort(), [1, 2, 3, 4]);
  assert.equal(newRound.find(({ latestPick }) => latestPick.videoId === "abcdefghijk").latestPick.message, "edited after pick");
  await assert.rejects(manageYear(admin, 2027, true), { code: "P0002" });
  assert.deepEqual(await manageYear(admin, 2027, false), { activeYear: 2026, years: [2027, 2026] });
  assert.equal((await configure(admin, true, null, null, 2027)).visibleNow, false);
  assert.deepEqual(await manageYear(admin, 2027, true), { activeYear: 2027, years: [2027, 2026] });
  assert.equal(await activeYear(), 2027);
  await assert.rejects(memberState(a), { code: "P0002" });
  await assert.rejects(save(a, "abcdefghijk", "stale form"), { code: "P0002" });
  assert.deepEqual(await memberState(a, "authenticated", 2027), { entry: null, eventEndsAt: null, submissionsOpen: true });
  await save(a, "wxyz1234567", "2027 entry", 2027);
  assert.equal((await pick(admin, "authenticated", 2027)).latestPick.message, "2027 entry");
  assert.equal((await drawStatus()).drawn, 4);
  await setSubmissions(admin, false, 2027);
  await manageYear(admin, 2026, true);
  await configure(admin, true);
  assert.equal((await memberState(a)).entry.message, "edited after pick");
  assert.equal((await memberState(a)).submissionsOpen, true);
  await assert.rejects(memberState(a, "authenticated", 2027), { code: "P0002" });
  assert.equal((await drawStatus(admin, "authenticated", 2027)).drawn, 1);
  await db.query("DELETE FROM auth.users WHERE id = $1", [b]);
  assert.equal((await drawStatus()).drawn, 3);
  console.log("Christmas SQL passed: administrator-only controls, closing registrations and edits, per-year submissions and draws, and rejection of stale forms.");

  const privateMigration = new URL("../supabase/migrations/20261213010000_require_christmas_private_test_access.sql", import.meta.url);
  await db.exec(await readFile(privateMigration, "utf8"));
  const canTest = (id) => rpc("authenticated", id, "SELECT public.can_access_christmas_private_test() AS result");
  assert.equal(await canTest(admin), false);
  await assert.rejects(drawStatus(), { code: "42501" });
  await db.query("INSERT INTO christmas_private.testers (user_id) VALUES ($1), ($2)", [a, admin]);
  assert.equal(await canTest(a), false);
  assert.equal(await canTest(admin), true);

  const protectedOperations = [
    "get_christmas_active_year()", "get_christmas_event_visibility(2026)", "get_christmas_gift_state(2026)",
    "save_christmas_gift(2026, 'dQw4w9WgXcQ', 'unauthorized')", "get_christmas_event_years()",
    "manage_christmas_event_year(2026, true)", "get_christmas_event_settings(2026)",
    "update_christmas_event_settings(2026, false, NULL, NULL)", "set_christmas_submissions_open(2026, false)",
    "get_christmas_draw_status(2026)", "pick_christmas_gift(2026)", "reset_christmas_draw(2026)",
  ];
  for (const [role, id] of [["anon", null], ["authenticated", a], ["service_role", admin]]) {
    for (const operation of protectedOperations) {
      await assert.rejects(rpc(role, id, `SELECT public.${operation} AS result`), { code: "42501" });
      await assert.rejects(rpc(role, id, `SELECT christmas_private.${operation} AS result`), { code: "42501" });
    }
  }
  await assert.rejects(rpc("authenticated", admin, "SELECT christmas_private.get_christmas_active_year() AS result"), { code: "42501" });
  await assert.rejects(asChristmasRole(db, "authenticated", admin, (tx) => tx.query("SELECT * FROM christmas_private.testers")), { code: "42501" });
  assert.equal(await rpc("authenticated", admin, "SELECT public.get_christmas_active_year() AS result"), 2026);
  assert.equal((await save(admin, "dQw4w9WgXcQ", "private smoke test")).entry.message, "private smoke test");
  assert.equal((await pick()).latestPick.message, "private smoke test");
  await db.query("DELETE FROM christmas_private.testers WHERE user_id = $1", [admin]);
  assert.equal(await canTest(admin), false);
  await assert.rejects(memberState(admin), { code: "42501" });
  console.log("Private Christmas SQL passed: allowlisted administrators only, anonymous and direct calls blocked.");

  await db.exec("DELETE FROM christmas_private.testers");
  await db.exec("UPDATE public.christmas_gift_events SET enabled = false WHERE active");
  const enrollment = await readFile(
    new URL("../supabase/migrations/20261213020000_allow_current_admins_to_test_christmas.sql", import.meta.url),
    "utf8",
  );
  await db.exec(enrollment);
  assert.equal(await canTest(admin), true);
  assert.equal(await canTest(a), false);
  assert.equal((await adminSettings(admin)).enabled, false);
  assert.equal(await rpc("authenticated", admin, "SELECT public.get_christmas_active_year() AS result"), null);
  await configure(admin, true);
  assert.equal(await rpc("authenticated", admin, "SELECT public.get_christmas_active_year() AS result"), 2026);
  await assert.rejects(memberState(a), { code: "42501" });
  await db.query("INSERT INTO public.admins (id) VALUES ($1)", [c]);
  assert.equal(await canTest(c), false);
  await assert.rejects(memberState(c), { code: "42501" });
  console.log("Christmas enrollment SQL passed: existing administrators are enrolled without changing event settings.");

  const saveManagement = "SELECT public.save_christmas_management_settings($1, $2, $3, $4, $5, $6) AS result";
  await prepareChristmasAdminFixture(db);
  const savedHistory = await drawStatus();
  assert.ok(savedHistory.picks.length > 1);
  assert.equal(savedHistory.picks.length, savedHistory.drawn);
  assert.deepEqual(savedHistory.picks[0], savedHistory.latestPick);
  const savedPositions = savedHistory.picks.map(({ position }) => position);
  assert.deepEqual(savedPositions, savedPositions.toSorted((a, b) => b - a));
  assert.ok(savedHistory.picks.some(({ message }) => message === "private smoke test"));
  await assert.rejects(drawStatus(a), { code: "42501" });
  await assert.rejects(drawStatus(null, "anon"), { code: "42501" });
  const saveSettings = (id, expectedYear, year, options = {}, role = "authenticated") =>
    rpc(role, id, saveManagement, [expectedYear, year, true, options.starts ?? null, options.ends ?? null, options.open ?? true]);
  await assert.rejects(saveSettings(a, 2026, 2028), { code: "42501" });
  await assert.rejects(saveSettings(admin, 2026, 2028, {}, "service_role"), { code: "42501" });
  await assert.rejects(saveSettings(null, 2026, 2028, {}, "anon"), { code: "42501" });
  assert.equal((await saveSettings(admin, 2026, 2028, { open: false })).submissionsOpen, false);
  assert.equal(await rpc("authenticated", admin, "SELECT public.get_christmas_active_year() AS result"), 2028);
  await assert.rejects(saveSettings(admin, 2026, 2029), { code: "40001" });
  await assert.rejects(save(admin, "dQw4w9WgXcQ", "stale recommendation"), { code: "P0002" });
  await assert.rejects(save(admin, "dQw4w9WgXcQ", "closed for submissions", 2028), closed);
  await assert.rejects(saveSettings(admin, 2028, 2029, { starts: future, ends: past }), { code: "23514" });
  assert.equal(await rpc("authenticated", admin, "SELECT public.get_christmas_active_year() AS result"), 2028);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM public.christmas_gift_events WHERE year = 2029")).rows[0].count, 0);
  await saveSettings(admin, 2028, 2028);
  await save(admin, "wxyz1234567", "new year recommendation", 2028);
  await saveSettings(admin, 2028, 2026);
  assert.equal((await memberState(admin)).entry.message, "private smoke test");
  assert.equal((await db.query("SELECT message FROM public.christmas_gift_entries WHERE year = 2028 AND author_id = $1", [admin])).rows[0].message, "new year recommendation");
  console.log("Christmas management SQL passed: atomic year and settings changes, stale requests, rollback, and preserved entries.");

  const adminState = "SELECT public.get_christmas_admin_gift_state($1) AS result";
  const adminSave = "SELECT public.save_christmas_admin_gift($1, $2, $3) AS result";
  const submission = [2026, "dQw4w9WgXcQ", "admin recommendation"];
  await db.query("INSERT INTO christmas_private.testers (user_id) VALUES ($1)", [pending]);
  await db.query("INSERT INTO public.admins (id) VALUES ($1)", [pending]);
  for (const [role, id] of [["anon", null], ["authenticated", a], ["authenticated", c],
    ["authenticated", pending], ["service_role", admin]]) {
    await assert.rejects(rpc(role, id, adminState, [2026]), { code: "42501" });
    await assert.rejects(rpc(role, id, adminSave, submission), { code: "42501" });
  }
  await configure(admin, false);
  await assert.rejects(memberState(admin), { code: "P0002" });
  assert.equal((await rpc("authenticated", admin, adminState, [2026])).entry.message, "private smoke test");
  assert.equal((await rpc("authenticated", admin, adminSave, submission)).entry.message, "admin recommendation");
  for (const [starts, ends] of [[future, null], [null, past]]) {
    await configure(admin, true, starts, ends);
    assert.equal(await rpc("authenticated", admin, "SELECT public.get_christmas_active_year() AS result"), null);
    const updated = [2026, "E8gmARGvPlI", "edited outside the event window"];
    assert.equal((await rpc("authenticated", admin, adminSave, updated)).entry.videoId, updated[1]);
  }
  await assert.rejects(rpc("authenticated", admin, adminState, [2028]), { code: "P0002" });
  await assert.rejects(rpc("authenticated", admin, adminSave, [2028, ...submission.slice(1)]), { code: "P0002" });
  await setSubmissions(admin, false);
  await assert.rejects(rpc("authenticated", admin, adminSave, submission), closed);
  assert.deepEqual((await rpc("authenticated", admin, adminState, [2026])).entry, {
    videoId: "E8gmARGvPlI", message: "edited outside the event window",
  });
  assert.equal((await db.query("SELECT count(*)::int AS count FROM public.christmas_gift_entries WHERE year = 2026 AND author_id = $1", [admin])).rows[0].count, 1);
  console.log("Christmas admin submissions SQL passed: private create and edit, active year, approval, and registration switch.");

  await db.exec(await readFile(new URL("../supabase/migrations/20261215000000_open_christmas_to_approved_members.sql", import.meta.url), "utf8"));
  await db.query("DELETE FROM public.admins WHERE id = $1", [pending]);
  const memberActiveYear = (id) => rpc("authenticated", id, "SELECT public.get_christmas_active_year() AS result");
  const memberVisibility = (id) => yearRpc("get_christmas_event_visibility", id, "authenticated");
  assert.equal(await memberActiveYear(a), null);
  assert.equal(await memberVisibility(a), false);
  await assert.rejects(memberState(a), { code: "P0002" });
  await assert.rejects(save(a, "dQw4w9WgXcQ", "outside the event"), { code: "P0002" });

  await configure(admin, true, past, future);
  assert.equal(await memberActiveYear(a), 2026);
  assert.equal(await memberVisibility(a), true);
  assert.equal((await memberState(a)).entry.message, "edited after pick");
  await assert.rejects(save(a, "dQw4w9WgXcQ", "closed for submissions"), closed);
  await setSubmissions(admin, true);
  assert.equal(await canTest(late), false);
  assert.equal((await save(late, "dQw4w9WgXcQ", "updated member postcard")).entry.message, "updated member postcard");
  assert.equal((await memberState(a)).entry.message, "edited after pick");
  await assert.rejects(save(late, "dQw4w9WgXcQ", "stale form", 2028), { code: "P0002" });
  await assert.rejects(saveSettings(late, 2026, 2028), { code: "42501" });
  for (const operation of protectedOperations.slice(4)) {
    await assert.rejects(rpc("authenticated", late, `SELECT public.${operation} AS result`), { code: "42501" });
  }
  for (const [role, id] of [["anon", null], ["authenticated", pending], ["service_role", a]]) {
    for (const operation of protectedOperations.slice(0, 4)) {
      await assert.rejects(rpc(role, id, `SELECT public.${operation} AS result`), { code: "42501" });
    }
  }
  await saveSettings(admin, 2026, 2028);
  assert.equal(await memberActiveYear(late), 2028);
  assert.equal((await memberState(late, "authenticated", 2028)).entry, null);
  assert.equal((await save(late, "E8gmARGvPlI", "new member postcard", 2028)).entry.message, "new member postcard");
  console.log("Christmas member launch SQL passed: eligible member edits, event and registration controls, own-entry access, and administrator-only draws.");

  const firstPick = await pick(admin, "authenticated", 2028);
  const secondPick = await pick(admin, "authenticated", 2028);
  assert.deepEqual(firstPick.picks, [firstPick.latestPick]);
  assert.deepEqual(secondPick.picks, [secondPick.latestPick, firstPick.latestPick]);
  assert.deepEqual(secondPick, await drawStatus(admin, "authenticated", 2028));
  assert.deepEqual(await yearRpc("reset_christmas_draw", admin, "authenticated", 2028), {
    drawn: 0, remaining: 2, latestPick: null, picks: [],
  });
  assert.deepEqual((await drawStatus()).picks, savedHistory.picks);
  console.log("Christmas draw history SQL passed: existing picks, latest-first order, same-year refresh, and reset isolation.");
} finally {
  await db.close();
}

const localDb = await openChristmasDatabase();
try {
  await prepareChristmasAdminFixture(localDb);
  await prepareChristmasAdminFixture(localDb);
  const saveWithoutVisibility = (actor) => asChristmasRole(localDb, "authenticated", actor, (tx) =>
    tx.query("SELECT public.save_christmas_admin_gift(2026, 'dQw4w9WgXcQ', 'local admin recommendation') AS result"));
  await assert.rejects(saveWithoutVisibility(a), { code: "42501" });
  assert.equal((await saveWithoutVisibility(admin)).rows[0].result.entry.message, "local admin recommendation");
  const settings = (actor) => asChristmasRole(localDb, "authenticated", actor, (tx) =>
    tx.query("SELECT public.save_christmas_management_settings(2026, 2027, true, NULL, NULL, false) AS result"));
  await assert.rejects(settings(a), { code: "42501" });
  assert.equal((await settings(admin)).rows[0].result.submissionsOpen, false);
  assert.equal((await asChristmasRole(localDb, "anon", null, (tx) =>
    tx.query("SELECT public.get_christmas_active_year() AS year"))).rows[0].year, 2027);
  console.log("Christmas local fixture SQL passed: administrator settings save with the existing member event access.");
} finally {
  await localDb.close();
}
