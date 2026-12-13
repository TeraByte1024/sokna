import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./helpers/load-ts.mjs";

function fixture({ admin = true, result = { data: { id: 7 }, error: null } } = {}) {
  const writes = [];
  const invalidated = [];
  const { deleteGigAction } = loadTs("app/admin/gigs/actions.ts", {
    "next/cache": { revalidatePath: (path) => invalidated.push(path) },
    "@/lib/auth-admin": { getIsAdmin: async () => admin },
    "@/lib/supabase/server": { createClient: async () => ({
      from(table) {
        return { delete: () => ({
          eq(column, id) {
            writes.push([table, column, id]);
            return { select: () => ({ maybeSingle: async () => result }) };
          },
        }) };
      },
    }) },
  });
  return { deleteGigAction, writes, invalidated };
}

test("gig removal checks admin permission and the id before attempting a write", async () => {
  const forbidden = fixture({ admin: false });
  assert.equal((await forbidden.deleteGigAction(7)).ok, false);
  assert.deepEqual(forbidden.writes, []);

  const invalid = fixture();
  assert.equal((await invalid.deleteGigAction(0)).ok, false);
  assert.deepEqual(invalid.writes, []);
});

test("gig removal deletes exactly the selected id and refreshes gig and approval pages", async () => {
  const { deleteGigAction, writes, invalidated } = fixture();
  assert.deepEqual(await deleteGigAction(7), { ok: true });
  assert.deepEqual(writes, [["gigs", "id", 7]]);
  assert.ok(invalidated.includes("/admin/gigs"));
  assert.ok(invalidated.includes("/admin/gigs/7"));
  assert.ok(invalidated.includes("/admin/approvals"));
});

test("gig removal preserves related booking records by surfacing the foreign key restriction", async () => {
  const { deleteGigAction, writes, invalidated } = fixture({ result: { data: null, error: { code: "23503" } } });
  assert.deepEqual(await deleteGigAction(7), { ok: false, error: "예매 또는 연결된 기록이 있는 공연은 삭제할 수 없습니다." });
  assert.deepEqual(writes, [["gigs", "id", 7]]);
  assert.deepEqual(invalidated, []);
});
