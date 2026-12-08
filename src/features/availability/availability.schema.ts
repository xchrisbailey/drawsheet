import { z } from "zod";
import { isoDateToUtcMs } from "#/features/seasons/seasons.schema.ts";

export const AVAILABILITY_RESPONSES = ["yes", "no", "maybe"] as const;

export const submitAvailabilitySchema = z.object({
  token: z.string().trim().min(1, "Magic link token is missing."),
  leagueDayId: z.string().min(1, "League Day is required."),
  response: z.enum(AVAILABILITY_RESPONSES),
});

export type SubmitAvailabilityInput = z.infer<typeof submitAvailabilitySchema>;

export const leagueDayAvailabilitySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
});

export type LeagueDayAvailabilityInput = z.infer<typeof leagueDayAvailabilitySchema>;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the local calendar date ("YYYY-MM-DD") for `instant` in the given IANA `timeZone`.
 */
export function getLocalDateInTimezone(instant: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const partMap = new Map<string, string>();
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") {
      partMap.set(part.type, part.value);
    }
  }
  const year = partMap.get("year") ?? "1970";
  const month = partMap.get("month") ?? "01";
  const day = partMap.get("day") ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Returns the signed whole-day difference (`toIsoDate - fromIsoDate`) between two "YYYY-MM-DD" dates.
 */
export function diffCalendarDays(fromIsoDate: string, toIsoDate: string): number {
  return Math.round((isoDateToUtcMs(toIsoDate) - isoDateToUtcMs(fromIsoDate)) / DAY_MS);
}
