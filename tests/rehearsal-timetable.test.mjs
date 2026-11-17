import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { cherryBlossomMatching } from "../lib/cherry-blossom.ts";

// Resolve the app's extensionless imports while testing the actual TS target.
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/lib/")) {
      if (specifier.startsWith("@/")) return next(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
      if (/^\.\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});
const {
  buildTimetableSource, changeRoomCount, createDraft, moveEntry, placedEntries, recommendTimetable,
  restoreDraft, roomName, songLineup, timetableWarnings,
} = await import("../lib/rehearsal-timetable.ts");
hook.deregister();

const member = (id, name, part, linkedName = null) => ({ id, name, part, users: linkedName ? { name: linkedName, generation: 40 } : null });
const song = (id, session_members) => ({ id, title: `곡 ${id}`, artist: null, session_members });
function fixture(performers, rows) {
  const { people, songs } = buildTimetableSource(performers, rows);
  return {
    draft: createDraft(songs),
    songs: new Map(songs.map((s) => [s.id, s])),
    people: new Map(people.map((p) => [p.id, p])),
  };
}

test("cherry forest matching agrees with exhaustive search on every graph with six vertices", () => {
  function largest(graph, available) {
    if (!available.length) return 0;
    const [a, ...others] = available;
    let maximum = largest(graph, others);
    for (const b of others) {
      if (graph[a].includes(b)) maximum = Math.max(maximum, 1 + largest(graph, others.filter((v) => v !== b)));
    }
    return maximum;
  }
  const vertices = [0, 1, 2, 3, 4, 5];
  const edges = vertices.flatMap((a) => vertices.slice(a + 1).map((b) => [a, b]));
  for (let mask = 0; mask < 2 ** edges.length; mask++) {
    const graph = vertices.map(() => []);
    edges.forEach(([a, b], bit) => {
      if (mask & (1 << bit)) {
        graph[a].push(b);
        graph[b].push(a);
      }
    });
    const match = cherryBlossomMatching(graph);
    assert.equal(match.filter((b, a) => a < b).length, largest(graph, vertices));
    match.forEach((b, a) => {
      if (b >= 0) {
        assert.equal(match[b], a);
        assert.ok(graph[a].includes(b));
      }
    });
  }
});

test("roster aliases and parts resolve a legacy assignment only when unambiguous", () => {
  const { songs, people } = fixture([
    member(1, "오래된 이름", "기타", "동명이인"),
    member(2, "동명이인", "건반"),
  ], [
    song(1, "동명이인(키보드), 오래된 이름(기타), 동명이인(드럼)"),
  ]);
  const entry = { replacements: [null, null, null] };
  const lineup = songLineup(entry, songs.get(1), people);
  assert.deepEqual(lineup.map(({ id }) => id), [2, 1, null]);
  assert.equal(lineup[1].name, "동명이인");
  assert.notEqual(people.get(1).label, people.get(2).label);
});

test("warnings use the active substitute and full half-open performance intervals", () => {
  const { draft, people, songs } = fixture([
    member(1, "가수", "보컬"), member(2, "대타", "보컬"),
  ], [
    song(1, "가수(보컬)"), song(2, "대타(보컬)"), song(3, "가수(보컬)"),
  ]);
  const [first, second, third] = draft.rooms[0];
  const d = { ...draft, mode: 2, rooms: [[{ ...first, replacements: [2] }, third], [{ ...second, start: 790 }]] };
  d.attendance = { 1: { absent: true, arrive: null, leave: null }, 2: { absent: false, arrive: 785, leave: 800 } };
  const warnings = timetableWarnings(d, songs, people).bySong;
  assert.match(warnings.get(1).join(" "), /도착 전 시작.*양쪽 방 중복 배정/);
  assert.match(warnings.get(2).join(" "), /퇴장 후 종료.*양쪽 방 중복 배정/);
  assert.deepEqual(warnings.get(3), ["가수: 불참"]);
  d.rooms[1][0].start = 795;
  const boundary = timetableWarnings(d, songs, people).bySong;
  assert.doesNotMatch(boundary.get(1).join(" "), /중복/);
  assert.deepEqual(songLineup(d.rooms[0][0], songs.get(1), people), [{ part: "보컬", id: 2, name: "대타", substitute: true }]);
});

