"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Download, LayoutGrid, ListOrdered, Undo2, WandSparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { cn } from "@/lib/utils";
import {
  changeRoomCount, createDraft, formatMinute, moveEntry, placedEntries, recommendTimetable,
  restoreDraft, roomName, timetableWarnings, type Attendance, type Draft, type Entry, type Person, type Room, type Song,
} from "@/lib/rehearsal-timetable";
import { AttendanceEditor } from "./attendance-editor";
import { fieldClass, TimeField } from "./fields";
import { LocationNames } from "./location-names";
import { RoomTables, type Location, type SongEditTarget } from "./room-table";
import { SongEditDialog } from "./song-edit-dialog";

const dialogClass = "m-auto w-[calc(100%-2rem)] max-w-2xl max-h-[calc(100dvh-2rem)] overflow-auto rounded-xl border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/60";

export function TimetableEditor({ storageKey, signature, title, people, songs }: {
  storageKey: string; signature: string; title: string; people: Person[]; songs: Song[];
}) {
  const songMap = useMemo(() => new Map(songs.map((song) => [song.id, song])), [songs]);
  const personMap = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const [draft, setDraft] = useState(() => createDraft(songs));
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [previous, setPrevious] = useState<Draft | null>(null);
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<SongEditTarget | null>(null);
  const [proposal, setProposal] = useState<ReturnType<typeof recommendTimetable> | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ url: string; width: number; height: number; warnings: number } | null>(null);
  const previewUrl = useRef<string | null>(null);
  const proposalDialog = useRef<HTMLDialogElement>(null);
  const imageDialog = useRef<HTMLDialogElement>(null);
  const visualEntries = useMemo(() => placedEntries(draft), [draft]);
  const placed = useMemo(() => new Map(visualEntries.map((entry) => [entry.id, entry])), [visualEntries]);
  const warnings = useMemo(() => timetableWarnings(draft, songMap, personMap), [draft, songMap, personMap]);
  const selectedTime = selected ? placed.get(selected.id) : undefined;
  const selectedRoom = selectedTime ? draft.rooms[selectedTime.room] : [];
  const selectedIndex = selectedRoom.findIndex((entry) => entry.id === selected?.id);
  const hasSubstitute = draft.rooms.some((room) => room.some((entry) =>
    entry.replacements.some((id, slot) => id !== null && Boolean(songMap.get(entry.id)?.assignments[slot].original))));
  const end = Math.max(...visualEntries.map((entry) => entry.end));
  const start = Math.min(...visualEntries.map((entry) => entry.start));

  useEffect(() => {
    let initial = createDraft(songs);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw);
        const restored = saved?.signature === signature ? restoreDraft(saved.draft, songMap, personMap) : null;
        if (restored) initial = restored;
        else setNotice("공연자 또는 SETLIST가 바뀌었거나 초안을 읽을 수 없어 원본으로 시작했습니다.");
      }
    } catch {
      setNotice("이전 초안을 불러오지 못해 원본으로 시작했습니다.");
    }
    setDraft(initial);
    setReady(true);
  }, [storageKey, signature, personMap, songMap, songs]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ signature, draft }));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [draft, ready, signature, storageKey]);

  useEffect(() => () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);

  const edit = (transform: (current: Draft) => Draft) => {
    setPrevious(null);
    setNotice("");
    setDraft(transform);
  };
  const updateSong = (room: Room, index: number, patch: Partial<Entry>) => edit((current) => {
    const rooms: Draft["rooms"] = [[...current.rooms[0]], [...current.rooms[1]]];
    rooms[room][index] = { ...rooms[room][index], ...patch };
    return { ...current, rooms };
  });
  const changeAttendance = (id: number, value: Attendance | null) => edit((current) => {
    const attendance = { ...current.attendance };
    if (value) attendance[id] = value;
    else delete attendance[id];
    return { ...current, attendance };
  });
  const move = (from: Location, to: Location) => edit((current) => moveEntry(current, from.room, from.index, to.room, to.index));
  const switchMode = (mode: 1 | 2) => {
    if (mode === draft.mode) return;
    if (mode === 1 && draft.rooms[1].length) {
      setPrevious(draft);
      setNotice(`두 방의 곡을 시작 시각순으로 모아 ‘${roomName(draft, 0)}’에 다시 배치했습니다.`);
      setDraft(changeRoomCount(draft, 1));
    } else edit((current) => changeRoomCount(current, mode));
  };
  const showProposal = () => {
    setProposal(recommendTimetable(draft, songMap, personMap));
    proposalDialog.current?.showModal();
  };
  async function showImage() {
    setBusy(true);
    try {
      const { createTimetableImage } = await import("@/lib/rehearsal-timetable-image");
      const { blob, width, height } = await createTimetableImage(title, draft, songMap, personMap, warnings.count);
      if (!imageDialog.current) return;
      const url = URL.createObjectURL(blob);
      previewUrl.current = url;
      setPreview({ url, width, height, warnings: warnings.count });
      imageDialog.current.showModal();
    } catch {
      setNotice("이미지를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <LoadingIndicator />;
  return (
    <div className="space-y-2">
      <section className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 rounded-lg border bg-card px-2.5 py-2" aria-label="시간표 설정">
        <div className="flex w-full flex-wrap items-end gap-2 min-[370px]:grid min-[370px]:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] sm:flex sm:w-auto sm:gap-3">
          <div className="grid gap-1">
            <span className="text-xs font-medium text-muted-foreground">방 개수</span>
            <div className="inline-flex gap-1 rounded-lg bg-muted p-0.5" role="group" aria-label="방 개수">
              {([1, 2] as const).map((mode) => <Button key={mode} type="button" variant={draft.mode === mode ? "default" : "ghost"} size="sm" className="h-7 px-2" aria-pressed={draft.mode === mode} onClick={() => switchMode(mode)}>{mode}실</Button>)}
            </div>
          </div>
          <label className="grid w-[7.25rem] min-w-0 gap-1 text-xs font-medium text-muted-foreground min-[370px]:w-auto sm:w-[7.25rem]">
            기본 시작
            <TimeField value={draft.start} className="h-8 px-1.5" label="시간표 기본 시작 시각" onChange={(time) => { if (time !== null) edit((current) => ({ ...current, start: time })); }} />
          </label>
          <label className="grid w-[7.75rem] min-w-0 gap-1 text-xs font-medium text-muted-foreground min-[370px]:w-auto sm:w-[7.75rem]">
            날짜 (선택)
            <input type="date" className={cn(fieldClass, "h-8 px-1.5 dark:[color-scheme:dark]")} value={draft.date} onChange={(event) => {
              const date = event.target.value;
              edit((current) => ({ ...current, date }));
            }} />
          </label>
        </div>
        <span className={cn("py-1 text-xs text-muted-foreground", storageError ? "text-destructive" : "sr-only sm:not-sr-only")} role="status">
          {storageError ? "이 브라우저에 초안을 저장할 수 없습니다." : "이 브라우저에 초안 자동 저장"}
        </span>
      </section>

      <AttendanceEditor people={people} attendance={draft.attendance} onChange={changeAttendance} />

      <section className="space-y-1.5 pt-1" aria-labelledby="timetable-songs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="timetable-songs" className="flex items-center gap-2 font-semibold"><ListOrdered className="size-4 text-primary" aria-hidden="true" /> 곡 순서</h2>
          <div className="flex flex-wrap items-center gap-2">
            {previous && <Button type="button" variant="ghost" size="sm" onClick={() => {
              setDraft(previous);
              setPrevious(null);
              setNotice("이전 배치로 되돌렸습니다.");
            }}><Undo2 className="size-4" />되돌리기</Button>}
            {draft.mode === 2 && <Button type="button" variant="outline" size="sm" onClick={showProposal}><WandSparkles className="size-4" />배치 추천</Button>}
            <Button type="button" size="sm" onClick={showImage} disabled={busy}><Download className="size-4" />{busy ? "이미지 준비 중" : "PNG 내보내기"}</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-xs">
          <span className="font-medium tabular-nums">{formatMinute(start)} – {formatMinute(end)}</span>
          <span className="text-muted-foreground">{songs.length}곡 · {draft.mode}실</span>
          <span aria-live="polite" className={cn("flex items-center gap-1 font-medium", warnings.count ? "rounded bg-red-100 px-1.5 py-0.5 text-red-900 dark:bg-red-950/80 dark:text-red-200" : "text-muted-foreground")}>
            {warnings.count ? <><AlertTriangle className="size-3.5" aria-hidden="true" /><a href={`#timetable-song-${warnings.bySong.keys().next().value}`} className="underline underline-offset-2">확인 필요 {warnings.count}건</a></>
              : <><Check className="size-3.5" aria-hidden="true" />경고 없음</>}
          </span>
          {hasSubstitute && <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">대타</span>}
          <LocationNames names={draft} mode={draft.mode} onSave={(names) => edit((current) => ({ ...current, ...names }))} />
        </div>
        {notice && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground" role="status">{notice}</p>}
        <RoomTables draft={draft} songs={songMap} people={personMap} byCell={warnings.byCell} onMove={move} onEdit={setSelected} />
      </section>

      <SongEditDialog
        details={selected && selectedTime && selectedIndex >= 0 ? {
          target: selected, time: selectedTime, entry: selectedRoom[selectedIndex], song: songMap.get(selected.id)!,
          index: selectedIndex, roomLength: selectedRoom.length, messages: warnings.byCell.get(selected.id),
        } : null}
        people={people} roomNames={draft.roomNames} twoRooms={draft.mode === 2} onClose={() => setSelected(null)}
        onUpdate={(patch) => {
          if (selectedTime && selectedIndex >= 0) updateSong(selectedTime.room, selectedIndex, patch);
        }}
        onMove={(direction) => {
          if (!selectedTime || selectedIndex < 0) return;
          const { room } = selectedTime;
          const destination: Location = direction === "room"
            ? { room: room === 0 ? 1 : 0, index: draft.rooms[room === 0 ? 1 : 0].length }
            : { room, index: selectedIndex + (direction === "up" ? -1 : 1) };
          move({ room, index: selectedIndex }, destination);
        }}
      />

      <dialog ref={proposalDialog} aria-labelledby="timetable-proposal-title" className={dialogClass} onClose={() => setProposal(null)}>
        <div className="sticky top-0 flex items-center justify-between gap-2 border-b bg-card p-4">
          <h2 id="timetable-proposal-title" className="flex items-center gap-2 font-semibold"><LayoutGrid className="size-4 text-primary" aria-hidden="true" />2실 배치 추천</h2>
          <Button type="button" size="icon" variant="ghost" aria-label="추천 닫기" onClick={() => proposalDialog.current?.close()}><X className="size-4" /></Button>
        </div>
        {proposal && <div className="space-y-4 p-4">
          <p className="text-sm text-muted-foreground">참석 가능한 시각과 공통 인원을 확인해, 두 방에서 함께 시작할 수 있는 곡을 찾았습니다. 적용하면 현재 순서와 시작 시각이 바뀝니다.</p>
          <p className="rounded-md bg-muted p-3 text-sm tabular-nums">동시 진행 {proposal.pairs}쌍 · {formatMinute(proposal.end)} 종료 · 확인 필요 {proposal.warnings}건</p>
          {proposal.warnings > warnings.count && <p className="text-sm text-amber-800 dark:text-amber-200">현재 시간표보다 확인할 항목이 많습니다.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {([0, 1] as const).map((room) => {
              const entries = placedEntries(proposal.draft).filter((entry) => entry.room === room);
              return <div key={room} className="min-w-0 rounded-lg border p-3">
                <h3 className="mb-2 break-words text-sm font-semibold">{roomName(proposal.draft, room)}</h3>
                {entries.length ? <ol className="space-y-1.5 text-sm">
                  {entries.map((entry) => <li key={entry.id} className="flex gap-2"><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatMinute(entry.start)}</span><span className="min-w-0 break-words">{songMap.get(entry.id)?.title}</span></li>)}
                </ol> : <p className="text-sm text-muted-foreground">배정된 곡이 없습니다.</p>}
              </div>;
            })}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => proposalDialog.current?.close()}>취소</Button>
            <Button type="button" onClick={() => {
              setPrevious(draft);
              setDraft(proposal.draft);
              setNotice("추천 배치를 적용했습니다.");
              proposalDialog.current?.close();
            }}>추천 적용</Button>
          </div>
        </div>}
      </dialog>

      <dialog ref={imageDialog} aria-labelledby="timetable-image-title" className={dialogClass} onClose={() => {
        if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
        previewUrl.current = null;
        setPreview(null);
      }}>
        <div className="sticky top-0 flex items-center justify-between gap-2 border-b bg-card p-4">
          <h2 id="timetable-image-title" className="font-semibold">시간표 이미지</h2>
          <div className="flex items-center gap-2">
            {preview && <Button asChild size="sm"><a href={preview.url} download={`${title.replace(/[<>:"/\\|?*]/g, "-").slice(0, 100)}-시간표.png`}><Download className="size-4" />PNG 저장</a></Button>}
            <Button type="button" size="icon" variant="ghost" aria-label="이미지 닫기" onClick={() => imageDialog.current?.close()}><X className="size-4" /></Button>
          </div>
        </div>
        {preview && <div className="space-y-3 bg-muted/50 p-3 sm:p-4">
          {preview.warnings > 0 && <p className="rounded-md border border-amber-500/50 bg-card p-2 text-sm text-amber-800 dark:text-amber-200">해결하지 않은 경고가 {preview.warnings}건 있습니다. 이미지에도 확인 필요 건수를 표시합니다.</p>}
          <Image unoptimized src={preview.url} width={preview.width} height={preview.height} alt={`${title} 시간표 미리보기`} className="mx-auto h-auto w-full max-w-full rounded shadow-sm" />
        </div>}
      </dialog>
    </div>
  );
}
