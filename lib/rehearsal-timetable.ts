import { cherryBlossomMatching } from "./cherry-blossom";
import { parseSessionSlots } from "./gig";
import { parseGigRsvpSessions } from "./gig-rsvp-sessions";

export type Person = { id: number; name: string; label: string; parts: string[] };
type Assignment = { part: string; original: string; personId: number | null };
export type Song = { id: number; title: string; artist: string; assignments: Assignment[] };
export type Room = 0 | 1;
export type Attendance = { arrive: number | null; leave: number | null; absent: boolean };
export type Entry = { id: number; duration: number; start: number | null; replacements: (number | null)[] };
export type Draft = {
  date: string;
  venue: string;
  roomNames: [string, string];
  start: number;
  mode: 1 | 2;
  rooms: [Entry[], Entry[]];
  attendance: Record<number, Attendance>;
};

type PerformerRow = {
  id: number;
  name: string | null;
  part: string | null;
  users: { name: string | null; generation: number | null } | null;
};
type SongRow = { id: number; title: string | null; artist: string | null; session_members: string | null };
const DAY = 24 * 60;
export const DEFAULT_DURATION = 15;
export const MAX_DURATION = 240;
export const MAX_VENUE_NAME = 80;
export const MAX_ROOM_NAME = 40;
export const DEFAULT_ATTENDANCE: Attendance = { arrive: null, leave: null, absent: false };

const nameKey = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function buildTimetableSource(performers: PerformerRow[], setlists: SongRow[]) {
  const names = new Map<string, Person[]>();
  const people = performers.map((row) => {
    const name = row.users?.name?.trim() || row.name?.trim() || "이름 없음";
    const parts = parseGigRsvpSessions(row.part);
    const person = { id: row.id, name, label: name, parts };
    const aliases = new Set([row.name, row.users?.name].flatMap((alias) => alias?.trim() ? [nameKey(alias)] : []));
    for (const alias of aliases) {
      names.set(alias, [...(names.get(alias) ?? []), person]);
    }
    return person;
  });
  const nameCounts = new Map<string, number>();
  for (const person of people) nameCounts.set(nameKey(person.name), (nameCounts.get(nameKey(person.name)) ?? 0) + 1);
  people.forEach((person, index) => {
    const generation = performers[index].users?.generation;
    const parts = person.parts.join(", ");
    const duplicate = (nameCounts.get(nameKey(person.name)) ?? 0) > 1;
    const details = [generation ? `${generation}기` : "", parts, duplicate ? `#${person.id}` : ""].filter(Boolean);
    person.label = details.length ? `${person.name} (${details.join(" · ")})` : person.name;
  });
  const songs: Song[] = setlists.map((row) => ({
    id: row.id,
    title: row.title?.trim() || "제목 없는 곡",
    artist: row.artist?.trim() || "",
    assignments: parseSessionSlots(row.session_members).flatMap(({ sessionName: part, members }) =>
      (members.length ? members : [""]).map((original) => {
        const candidates = names.get(nameKey(original)) ?? [];
        const byPart = candidates.filter((person) => person.parts.includes(part));
        const person = candidates.length === 1 ? candidates[0] : byPart.length === 1 ? byPart[0] : null;
        return { part, original, personId: person?.id ?? null };
      }),
    ),
  }));
  return { people: people.sort((a, b) => a.name.localeCompare(b.name, "ko")), songs };
}

export function createDraft(songs: Song[]): Draft {
  return {
    date: "",
    venue: "",
    roomNames: ["", ""],
    mode: 1,
    start: 13 * 60,
    rooms: [songs.map((song) => ({
      id: song.id, duration: DEFAULT_DURATION, start: null, replacements: song.assignments.map(() => null),
    })), []],
    attendance: {},
  };
}

export function roomName(draft: Pick<Draft, "roomNames">, room: Room): string {
  return draft.roomNames[room].trim() || `${room + 1}번 방`;
}

