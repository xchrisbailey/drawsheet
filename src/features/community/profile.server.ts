import { eq } from "drizzle-orm";
import type { Db } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { playerProfile, user } from "#/server/schema.ts";
import type { PlayerProfileInput } from "./profile.schema.ts";
import { playerProfileInputSchema } from "./profile.schema.ts";

export type PlayerProfileView = typeof playerProfile.$inferSelect;

const validatePlayerProfileInput = zodValidator(playerProfileInputSchema);

export function isDiscoverable(
  profile: Pick<typeof playerProfile.$inferSelect, "discoverable" | "paused" | "unavailable">,
): boolean {
  return profile.discoverable && !profile.paused && !profile.unavailable;
}

function defaultProfile(userId: string, displayName: string, timezone = "UTC"): PlayerProfileView {
  return {
    userId,
    displayName,
    photo: null,
    location: "",
    radius: null,
    timezone,
    availability: "",
    preferences: [],
    ntrp: null,
    utr: null,
    regular: false,
    sub: false,
    discoverable: false,
    paused: false,
    unavailable: false,
    notify: true,
  };
}

export async function getPlayerProfile(
  db: Db,
  userId: string,
  defaultDisplayName?: string,
): Promise<PlayerProfileView> {
  const row = db
    .select()
    .from(playerProfile)
    .where(eq(playerProfile.userId, userId))
    .limit(1)
    .all()[0];

  if (row) {
    return row;
  }

  let displayName = defaultDisplayName ?? "";
  if (defaultDisplayName === undefined) {
    const accountRow = db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
      .all()[0];
    displayName = accountRow?.name ?? "";
  }

  return defaultProfile(userId, displayName, "UTC");
}

export async function updatePlayerProfile(
  db: Db,
  userId: string,
  input: PlayerProfileInput,
): Promise<PlayerProfileView> {
  const parsed = validatePlayerProfileInput(input);

  const fields = {
    displayName: parsed.displayName,
    photo: parsed.photo,
    location: parsed.location,
    radius: parsed.radius,
    timezone: parsed.timezone,
    availability: parsed.availability,
    preferences: parsed.preferences,
    ntrp: parsed.ntrp,
    utr: parsed.utr,
    regular: parsed.regular,
    sub: parsed.sub,
    discoverable: parsed.discoverable,
    paused: parsed.paused,
    unavailable: parsed.unavailable,
    notify: parsed.notify,
  };

  db.insert(playerProfile)
    .values({ userId, ...fields })
    .onConflictDoUpdate({
      target: playerProfile.userId,
      set: fields,
    })
    .run();

  return getPlayerProfile(db, userId);
}

export const savePlayerProfile = updatePlayerProfile;
