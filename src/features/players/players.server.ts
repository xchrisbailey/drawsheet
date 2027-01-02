import { checkReactivation } from "#/features/community/capacity.server.ts";
import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import type { PlayerPortalLeagueDay } from "#/features/availability/availability.server.ts";
import { getPlayerPortalUpcomingLeagueDays } from "#/features/availability/availability.server.ts";
import type { ApplicableFee } from "#/features/leagues/fees.ts";
import { applicableFeeFor } from "#/features/leagues/fees.ts";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import type { PublicSeasonLeagueDay, TeamRef } from "#/features/seasons/seasons.server.ts";
import { getSeasonFeeRole, loadPublicSeasonLeagueDays } from "#/features/seasons/seasons.server.ts";
import type { SeasonStandings } from "#/features/results/results.schema.ts";
import { computeSeasonStandings } from "#/features/results/results.server.ts";
import type { Clock } from "#/server/clock.ts";
import { systemClock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { buildPlayerMagicPath, buildPlayerMagicUrl, hashToken } from "#/server/tokens.ts";
import type {
  CourtSlot,
  GenderCategory,
  LeagueDiscipline,
  LeagueFormat,
  PlayerGender,
  PlayerNotificationChannel,
} from "#/server/schema.ts";
import {
  league,
  player,
  season,
  seasonPoolMember,
  seasonSubMember,
  team,
  teamMember,
} from "#/server/schema.ts";
import { parsePlayerGenderValue } from "./player-gender.ts";
import type { ParsedPlayerInput } from "./players.schema.ts";
import {
  isValidEmail,
  isValidPhone,
  normalizeEmail,
  normalizeOptionalText,
  normalizePhoneKey,
} from "./players.schema.ts";

export type OrganizerPlayer = {
  id: string;
  leagueId: string;
  name: string;
  email: string | null;
  phone: string | null;
  preferredChannel: PlayerNotificationChannel;
  skillLabel: string | null;
  gender: PlayerGender;
  isSubList: boolean;
  active: boolean;
  smsOptedOut: boolean;
  emailOptedOut: boolean;
  magicToken: string | null;
  magicPath: string | null;
  magicUrl: string | null;
  magicTokenIssuedAt: Date | null;
  magicTokenRevokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type LeaguePlayersResult = {
  leagueId: string;
  rosterPlayers: Array<OrganizerPlayer>;
  subListPlayers: Array<OrganizerPlayer>;
  counts: {
    activeRoster: number;
    inactiveRoster: number;
    activeSubList: number;
    inactiveSubList: number;
  };
};

export type ImportRowStatus = "ready" | "duplicate_existing" | "duplicate_in_import" | "invalid";

export type BulkImportPreviewRow = {
  lineNumber: number;
  name: string;
  email: string | null;
  phone: string | null;
  skillLabel: string | null;
  gender: PlayerGender;
  preferredChannel: PlayerNotificationChannel | null;
  status: ImportRowStatus;
  message: string | null;
};

export type BulkImportPreview = {
  rows: Array<BulkImportPreviewRow>;
  summary: {
    total: number;
    readyCount: number;
    duplicateCount: number;
    invalidCount: number;
  };
};

export type BulkImportCommitResult = {
  importedPlayers: Array<OrganizerPlayer>;
  skippedDuplicates: Array<BulkImportPreviewRow>;
  invalidRows: Array<BulkImportPreviewRow>;
};

export type PublicRosterPlayer = {
  id: string;
  name: string;
  skillLabel: string | null;
  isSubList: boolean;
};

export type PlayerPortalSeason = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  playerTeam: TeamRef | null;
  /** The Fee this Player owes in this Season, or null when none applies. */
  fee: ApplicableFee | null;
  leagueDays: Array<PublicSeasonLeagueDay>;
  standings?: SeasonStandings;
};

export type PlayerPortalView =
  | { status: "invalid" }
  | { status: "inactive" }
  | {
      status: "valid";
      league: {
        id: string;
        name: string;
        discipline: LeagueDiscipline;
        format: LeagueFormat;
        genderCategory: GenderCategory;
        timezone: string;
        defaultVenue: string;
        defaultCourtSlots: Array<CourtSlot>;
      };
      player: {
        id: string;
        name: string;
        skillLabel: string | null;
        isSubList: boolean;
        preferredChannel: PlayerNotificationChannel;
      };
      rosterPlayers: Array<PublicRosterPlayer>;
      subListPlayers: Array<PublicRosterPlayer>;
      seasons: Array<PlayerPortalSeason>;
      nextLeagueDay: PlayerPortalLeagueDay | null;
      futureLeagueDays: Array<PlayerPortalLeagueDay>;
    };

export function generateMagicToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export { buildPlayerMagicPath };

export function toOrganizerPlayer(
  row: typeof player.$inferSelect,
  baseURL: string,
): OrganizerPlayer {
  const magicPath = row.magicToken ? buildPlayerMagicPath(row.magicToken) : null;
  return {
    id: row.id,
    leagueId: row.leagueId,
    name: row.name,
    email: row.email,
    phone: row.phone,
    preferredChannel: row.preferredChannel,
    skillLabel: row.skillLabel,
    gender: row.gender,
    isSubList: row.isSubList,
    active: row.active,
    smsOptedOut: row.smsOptedOut,
    emailOptedOut: row.emailOptedOut,
    magicToken: row.magicToken,
    magicPath,
    magicUrl: buildPlayerMagicUrl(row.magicToken, baseURL),
    magicTokenIssuedAt: row.magicTokenIssuedAt,
    magicTokenRevokedAt: row.magicTokenRevokedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type DbQueryRunner = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export function assertNoDuplicateContact(
  db: DbQueryRunner,
  leagueId: string,
  emailNormalized: string | null,
  phoneNormalized: string | null,
  excludePlayerId?: string,
): void {
  if (emailNormalized) {
    const [existingByEmail] = db
      .select({ id: player.id, name: player.name, active: player.active })
      .from(player)
      .where(
        and(
          eq(player.leagueId, leagueId),
          eq(player.emailNormalized, emailNormalized),
          excludePlayerId ? ne(player.id, excludePlayerId) : undefined,
        ),
      )
      .limit(1)
      .all();

    if (existingByEmail) {
      const inactiveNote = existingByEmail.active ? "" : " (currently deactivated)";
      throw new AppError(
        "CONFLICT",
        `${existingByEmail.name} already uses this email in this League${inactiveNote}.`,
        "email",
      );
    }
  }

  if (phoneNormalized) {
    const [existingByPhone] = db
      .select({ id: player.id, name: player.name, active: player.active })
      .from(player)
      .where(
        and(
          eq(player.leagueId, leagueId),
          eq(player.phoneNormalized, phoneNormalized),
          excludePlayerId ? ne(player.id, excludePlayerId) : undefined,
        ),
      )
      .limit(1)
      .all();

    if (existingByPhone) {
      const inactiveNote = existingByPhone.active ? "" : " (currently deactivated)";
      throw new AppError(
        "CONFLICT",
        `${existingByPhone.name} already uses this phone number in this League${inactiveNote}.`,
        "phone",
      );
    }
  }
}

export async function listLeaguePlayers(
  db: Db,
  organizerId: string,
  leagueId: string,
  baseURL = "http://localhost:3000",
): Promise<LeaguePlayersResult> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const rows = await db
    .select()
    .from(player)
    .where(eq(player.leagueId, leagueId))
    .orderBy(desc(player.active), asc(player.name), asc(player.createdAt));

  const rosterPlayers: Array<OrganizerPlayer> = [];
  const subListPlayers: Array<OrganizerPlayer> = [];
  let activeRoster = 0;
  let inactiveRoster = 0;
  let activeSubList = 0;
  let inactiveSubList = 0;

  for (const row of rows) {
    const mapped = toOrganizerPlayer(row, baseURL);
    if (mapped.isSubList) {
      subListPlayers.push(mapped);
      if (mapped.active) {
        activeSubList += 1;
      } else {
        inactiveSubList += 1;
      }
    } else {
      rosterPlayers.push(mapped);
      if (mapped.active) {
        activeRoster += 1;
      } else {
        inactiveRoster += 1;
      }
    }
  }

  return {
    leagueId,
    rosterPlayers,
    subListPlayers,
    counts: {
      activeRoster,
      inactiveRoster,
      activeSubList,
      inactiveSubList,
    },
  };
}

export async function createPlayer(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  input: ParsedPlayerInput,
  baseURL = "http://localhost:3000",
): Promise<OrganizerPlayer> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();
  const id = randomUUID();
  const emailNormalized = normalizeEmail(input.email);
  const phoneNormalized = normalizePhoneKey(input.phone);
  const { token, tokenHash } = generateMagicToken();

  const created = db.transaction((tx) => {
    assertNoDuplicateContact(tx, leagueId, emailNormalized, phoneNormalized);

    const [inserted] = tx
      .insert(player)
      .values({
        id,
        leagueId,
        name: input.name,
        email: input.email,
        emailNormalized,
        phone: input.phone,
        phoneNormalized,
        preferredChannel: input.preferredChannel,
        skillLabel: input.skillLabel,
        gender: input.gender ?? "not_set",
        isSubList: input.isSubList,
        active: true,
        smsOptedOut: false,
        emailOptedOut: false,
        magicToken: token,
        magicTokenHash: tokenHash,
        magicTokenIssuedAt: now,
        magicTokenRevokedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .all();

    if (!inserted) {
      throw new AppError("INTERNAL", "Failed to create Player.");
    }
    return inserted;
  });

  return toOrganizerPlayer(created, baseURL);
}

export async function updatePlayer(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  playerId: string,
  input: ParsedPlayerInput,
  baseURL = "http://localhost:3000",
): Promise<OrganizerPlayer> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();
  const emailNormalized = normalizeEmail(input.email);
  const phoneNormalized = normalizePhoneKey(input.phone);

  const updated = db.transaction((tx) => {
    const [existing] = tx
      .select({ id: player.id, gender: player.gender, email: player.email, phone: player.phone })
      .from(player)
      .where(and(eq(player.id, playerId), eq(player.leagueId, leagueId)))
      .limit(1)
      .all();

    if (!existing) {
      throw new AppError("NOT_FOUND", "Player not found in this League.");
    }

    if ((existing.email || existing.phone) && !input.email && !input.phone) {
      throw new AppError("VALIDATION", "Keep a phone number or email for notifications.", "email");
    }
    assertNoDuplicateContact(tx, leagueId, emailNormalized, phoneNormalized, playerId);

    const [row] = tx
      .update(player)
      .set({
        name: input.name,
        email: input.email,
        emailNormalized,
        phone: input.phone,
        phoneNormalized,
        preferredChannel: input.preferredChannel,
        skillLabel: input.skillLabel,
        gender: input.gender ?? existing.gender,
        isSubList: input.isSubList,
        updatedAt: now,
      })
      .where(and(eq(player.id, playerId), eq(player.leagueId, leagueId)))
      .returning()
      .all();

    if (!row) {
      throw new AppError("NOT_FOUND", "Player not found in this League.");
    }
    syncPlayerSeasonMembershipsTx(tx, leagueId, row, now);
    return row;
  });

  return toOrganizerPlayer(updated, baseURL);
}

type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function syncPlayerSeasonMembershipsTx(
  tx: DbTx,
  leagueId: string,
  playerRow: { id: string; active: boolean; isSubList: boolean },
  now: Date,
): void {
  const seasonIds = tx
    .select({ id: season.id })
    .from(season)
    .where(eq(season.leagueId, leagueId))
    .all()
    .map((s) => s.id);

  if (seasonIds.length === 0) {
    return;
  }

  if (playerRow.active && !playerRow.isSubList) {
    checkReactivation(tx, playerRow.id);
  }
  if (playerRow.isSubList) {
    tx.delete(teamMember)
      .where(and(eq(teamMember.playerId, playerRow.id), inArray(teamMember.seasonId, seasonIds)))
      .run();
    tx.delete(seasonPoolMember)
      .where(
        and(
          eq(seasonPoolMember.playerId, playerRow.id),
          inArray(seasonPoolMember.seasonId, seasonIds),
        ),
      )
      .run();

    if (playerRow.active) {
      const seasonsWithRosterOrSubList = new Set<string>();
      for (const r of tx
        .select({ seasonId: team.seasonId })
        .from(team)
        .where(inArray(team.seasonId, seasonIds))
        .all()) {
        seasonsWithRosterOrSubList.add(r.seasonId);
      }
      for (const r of tx
        .select({ seasonId: teamMember.seasonId })
        .from(teamMember)
        .where(inArray(teamMember.seasonId, seasonIds))
        .all()) {
        seasonsWithRosterOrSubList.add(r.seasonId);
      }
      for (const r of tx
        .select({ seasonId: seasonPoolMember.seasonId })
        .from(seasonPoolMember)
        .where(inArray(seasonPoolMember.seasonId, seasonIds))
        .all()) {
        seasonsWithRosterOrSubList.add(r.seasonId);
      }
      for (const r of tx
        .select({ seasonId: seasonSubMember.seasonId })
        .from(seasonSubMember)
        .where(inArray(seasonSubMember.seasonId, seasonIds))
        .all()) {
        seasonsWithRosterOrSubList.add(r.seasonId);
      }

      for (const seasonId of seasonsWithRosterOrSubList) {
        tx.insert(seasonSubMember)
          .values({
            seasonId,
            playerId: playerRow.id,
            createdAt: now,
          })
          .onConflictDoNothing()
          .run();
      }
    }
  } else {
    tx.delete(seasonSubMember)
      .where(
        and(
          eq(seasonSubMember.playerId, playerRow.id),
          inArray(seasonSubMember.seasonId, seasonIds),
        ),
      )
      .run();
  }
}

async function updatePlayerFlags(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  playerId: string,
  patch: Partial<{ active: boolean; isSubList: boolean }>,
  baseURL: string,
): Promise<OrganizerPlayer> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();
  const updated = db.transaction((tx) => {
    const [row] = tx
      .update(player)
      .set({ ...patch, updatedAt: now })
      .where(and(eq(player.id, playerId), eq(player.leagueId, leagueId)))
      .returning()
      .all();

    if (!row) {
      throw new AppError("NOT_FOUND", "Player not found in this League.");
    }

    syncPlayerSeasonMembershipsTx(tx, leagueId, row, now);
    return row;
  });

  return toOrganizerPlayer(updated, baseURL);
}

export async function setPlayerActive(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  playerId: string,
  active: boolean,
  baseURL = "http://localhost:3000",
): Promise<OrganizerPlayer> {
  return updatePlayerFlags(db, clock, organizerId, leagueId, playerId, { active }, baseURL);
}

export async function setPlayerSubList(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  playerId: string,
  isSubList: boolean,
  baseURL = "http://localhost:3000",
): Promise<OrganizerPlayer> {
  return updatePlayerFlags(db, clock, organizerId, leagueId, playerId, { isSubList }, baseURL);
}

export async function regeneratePlayerMagicLink(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  playerId: string,
  baseURL = "http://localhost:3000",
): Promise<OrganizerPlayer> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();
  const { token, tokenHash } = generateMagicToken();

  const [updated] = await db
    .update(player)
    .set({
      magicToken: token,
      magicTokenHash: tokenHash,
      magicTokenIssuedAt: now,
      magicTokenRevokedAt: null,
      updatedAt: now,
    })
    .where(and(eq(player.id, playerId), eq(player.leagueId, leagueId)))
    .returning();

  if (!updated) {
    throw new AppError("NOT_FOUND", "Player not found in this League.");
  }

  return toOrganizerPlayer(updated, baseURL);
}

