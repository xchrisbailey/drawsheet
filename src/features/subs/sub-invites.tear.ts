import { resolve } from "node:path";
import type { Choice } from "@anomaly/tear/mbt";
import { assert, choice, host, test } from "@anomaly/tear/mbt";
import { eq } from "drizzle-orm";
import type { FakeClock } from "#/server/clock.ts";
import { createFakeClock } from "#/server/clock.ts";
import type { Db, Sqlite } from "#/server/db.ts";
import { createDb, openSqlite } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { runMigrations } from "#/server/migrate.ts";
import type { MemoryNotificationTransport } from "#/server/notifications.ts";
import { createMemoryNotificationTransport } from "#/server/notifications.ts";
import {
  league,
  leagueDay,
  leagueOrganizer,
  match,
  matchSlot,
  player,
  season,
  seasonPoolMember,
  subInvite,
  user,
} from "#/server/schema.ts";
import { cancelSubInvite, respondToSubInvite, sendSubInvite } from "./subs.server.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../../drizzle");

const ORGANIZER_ID = "org-1";
const LEAGUE_ID = "league-1";
const SEASON_ID = "season-1";
const DAY_ID = "day-1";
const MATCH_ID = "match-1";
const OPEN_SLOT_ID = "slot-open";
const REGULAR_ID = "player-regular";
const CANDIDATES = ["sub-1", "sub-2", "sub-3"] as const;
type CandidateId = (typeof CANDIDATES)[number];

interface SubApp {
  sqlite: Sqlite;
  db: Db;
  clock: FakeClock;
  notifications: MemoryNotificationTransport;
}

type Act =
  | { op: "invite"; candidateId: CandidateId }
  | { op: "accept"; inviteId: string; token: string }
  | { op: "decline"; inviteId: string; token: string }
  | { op: "cancel"; inviteId: string };

type Reply =
  | { ok: true; op: "invite"; inviteId: string; token: string; candidateId: CandidateId }
  | { ok: true; op: "accept" | "decline" | "cancel" }
  | { ok: false; code: string; message: string };

interface InviteSnap {
  id: string;
  candidatePlayerId: string;
  status: string;
  cancelReason: string | null;
}

interface Snap {
  slot: {
    status: string;
    playerId: string | null;
    isSub: boolean;
  };
  invites: Array<InviteSnap>;
}

interface ModelState {
  knownInvites: Array<{ id: string; token: string; candidateId: CandidateId }>;
  filledBy: string | null;
}