export function timeToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(value);
  if (!match || Number(match[1]) >= 24 || Number(match[2]) >= 60) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinute(minutes: number): string {
  const day = Math.floor(minutes / DAY);
  const clock = [Math.floor(minutes % DAY / 60), minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");
  return day === 0 ? clock : day === 1 ? `다음날 ${clock}` : `+${day}일 ${clock}`;
}

export function placedEntries(draft: Draft) {
  return draft.rooms.flatMap((entries, index) => {
    const room = index as Room;
    let cursor = draft.start;
    return entries.map((entry, index) => {
      const start = entry.start ?? cursor;
      const end = start + entry.duration;
      cursor = index === 0 ? end : Math.max(cursor, end);
      return { ...entry, start, end, room };
    });
  });
}

export type PlacedEntry = ReturnType<typeof placedEntries>[number];
export type SongMap = ReadonlyMap<number, Song>;
export type PersonMap = ReadonlyMap<number, Person>;

export function songLineup(entry: Entry, song: Song, people: PersonMap) {
  return song.assignments.map(({ part, personId, original }, index) => {
    const replacement = entry.replacements[index];
    const id = replacement ?? personId;
    const person = id === null ? undefined : people.get(id);
    return {
      part,
      id,
      name: person?.name ?? original,
      substitute: replacement != null && replacement !== personId && Boolean(original),
    };
  });
}

export type WarningCell = "time" | "song" | number;

export function timetableWarnings(draft: Draft, songs: SongMap, people: PersonMap) {
  const entries = placedEntries(draft).sort((a, b) => a.start - b.start);
  const bySong = new Map<number, string[]>();
  const byCell = new Map<number, Map<WarningCell, string[]>>();
  const add = (id: number, text: string, ...targets: WarningCell[]) => {
    bySong.set(id, [...(bySong.get(id) ?? []), text]);
    const cells = byCell.get(id) ?? new Map<WarningCell, string[]>();
    for (const cell of targets) cells.set(cell, [...(cells.get(cell) ?? []), text]);
    byCell.set(id, cells);
  };
  const assigned = entries.map((entry) => {
    const song = songs.get(entry.id)!;
    const lineup = songLineup(entry, song, people);
    if (!lineup.length) add(entry.id, "등록된 세션이 없습니다.", "song");
    if (entry.end > DAY) add(entry.id, "곡 종료 시각이 자정을 넘습니다.", "time");
    const indices = new Map<number, number[]>();
    lineup.forEach((slot, index) => {
      if (slot.id === null) {
        add(entry.id, slot.name ? `${slot.part} · ${slot.name}: 공연자 확인 필요` : `${slot.part}: 미배정`, index);
      } else {
        indices.set(slot.id, [...(indices.get(slot.id) ?? []), index]);
      }
    });
    for (const [id, slots] of indices) {
      const window = draft.attendance[id];
      if (!window) continue;
      const name = people.get(id)?.name;
      if (window.absent) {
        add(entry.id, `${name}: 불참`, ...slots);
      } else {
        if (window.arrive !== null && entry.start < window.arrive) add(entry.id, `${name}: ${formatMinute(window.arrive)} 도착 전 시작`, ...slots);
        if (window.leave !== null && entry.end > window.leave) add(entry.id, `${name}: ${formatMinute(window.leave)} 퇴장 후 종료`, ...slots);
      }
    }
    return indices;
  });

  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    for (let j = i + 1; j < entries.length && entries[j].start < a.end; j++) {
      const b = entries[j];
      if (a.room === b.room) {
        add(a.id, `${songs.get(b.id)?.title} · 같은 방 시간 겹침`, "time");
        add(b.id, `${songs.get(a.id)?.title} · 같은 방 시간 겹침`, "time");
        continue;
      }
      const shared = [...assigned[i].keys()].filter((id) => assigned[j].has(id));
      if (shared.length) {
        const reason = `${shared.map((id) => people.get(id)?.name).join(", ")}: 양쪽 방 중복 배정`;
        add(a.id, `${songs.get(b.id)?.title} · ${reason}`, ...shared.flatMap((id) => assigned[i].get(id)!));
        add(b.id, `${songs.get(a.id)?.title} · ${reason}`, ...shared.flatMap((id) => assigned[j].get(id)!));
      }
    }
  }
  const count = [...bySong.values()].reduce((sum, warnings) => sum + warnings.length, 0);
  return { bySong, byCell, count };
}

