import { z } from "zod";
import { feeInputSchema } from "#/features/leagues/fees.ts";
import { courtSlotSchema } from "#/features/leagues/leagues.schema.ts";

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDateParts(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1] ?? "", 10);
  const month = Number.parseInt(match[2] ?? "", 10);
  const day = Number.parseInt(match[3] ?? "", 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidIsoDate(value: string): boolean {
  return parseIsoDateParts(value) !== null;
}

export function isoDateToUtcMs(dateStr: string): number {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) {
    throw new Error(`Invalid ISO date: ${dateStr}`);
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function utcMsToIsoDate(ms: number): string {
  const d = new Date(ms);
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getIsoDateWeekday(dateStr: string): number {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) {
    return 0;
  }
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_SEASON_SPAN_DAYS = 731;
export const MAX_LEAGUE_DAYS_PER_SEASON = 104;

/**
 * Generates sorted unique "YYYY-MM-DD" dates between startDate and endDate (inclusive)
 * matching any of `weekdays` (0 = Sun .. 6 = Sat) every `intervalWeeks` weeks from startDate's week.
 */
export function generateRecurringDates(
  startDate: string,
  endDate: string,
  weekdays: ReadonlyArray<number>,
  intervalWeeks: 1 | 2 = 1,
): Array<string> {
  const startMs = isoDateToUtcMs(startDate);
  const endMs = isoDateToUtcMs(endDate);
  if (endMs < startMs || weekdays.length === 0) {
    return [];
  }
  if ((endMs - startMs) / DAY_MS > MAX_SEASON_SPAN_DAYS) {
    throw new Error(`Season span cannot exceed ${MAX_SEASON_SPAN_DAYS} days.`);
  }

  const weekdaySet = new Set(weekdays);
  const startWeekday = new Date(startMs).getUTCDay();
  const startWeekSundayMs = startMs - startWeekday * DAY_MS;

  const dates: Array<string> = [];
  for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
    const weekday = new Date(ms).getUTCDay();
    if (!weekdaySet.has(weekday)) {
      continue;
    }
    if (intervalWeeks === 2) {
      const weeksSinceStart = Math.floor((ms - startWeekSundayMs) / (7 * DAY_MS));
      if (weeksSinceStart % 2 !== 0) {
        continue;
      }
    }
    dates.push(utcMsToIsoDate(ms));
  }
  return dates;
}

/**
 * Converts a local calendar date ("YYYY-MM-DD") and local time ("HH:MM") in `timeZone`
 * into an approximate/accurate UTC Date instant for formatting and scheduling.
 */
export function leagueLocalDateTimeToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
  const parts = parseIsoDateParts(dateStr);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeStr);
  if (!parts || !timeMatch) {
    throw new Error(`Invalid local date/time: ${dateStr} ${timeStr}`);
  }
  const hour = Number.parseInt(timeMatch[1] ?? "0", 10);
  const minute = Number.parseInt(timeMatch[2] ?? "0", 10);

  const naiveUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute, 0, 0);
  const offsetAtNaive = getTimezoneOffsetMs(new Date(naiveUtcMs), timeZone);
  const firstGuessMs = naiveUtcMs - offsetAtNaive;
  const offsetAtGuess = getTimezoneOffsetMs(new Date(firstGuessMs), timeZone);
  return new Date(naiveUtcMs - offsetAtGuess);
}

function getTimezoneOffsetMs(instant: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const partMap = new Map<string, string>();
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") {
      partMap.set(part.type, part.value);
    }
  }
  const year = Number.parseInt(partMap.get("year") ?? "1970", 10);
  const month = Number.parseInt(partMap.get("month") ?? "1", 10);
  const day = Number.parseInt(partMap.get("day") ?? "1", 10);
  const hour = Number.parseInt(partMap.get("hour") ?? "0", 10) % 24;
  const minute = Number.parseInt(partMap.get("minute") ?? "0", 10);
  const second = Number.parseInt(partMap.get("second") ?? "0", 10);

  const asUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  const truncatedInstantMs = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtcMs - truncatedInstantMs;
}

export function formatLeagueDayDate(dateStr: string, timeZone: string): string {
  const instant = leagueLocalDateTimeToUtc(dateStr, "12:00", timeZone);
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(instant);
}

export function formatCourtTimeInTimezone(
  dateStr: string,
  timeStr: string,
  timeZone: string,
): string {
  const instant = leagueLocalDateTimeToUtc(dateStr, timeStr, timeZone);
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(instant);
}

