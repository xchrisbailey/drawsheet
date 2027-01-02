import { z } from "zod";

/** Accepts a raw claim code, a /play#claim=... link or a full pasted URL. */
export function normalizeClaimCode(raw: string): string {
  let value = raw.trim();
  if (!value) {
    return "";
  }
  const match = value.match(/(?:[#?&]|^)claim=([^&#\s]+)/);
  if (match?.[1]) {
    value = match[1];
  }
  try {
    value = decodeURIComponent(value);
  } catch {
    // Keep the raw value so validation reports an invalid claim.
  }
  return value.trim();
}

export const claimLeagueSchema = z.object({
  leagueId: z.string().min(1),
});

export const claimPlayerKeySchema = z.object({
  leagueId: z.string().min(1),
  playerId: z.string().min(1),
});

export const claimTokenSchema = z.object({
  token: z
    .string()
    .trim()
    .min(1, "Enter a claim code.")
    .max(2000, "Claim code is too long.")
    .transform(normalizeClaimCode)
    .refine((value) => value.length > 0, "Enter a claim code."),
});

export const unlinkPlayerSchema = z.object({
  playerId: z.string().min(1),
});