export function changeRoomCount(draft: Draft, mode: 1 | 2): Draft {
  if (mode === draft.mode) return draft;
  if (mode === 2) return { ...draft, mode };
  if (!draft.rooms[1].length) return { ...draft, mode };
  const entries = placedEntries(draft).sort((a, b) => a.start - b.start || a.room - b.room)
    .map(({ id, duration, replacements }) => ({ id, duration, replacements, start: null }));
  return { ...draft, mode, rooms: [entries, []] };
}

export function moveEntry(draft: Draft, from: Room, fromIndex: number, to: Room, toIndex: number): Draft {
  if (from === to && fromIndex === toIndex) return draft;
  if (to >= draft.mode || !draft.rooms[from][fromIndex]) return draft;
  const rooms: Draft["rooms"] = [[...draft.rooms[0]], [...draft.rooms[1]]];
  const [entry] = rooms[from].splice(fromIndex, 1);
  rooms[to].splice(toIndex, 0, entry);
  const keepTimes = (room: Room) => rooms[room].map((item, index) => {
    // Moving across rooms keeps the times of existing songs in each room.
    const start = from === to ? draft.rooms[room][index].start : item === entry ? null : item.start;
    return item.start === start ? item : { ...item, start };
  });
  return { ...draft, rooms: [keepTimes(0), keepTimes(1)] };
}

function isMinute(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < DAY;
}

export function restoreDraft(data: unknown, songs: SongMap, people: PersonMap): Draft | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Draft;
  if ((d.mode !== 1 && d.mode !== 2) || !isMinute(d.start) || typeof d.date !== "string" ||
    (d.date !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) ||
    !Array.isArray(d.rooms) || d.rooms.length !== 2 || !d.rooms.every(Array.isArray) ||
    (d.mode === 1 && d.rooms[1].length) || !d.attendance || typeof d.attendance !== "object" || Array.isArray(d.attendance)) return null;
  const ids = new Set<number>();
  for (const entry of d.rooms.flat()) {
    if (!entry || !songs.has(entry.id) || ids.has(entry.id) ||
      !Number.isInteger(entry.duration) || entry.duration < 1 || entry.duration > MAX_DURATION ||
      (entry.start !== null && (!Number.isInteger(entry.start) || entry.start < 0 || entry.start >= DAY + MAX_DURATION * songs.size)) ||
      !Array.isArray(entry.replacements) ||
      entry.replacements.length !== songs.get(entry.id)?.assignments.length ||
      entry.replacements.some((id) => id !== null && !people.has(id))) return null;
    ids.add(entry.id);
  }
  if (ids.size !== songs.size) return null;
  for (const [id, attendance] of Object.entries(d.attendance)) {
    if (!people.has(Number(id)) || !attendance || typeof attendance.absent !== "boolean" ||
      (attendance.arrive !== null && !isMinute(attendance.arrive)) ||
      (attendance.leave !== null && !isMinute(attendance.leave))) return null;
  }
  const cleanName = (name: unknown, max: number) => typeof name === "string" ? name.trim().slice(0, max) : "";
  const savedRooms: unknown[] = Array.isArray(d.roomNames) ? d.roomNames : [];
  return {
    ...d,
    venue: cleanName(d.venue, MAX_VENUE_NAME),
    roomNames: [cleanName(savedRooms[0], MAX_ROOM_NAME), cleanName(savedRooms[1], MAX_ROOM_NAME)],
  };
}

type Job = {
  entry: Entry; ids: Set<number>; index: number; ready: number; latest: number; pairable: boolean;
};
type Round = { jobs: Job[]; ready: number; latest: number; duration: number; index: number };
const round = (...jobs: Job[]): Round => ({
  jobs,
  ready: Math.max(...jobs.map((job) => job.ready)),
  latest: Math.min(...jobs.map((job) => job.latest)),
  duration: Math.max(...jobs.map((job) => job.entry.duration)),
  index: Math.min(...jobs.map((job) => job.index)),
});