export async function revokePlayerMagicLink(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  playerId: string,
  baseURL = "http://localhost:3000",
): Promise<OrganizerPlayer> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();

  const [updated] = await db
    .update(player)
    .set({
      magicToken: null,
      magicTokenHash: null,
      magicTokenRevokedAt: now,
      updatedAt: now,
    })
    .where(and(eq(player.id, playerId), eq(player.leagueId, leagueId)))
    .returning();

  if (!updated) {
    throw new AppError("NOT_FOUND", "Player not found in this League.");
  }

  return toOrganizerPlayer(updated, baseURL);
}

type DelimitedLine = {
  lineNumber: number;
  cells: Array<string>;
};

function parseDelimitedLine(line: string, delimiter: string): Array<string> {
  const cells: Array<string> = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  cells.push(current.trim());
  return cells;
}

function detectDelimiter(lines: Array<{ lineNumber: number; text: string }>): string {
  for (const entry of lines) {
    if (entry.text.includes("\t")) {
      return "\t";
    }
  }
  return ",";
}

type ColumnMapping = {
  nameIndex: number;
  emailIndex: number;
  phoneIndex: number;
  skillIndex: number;
  genderIndex: number;
  hasHeader: boolean;
};

function resolveColumnMapping(firstCells: Array<string>): ColumnMapping {
  const normalized = firstCells.map((c) => c.trim().toLowerCase());
  const findCol = (aliases: ReadonlyArray<string>) =>
    normalized.findIndex((cell) => aliases.includes(cell));

  const nameIdx = findCol(["name", "player", "player name"]);
  const emailIdx = findCol(["email", "e-mail", "email address"]);
  const phoneIdx = findCol(["phone", "phone number", "mobile", "cell", "sms"]);
  const skillIdx = findCol(["skill", "skill label", "rating", "level", "ntrp"]);
  const genderIdx = findCol(["gender", "sex"]);

  const matchedCount = [nameIdx, emailIdx, phoneIdx, skillIdx, genderIdx].filter(
    (i) => i >= 0,
  ).length;
  if (matchedCount >= 2 || nameIdx >= 0) {
    return {
      nameIndex: nameIdx,
      emailIndex: emailIdx,
      phoneIndex: phoneIdx,
      skillIndex: skillIdx,
      genderIndex: genderIdx,
      hasHeader: true,
    };
  }

  return {
    nameIndex: 0,
    emailIndex: 1,
    phoneIndex: 2,
    skillIndex: 3,
    genderIndex: 4,
    hasHeader: false,
  };
}

