import { useRef } from "react";
import { MapPin, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_ROOM_NAME, MAX_VENUE_NAME, type Draft } from "@/lib/rehearsal-timetable";

type Names = Pick<Draft, "venue" | "roomNames">;

export function LocationNames({ names, mode, onSave }: {
  names: Names;
  mode: Draft["mode"];
  onSave: (names: Names) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);

  return (
    <>
      <Button type="button" variant="ghost" size="sm" className="ml-auto h-7 min-w-0 max-w-full gap-1.5 px-1"
        aria-label="합주실·방 이름 설정" aria-haspopup="dialog" title={names.venue || "합주실·방 이름 설정"}
        onClick={() => { form.current?.reset(); dialog.current?.showModal(); }}>
        <MapPin aria-hidden="true" />
        <span className="min-w-0 max-w-44 truncate">{names.venue || "장소·방 이름"}</span>
        {names.venue && <Pencil className="!size-3 text-muted-foreground" aria-hidden="true" />}
      </Button>
      <dialog ref={dialog} aria-labelledby="timetable-location-title"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-auto rounded-xl border bg-card p-4 text-foreground shadow-2xl backdrop:bg-black/60">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="timetable-location-title" className="font-semibold">합주실·방 이름 설정</h2>
          <Button type="button" variant="ghost" size="icon" aria-label="이름 설정 닫기" onClick={() => dialog.current?.close()}><X aria-hidden="true" /></Button>
        </div>
        <form ref={form} className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          onSave({
            venue: String(values.get("venue") ?? "").trim(),
            roomNames: [
              String(values.get("room-0") ?? "").trim(),
              String(values.get("room-1") ?? names.roomNames[1]).trim(),
            ],
          });
          dialog.current?.close();
        }}>
          <label className="grid gap-1 text-sm">
            합주실 이름
            <Input name="venue" defaultValue={names.venue} maxLength={MAX_VENUE_NAME} />
          </label>
          {([0, 1] as const).slice(0, mode).map((room) => (
            <label key={room} className="grid gap-1 text-sm">
              {room + 1}번 방 이름
              <Input name={`room-${room}`} defaultValue={names.roomNames[room]} maxLength={MAX_ROOM_NAME} placeholder={`${room + 1}번 방`} />
            </label>
          ))}
          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>취소</Button>
            <Button type="submit">저장</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
