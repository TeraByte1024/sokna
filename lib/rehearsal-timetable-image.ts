import { formatMinute, placedEntries, roomName, songLineup, type Draft, type PersonMap, type SongMap } from "./rehearsal-timetable";

export async function createTimetableImage(title: string, draft: Draft, songs: SongMap, people: PersonMap, warnings: number) {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const textFont = (size: number, bold = false) => `${bold ? 700 : 400} ${size}px "Malgun Gothic", "Apple SD Gothic Neo", system-ui, sans-serif`;
  function wrap(text: string, width: number, font: string) {
    ctx!.font = font;
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const joined = line ? `${line} ${word}` : word;
      if (ctx!.measureText(joined).width <= width) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const char of word) {
        if (line && ctx!.measureText(line + char).width > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  const width = draft.mode === 2 ? 784 : 560;
  const pad = 22;
  const timeWidth = 98;
  const column = (width - 2 * pad - timeWidth) / draft.mode;
  const titleLines = wrap(title, width - 2 * pad, textFont(24, true));
  const entries = placedEntries(draft).sort((a, b) => a.start - b.start || a.room - b.room);
  const grid = new Map<number, [typeof entries, typeof entries]>();
  for (const entry of entries) {
    const row = grid.get(entry.start) ?? [[], []];
    row[entry.room].push(entry);
    grid.set(entry.start, row);
  }
  const rows = Array.from(grid, ([start, rooms]) => {
    const cells = rooms.slice(0, draft.mode).map((entries) => entries.flatMap((entry) => {
      const song = songs.get(entry.id)!;
      const lineup = songLineup(entry, song, people);
      const original = lineup.filter((slot) => !slot.substitute).map((slot) => `${slot.part} ${slot.name || "미배정"}`).join(" · ");
      const substitutes = lineup.filter((slot) => slot.substitute).map((slot) => `${slot.part} ${slot.name}`).join(" · ");
      return [
        ...wrap(song.artist ? `${song.title} — ${song.artist}` : song.title, column - 22, textFont(15, true))
          .map((line) => ({ line, font: textFont(15, true), ink: "#111827", height: 21 })),
        ...[["종료 " + formatMinute(entry.end), "#475569"], [original, "#334155"], [substitutes ? `대타 · ${substitutes}` : "", "#a04b0b"]]
          .flatMap(([line, ink]) => line ? wrap(line, column - 22, textFont(12))
            .map((part) => ({ line: part, font: textFont(12), ink, height: 17 })) : []),
      ];
    }));
    const height = Math.max(42, ...cells.map((lines) => 16 + lines.reduce((sum, line) => sum + line.height, 0)));
    return { start, cells, height };
  });

  const meta = [draft.venue, draft.date, `${draft.mode}실`, `${entries.length}곡`, warnings ? `확인 필요 ${warnings}건` : ""].filter(Boolean);
  const metaLines = wrap(meta.join("  ·  "), width - 2 * pad, textFont(13));
  const roomLines = ([0, 1] as const).slice(0, draft.mode).map((room) =>
    wrap(roomName(draft, room), column - 20, textFont(13, true)),
  );
  const header = 76 + titleLines.length * 31 + (metaLines.length - 1) * 18;
  const roomHeader = 16 + 15 * Math.max(...roomLines.map((lines) => lines.length));
  const height = header + roomHeader + rows.reduce((sum, row) => sum + row.height, 0) + 34;
  // Keep large canvases within common browser memory and dimension limits.
  const scale = Math.min(2, 12000 / height, Math.sqrt(12_000_000 / (width * height)));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.textBaseline = "top";
  function fill(x: number, y: number, w: number, h: number, ink: string) {
    ctx!.fillStyle = ink;
    ctx!.fillRect(x, y, w, h);
  }
  function draw(line: string, x: number, y: number, font: string, ink: string) {
    ctx!.font = font;
    ctx!.fillStyle = ink;
    ctx!.fillText(line, x, y);
  }
  fill(0, 0, width, height, "#ffffff");
  fill(0, 0, width, header, "#172554");
  draw("SOKNA  /  시간표", pad, 17, textFont(13, true), "#bfdbfe");
  titleLines.forEach((line, i) => draw(line, pad, 42 + i * 31, textFont(24, true), "#ffffff"));
  metaLines.forEach((line, i) => draw(line, pad, 48 + titleLines.length * 31 + i * 18, textFont(13), "#e0e7ff"));
  fill(pad, header, width - 2 * pad, roomHeader, "#e0e7ff");
  draw("시작", pad + 9, header + 8, textFont(13, true), "#1e3a8a");
  roomLines.forEach((lines, room) => {
    lines.forEach((line, i) => draw(line, pad + timeWidth + room * column + 10, header + 8 + i * 15, textFont(13, true), "#1e3a8a"));
  });
  let top = header + roomHeader;
  rows.forEach(({ start, cells, height: rowHeight }, index) => {
    fill(pad, top, width - 2 * pad, rowHeight, index % 2 ? "#f1f5f9" : "#f8fafc");
    draw(formatMinute(start), pad + 9, top + 8, textFont(13, true), "#1e3a8a");
    cells.forEach((lines, room) => {
      const x = pad + timeWidth + room * column;
      fill(x, top, 1, rowHeight, "#e2e8f0");
      let y = top + 8;
      if (!lines.length) draw("—", x + 10, y, textFont(13), "#94a3b8");
      for (const line of lines) {
        draw(line.line, x + 10, y, line.font, line.ink);
        y += line.height;
      }
    });
    fill(pad, top + rowHeight - 1, width - 2 * pad, 1, "#e2e8f0");
    top += rowHeight;
  });
  draw("소리로 크는 나무", pad, top + 10, textFont(11), "#64748b");
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error("PNG encoding failed")), "image/png");
  });
  return { blob, width: canvas.width, height: canvas.height };
}