function computeImportPreview(db: Db, leagueId: string, rawText: string): BulkImportPreview {
  const rawLines = rawText.replaceAll("\r\n", "\n").replaceAll("\r", "\n").split("\n");
  const nonEmptyLines: Array<{ lineNumber: number; text: string }> = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const text = rawLines[i] ?? "";
    if (text.trim().length > 0) {
      nonEmptyLines.push({ lineNumber: i + 1, text });
    }
  }

  if (nonEmptyLines.length === 0) {
    return {
      rows: [],
      summary: { total: 0, readyCount: 0, duplicateCount: 0, invalidCount: 0 },
    };
  }

  const delimiter = detectDelimiter(nonEmptyLines);
  const parsedLines: Array<DelimitedLine> = nonEmptyLines.map((entry) => ({
    lineNumber: entry.lineNumber,
    cells: parseDelimitedLine(entry.text, delimiter),
  }));

  const firstLine = parsedLines[0];
  if (!firstLine) {
    return {
      rows: [],
      summary: { total: 0, readyCount: 0, duplicateCount: 0, invalidCount: 0 },
    };
  }

  const mapping = resolveColumnMapping(firstLine.cells);
  const dataLines = mapping.hasHeader ? parsedLines.slice(1) : parsedLines;
  if (dataLines.length > 500) {
    throw new AppError("VALIDATION", "Bulk import supports at most 500 rows per batch.", "rawText");
  }

  const existingPlayers = db
    .select({
      name: player.name,
      emailNormalized: player.emailNormalized,
      phoneNormalized: player.phoneNormalized,
    })
    .from(player)
    .where(eq(player.leagueId, leagueId))
    .all();

  const existingByEmail = new Map<string, string>();
  const existingByPhone = new Map<string, string>();
  for (const existing of existingPlayers) {
    if (existing.emailNormalized) {
      existingByEmail.set(existing.emailNormalized, existing.name);
    }
    if (existing.phoneNormalized) {
      existingByPhone.set(existing.phoneNormalized, existing.name);
    }
  }

  const batchEmailLines = new Map<string, number>();
  const batchPhoneLines = new Map<string, number>();

  const rows: Array<BulkImportPreviewRow> = [];
  let readyCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;

  for (const entry of dataLines) {
    const rawName = normalizeOptionalText(entry.cells[mapping.nameIndex]) ?? "";
    const email = normalizeOptionalText(entry.cells[mapping.emailIndex]);
    const phone = normalizeOptionalText(entry.cells[mapping.phoneIndex]);
    const skillLabel = normalizeOptionalText(entry.cells[mapping.skillIndex]);
    const rawGender = normalizeOptionalText(entry.cells[mapping.genderIndex]);
    const parsedGender = parsePlayerGenderValue(rawGender);
    const gender: PlayerGender = parsedGender ?? "not_set";

    const errors: Array<string> = [];
    if (!rawName) {
      errors.push("Name is required.");
    } else if (rawName.length > 100) {
      errors.push("Name must be 100 characters or fewer.");
    }

    if (parsedGender === null) {
      errors.push(
        `Gender "${rawGender ?? ""}" is not recognised. Use M, Man, Male, W, F, Woman, Female, or leave blank.`,
      );
    }

    if (email && !isValidEmail(email)) {
      errors.push("Invalid email address.");
    }
    if (phone && !isValidPhone(phone)) {
      errors.push("Invalid phone number.");
    }
    if (!email && !phone) {
      errors.push("Provide at least an email address or phone number.");
    }
    if (skillLabel && skillLabel.length > 40) {
      errors.push("Skill label must be 40 characters or fewer.");
    }

    const preferredChannel: PlayerNotificationChannel | null =
      email && phone ? "both" : email ? "email" : phone ? "sms" : null;

    if (errors.length > 0) {
      invalidCount += 1;
      rows.push({
        lineNumber: entry.lineNumber,
        name: rawName,
        email,
        phone,
        skillLabel,
        gender,
        preferredChannel,
        status: "invalid",
        message: errors.join(" "),
      });
      continue;
    }

    const emailKey = normalizeEmail(email);
    const phoneKey = normalizePhoneKey(phone);

    const existingEmailOwner = emailKey ? existingByEmail.get(emailKey) : undefined;
    const existingPhoneOwner = phoneKey ? existingByPhone.get(phoneKey) : undefined;
    if (existingEmailOwner || existingPhoneOwner) {
      duplicateCount += 1;
      const reason = existingEmailOwner
        ? `Matches existing Player (${existingEmailOwner}) by email.`
        : `Matches existing Player (${existingPhoneOwner}) by phone.`;
      rows.push({
        lineNumber: entry.lineNumber,
        name: rawName,
        email,
        phone,
        skillLabel,
        gender,
        preferredChannel,
        status: "duplicate_existing",
        message: reason,
      });
      continue;
    }

    const batchEmailLine = emailKey ? batchEmailLines.get(emailKey) : undefined;
    const batchPhoneLine = phoneKey ? batchPhoneLines.get(phoneKey) : undefined;
    if (batchEmailLine !== undefined || batchPhoneLine !== undefined) {
      duplicateCount += 1;
      const reason =
        batchEmailLine !== undefined
          ? `Duplicate email in import (line ${batchEmailLine}).`
          : `Duplicate phone in import (line ${batchPhoneLine}).`;
      rows.push({
        lineNumber: entry.lineNumber,
        name: rawName,
        email,
        phone,
        skillLabel,
        gender,
        preferredChannel,
        status: "duplicate_in_import",
        message: reason,
      });
      continue;
    }

    if (emailKey) {
      batchEmailLines.set(emailKey, entry.lineNumber);
    }
    if (phoneKey) {
      batchPhoneLines.set(phoneKey, entry.lineNumber);
    }

    readyCount += 1;
    rows.push({
      lineNumber: entry.lineNumber,
      name: rawName,
      email,
      phone,
      skillLabel,
      gender,
      preferredChannel,
      status: "ready",
      message: null,
    });
  }

  return {
    rows,
    summary: {
      total: rows.length,
      readyCount,
      duplicateCount,
      invalidCount,
    },
  };
}