export function recommendTimetable(draft: Draft, songs: SongMap, people: PersonMap) {
  const jobs: Job[] = placedEntries(draft).sort((a, b) => a.start - b.start || a.room - b.room)
    .map(({ id, duration, replacements }, index) => {
      const entry = { id, duration, replacements, start: null };
      const lineup = songLineup(entry, songs.get(id)!, people);
      const ids = new Set(lineup.flatMap((slot) => slot.id === null ? [] : [slot.id]));
      let ready = draft.start;
      let latest = DAY - duration;
      let pairable = lineup.length > 0 && lineup.every((slot) => slot.id !== null);
      for (const person of ids) {
        const window = draft.attendance[person];
        if (!window) continue;
        if (window.absent) pairable = false;
        if (window.arrive !== null) ready = Math.max(ready, window.arrive);
        if (window.leave !== null) latest = Math.min(latest, window.leave - duration);
      }
      return { entry, ids, index, ready, latest, pairable };
    });

  const orderings: ((a: Job, b: Job) => number)[] = [
    (a, b) => a.index - b.index,
    (a, b) => a.latest - b.latest,
    (a, b) => a.ready - b.ready,
    (a, b) => b.entry.duration - a.entry.duration,
    (a, b) => b.index - a.index,
  ];
  const priorities: ((a: Round, b: Round, cursor: number) => number)[] = [
    (a, b) => a.latest - b.latest || a.ready - b.ready,
    (a, b, cursor) => Math.max(cursor, a.ready) - Math.max(cursor, b.ready) || a.latest - b.latest,
    (a, b, cursor) => Math.max(cursor, a.ready) + a.duration - Math.max(cursor, b.ready) - b.duration,
    (a, b) => a.index - b.index,
  ];

  function place(groups: Round[], compare: typeof priorities[number]) {
    const remaining = [...groups];
    const rooms: Draft["rooms"] = [[], []];
    let cursor = draft.start;
    let pairs = 0;
    const laneEnds = [draft.start, draft.start];
    while (remaining.length) {
      remaining.sort((a, b) => {
        const lost = (r: Round) => Number(Math.max(cursor, r.ready) > r.latest);
        return lost(a) - lost(b) || compare(a, b, cursor) || a.index - b.index;
      });
      const next = remaining.shift()!;
      const earliest = Math.max(cursor, next.ready);
      if (earliest > next.latest && next.jobs.length > 1) {
        remaining.push(...next.jobs.map((job) => round(job)));
        continue;
      }
      const start = earliest <= next.latest ? earliest : cursor;
      next.jobs.forEach((job, index) => {
        rooms[index].push({ ...job.entry, start: start === laneEnds[index] ? null : start });
        laneEnds[index] = start + job.entry.duration;
      });
      if (next.jobs.length === 2) pairs++;
      cursor = start + next.duration;
    }
    const result: Draft = { ...draft, mode: 2, rooms };
    const warnings = timetableWarnings(result, songs, people).count;
    const end = placedEntries(result).reduce((last, entry) => Math.max(last, entry.end), draft.start);
    return { draft: result, pairs, warnings, end };
  }

  let best: ReturnType<typeof place> | undefined;
  for (const order of orderings) {
    const ordered = [...jobs].sort(order);
    const graph = ordered.map((job, index) => ordered.flatMap((other, i) =>
      i !== index && job.pairable && other.pairable &&
      Math.max(job.ready, other.ready) <= Math.min(job.latest, other.latest) &&
      [...job.ids].every((id) => !other.ids.has(id)) ? [i] : [],
    ));
    const match = cherryBlossomMatching(graph);
    const groups = ordered.flatMap((job, i) => match[i] < 0 ? [round(job)] : match[i] > i ? [round(job, ordered[match[i]])] : []);
    for (const groupSet of [groups, ordered.map((job) => round(job))]) {
      for (const priority of priorities) {
        const candidate = place(groupSet, priority);
        if (!best || (candidate.warnings - best.warnings || candidate.end - best.end || best.pairs - candidate.pairs) < 0) best = candidate;
      }
    }
  }
  return best!;
}
