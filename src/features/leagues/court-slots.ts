import type { CourtSlot } from "#/server/schema.ts";

export function nextCourtName(slots: ReadonlyArray<CourtSlot>): string {
  const last = slots.at(-1)?.court ?? "";
  const match = /^(.*?)(\d+)$/.exec(last.trim());
  if (match) {
    const prefix = match[1] ?? "";
    const num = Number.parseInt(match[2] ?? "0", 10);
    return `${prefix}${num + 1}`;
  }
  return `Court ${slots.length + 1}`;
}