export async function previewBulkImportPlayers(
  db: Db,
  organizerId: string,
  leagueId: string,
  input: { rawText: string; isSubList: boolean },
): Promise<BulkImportPreview> {
  await requireLeagueAccess(db, organizerId, leagueId);
  return computeImportPreview(db, leagueId, input.rawText);
}

export async function commitBulkImportPlayers(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  input: { rawText: string; isSubList: boolean },
  baseURL = "http://localhost:3000",
): Promise<BulkImportCommitResult> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();

  return db.transaction((tx) => {
    const preview = computeImportPreview(tx, leagueId, input.rawText);
    const importedPlayers: Array<OrganizerPlayer> = [];
    const skippedDuplicates: Array<BulkImportPreviewRow> = [];
    const invalidRows: Array<BulkImportPreviewRow> = [];

    for (const row of preview.rows) {
      if (row.status === "invalid") {
        invalidRows.push(row);
        continue;
      }
      if (row.status === "duplicate_existing" || row.status === "duplicate_in_import") {
        skippedDuplicates.push(row);
        continue;
      }
      if (!row.preferredChannel) {
        invalidRows.push(row);
        continue;
      }

      const { token, tokenHash } = generateMagicToken();
      const [inserted] = tx
        .insert(player)
        .values({
          id: randomUUID(),
          leagueId,
          name: row.name,
          email: row.email,
          emailNormalized: normalizeEmail(row.email),
          phone: row.phone,
          phoneNormalized: normalizePhoneKey(row.phone),
          preferredChannel: row.preferredChannel,
          skillLabel: row.skillLabel,
          gender: row.gender,
          isSubList: input.isSubList,
          active: true,
          smsOptedOut: false,
          emailOptedOut: false,
          magicToken: token,
          magicTokenHash: tokenHash,
          magicTokenIssuedAt: now,
          magicTokenRevokedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .all();

      if (inserted) {
        importedPlayers.push(toOrganizerPlayer(inserted, baseURL));
      }
    }

    return {
      importedPlayers,
      skippedDuplicates,
      invalidRows,
    };
  });
}

export async function getPlayerPortalByToken(
  db: Db,
  token: string,
  clock: Clock = systemClock,
): Promise<PlayerPortalView> {
  const tokenHash = hashToken(token);

  const [foundPlayer] = await db
    .select({
      id: player.id,
      leagueId: player.leagueId,
      name: player.name,
      skillLabel: player.skillLabel,
      isSubList: player.isSubList,
      preferredChannel: player.preferredChannel,
      active: player.active,
    })
    .from(player)
    .where(eq(player.magicTokenHash, tokenHash))
    .limit(1);

  if (!foundPlayer) {
    return { status: "invalid" };
  }

  if (!foundPlayer.active) {
    return { status: "inactive" };
  }

  const [foundLeague] = await db
    .select({
      id: league.id,
      name: league.name,
      discipline: league.discipline,
      format: league.format,
      genderCategory: league.genderCategory,
      timezone: league.timezone,
      defaultVenue: league.defaultVenue,
      defaultCourtSlots: league.defaultCourtSlots,
      feeKind: league.feeKind,
      feeAmountCents: league.feeAmountCents,
      feeSubPerPlayCents: league.feeSubPerPlayCents,
      feePaymentNote: league.feePaymentNote,
    })
    .from(league)
    .where(eq(league.id, foundPlayer.leagueId))
    .limit(1);

  if (!foundLeague) {
    return { status: "invalid" };
  }

  const publicPlayers = await db
    .select({
      id: player.id,
      name: player.name,
      skillLabel: player.skillLabel,
      isSubList: player.isSubList,
    })
    .from(player)
    .where(and(eq(player.leagueId, foundLeague.id), eq(player.active, true)))
    .orderBy(asc(player.name), asc(player.createdAt));

  const rosterPlayers: Array<PublicRosterPlayer> = [];
  const subListPlayers: Array<PublicRosterPlayer> = [];
  for (const row of publicPlayers) {
    if (row.isSubList) {
      subListPlayers.push(row);
    } else {
      rosterPlayers.push(row);
    }
  }

  const seasonRows = db
    .select({
      id: season.id,
      name: season.name,
      startDate: season.startDate,
      endDate: season.endDate,
      feeKind: season.feeKind,
      feeAmountCents: season.feeAmountCents,
      feeSubPerPlayCents: season.feeSubPerPlayCents,
      feePaymentNote: season.feePaymentNote,
    })
    .from(season)
    .where(eq(season.leagueId, foundLeague.id))
    .orderBy(desc(season.startDate), desc(season.createdAt))
    .all();

  const seasonIds = seasonRows.map((s) => s.id);

  const playerTeamBySeason = new Map<string, TeamRef>();
  if (foundLeague.format === "team" && seasonRows.length > 0) {
    const memberships = db
      .select({
        seasonId: teamMember.seasonId,
        teamId: team.id,
        teamName: team.name,
      })
      .from(teamMember)
      .innerJoin(team, eq(teamMember.teamId, team.id))
      .where(and(inArray(teamMember.seasonId, seasonIds), eq(teamMember.playerId, foundPlayer.id)))
      .all();

    for (const m of memberships) {
      playerTeamBySeason.set(m.seasonId, { id: m.teamId, name: m.teamName });
    }
  }

  const seasons: Array<PlayerPortalSeason> = seasonRows.map((s) => ({
    id: s.id,
    name: s.name,
    startDate: s.startDate,
    endDate: s.endDate,
    playerTeam: playerTeamBySeason.get(s.id) ?? null,
    fee: applicableFeeFor(
      foundLeague,
      s,
      getSeasonFeeRole(db, foundLeague.format, s.id, foundPlayer.id),
    ),
    leagueDays: loadPublicSeasonLeagueDays(
      db,
      s.id,
      foundLeague.timezone,
      foundLeague.format,
      undefined,
      foundLeague.discipline,
    ),
    standings: computeSeasonStandings(db, s.id),
  }));

  const { nextLeagueDay, futureLeagueDays } = await getPlayerPortalUpcomingLeagueDays(db, clock, {
    playerId: foundPlayer.id,
    leagueId: foundLeague.id,
    format: foundLeague.format,
    discipline: foundLeague.discipline,
    timezone: foundLeague.timezone,
    isSubList: foundPlayer.isSubList,
  });

  const leagueView = {
    id: foundLeague.id,
    name: foundLeague.name,
    discipline: foundLeague.discipline,
    format: foundLeague.format,
    genderCategory: foundLeague.genderCategory,
    timezone: foundLeague.timezone,
    defaultVenue: foundLeague.defaultVenue,
    defaultCourtSlots: foundLeague.defaultCourtSlots,
  };

  return {
    status: "valid",
    league: leagueView,
    player: {
      id: foundPlayer.id,
      name: foundPlayer.name,
      skillLabel: foundPlayer.skillLabel,
      isSubList: foundPlayer.isSubList,
      preferredChannel: foundPlayer.preferredChannel,
    },
    rosterPlayers,
    subListPlayers,
    seasons,
    nextLeagueDay,
    futureLeagueDays,
  };
}
