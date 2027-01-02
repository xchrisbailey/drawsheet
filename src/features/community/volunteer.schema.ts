import { z } from "zod";

export const subEnrollmentSeasonKeySchema = z.object({
  seasonId: z.string().min(1),
});

export const organizerVolunteerSeasonKeySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
});

export const organizerVolunteerKeySchema = organizerVolunteerSeasonKeySchema.extend({
  playerId: z.string().min(1),
});

export type SubEnrollmentSeasonKeyInput = z.input<typeof subEnrollmentSeasonKeySchema>;
export type OrganizerVolunteerSeasonKeyInput = z.input<typeof organizerVolunteerSeasonKeySchema>;
export type OrganizerVolunteerKeyInput = z.input<typeof organizerVolunteerKeySchema>;
