import { z } from "zod";
import { isValidIanaTimeZone } from "#/features/leagues/leagues.schema.ts";

export const PLAYING_PREFERENCES = [
  "singles",
  "doubles",
  "mixed_doubles",
  "competitive",
  "recreational",
] as const;

export type PlayingPreference = (typeof PLAYING_PREFERENCES)[number];

export const PLAYING_PREFERENCE_OPTIONS: ReadonlyArray<{
  value: PlayingPreference;
  label: string;
  description: string;
}> = [
  { value: "singles", label: "Singles", description: "One-on-one matches" },
  { value: "doubles", label: "Doubles", description: "Two-player teams" },
  {
    value: "mixed_doubles",
    label: "Mixed doubles",
    description: "One man and one woman per side",
  },
  { value: "competitive", label: "Competitive", description: "League and match play" },
  { value: "recreational", label: "Recreational", description: "Casual hit-and-play" },
];

export function isPlayingPreference(value: string): value is PlayingPreference {
  return PLAYING_PREFERENCES.some((preference) => preference === value);
}

export const PROFILE_PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const PROFILE_PHOTO_ACCEPT = PROFILE_PHOTO_TYPES.join(",");
export const PROFILE_PHOTO_MAX_BYTES = 1024 * 1024;
export const PROFILE_PHOTO_DATA_URL_MAX_LENGTH = 32 + Math.ceil(PROFILE_PHOTO_MAX_BYTES / 3) * 4;
export const PROFILE_PHOTO_ERROR =
  "Upload a PNG, JPEG or WebP image up to 1 MB stored on Drawsheet.";

export function isProfilePhotoMimeType(value: string): boolean {
  return PROFILE_PHOTO_TYPES.some((type) => type === value);
}

const PROFILE_PHOTO_PATTERN = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

function matchesRasterSignature(binary: string, format: "png" | "jpeg" | "webp"): boolean {
  if (format === "png") {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return (
      binary.length >= signature.length &&
      signature.every((byte, index) => binary.charCodeAt(index) === byte)
    );
  }
  if (format === "jpeg") {
    return (
      binary.length >= 3 &&
      binary.charCodeAt(0) === 0xff &&
      binary.charCodeAt(1) === 0xd8 &&
      binary.charCodeAt(2) === 0xff
    );
  }
  return binary.length >= 12 && binary.slice(0, 4) === "RIFF" && binary.slice(8, 12) === "WEBP";
}

/**
 * Photos must be inline raster data URLs. Remote URLs are rejected so viewing a
 * profile can never trigger a third-party request, and SVG is excluded so the
 * data URL cannot carry script.
 */
export function isValidProfilePhotoDataUrl(value: string): boolean {
  if (value.length > PROFILE_PHOTO_DATA_URL_MAX_LENGTH) {
    return false;
  }
  const match = PROFILE_PHOTO_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const format = match[1];
  const payload = match[2];
  if (!format || !payload || payload.length % 4 !== 0) {
    return false;
  }
  let binary: string;
  try {
    binary = atob(payload);
  } catch {
    return false;
  }
  if (binary.length === 0 || binary.length > PROFILE_PHOTO_MAX_BYTES) {
    return false;
  }
  if (format === "png" || format === "jpeg" || format === "webp") {
    return matchesRasterSignature(binary, format);
  }
  return false;
}

const profilePhotoSchema = z
  .string()
  .max(PROFILE_PHOTO_DATA_URL_MAX_LENGTH, "Photo is too large.")
  .refine(isValidProfilePhotoDataUrl, PROFILE_PHOTO_ERROR)
  .nullable();

const ntrpSchema = z
  .number("Enter a valid NTRP rating.")
  .min(1, "NTRP must be between 1.0 and 7.0.")
  .max(7, "NTRP must be between 1.0 and 7.0.")
  .refine(
    (value) => Math.abs(value * 2 - Math.round(value * 2)) < 1e-9,
    "Enter NTRP in 0.5 steps (for example 4.0).",
  )
  .nullable();

const utrSchema = z
  .number("Enter a valid UTR rating.")
  .min(1, "UTR must be between 1.00 and 16.50.")
  .max(16.5, "UTR must be between 1.00 and 16.50.")
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    "UTR can have at most two decimal places.",
  )
  .nullable();

export const playerProfileInputSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Enter the name other Players should see.")
    .max(80, "Display name must be 80 characters or fewer."),
  photo: profilePhotoSchema,
  location: z.string().trim().max(120, "Location must be 120 characters or fewer."),
  radius: z
    .number("Enter a valid travel radius.")
    .int("Travel radius must be a whole number of miles.")
    .min(0, "Travel radius cannot be negative.")
    .max(500, "Travel radius cannot exceed 500 miles.")
    .nullable(),
  timezone: z
    .string()
    .trim()
    .min(1, "Select a timezone.")
    .refine(isValidIanaTimeZone, "Select a valid IANA timezone."),
  availability: z.string().trim().max(1000, "Availability must be 1000 characters or fewer."),
  preferences: z
    .array(z.enum(PLAYING_PREFERENCES))
    .max(PLAYING_PREFERENCES.length)
    .refine(
      (items) => new Set(items).size === items.length,
      "Choose each playing preference once.",
    ),
  ntrp: ntrpSchema,
  utr: utrSchema,
  regular: z.boolean(),
  sub: z.boolean(),
  discoverable: z.boolean(),
  paused: z.boolean(),
  unavailable: z.boolean(),
  notify: z.boolean(),
});

export type PlayerProfileInput = z.infer<typeof playerProfileInputSchema>;

export const emptyPlayerProfileInput = (displayName = ""): PlayerProfileInput => ({
  displayName,
  photo: null,
  location: "",
  radius: null,
  timezone: "UTC",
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
});
