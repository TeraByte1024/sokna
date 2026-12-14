import { spawn } from "node:child_process";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { asChristmasRole, members, openChristmasDatabase, prepareChristmasAdminFixture } from "../tests/fixtures/christmas-db.mjs";
import { loadTs } from "../tests/helpers/load-ts.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const sitePort = Number(process.env.SOKNA_CHRISTMAS_SITE_PORT ?? 3085);
const apiPort = Number(process.env.SOKNA_CHRISTMAS_API_PORT ?? 55493);
const apiUrl = `http://127.0.0.1:${apiPort}`;
const dbDir = path.resolve(root, process.env.SOKNA_CHRISTMAS_DB_DIR ?? "scratch/christmas-db-2026");
const password = "Christmas-local-2026!";
const secret = randomBytes(32);
const { CHRISTMAS_EVENT_PATH } = loadTs("lib/holiday-preview.ts");
const { documents } = loadTs("lib/legal-consent.ts", { "server-only": {} }).currentLegalDocuments();
const consentRows = documents.map(({ kind, postedOn, hash }) => ({
  document_kind: kind, document_version: postedOn, document_hash: hash,
}));
const rpcSql = new Map([
  ["get_christmas_gift_state", ["SELECT public.get_christmas_gift_state($1) AS data", ["p_year"]]],
  ["save_christmas_gift", ["SELECT public.save_christmas_gift($1, $2, $3) AS data", ["p_year", "p_video_id", "p_message"]]],
  ["get_christmas_admin_gift_state", ["SELECT public.get_christmas_admin_gift_state($1) AS data", ["p_year"]]],
  ["save_christmas_admin_gift", ["SELECT public.save_christmas_admin_gift($1, $2, $3) AS data", ["p_year", "p_video_id", "p_message"]]],
  ["get_christmas_draw_status", ["SELECT public.get_christmas_draw_status($1) AS data", ["p_year"]]],
  ["pick_christmas_gift", ["SELECT public.pick_christmas_gift($1) AS data", ["p_year"]]],
  ["reset_christmas_draw", ["SELECT public.reset_christmas_draw($1) AS data", ["p_year"]]],
  ["get_christmas_event_visibility", ["SELECT public.get_christmas_event_visibility($1) AS data", ["p_year"]]],
  ["get_christmas_active_year", ["SELECT public.get_christmas_active_year() AS data", []]],
  ["get_christmas_event_years", ["SELECT public.get_christmas_event_years() AS data", []]],
  ["get_christmas_event_settings", ["SELECT public.get_christmas_event_settings($1) AS data", ["p_year"]]],
  ["save_christmas_management_settings", [
    "SELECT public.save_christmas_management_settings($1, $2, $3, $4, $5, $6) AS data",
    ["p_expected_year", "p_year", "p_enabled", "p_event_starts_at", "p_event_ends_at", "p_submissions_open"],
  ]],
]);

function authUser(member) {
  return {
    id: member.id, email: member.email, aud: "authenticated", role: "authenticated",
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { full_name: member.name },
    created_at: "2026-12-01T00:00:00Z",
  };
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sign = (value) => createHmac("sha256", secret).update(value).digest("base64url");

function makeSession(member) {
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + 3_600;
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ ...authUser(member), sub: member.id, iat: now, exp: expiresAt })}`;
  return { access_token: `${token}.${sign(token)}`, refresh_token: `${token}.${sign(token)}`, token_type: "bearer", expires_in: 3_600, expires_at: expiresAt, user: authUser(member) };
}

function authenticate(token) {
  const [header, payload, signature] = token?.split(".") ?? [];
  if (!header || !payload || !signature) return null;
  const expected = Buffer.from(sign(`${header}.${payload}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return claims.exp * 1000 > Date.now() ? members.find(({ id }) => id === claims.sub) : null;
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) throw new Error("Fixture request is too large");
  }
  return JSON.parse(body || "{}");
}

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

await mkdir(path.dirname(dbDir), { recursive: true });
const db = await openChristmasDatabase(dbDir).catch((error) => {
  if (error.code === "ERR_MODULE_NOT_FOUND") console.error("Install @electric-sql/pglite or set PGLITE_MODULE_PATH before running the local fixture.");
  throw error;
});
try {
  await prepareChristmasAdminFixture(db);
  await db.exec(`CREATE SCHEMA IF NOT EXISTS christmas_local;
    CREATE TABLE IF NOT EXISTS christmas_local.launch_initialized (id boolean PRIMARY KEY DEFAULT true CHECK(id))`);
  const { rows: [lifecycle] } = await db.query(`SELECT EXISTS (SELECT 1 FROM christmas_local.launch_initialized) AS launched,
    enabled OR event_starts_at IS NOT NULL OR event_ends_at IS NOT NULL AS configured
    FROM public.christmas_gift_events WHERE year = 2026`);
  if (!lifecycle.launched && !lifecycle.configured) {
    await db.query("UPDATE public.christmas_gift_events SET enabled = true WHERE year = 2026");
  }
  await db.exec("INSERT INTO christmas_local.launch_initialized DEFAULT VALUES ON CONFLICT DO NOTHING");
  for (const [index, id, message] of [
    [1, "E8gmARGvPlI", "올해도 수고 많았어요. 따뜻한 연말 보내세요!"],
    [2, "yXQViqx6GMY", "내년에도 좋은 음악과 함께해요. 메리 크리스마스!"],
  ]) {
    await db.query("INSERT INTO public.christmas_gift_entries (year, author_id, video_id, message) VALUES (2026, $1, $2, $3) ON CONFLICT DO NOTHING", [members[index].id, id, message]);
  }
} catch (error) {
  await db.close();
  throw error;
}