export function formatCourtTimeShort(dateStr: string, timeStr: string, timeZone: string): string {
  const instant = leagueLocalDateTimeToUtc(dateStr, timeStr, timeZone);
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
}

export function getTimezoneShortName(dateStr: string, timeZone: string): string {
  const instant = leagueLocalDateTimeToUtc(dateStr, "12:00", timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "short",
  }).formatToParts(instant);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, "Enter a valid date (YYYY-MM-DD).");

const courtSlotsFieldSchema = z
  .array(courtSlotSchema)
  .min(1, "Add at least one court-and-time slot.")
  .max(30, "Maximum 30 court slots.")
  .superRefine((slots, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot) {
        continue;
      }
      const key = `${slot.court.toLowerCase()}@@${slot.startTime}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [i],
          message: `Duplicate court and time slot: ${slot.court} at ${slot.startTime}.`,
        });
      }
      seen.add(key);
    }
  });

export const scheduleGeneratorSchema = z.object({
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Select at least one weekday.").max(7),
  intervalWeeks: z.union([z.literal(1), z.literal(2)]).default(1),
});

export const createSeasonSchema = z
  .object({
    leagueId: z.string().min(1),
    name: z
      .string()
      .trim()
      .min(1, "Enter a Season name.")
      .max(100, "Season name must be 100 characters or fewer."),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    initialDates: z.array(isoDateSchema).max(104, "Too many initial League Days.").optional(),
    scheduleGenerator: scheduleGeneratorSchema.optional(),
    rolloverFromSeasonId: z.string().min(1).nullable().optional(),
    includeSubList: z.boolean().optional(),
    // Omitted means "use the League default".
    fee: feeInputSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.endDate < data.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date must be on or after the start date.",
      });
      return;
    }
    const spanDays = (isoDateToUtcMs(data.endDate) - isoDateToUtcMs(data.startDate)) / DAY_MS;
    if (spanDays > MAX_SEASON_SPAN_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: `Season span cannot exceed ${MAX_SEASON_SPAN_DAYS} days (2 years).`,
      });
    }
  });

export type CreateSeasonInput = z.input<typeof createSeasonSchema>;
/** What the Season schema hands the server after validation and Fee normalisation. */
export type ParsedCreateSeasonInput = z.output<typeof createSeasonSchema>;

export const updateSeasonSchema = z
  .object({
    leagueId: z.string().min(1),
    seasonId: z.string().min(1),
    name: z
      .string()
      .trim()
      .min(1, "Enter a Season name.")
      .max(100, "Season name must be 100 characters or fewer."),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    // Omitted leaves the existing override; null explicitly clears it.
    fee: feeInputSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.endDate < data.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date must be on or after the start date.",
      });
      return;
    }
    const spanDays = (isoDateToUtcMs(data.endDate) - isoDateToUtcMs(data.startDate)) / DAY_MS;
    if (spanDays > MAX_SEASON_SPAN_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: `Season span cannot exceed ${MAX_SEASON_SPAN_DAYS} days (2 years).`,
      });
    }
  });

export type UpdateSeasonInput = z.input<typeof updateSeasonSchema>;
/** What the Season schema hands the server after validation and Fee normalisation. */
export type ParsedUpdateSeasonInput = z.output<typeof updateSeasonSchema>;

export const seasonActionSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
});

export const addLeagueDaySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  date: isoDateSchema,
  venue: z
    .string()
    .trim()
    .min(1, "Enter a venue name.")
    .max(120, "Venue name is too long.")
    .optional(),
  courtSlots: courtSlotsFieldSchema.optional(),
  notes: z.string().trim().max(300, "Notes must be 300 characters or fewer.").nullable().optional(),
});

export type AddLeagueDayInput = z.input<typeof addLeagueDaySchema>;

export const generateLeagueDaysSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Select at least one weekday.").max(7),
  intervalWeeks: z.union([z.literal(1), z.literal(2)]).default(1),
});

export type GenerateLeagueDaysInput = z.input<typeof generateLeagueDaysSchema>;

export const updateLeagueDaySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  date: isoDateSchema,
  venue: z.string().trim().min(1, "Enter a venue name.").max(120, "Venue name is too long."),
  courtSlots: courtSlotsFieldSchema,
  notes: z.string().trim().max(300, "Notes must be 300 characters or fewer.").nullable().optional(),
});

export type UpdateLeagueDayInput = z.input<typeof updateLeagueDaySchema>;

export const leagueDayActionSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
});

export const cancelLeagueDaySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  notes: z.string().trim().max(300, "Notes must be 300 characters or fewer.").nullable().optional(),
});

export type CancelLeagueDayInput = z.input<typeof cancelLeagueDaySchema>;

export const rescheduleLeagueDaySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  date: isoDateSchema,
  venue: z
    .string()
    .trim()
    .min(1, "Enter a venue name.")
    .max(120, "Venue name is too long.")
    .optional(),
  courtSlots: courtSlotsFieldSchema.optional(),
  notes: z.string().trim().max(300, "Notes must be 300 characters or fewer.").nullable().optional(),
});

export type RescheduleLeagueDayInput = z.input<typeof rescheduleLeagueDaySchema>;

export const createTeamSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1, "Enter a Team name.")
    .max(80, "Team name must be 80 characters or fewer."),
});

export const updateTeamSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  teamId: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1, "Enter a Team name.")
    .max(80, "Team name must be 80 characters or fewer."),
});

export const teamActionSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  teamId: z.string().min(1),
});

export const teamMemberSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  teamId: z.string().min(1),
  playerId: z.string().min(1),
});

export const enrollPoolPlayersSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  playerIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one Player to enroll.")
    .max(500, "Too many Players selected at once (maximum 500)."),
});

export const removePoolPlayerSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  playerId: z.string().min(1),
});

export const enrollSeasonSubPlayersSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  playerIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one Sub List Player.")
    .max(500, "Too many Players selected at once (maximum 500)."),
});

export const removeSeasonSubPlayerSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  playerId: z.string().min(1),
});

export const rolloverSeasonSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  sourceSeasonId: z.string().min(1),
});

export const seasonShareTokenSchema = z.object({
  token: z.string().trim().min(1, "Season share link token is missing."),
});

export const generateTeamScheduleSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  replaceExisting: z.boolean().optional(),
});

export type GenerateTeamScheduleInput = z.input<typeof generateTeamScheduleSchema>;

export const createTeamMatchSchema = z
  .object({
    leagueId: z.string().min(1),
    seasonId: z.string().min(1),
    leagueDayId: z.string().min(1),
    teamAId: z.string().min(1),
    teamBId: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    if (data.teamAId === data.teamBId) {
      ctx.addIssue({
        code: "custom",
        path: ["teamBId"],
        message: "Select two different Teams for a Team Match.",
      });
    }
  });

export type CreateTeamMatchInput = z.input<typeof createTeamMatchSchema>;

export const updateTeamMatchSchema = z
  .object({
    leagueId: z.string().min(1),
    seasonId: z.string().min(1),
    teamMatchId: z.string().min(1),
    leagueDayId: z.string().min(1),
    teamAId: z.string().min(1),
    teamBId: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    if (data.teamAId === data.teamBId) {
      ctx.addIssue({
        code: "custom",
        path: ["teamBId"],
        message: "Select two different Teams for a Team Match.",
      });
    }
  });

export type UpdateTeamMatchInput = z.input<typeof updateTeamMatchSchema>;

export const deleteTeamMatchSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  teamMatchId: z.string().min(1),
});

export const swapTeamMatchTeamsSchema = z
  .object({
    leagueId: z.string().min(1),
    seasonId: z.string().min(1),
    leagueDayId: z.string().min(1),
    firstTeamId: z.string().min(1),
    secondTeamId: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    if (data.firstTeamId === data.secondTeamId) {
      ctx.addIssue({
        code: "custom",
        path: ["secondTeamId"],
        message: "Select two different Teams to swap.",
      });
    }
  });

export type SwapTeamMatchTeamsInput = z.input<typeof swapTeamMatchTeamsSchema>;

export const swapTeamMatchesBetweenDaysSchema = z
  .object({
    leagueId: z.string().min(1),
    seasonId: z.string().min(1),
    firstMatchId: z.string().min(1),
    secondMatchId: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    if (data.firstMatchId === data.secondMatchId) {
      ctx.addIssue({
        code: "custom",
        path: ["secondMatchId"],
        message: "Select two different Team Matches to swap.",
      });
    }
  });

export type SwapTeamMatchesBetweenDaysInput = z.input<typeof swapTeamMatchesBetweenDaysSchema>;

export const setLeagueDayByeSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  teamId: z.string().min(1).nullable(),
});

export type SetLeagueDayByeInput = z.input<typeof setLeagueDayByeSchema>;