test("cell warnings target the affected time and session slots without flagging the rest of the row", () => {
  const { draft, people, songs } = fixture([
    member(1, "가", "보컬"), member(2, "나", "기타"), member(3, "다", "드럼"),
  ], [
    song(1, "가(보컬), 나(기타)"), song(2, "다(드럼)"), song(3, "나(기타)"),
    song(4, '[{"sessionName":"건반","members":[]}]'),
  ]);
  const [first, second, third, fourth] = draft.rooms[0];
  const placed = {
    ...draft,
    mode: 2,
    rooms: [[first, { ...second, start: 790 }, fourth], [third]],
    attendance: { 1: { absent: true, arrive: null, leave: null } },
  };
  const { byCell } = timetableWarnings(placed, songs, people);
  assert.deepEqual([...byCell.get(1).keys()], [0, 1, "time"]);
  assert.match(byCell.get(1).get(0).join(" "), /가: 불참/);
  assert.match(byCell.get(1).get(1).join(" "), /나: 양쪽 방 중복 배정/);
  assert.match(byCell.get(1).get("time").join(" "), /같은 방 시간 겹침/);
  assert.deepEqual([...byCell.get(2).keys()], ["time"]);
  assert.deepEqual([...byCell.get(3).keys()], [0]);
  assert.deepEqual(byCell.get(4).get(0), ["건반: 미배정"]);
});

test("moving a song keeps the manual slot time in its room and one-room mode keeps every song", () => {
  const { draft, songs, people } = fixture([], [song(1, null), song(2, null), song(3, null)]);
  draft.rooms[0][0].start = 820;
  const moved = moveEntry(draft, 0, 2, 0, 0);
  assert.deepEqual(placedEntries(moved).map(({ id, start }) => [id, start]), [[3, 820], [1, 835], [2, 850]]);
  const two = moveEntry(changeRoomCount(moved, 2), 0, 2, 1, 0);
  const merged = changeRoomCount(two, 1);
  assert.deepEqual(placedEntries(merged).map(({ id, start }) => [id, start]), [[2, 780], [3, 795], [1, 810]]);
  assert.deepEqual(restoreDraft(merged, songs, people), merged);
  assert.equal(restoreDraft({ ...merged, rooms: [[...merged.rooms[0], merged.rooms[0][0]], []] }, songs, people), null);
});

test("existing drafts restore their arrangement before venue and room names were added", () => {
  const { draft, songs, people } = fixture([member(1, "가", "기타")], [song(1, "가(기타)"), song(2, null)]);
  const twoRooms = moveEntry(changeRoomCount(draft, 2), 0, 1, 1, 0);
  const { date, start, mode, rooms } = twoRooms;
  const attendance = { 1: { arrive: 800, leave: null, absent: false } };
  const restored = restoreDraft({ date, start, mode, rooms, attendance }, songs, people);
  assert.deepEqual(restored, { ...twoRooms, attendance });
  assert.equal(roomName(restored, 1), "2번 방");

  const named = restoreDraft({ ...restored, venue: " 합주실 ", roomNames: ["S룸", " B룸 "] }, songs, people);
  assert.equal(named.venue, "합주실");
  assert.equal(roomName(named, 0), "S룸");
  assert.equal(roomName(changeRoomCount(changeRoomCount(named, 1), 2), 1), "B룸");
});

test("recommendation does not greedily consume a pair needed for a larger matching", () => {
  // Edges 1–2, 1–3, 2–4. Choosing 1–2 first leaves songs 3 and 4 unpaired.
  const { draft, people, songs } = fixture([
    member(1, "가", "기타"), member(2, "나", "드럼"), member(3, "다", "베이스"),
  ], [
    song(1, "가(기타)"), song(2, "나(드럼)"), song(3, "나(드럼), 다(베이스)"), song(4, "가(기타), 다(베이스)"),
  ]);
  const result = recommendTimetable(draft, songs, people);
  assert.equal(result.warnings, 0);
  assert.equal(result.pairs, 2);
  assert.equal(result.end, 810);
  assert.deepEqual(placedEntries(result.draft).filter((e) => e.start === 780).map((e) => e.id).sort(), [1, 3]);
});

test("recommendation puts an early departure before a late arrival and preserves replacements", () => {
  const { draft, people, songs } = fixture([
    member(1, "늦참", "보컬"), member(2, "조퇴", "드럼"), member(3, "대타", "베이스"), member(4, "불참", "베이스"),
  ], [
    song(1, "늦참(보컬)"), song(2, "조퇴(드럼)"), song(3, "불참(베이스)"),
  ]);
  draft.rooms[0][2].replacements[0] = 3;
  draft.attendance = {
    1: { absent: false, arrive: 810, leave: null },
    2: { absent: false, arrive: null, leave: 795 },
    4: { absent: true, arrive: null, leave: null },
  };
  const result = recommendTimetable(draft, songs, people);
  assert.equal(result.warnings, 0);
  assert.equal(result.pairs, 1);
  assert.deepEqual(placedEntries(result.draft).filter((e) => e.id !== 3).map(({ id, start }) => [id, start]), [[2, 780], [1, 810]]);
  assert.deepEqual(placedEntries(result.draft).find((e) => e.id === 3).replacements, [3]);
  assert.deepEqual(restoreDraft(result.draft, songs, people), result.draft);
});
