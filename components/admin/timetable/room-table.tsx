import { motion, useMotionValue, useReducedMotion } from "framer-motion";
import { GripVertical } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import {
  formatMinute, moveEntry, placedEntries, roomName, songLineup,
  type Draft, type PersonMap, type PlacedEntry, type Room, type SongMap, type WarningCell,
} from "@/lib/rehearsal-timetable";

export type Location = { room: Room; index: number };
export type SongEditTarget = { id: number; field: "song" | "time" | "part"; part?: string };
type CellWarnings = ReadonlyMap<number, Map<WarningCell, string[]>>;
type Row = [PlacedEntry | null, PlacedEntry | null];

// Merge start times while keeping each room's editable song order.
function alignRooms(entries: PlacedEntry[]): Row[] {
  const first = entries.filter((entry) => entry.room === 0);
  const second = entries.filter((entry) => entry.room === 1);
  const rows: Row[] = [];
  let a = 0;
  let b = 0;
  while (a < first.length || b < second.length) {
    const left = first[a];
    const right = second[b];
    const takeLeft = left && (!right || left.start <= right.start);
    const takeRight = right && (!left || right.start <= left.start);
    rows.push([takeLeft ? first[a++] : null, takeRight ? second[b++] : null]);
  }
  return rows;
}

type Drag = {
  id: number;
  pointer: number;
  origin: Location;
  x: number;
  y: number;
  width: number;
  grabOffset: number;
  rooms: { room: Room; rect: DOMRect; midpoints: number[] }[];
  scrollY: number;
  active: boolean;
  target: Location | null;
};

const rowHeight = "h-[25px]";
const cellButton = "block h-6 w-full min-w-0 truncate px-1 text-left leading-6 outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const warningCell = "bg-red-100 text-red-900 dark:bg-red-950/80 dark:text-red-200";
const alternateCell = "bg-amber-100 font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200";
const headerCell = "truncate border-r border-border/80 bg-muted px-1 text-xs font-semibold last:border-r-0 sm:px-1.5";