const api = createServer(async (request, response) => {
  const url = new URL(request.url, apiUrl);
  const origin = request.headers.origin;
  if (origin === `http://127.0.0.1:${sitePort}` || origin === `http://localhost:${sitePort}`) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Headers", request.headers["access-control-request-headers"] ?? "authorization, content-type");
    response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
    response.setHeader("Access-Control-Expose-Headers", "Content-Range");
  }
  if (request.method === "OPTIONS") return response.writeHead(204).end();

  try {
    const member = authenticate(request.headers.authorization?.replace(/^Bearer /i, ""));
    if (url.pathname === "/auth/v1/token" && request.method === "POST") {
      const body = await readBody(request);
      const account = url.searchParams.get("grant_type") === "refresh_token"
        ? authenticate(body.refresh_token)
        : members.find((candidate) => candidate.email === body.email && body.password === password);
      return account ? json(response, 200, makeSession(account)) : json(response, 400, { msg: "Invalid login credentials" });
    }
    if (url.pathname === "/auth/v1/user") {
      return member ? json(response, 200, authUser(member)) : json(response, 401, { msg: "Auth session missing" });
    }
    if (url.pathname === "/auth/v1/logout") return response.writeHead(204).end();

    const rpc = rpcSql.get(url.pathname.replace(/^\/rest\/v1\/rpc\//, ""));
    if (rpc && request.method === "POST") {
      const [sql, keys] = rpc;
      const body = await readBody(request);
      const result = await asChristmasRole(db, member ? "authenticated" : "anon", member?.id,
        (tx) => tx.query(sql, keys.map((key) => body[key] ?? null)));
      return json(response, 200, result.rows[0].data);
    }

    if (url.pathname === "/rest/v1/users" && member && url.searchParams.get("id") === `eq.${member.id}`) {
      const profile = { id: member.id, name: member.name, status: member.status, generation: 40, part: "보컬", marketing_opt_in: false };
      return json(response, 200, request.headers.accept?.includes("vnd.pgrst.object") ? profile : [profile]);
    }
    if (url.pathname === "/rest/v1/admins" && member?.admin && url.searchParams.get("id") === `eq.${member.id}`) {
      const profile = { id: member.id };
      return json(response, 200, request.headers.accept?.includes("vnd.pgrst.object") ? profile : [profile]);
    }
    if (url.pathname === "/rest/v1/user_legal_consents" && member && url.searchParams.get("user_id") === `eq.${member.id}`) {
      return json(response, 200, consentRows);
    }
    if (url.pathname.startsWith("/rest/v1/") && ["GET", "HEAD"].includes(request.method)) {
      if (request.headers.accept?.includes("vnd.pgrst.object")) return json(response, 406, { code: "PGRST116", details: "The result contains 0 rows" });
      response.setHeader("Content-Range", "*/0");
      return json(response, 200, []);
    }
    return json(response, 404, { message: "Unavailable in the Christmas fixture" });
  } catch (error) {
    return json(response, error.code === "42501" ? 403 : 400, { code: error.code, message: error.message });
  }
});

try {
  await new Promise((resolve, reject) => api.once("error", reject).listen(apiPort, "127.0.0.1", resolve));
} catch (error) {
  await db.close();
  throw error;
}

const next = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", String(sitePort), ...process.argv.slice(2)], {
  cwd: root, windowsHide: true, stdio: "inherit",
  env: {
    ...process.env,
    SOKNA_HOLIDAY_PREVIEW: "1",
    NEXT_PUBLIC_SUPABASE_URL: apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "christmas-fixture",
    NEXT_PUBLIC_SUPABASE_ADMINS_TABLE: "admins",
    SUPABASE_SECRET_KEY: "christmas-fixture",
    NEXT_PUBLIC_FIREBASE_API_KEY: "",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "",
    NEXT_PUBLIC_FIREBASE_APP_ID: "",
    FIREBASE_PRIVATE_KEY: "",
    FIREBASE_CLIENT_EMAIL: "",
  },
});

console.log(`Christmas event http://127.0.0.1:${sitePort}${CHRISTMAS_EVENT_PATH}`);
console.log(`Local account member-a@example.test / ${password}`);
console.log(`Local admin admin@example.test / ${password}`);

for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => next.kill());
next.on("error", (error) => { console.error(error); process.exitCode = 1; api.close(); void db.close(); });
next.once("exit", async (code) => {
  api.close();
  await db.close();
  process.exitCode = code ?? 0;
});
