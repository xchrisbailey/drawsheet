import { expect, it } from "vite-plus/test";
import { createTestHarness } from "#/server/test-harness.ts";
import { ensurePlayer } from "./membership.server.ts";

it("creates a separate editable record without copying account contacts or claiming namesakes", async () => {
  const h = createTestHarness();
  try {
    await h.signUp({ name: "Captain", email: "captain@example.org", password: "serve-return-10" });
    const league = await h.createLeague({
      name: "Morning tennis",
      discipline: "singles",
      format: "pool",
      timezone: "UTC",
      defaultVenue: "Park",
      defaultCourtSlots: [{ court: "1", startTime: "09:00" }],
      defaultAskDaysBefore: 4,
      defaultReminderDaysBefore: 1,
    });
    const other = await h.createPlayer(league.id, {
      name: "Riley",
      email: "riley@example.org",
      preferredChannel: "email",
    });
    const { account } = await h.createVisitor().signUpPlayer({
      name: "Riley",
      email: "riley@example.org",
      password: "serve-return-10",
      adultConfirmed: true,
    });
    const enroll = () => h.db.transaction((tx) => ensurePlayer(tx, account.id, league.id));
    const id = enroll();
    expect(id).not.toBe(other.id);
    expect(enroll()).toBe(id);
    const edited = await h.updatePlayer(league.id, id, {
      name: "Riley Jones",
      preferredChannel: "email",
      skillLabel: "3.5",
    });
    expect(edited).toMatchObject({
      name: "Riley Jones",
      phone: null,
      email: null,
      skillLabel: "3.5",
    });
    await h.setPlayerActive(league.id, id, false);
    expect(enroll).toThrow(/reactivate/);
  } finally {
    h.close();
  }
});