function seedSubApp(): SubApp {
  const sqlite = openSqlite(":memory:");
  const db = createDb(sqlite);
  runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });

  const clock = createFakeClock("2026-05-01T12:00:00.000Z");
  const notifications = createMemoryNotificationTransport(clock);
  const now = clock.now();

  db.insert(user)
    .values({
      id: ORGANIZER_ID,
      name: "Claire Organizer",
      email: "claire@example.com",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(league)
    .values({
      id: LEAGUE_ID,
      name: "Wednesday Singles",
      discipline: "singles",
      format: "pool",
      genderCategory: "open",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
      feeKind: "none",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(leagueOrganizer)
    .values({
      leagueId: LEAGUE_ID,
      userId: ORGANIZER_ID,
      createdAt: now,
    })
    .run();

  db.insert(season)
    .values({
      id: SEASON_ID,
      leagueId: LEAGUE_ID,
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
      shareToken: "share-token-season-1",
      shareTokenHash: "share-token-hash-season-1",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(leagueDay)
    .values({
      id: DAY_ID,
      leagueId: LEAGUE_ID,
      seasonId: SEASON_ID,
      date: "2026-05-06",
      venue: "Oakridge Tennis Center",
      courtSlots: [{ court: "Court 1", startTime: "18:30" }],
      status: "scheduled",
      lineupStatus: "published",
      lineupPublishedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(player)
    .values([
      {
        id: REGULAR_ID,
        leagueId: LEAGUE_ID,
        name: "Alice Regular",
        email: "alice@example.com",
        preferredChannel: "email",
        isSubList: false,
        isGuest: false,
        gender: "woman",
        magicToken: "magic-regular",
        magicTokenHash: "hash-regular",
        createdAt: now,
        updatedAt: now,
      },
      ...CANDIDATES.map((id, idx) => ({
        id,
        leagueId: LEAGUE_ID,
        name: `Sub ${idx + 1}`,
        email: `${id}@example.com`,
        preferredChannel: "email" as const,
        isSubList: true,
        isGuest: false,
        gender: "not_set" as const,
        magicToken: `magic-${id}`,
        magicTokenHash: `hash-${id}`,
        createdAt: now,
        updatedAt: now,
      })),
    ])
    .run();

  db.insert(seasonPoolMember)
    .values({
      seasonId: SEASON_ID,
      playerId: REGULAR_ID,
      createdAt: now,
    })
    .run();

  db.insert(match)
    .values({
      id: MATCH_ID,
      leagueId: LEAGUE_ID,
      seasonId: SEASON_ID,
      leagueDayId: DAY_ID,
      court: "Court 1",
      startTime: "18:30",
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(matchSlot)
    .values([
      {
        id: "slot-filled",
        matchId: MATCH_ID,
        leagueId: LEAGUE_ID,
        seasonId: SEASON_ID,
        leagueDayId: DAY_ID,
        side: "a",
        position: 1,
        playerId: REGULAR_ID,
        isSub: false,
        status: "assigned",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: OPEN_SLOT_ID,
        matchId: MATCH_ID,
        leagueId: LEAGUE_ID,
        seasonId: SEASON_ID,
        leagueDayId: DAY_ID,
        side: "b",
        position: 1,
        playerId: null,
        isSub: false,
        status: "needs_sub",
        createdAt: now,
        updatedAt: now,
      },
    ])
    .run();

  return { sqlite, db, clock, notifications };
}

const subHost = host<SubApp, Act, Reply, Snap>({
  open: () => seedSubApp(),
  close: (app) => {
    app.sqlite.close();
  },
  act: async (app, action) => {
    app.clock.advanceBy(1000);
    try {
      if (action.op === "invite") {
        const res = await sendSubInvite(
          app.db,
          app.clock,
          app.notifications,
          ORGANIZER_ID,
          LEAGUE_ID,
          SEASON_ID,
          DAY_ID,
          {
            slotTarget: { kind: "slot_id", slotId: OPEN_SLOT_ID },
            subPlayerId: action.candidateId,
            notifyMatchPlayersOnAccept: false,
          },
        );
        return {
          ok: true,
          op: "invite",
          inviteId: res.inviteId,
          token: res.token,
          candidateId: action.candidateId,
        };
      }
      if (action.op === "accept" || action.op === "decline") {
        await respondToSubInvite(app.db, app.clock, app.notifications, {
          token: action.token,
          decision: action.op,
        });
        return { ok: true, op: action.op };
      }
      await cancelSubInvite(
        app.db,
        app.clock,
        ORGANIZER_ID,
        LEAGUE_ID,
        SEASON_ID,
        DAY_ID,
        action.inviteId,
      );
      return { ok: true, op: "cancel" };
    } catch (error) {
      if (error instanceof AppError) {
        return { ok: false, code: error.code, message: error.message };
      }
      throw error;
    }
  },
  observe: (app) => {
    const [slot] = app.db
      .select({
        status: matchSlot.status,
        playerId: matchSlot.playerId,
        isSub: matchSlot.isSub,
      })
      .from(matchSlot)
      .where(eq(matchSlot.id, OPEN_SLOT_ID))
      .limit(1)
      .all();

    if (!slot) {
      throw new Error("Open slot missing from database");
    }

    const invites = app.db
      .select({
        id: subInvite.id,
        candidatePlayerId: subInvite.candidatePlayerId,
        status: subInvite.status,
        cancelReason: subInvite.cancelReason,
      })
      .from(subInvite)
      .where(eq(subInvite.matchSlotId, OPEN_SLOT_ID))
      .all();

    return { slot, invites };
  },
});

function isInviteReply(value: unknown): value is Extract<Reply, { ok: true; op: "invite" }> {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    value.ok === true &&
    "op" in value &&
    value.op === "invite"
  );
}

export default test<Act, ModelState, { app: typeof subHost }>({
  id: "sub-invites",
  description: "Concurrent Sub invite, accept, decline, and cancel lifecycle on an open slot",
  hosts: { app: subHost },
  concurrency: 2,
  maxSteps: 12,
  state: () => ({ knownInvites: [], filledBy: null }),

  choices: (w) => {
    const opts: Array<Choice<Act>> = CANDIDATES.map((candidateId) =>
      choice({ op: "invite", candidateId }),
    );
    for (const inv of w.state.knownInvites) {
      opts.push(
        choice({ op: "accept", inviteId: inv.id, token: inv.token }),
        choice({ op: "decline", inviteId: inv.id, token: inv.token }),
        choice({ op: "cancel", inviteId: inv.id }),
      );
    }
    return opts;
  },

  act: (w, action) => {
    w.hosts.app.send(action);
  },

  reply: (w, _sent, reply) => {
    if (isInviteReply(reply)) {
      w.state.knownInvites.push({
        id: reply.inviteId,
        token: reply.token,
        candidateId: reply.candidateId,
      });
    }
  },

  check: (w) => {
    const { slot, invites } = w.snapshots.app;
    const accepted = invites.filter((i) => i.status === "accepted");
    const pending = invites.filter((i) => i.status === "pending");

    assert(
      accepted.length <= 1,
      `at most one Sub invite may be accepted for a slot (found ${accepted.length})`,
    );

    if (accepted.length === 1) {
      const winner = accepted[0];
      assert(
        slot.status === "assigned",
        `accepted invite must mark slot assigned, got ${slot.status}`,
      );
      assert(
        slot.playerId === (winner?.candidatePlayerId ?? null),
        `slot playerId (${slot.playerId}) must match accepted candidate (${winner?.candidatePlayerId})`,
      );
      assert(slot.isSub, "filled slot must be flagged isSub=true");
      assert(
        pending.length === 0,
        `no pending invites may remain once slot is assigned (found ${pending.length})`,
      );
    } else {
      assert(
        slot.status === "needs_sub",
        `slot without accepted invite must stay needs_sub, got ${slot.status}`,
      );
      assert(slot.playerId === null, `open slot must have null playerId, got ${slot.playerId}`);
    }

    assert(
      pending.length <= 1,
      `at most one pending Sub invite may exist for a slot (found ${pending.length})`,
    );
  },
});
