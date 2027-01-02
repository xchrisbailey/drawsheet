import { z } from "zod";

export const discoverFormatSchema = z.enum(["all", "team", "pool"]);
export type DiscoverFormatFilter = z.infer<typeof discoverFormatSchema>;

export const discoverAvailabilitySchema = z.enum(["all", "open", "full", "subs"]);
export type DiscoverAvailabilityFilter = z.infer<typeof discoverAvailabilitySchema>;

export const discoverFiltersSchema = z.object({
  location: z.string().trim().max(200).optional(),
  level: z.string().trim().max(120).optional(),
  schedule: z.string().trim().max(300).optional(),
  format: discoverFormatSchema.optional(),
  availability: discoverAvailabilitySchema.optional(),
});

export type DiscoverFilters = z.infer<typeof discoverFiltersSchema>;

export const entrySeasonKeySchema = z.object({
  seasonId: z.string().min(1),
});

export type EntrySeasonKeyInput = z.input<typeof entrySeasonKeySchema>;

export const entrySeasonOrganizerKeySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
});

export type EntrySeasonOrganizerKeyInput = z.input<typeof entrySeasonOrganizerKeySchema>;

export const applicationDecisionSchema = entrySeasonOrganizerKeySchema.extend({
  applicationId: z.string().trim().min(1).max(256),
});

export type ApplicationDecisionInput = z.input<typeof applicationDecisionSchema>;
