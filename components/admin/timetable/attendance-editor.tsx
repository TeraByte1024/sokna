import { useId, useState } from "react";
import { ChevronDown, Search, UserRoundCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { DEFAULT_ATTENDANCE, type Attendance, type Person } from "@/lib/rehearsal-timetable";
import { TimeField } from "./fields";

const searchKey = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

export function AttendanceEditor({ people, attendance, onChange }: {
  people: Person[];
  attendance: Record<number, Attendance>;
  onChange: (id: number, value: Attendance | null) => void;
}) {
  const resultsId = useId();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const set = people.filter((person) => attendance[person.id]);
  const available = people.filter((person) => !attendance[person.id]);
  const key = searchKey(query);
  const matches = key ? available.filter((person) => searchKey(person.name).includes(key)) : [];
  const showResults = searchOpen && Boolean(key);

  function addPerson(person: Person) {
    onChange(person.id, DEFAULT_ATTENDANCE);
    setQuery("");
    setActiveIndex(-1);
  }

  return (
    <details className="group rounded-xl border bg-card open:shadow-sm">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 py-1.5 [&::-webkit-details-marker]:hidden">
        <UserRoundCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="font-semibold">참석 조건</span>
        <span className="text-sm text-muted-foreground">{set.length ? `${set.length}명 설정` : "늦참 · 조퇴 · 불참"}</span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 border-t p-4">
        <p className="text-sm text-muted-foreground">늦참은 도착, 조퇴는 퇴장 시각을 입력하세요. 두 시각을 함께 지정할 수도 있습니다.</p>
        {available.length > 0 ? (
          <div className="relative sm:max-w-xs">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input type="search" role="combobox" autoComplete="off" className="h-10 bg-background pl-9"
              placeholder="공연자 이름 검색" aria-label="공연자 이름 검색" aria-autocomplete="list"
              aria-expanded={showResults} aria-controls={showResults ? resultsId : undefined}
              aria-activedescendant={showResults && matches[activeIndex] ? `${resultsId}-${matches[activeIndex].id}` : undefined}
              value={query} onFocus={() => setSearchOpen(true)}
              onBlur={() => { setSearchOpen(false); setActiveIndex(-1); }}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(-1);
                setSearchOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Escape" && showResults) {
                  event.preventDefault();
                  setSearchOpen(false);
                  setActiveIndex(-1);
                } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && matches.length) {
                  event.preventDefault();
                  const next = event.key === "ArrowDown"
                    ? (activeIndex + 1) % matches.length
                    : activeIndex <= 0 ? matches.length - 1 : activeIndex - 1;
                  setSearchOpen(true);
                  setActiveIndex(next);
                  requestAnimationFrame(() => document.getElementById(`${resultsId}-${matches[next].id}`)?.scrollIntoView({ block: "nearest" }));
                } else if (event.key === "Enter" && showResults) {
                  const person = matches[activeIndex] ?? (matches.length === 1 ? matches[0] : undefined);
                  if (person) {
                    event.preventDefault();
                    addPerson(person);
                  }
                }
              }}
            />
            {showResults && (
              <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
                <div id={resultsId} role="listbox" aria-label="공연자 검색 결과">
                  {matches.map((person, index) => (
                    <button key={person.id} id={`${resultsId}-${person.id}`} type="button" role="option"
                      tabIndex={-1} aria-selected={index === activeIndex}
                      className={cn("block w-full rounded px-2 py-2 text-left text-sm hover:bg-accent", index === activeIndex && "bg-accent")}
                      onMouseDown={(event) => event.preventDefault()} onClick={() => addPerson(person)}>
                      {person.label}
                    </button>
                  ))}
                </div>
                {!matches.length && <p role="status" className="px-2 py-2 text-sm text-muted-foreground">일치하는 공연자가 없습니다.</p>}
              </div>
            )}
          </div>
        ) : <p className="text-sm text-muted-foreground">{people.length ? "모든 공연자의 참석 조건이 추가되었습니다." : "등록된 공연자가 없습니다."}</p>}
        {set.map((person) => {
          const condition = attendance[person.id];
          const invalid = !condition.absent && condition.arrive !== null && condition.leave !== null && condition.arrive >= condition.leave;
          return (
            <div key={person.id} className="space-y-2 rounded-lg border bg-background p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words text-sm font-semibold">{person.label}</span>
                <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`${person.name} 참석 조건 삭제`} onClick={() => onChange(person.id, null)}><X className="size-4" /></Button>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid w-[7.5rem] gap-1 text-xs text-muted-foreground">
                  도착 (늦참)
                  <TimeField value={condition.arrive} label={`${person.name} 도착 시각`} disabled={condition.absent} onChange={(arrive) => onChange(person.id, { ...condition, arrive })} />
                </label>
                <label className="grid w-[7.5rem] gap-1 text-xs text-muted-foreground">
                  퇴장 (조퇴)
                  <TimeField value={condition.leave} label={`${person.name} 퇴장 시각`} disabled={condition.absent} onChange={(leave) => onChange(person.id, { ...condition, leave })} />
                </label>
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-primary" checked={condition.absent} aria-label={`${person.name} 불참`} onChange={(event) => onChange(person.id, { ...condition, absent: event.target.checked })} />
                  불참
                </label>
              </div>
              {invalid && <p className="text-sm text-destructive">퇴장은 도착보다 늦어야 합니다.</p>}
            </div>
          );
        })}
      </div>
    </details>
  );
}
