import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import type { PlayerProfileInput } from "./profile.schema.ts";
import { playerProfileInputSchema } from "./profile.schema.ts";
import { getPlayerProfile, isDiscoverable, updatePlayerProfile } from "./profile.server.ts";

const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo=";

const validInput = (overrides: Partial<PlayerProfileInput> = {}): PlayerProfileInput => ({
  displayName: "Avery Stone",
  photo: null,
  location: "Portland, OR",
  radius: 25,
  timezone: "America/Los_Angeles",
  availability: "Tue & Thu after 6pm; Saturday mornings",
  preferences: ["singles", "mixed_doubles", "competitive"],
  ntrp: 4,
  utr: 6.25,
  regular: true,
  sub: true,
  discoverable: true,
  paused: false,
  unavailable: false,
  notify: true,
  ...overrides,
});

describe("player profile server and validation", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("defaults discovery off, persists profile edits including travel radius and photo, and returns them", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { account } = await harness.signUpPlayer({
      name: "Avery Stone",
      email: "avery@example.com",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });

    const initial = await getPlayerProfile(harness.db, account.id);
    expect(initial).toMatchObject({
      userId: account.id,
      displayName: "Avery Stone",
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
    expect(isDiscoverable(initial)).toBe(false);

    const saved = await updatePlayerProfile(
      harness.db,
      account.id,
      validInput({ photo: PNG_DATA_URL }),
    );
    expect(saved).toMatchObject({
      userId: account.id,
      displayName: "Avery Stone",
      photo: PNG_DATA_URL,
      location: "Portland, OR",
      radius: 25,
      timezone: "America/Los_Angeles",
      availability: "Tue & Thu after 6pm; Saturday mornings",
      preferences: ["singles", "mixed_doubles", "competitive"],
      ntrp: 4,
      utr: 6.25,
      regular: true,
      sub: true,
      discoverable: true,
      paused: false,
      unavailable: false,
      notify: true,
    });
    expect(isDiscoverable(saved)).toBe(true);

    const persisted = await getPlayerProfile(harness.db, account.id);
    expect(persisted).toEqual(saved);

    const edited = await updatePlayerProfile(
      harness.db,
      account.id,
      validInput({
        displayName: "Avery S.",
        photo: null,
        location: "Beaverton, OR",
        radius: 60,
        preferences: ["doubles", "recreational"],
        ntrp: 3.5,
        utr: null,
        regular: false,
        sub: true,
        discoverable: false,
        notify: false,
      }),
    );
    expect(edited).toMatchObject({
      displayName: "Avery S.",
      photo: null,
      location: "Beaverton, OR",
      radius: 60,
      preferences: ["doubles", "recreational"],
      ntrp: 3.5,
      utr: null,
      regular: false,
      sub: true,
      discoverable: false,
      notify: false,
    });
    expect(await getPlayerProfile(harness.db, account.id)).toEqual(edited);
    expect(isDiscoverable(edited)).toBe(false);
  });

  it("makes visibility, pause and temporary unavailability changes affect discovery immediately", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { account } = await harness.signUpPlayer({
      name: "Riley Park",
      email: "riley@example.com",
      password: "crosscourt-pass-41",
      adultConfirmed: true,
    });

    const active = await updatePlayerProfile(harness.db, account.id, validInput());
    expect(isDiscoverable(active)).toBe(true);

    const paused = await updatePlayerProfile(harness.db, account.id, validInput({ paused: true }));
    expect(isDiscoverable(paused)).toBe(false);
    expect(isDiscoverable(await getPlayerProfile(harness.db, account.id))).toBe(false);

    const unavailable = await updatePlayerProfile(
      harness.db,
      account.id,
      validInput({ unavailable: true }),
    );
    expect(isDiscoverable(unavailable)).toBe(false);

    const hidden = await updatePlayerProfile(
      harness.db,
      account.id,
      validInput({ discoverable: false }),
    );
    expect(isDiscoverable(hidden)).toBe(false);

    const resumed = await updatePlayerProfile(
      harness.db,
      account.id,
      validInput({ discoverable: true }),
    );
    expect(isDiscoverable(resumed)).toBe(true);
    expect(isDiscoverable(await getPlayerProfile(harness.db, account.id))).toBe(true);
  });

  it("rejects invalid ratings, travel radius, timezone, photo and preferences without overwriting saved data", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { account } = await harness.signUpPlayer({
      name: "Jordan Lee",
      email: "jordan@example.com",
      password: "sliding-backhand-77",
      adultConfirmed: true,
    });

    const baseline = await updatePlayerProfile(
      harness.db,
      account.id,
      validInput({ displayName: "Jordan Lee", radius: 15, ntrp: 4, utr: 5.5 }),
    );

    const invalidInputs: Array<Partial<PlayerProfileInput>> = [
      { ntrp: 0.5 },
      { ntrp: 7.5 },
      { ntrp: 4.25 },
      { utr: 0.5 },
      { utr: 17 },
      { utr: 6.123 },
      { radius: -1 },
      { radius: 501 },
      { radius: 12.5 },
      { timezone: "Mars/Olympus" },
      { displayName: "   " },
      { photo: "https://tracker.example/photo.png" },
      { photo: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" },
      { photo: "data:image/png;base64,QUJD" },
    ];

    for (const invalid of invalidInputs) {
      await expect(
        updatePlayerProfile(harness.db, account.id, validInput(invalid)),
      ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "VALIDATION");
    }

    const parsedUnknownPreference = playerProfileInputSchema.safeParse({
      ...validInput(),
      preferences: ["singles", "pickleball"],
    });
    expect(parsedUnknownPreference.success).toBe(false);

    const duplicatePreference = playerProfileInputSchema.safeParse({
      ...validInput(),
      preferences: ["singles", "singles"],
    });
    expect(duplicatePreference.success).toBe(false);

    const stale = await getPlayerProfile(harness.db, account.id);
    expect(stale).toEqual(baseline);
  });
});
