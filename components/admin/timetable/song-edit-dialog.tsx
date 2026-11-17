import { useEffect, useRef } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatMinute, MAX_DURATION, roomName, type Draft, type Entry, type Person, type PlacedEntry, type Song, type WarningCell,
} from "@/lib/rehearsal-timetable";
import { cn } from "@/lib/utils";
import { fieldClass, TimeField } from "./fields";
import type { SongEditTarget } from "./room-table";

type Details = {
  target: SongEditTarget;
  song: Song;
  entry: Entry;
  time: PlacedEntry;
  index: number;
  roomLength: number;
  messages: Map<WarningCell, string[]> | undefined;
};

export function SongEditDialog({ details, people, roomNames, twoRooms, onClose, onUpdate, onMove }: {
  details: Details | null;
  people: Person[];
  roomNames: Draft["roomNames"];
  twoRooms: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<Entry>) => void;
  onMove: (direction: "up" | "down" | "room") => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const isEditing = details !== null;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (isEditing && !element.open) element.showModal();
    if (!isEditing && element.open) element.close();
  }, [isEditing]);

  const part = details?.target.part;
  const slots = details?.song.assignments.flatMap((slot, index) => slot.part === part ? [{ ...slot, index }] : []) ?? [];
  const messages = !details ? [] : details.target.field === "part"
    ? [...new Set(slots.flatMap(({ index }) => details.messages?.get(index) ?? []))]
    : details.target.field === "time"
      ? details.messages?.get("time") ?? []
      : [...new Set([...(details.messages?.values() ?? [])].flat())];
  const inputClass = cn(fieldClass, "text-base md:text-sm");

  return (
    <dialog ref={dialog} aria-labelledby="timetable-song-title" onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-xl border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/60">
      {details && (
        <div className="space-y-4 p-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 id="timetable-song-title" className="break-words font-semibold">{details.song.title}</h2>
              <p className="mt-0.5 break-words text-xs text-muted-foreground">
                {roomName({ roomNames }, details.time.room)} · {part ?? `${formatMinute(details.time.start)}–${formatMinute(details.time.end)}`}
              </p>
            </div>
            <Button type="button" size="icon" variant="ghost" aria-label="곡 편집 닫기" onClick={onClose}><X aria-hidden="true" /></Button>
          </div>
          {messages.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-red-100 p-3 text-sm text-red-900 dark:bg-red-950/80 dark:text-red-200">
              {messages.map((message) => <li key={message}>{message}</li>)}
            </ul>
          )}
          {details.target.field === "part" ? (
            <div className="grid gap-3">
              {slots.map((slot) => (
                <label key={slot.index} className="grid gap-1 text-xs text-muted-foreground">
                  {slot.original ? `원래 배정 ${slot.original}` : part}
                  <select className={inputClass} aria-label={`${details.song.title} ${part} ${slot.original || "미배정"} 배정`}
                    value={details.entry.replacements[slot.index] ?? ""}
                    onChange={(event) => {
                      const replacements = [...details.entry.replacements];
                      replacements[slot.index] = event.target.value ? Number(event.target.value) : null;
                      onUpdate({ replacements });
                    }}>
                    <option value="">{slot.original || "공연자 선택"}</option>
                    {people.filter((person) => person.id !== slot.personId).map((person) => <option key={person.id} value={person.id}>{person.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid w-[8rem] gap-1 text-xs text-muted-foreground">
                  시작 시각
                  <TimeField label={`${details.song.title} 시작 시각`} className="text-base md:text-sm" value={details.time.start}
                    onChange={(start) => onUpdate({ start })} />
                </label>
                <label className="grid w-20 gap-1 text-xs text-muted-foreground">
                  소요 (분)
                  <input className={inputClass} type="number" min={1} max={MAX_DURATION} step={1}
                    key={`${details.song.id}:${details.entry.duration}`} defaultValue={details.entry.duration}
                    aria-label={`${details.song.title} 소요 시간(분)`}
                    onBlur={(event) => {
                      const value = event.target.valueAsNumber;
                      const duration = Number.isFinite(value) ? Math.min(MAX_DURATION, Math.max(1, Math.round(value))) : details.entry.duration;
                      event.target.value = String(duration);
                      if (duration !== details.entry.duration) onUpdate({ duration });
                    }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
                </label>
                <Button type="button" variant="ghost" className="h-10 px-2" disabled={details.entry.start === null}
                  onClick={() => onUpdate({ start: null })}>{details.entry.start === null ? "자동 배정" : "자동으로"}</Button>
              </div>
              {details.target.field === "song" && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={details.index === 0} onClick={() => onMove("up")}><ArrowUp aria-hidden="true" />위로</Button>
                  <Button type="button" variant="outline" size="sm" disabled={details.index + 1 === details.roomLength} onClick={() => onMove("down")}><ArrowDown aria-hidden="true" />아래로</Button>
                  {twoRooms && (
                    <Button type="button" variant="outline" size="sm" className="min-w-0 max-w-full" onClick={() => onMove("room")}>
                      <ArrowLeftRight aria-hidden="true" />
                      <span className="truncate">{roomName({ roomNames }, details.time.room === 0 ? 1 : 0)} 이동</span>
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