export function RoomTables({ draft, songs, people, byCell, onMove, onEdit }: {
  draft: Draft;
  songs: SongMap;
  people: PersonMap;
  byCell: CellWarnings;
  onMove: (from: Location, to: Location) => void;
  onEdit: (target: SongEditTarget) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const panes = useRef<(HTMLElement | null)[]>([]);
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<{ id: number; from: Location; to: Location | null } | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const reduceMotion = useReducedMotion();
  const parts = useMemo(() => Array.from(new Set([...songs.values()].flatMap((song) => song.assignments.map((slot) => slot.part)))), [songs]);
  const sideBySide = draft.mode === 2;
  const arranged = preview?.to
    ? moveEntry(draft, preview.from.room, preview.from.index, preview.to.room, preview.to.index)
    : draft;
  const rows = alignRooms(placedEntries(arranged));
  const ghost = preview ? drag.current : null;

  function begin(event: PointerEvent<HTMLButtonElement>, room: Room, index: number, id: number) {
    if (event.button !== 0 || !event.isPrimary || drag.current || !root.current) return;
    const row = event.currentTarget.closest("tr")!;
    const rect = row.getBoundingClientRect();
    drag.current = {
      id, pointer: event.pointerId, origin: { room, index },
      x: event.clientX, y: event.clientY, width: rect.width,
      grabOffset: event.clientY - rect.top, scrollY: window.scrollY,
      rooms: panes.current.flatMap((pane, room) => pane ? [{
        room: room as Room,
        rect: pane.getBoundingClientRect(),
        midpoints: Array.from(pane.querySelectorAll("tr[data-entry]"), (element) => {
          const box = element.getBoundingClientRect();
          return box.top + box.height / 2;
        }),
      }] : []),
      active: false, target: null,
    };
    root.current.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const session = drag.current;
    if (!session || event.pointerId !== session.pointer) return;
    const starting = !session.active;
    if (starting && Math.hypot(event.clientX - session.x, event.clientY - session.y) < 5) return;
    session.active = true;
    const rowWidth = Math.min(session.width, Math.max(96, window.innerWidth - 16));
    x.set(Math.max(8, Math.min(event.clientX - 10, window.innerWidth - rowWidth - 8)));
    y.set(event.clientY - session.grabOffset);
    const originalY = event.clientY + window.scrollY - session.scrollY;
    const pane = session.rooms.find(({ rect }) =>
      event.clientX >= rect.left && event.clientX <= rect.right && originalY >= rect.top && originalY <= rect.bottom,
    );
    let target: Location | null = null;
    if (pane) {
      const next = pane.midpoints.findIndex((midpoint) => originalY < midpoint);
      const index = next === -1 ? pane.midpoints.length : next;
      const skipSource = pane.room === session.origin.room && index > session.origin.index;
      target = { room: pane.room, index: index - Number(skipSource) };
    }
    if (starting || session.target?.room !== target?.room || session.target?.index !== target?.index) {
      session.target = target;
      setPreview({ id: session.id, from: session.origin, to: target });
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>, commit: boolean) {
    const session = drag.current;
    if (!session || event.pointerId !== session.pointer) return;
    drag.current = null;
    if (session.active) {
      setPreview(null);
      if (commit && session.target) onMove(session.origin, session.target);
    } else if (commit) {
      onEdit({ id: session.id, field: "song" });
    }
  }

  return (
    <div ref={root} className={cn("grid items-start gap-2", sideBySide && "lg:grid-cols-2")}
      onPointerMove={move} onPointerUp={(event) => finish(event, true)}
      onPointerCancel={(event) => finish(event, false)} onLostPointerCapture={(event) => finish(event, false)}>
      {([0, 1] as const).slice(0, draft.mode).map((room) => (
        <section key={room} ref={(node) => { panes.current[room] = node; }}
          aria-label={roomName(draft, room)} className="min-w-0 rounded-lg border bg-card">
          <table className={cn("w-full table-fixed border-separate border-spacing-0 text-[11px]", parts.length < 8 && "sm:text-xs")}>
            <caption title={roomName(draft, room)} className="truncate px-2 py-0.5 text-left text-xs font-semibold sm:py-1">
              {roomName(draft, room)}
            </caption>
            <colgroup>
              <col className="w-6" />
              <col className="w-12 sm:w-[3.35rem]" />
              <col className={cn(parts.length > 0 && "w-[23%] sm:w-[28%]", parts.length > 0 && sideBySide && "lg:w-[20%]")} />
              {parts.map((part) => <col key={part} />)}
            </colgroup>
            <thead className="h-6 text-muted-foreground">
              <tr>
                <th scope="col" className={headerCell}><span className="sr-only">순서 변경</span></th>
                <th scope="col" className={headerCell}>시작</th>
                <th scope="col" className={cn(headerCell, "text-left")}>곡</th>
                {parts.map((part) => (
                  <th key={part} scope="col" className={cn(headerCell, "whitespace-normal px-0.5 text-[11px] sm:px-0.5 sm:text-xs")} title={part}>
                    <span className="line-clamp-2 break-words leading-none">{part}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="[&_td]:border-b [&_td]:border-r [&_td]:border-border/75 [&_td]:p-0 [&_td:last-child]:border-r-0 [&_tr:last-child_td]:border-b-0">
              {!arranged.rooms[room].length && (
                <tr className={rowHeight}><td className="text-muted-foreground" colSpan={3 + parts.length}><span className="px-2">배정된 곡 없음</span></td></tr>
              )}
              {rows.map((pair) => {
                const entry = pair[room];
                if (!entry) {
                  return <tr key={`gap-${pair[room === 0 ? 1 : 0]!.id}`} aria-hidden="true"
                    className={cn(rowHeight, "hidden bg-muted/20", sideBySide && arranged.rooms[room].length > 0 && "lg:table-row")}>
                    {Array.from({ length: 3 + parts.length }, (_, index) => <td key={index} />)}
                  </tr>;
                }
                const song = songs.get(entry.id)!;
                const index = draft.rooms[room].findIndex((item) => item.id === entry.id);
                const messages = byCell.get(entry.id);
                const slots = songLineup(entry, song, people);
                const placeholder = preview?.id === entry.id;
                const time = formatMinute(entry.start);

                return (
                  <motion.tr key={entry.id} layout={reduceMotion ? false : "position"}
                    transition={{ layout: { type: "tween", duration: 0.16 } }}
                    id={`timetable-song-${entry.id}`} data-entry={entry.id}
                    className={cn(rowHeight, "bg-card even:bg-muted/20", placeholder && "bg-primary/10 even:bg-primary/10")}
                    aria-hidden={placeholder || undefined}>
                    {placeholder ? (
                      <td colSpan={3 + parts.length} className="ring-1 ring-inset ring-primary/40" />
                    ) : (
                      <>
                        <td>
                          <button type="button" className="flex h-6 w-full cursor-grab touch-none select-none items-center justify-center text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing"
                            aria-label={`${song.title} 순서 변경`} title="드래그하여 이동하거나 눌러 순서 변경"
                            onPointerDown={(event) => { if (index >= 0) begin(event, room, index, entry.id); }}
                            onClick={(event) => { if (event.detail === 0) onEdit({ id: entry.id, field: "song" }); }}>
                            <GripVertical className="size-3.5" aria-hidden="true" />
                          </button>
                        </td>
                        <td data-status={messages?.has("time") ? "warning" : undefined} className={cn(messages?.has("time") && warningCell)}>
                          <button type="button" className={cn(cellButton, "text-center tabular-nums")}
                            title={[time, ...(messages?.get("time") ?? [])].join("\n")}
                            aria-label={`${song.title} 시작 시각 편집, ${time}${messages?.has("time") ? ", 확인 필요" : ""}`}
                            onClick={() => onEdit({ id: entry.id, field: "time" })}>{time}</button>
                        </td>
                        <td data-status={messages?.has("song") ? "warning" : undefined} className={cn(messages?.has("song") && warningCell)}>
                          <button type="button" className={cn(cellButton, "font-semibold")}
                            title={[song.title, ...(messages?.get("song") ?? [])].join("\n")}
                            onClick={() => onEdit({ id: entry.id, field: "song" })}>{song.title}</button>
                        </td>
                        {parts.map((part) => {
                          const matching = slots.flatMap((slot, index) => slot.part === part ? [{ ...slot, index }] : []);
                          const names = matching.map((slot) => slot.name).filter(Boolean).join(" · ");
                          const details = [...new Set(matching.flatMap(({ index }) => messages?.get(index) ?? []))];
                          const substitute = matching.some((slot) => slot.substitute);
                          return (
                            <td key={part} data-status={details.length ? "warning" : substitute ? "substitute" : undefined}
                              className={cn(details.length ? warningCell : substitute && alternateCell)}>
                              {matching.length > 0 && <button type="button" className={cn(cellButton, "px-0.5 text-center")}
                                title={[names, substitute ? "대타" : "", ...details].filter(Boolean).join("\n")}
                                aria-label={[`${song.title} ${part} 배정 편집`, names, substitute ? "대타" : "", ...details].filter(Boolean).join(", ")}
                                onClick={() => onEdit({ id: entry.id, field: "part", part })}>{names}</button>}
                            </td>
                          );
                        })}
                      </>
                    )}
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {ghost && (
        <motion.div aria-hidden="true" style={{ x, y, width: `min(${ghost.width}px, calc(100vw - 16px))` }}
          className={cn(rowHeight, "pointer-events-none fixed left-0 top-0 z-50 flex items-center gap-2 rounded border border-primary/35 bg-card px-2 text-xs font-semibold shadow-lg")}>
          <GripVertical className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{songs.get(ghost.id)?.title}</span>
        </motion.div>
      )}
    </div>
  );
}
