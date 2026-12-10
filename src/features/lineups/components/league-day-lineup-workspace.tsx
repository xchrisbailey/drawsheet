import {
  BellIcon,
  CheckCircle2Icon,
  ClockIcon,
  CloudRainIcon,
  HelpCircleIcon,
  LockIcon,
  MailIcon,
  MapPinIcon,
  MessageSquareIcon,
  PlusIcon,
  SaveIcon,
  SendIcon,
  ShieldOffIcon,
  SparklesIcon,
  Trash2Icon,
  TriangleAlertIcon,
  TrophyIcon,
  UserPlusIcon,
  UsersIcon,
  XCircleIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import { Radio, RadioGroup, RadioIndicator } from "#/components/ui/radio.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import {
  remindLeagueDayNonRespondersFn,
  sendLeagueDayAvailabilityAskFn,
} from "#/features/availability/availability.functions.ts";
import type {
  AvailabilityDispatchSummary,
  LeagueDayChannelDelivery,
  LeagueDayPlayerAvailability,
} from "#/features/availability/availability.server.ts";
import {
  autoSuggestLineupFn,
  publishLeagueDayLineupFn,
  saveDraftLineupFn,
  updatePublishedLineupFn,
} from "#/features/lineups/lineups.functions.ts";
import type { NotificationScope } from "#/features/lineups/lineups.schema.ts";
import type {
  LeagueDayLineupDetail,
  LineupSlot,
  PoolMatchLineup,
  TeamMatchLineup,
} from "#/features/lineups/lineups.server.ts";
import type {
  GenderNeed,
  MixedDraftMatch,
  MixedWarning,
} from "#/features/lineups/mixed-warnings.ts";
import { computeMixedWarnings, neededGenderForSlot } from "#/features/lineups/mixed-warnings.ts";
import {
  formatRainoutResultNotice,
  RainoutLeagueDayDialog,
} from "#/features/seasons/components/rainout-league-day-dialog.tsx";
import type { MatchScoreDialogTarget } from "#/features/results/components/match-score-dialog.tsx";
import { MatchScoreDialog } from "#/features/results/components/match-score-dialog.tsx";
import type { MatchResultSummary } from "#/features/results/results.schema.ts";
import { formatCourtTimeShort } from "#/features/seasons/seasons.schema.ts";
import type { SubSlotContext } from "#/features/subs/components/sub-workflow-dialog.tsx";
import { SubWorkflowDialog } from "#/features/subs/components/sub-workflow-dialog.tsx";
import { cancelSubInviteFn } from "#/features/subs/subs.functions.ts";
import type { SlotTarget } from "#/features/subs/subs.schema.ts";
import { toAppError } from "#/server/errors.ts";
import type {
  AvailabilityResponse,
  PlayerGender,
  PlayerNotificationChannel,
} from "#/server/schema.ts";

const UNASSIGNED_VALUE = "__unassigned__";
const DEFAULT_SLOT_VALUE = "__default_slot__";

/** The gender a Sub must be for an open slot, reusing the Mixed-pairing rule. */
function neededGenderForSub(
  playerIds: ReadonlyArray<string | null>,
  playerGenderById: ReadonlyMap<string, PlayerGender>,
  position: number,
): GenderNeed | null {
  return neededGenderForSlot(
    playerIds.map((playerId) => ({
      playerId,
      playerName: null,
      gender: playerId ? (playerGenderById.get(playerId) ?? null) : null,
    })),
    position,
  );
}

const CHANNEL_LABELS: Record<PlayerNotificationChannel, string> = {
  email: "Email",
  sms: "SMS",
  both: "SMS & Email",
};

const AVAILABILITY_SHORT: Record<AvailabilityResponse, string> = {
  yes: "Yes",
  maybe: "Maybe",
  no: "No",
};

type DraftTeamLine = {
  matchId: string | null;
  teamMatchId: string;
  lineNumber: number;
  label: string;
  court: string | null;
  startTime: string | null;
  sideAPlayerIds: Array<string | null>;
  sideBPlayerIds: Array<string | null>;
  sideASlotsMeta: Array<LineupSlot>;
  sideBSlotsMeta: Array<LineupSlot>;
  result: MatchResultSummary | null;
};

type DraftPoolMatch = {
  key: string;
  matchId: string | null;
  court: string;
  startTime: string;
  sideAPlayerIds: Array<string | null>;
  sideBPlayerIds: Array<string | null>;
  sideASlotsMeta: Array<LineupSlot>;
  sideBSlotsMeta: Array<LineupSlot>;
  result: MatchResultSummary | null;
};

function buildInitialTeamLines(teamMatches: ReadonlyArray<TeamMatchLineup>): Array<DraftTeamLine> {
  const result: Array<DraftTeamLine> = [];
  for (const tm of teamMatches) {
    for (const line of tm.lines) {
      result.push({
        matchId: line.matchId,
        teamMatchId: tm.id,
        lineNumber: line.lineNumber,
        label: line.label,
        court: line.court,
        startTime: line.startTime,
        sideAPlayerIds: line.sideASlots.map((s) => s.player?.id ?? null),
        sideBPlayerIds: line.sideBSlots.map((s) => s.player?.id ?? null),
        sideASlotsMeta: line.sideASlots,
        sideBSlotsMeta: line.sideBSlots,
        result: line.result ?? null,
      });
    }
  }
  return result;
}

function buildInitialPoolMatches(
  poolMatches: ReadonlyArray<PoolMatchLineup>,
): Array<DraftPoolMatch> {
  return poolMatches.map((m, idx) => ({
    key: m.matchId ?? `pool-slot-${idx}`,
    matchId: m.matchId,
    court: m.court,
    startTime: m.startTime,
    sideAPlayerIds: m.sideASlots.map((s) => s.player?.id ?? null),
    sideBPlayerIds: m.sideBSlots.map((s) => s.player?.id ?? null),
    sideASlotsMeta: m.sideASlots,
    sideBSlotsMeta: m.sideBSlots,
    result: m.result ?? null,
  }));
}

function formatTimestamp(date: Date | null, timeZone: string): string {
  if (!date) {
    return "Not yet";
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatDispatchSummary(summary: AvailabilityDispatchSummary): string {
  const label = summary.kind === "ask" ? "Availability ask" : "Non-responder & Maybe reminder";
  const parts = [
    `${summary.targetedPlayers} ${summary.targetedPlayers === 1 ? "Player" : "Players"} targeted`,
    `${summary.sentCount} sent`,
  ];
  if (summary.failedCount > 0) {
    parts.push(`${summary.failedCount} failed`);
  }
  if (summary.optedOutCount > 0) {
    parts.push(`${summary.optedOutCount} opted out / STOP`);
  }
  return `${label}: ${parts.join(" · ")}.`;
}

function encodeCourtSlot(court: string | null, startTime: string | null): string {
  if (!court || !startTime) {
    return DEFAULT_SLOT_VALUE;
  }
  return `${court}@@${startTime}`;
}

type DecodedCourtSlot = {
  court: string | null;
  startTime: string | null;
};

function decodeCourtSlot(encoded: string): DecodedCourtSlot {
  if (encoded === DEFAULT_SLOT_VALUE) {
    return { court: null, startTime: null };
  }
  const sepIndex = encoded.indexOf("@@");
  if (sepIndex <= 0) {
    return { court: null, startTime: null };
  }
  return {
    court: encoded.slice(0, sepIndex),
    startTime: encoded.slice(sepIndex + 2),
  };
}

export function LeagueDayLineupWorkspace({
  detail,
  onRefresh,
  backLink,
  scheduleEmptyLink,
}: {
  detail: LeagueDayLineupDetail;
  onRefresh: () => Promise<void>;
  backLink?: ReactNode;
  scheduleEmptyLink?: ReactNode;
}) {
  const { league, season, leagueDay, availability, teamMatches, teamByes, needsSubSlots } = detail;

  const [draftOverride, setDraftOverride] = useState<{
    forDetail: LeagueDayLineupDetail;
    teamLines: Array<DraftTeamLine>;
    poolMatches: Array<DraftPoolMatch>;
    poolByeIds: Array<string>;
  } | null>(null);

  const activeOverride = draftOverride?.forDetail === detail ? draftOverride : null;
  const teamLines = activeOverride?.teamLines ?? buildInitialTeamLines(detail.teamMatches);
  const poolMatches = activeOverride?.poolMatches ?? buildInitialPoolMatches(detail.poolMatches);
  const poolByeIds = activeOverride?.poolByeIds ?? detail.poolByes.map((b) => b.playerId);
  const dirty = activeOverride !== null;

  function applyDraftUpdate(updater: {
    teamLines?: (prev: Array<DraftTeamLine>) => Array<DraftTeamLine>;
    poolMatches?: (prev: Array<DraftPoolMatch>) => Array<DraftPoolMatch>;
    poolByeIds?: (prev: Array<string>) => Array<string>;
  }) {
    setDraftOverride((curr) => {
      const baseTeamLines =
        curr?.forDetail === detail ? curr.teamLines : buildInitialTeamLines(detail.teamMatches);
      const basePoolMatches =
        curr?.forDetail === detail ? curr.poolMatches : buildInitialPoolMatches(detail.poolMatches);
      const basePoolByeIds =
        curr?.forDetail === detail ? curr.poolByeIds : detail.poolByes.map((b) => b.playerId);
      return {
        forDetail: detail,
        teamLines: updater.teamLines ? updater.teamLines(baseTeamLines) : baseTeamLines,
        poolMatches: updater.poolMatches ? updater.poolMatches(basePoolMatches) : basePoolMatches,
        poolByeIds: updater.poolByeIds ? updater.poolByeIds(basePoolByeIds) : basePoolByeIds,
      };
    });
  }

  const [busyAction, setBusyAction] = useState<
    "ask" | "remind" | "auto_suggest" | "save_draft" | "publish" | "update_published" | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [notifyByePlayers, setNotifyByePlayers] = useState(false);

  const [changeDialogOpen, setChangeDialogOpen] = useState(false);
  const [notificationScope, setNotificationScope] = useState<NotificationScope>("affected_matches");
  const [subDialogSlot, setSubDialogSlot] = useState<SubSlotContext | null>(null);
  const [rainoutDialogOpen, setRainoutDialogOpen] = useState(false);
  const [scoreDialogTarget, setScoreDialogTarget] = useState<MatchScoreDialogTarget | null>(null);

  const isCancelled = leagueDay.status === "cancelled";
  const isPublished = leagueDay.lineupStatus === "published";
  const isMixedLeague = league.genderCategory === "mixed";
  const slotsPerSide = league.discipline === "singles" ? 1 : 2;

  const playerById = useMemo(
    () => new Map(availability.players.map((p) => [p.playerId, p])),
    [availability.players],
  );

  const playerGenderById = useMemo(() => {
    const map = new Map<string, PlayerGender>();
    for (const p of availability.players) {
      map.set(p.playerId, p.gender);
    }
    // A Sub filling a slot may not be on the roster, so the saved slot supplies their gender too.
    const remember = (slots: Array<LineupSlot>) => {
      for (const s of slots) {
        if (s.player) {
          map.set(s.player.id, s.player.gender);
        }
      }
    };
    for (const tm of detail.teamMatches) {
      for (const line of tm.lines) {
        remember(line.sideASlots);
        remember(line.sideBSlots);
      }
    }
    for (const pm of detail.poolMatches) {
      remember(pm.sideASlots);
      remember(pm.sideBSlots);
    }
    return map;
  }, [availability.players, detail.teamMatches, detail.poolMatches]);

  const placementMap = useMemo(() => {
    const map = new Map<string, string>();
    if (league.format === "team") {
      for (const line of teamLines) {
        for (const pid of [...line.sideAPlayerIds, ...line.sideBPlayerIds]) {
          if (pid) {
            map.set(pid, line.label);
          }
        }
      }
    } else {
      for (const pm of poolMatches) {
        const label = `${pm.court} (${formatCourtTimeShort(leagueDay.date, pm.startTime, league.timezone)})`;
        for (const pid of [...pm.sideAPlayerIds, ...pm.sideBPlayerIds]) {
          if (pid) {
            map.set(pid, label);
          }
        }
      }
      for (const pid of poolByeIds) {
        map.set(pid, "Bye");
      }
    }
    return map;
  }, [league.format, league.timezone, leagueDay.date, poolByeIds, poolMatches, teamLines]);

  const scheduledPlayerIds = useMemo(() => {
    const ids: Array<string> = [];
    if (league.format === "team") {
      for (const line of teamLines) {
        for (const pid of [...line.sideAPlayerIds, ...line.sideBPlayerIds]) {
          if (pid) {
            ids.push(pid);
          }
        }
      }
    } else {
      for (const pm of poolMatches) {
        for (const pid of [...pm.sideAPlayerIds, ...pm.sideBPlayerIds]) {
          if (pid) {
            ids.push(pid);
          }
        }
      }
    }
    return ids;
  }, [league.format, poolMatches, teamLines]);

  const placedMaybePlayers = useMemo(() => {
    return scheduledPlayerIds
      .map((id) => playerById.get(id))
      .filter((p): p is LeagueDayPlayerAvailability => Boolean(p && p.response === "maybe"));
  }, [playerById, scheduledPlayerIds]);

  const placedNoPlayers = useMemo(() => {
    return scheduledPlayerIds
      .map((id) => playerById.get(id))
      .filter((p): p is LeagueDayPlayerAvailability => Boolean(p && p.response === "no"));
  }, [playerById, scheduledPlayerIds]);

  const mixedWarnings = useMemo(() => {
    const playerInfoById = new Map<string, { name: string; gender: PlayerGender }>();
    for (const p of availability.players) {
      playerInfoById.set(p.playerId, { name: p.name, gender: p.gender });
    }
    // A Sub filling a slot may not be on the roster, so the saved slot's Player
    // supplies their gender too.
    const rememberSlotPlayers = (slots: Array<LineupSlot>) => {
      for (const s of slots) {
        if (s.player && !playerInfoById.has(s.player.id)) {
          playerInfoById.set(s.player.id, { name: s.player.name, gender: s.player.gender });
        }
      }
    };
    for (const tm of detail.teamMatches) {
      for (const line of tm.lines) {
        rememberSlotPlayers(line.sideASlots);
        rememberSlotPlayers(line.sideBSlots);
      }
    }
    for (const pm of detail.poolMatches) {
      rememberSlotPlayers(pm.sideASlots);
      rememberSlotPlayers(pm.sideBSlots);
    }

    const toDraftSlot = (playerId: string | null) => ({
      playerId,
      playerName: playerId ? (playerInfoById.get(playerId)?.name ?? null) : null,
      gender: playerId ? (playerInfoById.get(playerId)?.gender ?? null) : null,
    });

    const matches: Array<MixedDraftMatch> =
      league.format === "team"
        ? teamLines.map((line) => {
            const tm = detail.teamMatches.find((m) => m.id === line.teamMatchId);
            return {
              key: `team:${line.teamMatchId}:${line.lineNumber}`,
              label: tm ? `${tm.teamA.name} vs ${tm.teamB.name} · ${line.label}` : line.label,
              sides: [
                {
                  side: "a" as const,
                  label: tm?.teamA.name ?? "Side A",
                  slots: line.sideAPlayerIds.map(toDraftSlot),
                },
                {
                  side: "b" as const,
                  label: tm?.teamB.name ?? "Side B",
                  slots: line.sideBPlayerIds.map(toDraftSlot),
                },
              ],
            };
          })
        : poolMatches.map((pm) => ({
            key: `pool:${pm.key}`,
            label: `${pm.court} (${formatCourtTimeShort(leagueDay.date, pm.startTime, league.timezone)})`,
            sides: [
              { side: "a" as const, label: "Side A", slots: pm.sideAPlayerIds.map(toDraftSlot) },
              { side: "b" as const, label: "Side B", slots: pm.sideBPlayerIds.map(toDraftSlot) },
            ],
          }));

    return computeMixedWarnings({
      genderCategory: league.genderCategory,
      discipline: league.discipline,
      matches,
      yesPlayers: availability.groups.yes.map((p) => ({
        playerId: p.playerId,
        name: p.name,
        gender: p.gender,
      })),
    });
  }, [
    availability.groups.yes,
    availability.players,
    detail.poolMatches,
    detail.teamMatches,
    league.discipline,
    league.format,
    league.genderCategory,
    league.timezone,
    leagueDay.date,
    poolMatches,
    teamLines,
  ]);

  const courtSlotItems = useMemo(() => {
    const items = [
      { value: DEFAULT_SLOT_VALUE, label: "Default / Flexible court time" },
      ...leagueDay.courtSlots.map((slot) => ({
        value: encodeCourtSlot(slot.court, slot.startTime),
        label: `${slot.court} · ${slot.formattedTime}`,
      })),
    ];
    return items;
  }, [leagueDay.courtSlots]);

  function buildLineupPayload() {
    if (league.format === "team") {
      return {
        teamLines: teamLines.map((l) => ({
          teamMatchId: l.teamMatchId,
          lineNumber: l.lineNumber,
          court: l.court,
          startTime: l.startTime,
          sideAPlayerIds: l.sideAPlayerIds,
          sideBPlayerIds: l.sideBPlayerIds,
        })),
      };
    }

    return {
      poolMatches: poolMatches.map((m) => ({
        matchId: m.matchId,
        court: m.court,
        startTime: m.startTime,
        sideAPlayerIds: m.sideAPlayerIds,
        sideBPlayerIds: m.sideBPlayerIds,
      })),
      poolByePlayerIds: poolByeIds,
    };
  }

  function updateTeamLineSlot(
    teamMatchId: string,
    lineNumber: number,
    side: "a" | "b",
    positionIndex: number,
    nextPlayerId: string | null,
  ) {
    applyDraftUpdate({
      teamLines: (prev) => {
        let displacedFromCurrent: string | null = null;
        const targetLine = prev.find(
          (l) => l.teamMatchId === teamMatchId && l.lineNumber === lineNumber,
        );
        if (targetLine) {
          const arr = side === "a" ? targetLine.sideAPlayerIds : targetLine.sideBPlayerIds;
          displacedFromCurrent = arr[positionIndex] ?? null;
        }

        return prev.map((l) => {
          const nextA = [...l.sideAPlayerIds];
          const nextB = [...l.sideBPlayerIds];

          if (nextPlayerId) {
            for (let i = 0; i < nextA.length; i += 1) {
              if (
                nextA[i] === nextPlayerId &&
                !(
                  l.teamMatchId === teamMatchId &&
                  l.lineNumber === lineNumber &&
                  side === "a" &&
                  i === positionIndex
                )
              ) {
                nextA[i] = displacedFromCurrent;
              }
            }
            for (let i = 0; i < nextB.length; i += 1) {
              if (
                nextB[i] === nextPlayerId &&
                !(
                  l.teamMatchId === teamMatchId &&
                  l.lineNumber === lineNumber &&
                  side === "b" &&
                  i === positionIndex
                )
              ) {
                nextB[i] = displacedFromCurrent;
              }
            }
          }

          if (l.teamMatchId === teamMatchId && l.lineNumber === lineNumber) {
            if (side === "a") {
              nextA[positionIndex] = nextPlayerId;
            } else {
              nextB[positionIndex] = nextPlayerId;
            }
          }

          return { ...l, sideAPlayerIds: nextA, sideBPlayerIds: nextB };
        });
      },
    });
  }

  function updateTeamLineCourt(teamMatchId: string, lineNumber: number, encoded: string) {
    const { court, startTime } = decodeCourtSlot(encoded);
    applyDraftUpdate({
      teamLines: (prev) =>
        prev.map((l) =>
          l.teamMatchId === teamMatchId && l.lineNumber === lineNumber
            ? { ...l, court, startTime }
            : l,
        ),
    });
  }

  function updatePoolMatchSlot(
    matchKey: string,
    side: "a" | "b",
    positionIndex: number,
    nextPlayerId: string | null,
  ) {
    applyDraftUpdate({
      poolByeIds: (curr) => (nextPlayerId ? curr.filter((id) => id !== nextPlayerId) : curr),
      poolMatches: (prev) => {
        const target = prev.find((m) => m.key === matchKey);
        const displacedFromCurrent = target
          ? ((side === "a" ? target.sideAPlayerIds : target.sideBPlayerIds)[positionIndex] ?? null)
          : null;

        return prev.map((m) => {
          const nextA = [...m.sideAPlayerIds];
          const nextB = [...m.sideBPlayerIds];

          if (nextPlayerId) {
            for (let i = 0; i < nextA.length; i += 1) {
              if (
                nextA[i] === nextPlayerId &&
                !(m.key === matchKey && side === "a" && i === positionIndex)
              ) {
                nextA[i] = displacedFromCurrent;
              }
            }
            for (let i = 0; i < nextB.length; i += 1) {
              if (
                nextB[i] === nextPlayerId &&
                !(m.key === matchKey && side === "b" && i === positionIndex)
              ) {
                nextB[i] = displacedFromCurrent;
              }
            }
          }

          if (m.key === matchKey) {
            if (side === "a") {
              nextA[positionIndex] = nextPlayerId;
            } else {
              nextB[positionIndex] = nextPlayerId;
            }
          }

          return { ...m, sideAPlayerIds: nextA, sideBPlayerIds: nextB };
        });
      },
    });
  }

  function togglePoolBye(playerId: string) {
    applyDraftUpdate({
      poolByeIds: (curr) =>
        curr.includes(playerId) ? curr.filter((id) => id !== playerId) : [...curr, playerId],
      poolMatches: (prev) =>
        poolByeIds.includes(playerId)
          ? prev
          : prev.map((m) => ({
              ...m,
              sideAPlayerIds: m.sideAPlayerIds.map((id) => (id === playerId ? null : id)),
              sideBPlayerIds: m.sideBPlayerIds.map((id) => (id === playerId ? null : id)),
            })),
    });
  }

  function addPoolCourtMatch() {
    const nextIdx = poolMatches.length;
    const fallbackSlot = leagueDay.courtSlots[nextIdx % Math.max(1, leagueDay.courtSlots.length)];
    const court = fallbackSlot?.court ?? `Court ${nextIdx + 1}`;
    const startTime = fallbackSlot?.startTime ?? "18:30";
    applyDraftUpdate({
      poolMatches: (curr) => [
        ...curr,
        {
          key: `pool-new-${Date.now()}-${nextIdx}`,
          matchId: null,
          court,
          startTime,
          sideAPlayerIds: Array.from({ length: slotsPerSide }, () => null),
          sideBPlayerIds: Array.from({ length: slotsPerSide }, () => null),
          sideASlotsMeta: [],
          sideBSlotsMeta: [],
          result: null,
        },
      ],
    });
  }

  function removePoolCourtMatch(matchKey: string) {
    applyDraftUpdate({
      poolMatches: (curr) => curr.filter((m) => m.key !== matchKey),
    });
  }

  async function handleSendAsk() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("ask");
    try {
      const summary = await sendLeagueDayAvailabilityAskFn({
        data: { leagueId: league.id, seasonId: season.id, leagueDayId: leagueDay.id },
      });
      setStatusNotice(formatDispatchSummary(summary));
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRemindNonResponders() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("remind");
    try {
      const summary = await remindLeagueDayNonRespondersFn({
        data: { leagueId: league.id, seasonId: season.id, leagueDayId: leagueDay.id },
      });
      setStatusNotice(formatDispatchSummary(summary));
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAutoSuggest() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("auto_suggest");
    try {
      const updated = await autoSuggestLineupFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          leagueDayId: leagueDay.id,
          poolCourtSlots:
            league.format === "pool"
              ? poolMatches.map((m) => ({
                  court: m.court,
                  startTime: m.startTime,
                }))
              : undefined,
        },
      });
      setDraftOverride(null);
      const scheduledCount =
        updated.league.format === "team"
          ? updated.teamMatches.reduce(
              (acc, tm) =>
                acc +
                tm.lines.reduce(
                  (lineAcc, line) =>
                    lineAcc +
                    line.sideASlots.filter((s) => s.player !== null).length +
                    line.sideBSlots.filter((s) => s.player !== null).length,
                  0,
                ),
              0,
            )
          : updated.poolMatches.reduce(
              (acc, pm) =>
                acc +
                pm.sideASlots.filter((s) => s.player !== null).length +
                pm.sideBSlots.filter((s) => s.player !== null).length,
              0,
            );
      const byeCount = updated.poolByes.length;
      setStatusNotice(
        scheduledCount === 0 && byeCount === 0
          ? "No confirmed Yes Players available yet. Maybe, No, and non-responders are excluded from Auto-suggest."
          : `Auto-suggest populated a draft Lineup (${scheduledCount} scheduled${byeCount > 0 ? `, ${byeCount} Bye` : ""}). Review or tweak before publishing; no Players were notified.`,
      );
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveDraft() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("save_draft");
    try {
      await saveDraftLineupFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          leagueDayId: leagueDay.id,
          ...buildLineupPayload(),
        },
      });
      setDraftOverride(null);
      setStatusNotice("Draft Lineup saved. No Players were notified.");
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmPublish() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("publish");
    try {
      if (!isPublished && dirty) {
        await saveDraftLineupFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            leagueDayId: leagueDay.id,
            ...buildLineupPayload(),
          },
        });
      }
      const result = await publishLeagueDayLineupFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          leagueDayId: leagueDay.id,
          notifyByePlayers,
        },
      });
      setPublishDialogOpen(false);
      setDraftOverride(null);
      setStatusNotice(
        `Lineup published: ${result.scheduledRecipients} scheduled ${result.scheduledRecipients === 1 ? "Player" : "Players"}${
          result.byeRecipients > 0 ? ` and ${result.byeRecipients} Bye Player(s)` : ""
        } notified (${result.sentCount} sent).`,
      );
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function openSubDialog(context: SubSlotContext) {
    setErrorMessage(null);
    if (dirty) {
      if (isPublished) {
        setErrorMessage(
          "Save or discard your pending published Lineup edits before assigning or inviting a Sub.",
        );
        return;
      }
      setBusyAction("save_draft");
      try {
        await saveDraftLineupFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            leagueDayId: leagueDay.id,
            ...buildLineupPayload(),
          },
        });
        setDraftOverride(null);
        await onRefresh();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
        return;
      } finally {
        setBusyAction(null);
      }
    }
    setSubDialogSlot(context);
  }

  async function handleCancelPendingSubInvite(inviteId: string, candidateName: string) {
    setErrorMessage(null);
    setStatusNotice(null);
    try {
      await cancelSubInviteFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          leagueDayId: leagueDay.id,
          inviteId,
        },
      });
      setStatusNotice(`Cancelled pending Sub invite for ${candidateName}.`);
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    }
  }

  async function handleConfirmPublishedUpdate() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("update_published");
    try {
      const result = await updatePublishedLineupFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          leagueDayId: leagueDay.id,
          ...buildLineupPayload(),
          notificationScope,
        },
      });
      setChangeDialogOpen(false);
      setDraftOverride(null);
      setStatusNotice(
        result.notifiedRecipients === 0
          ? "Published Lineup saved with no Match changes detected."
          : `Lineup Changed notices sent to ${result.notifiedRecipients} ${result.notifiedRecipients === 1 ? "Player" : "Players"} (${result.sentCount} sent).`,
      );
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  const eligiblePoolByeCandidates = useMemo(() => {
    if (league.format !== "pool") {
      return [];
    }
    return availability.players.filter(
      (p) => !poolByeIds.includes(p.playerId) && !scheduledPlayerIds.includes(p.playerId),
    );
  }, [availability.players, league.format, poolByeIds, scheduledPlayerIds]);

  const byeCountForPublish =
    league.format === "pool"
      ? poolByeIds.length
      : teamByes.reduce(
          (acc, tb) => acc + tb.players.filter((p) => p.availability !== "no").length,
          0,
        );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        {backLink}

        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-title2 text-text">{leagueDay.formattedDate}</h2>
                <span className="font-mono tabular-nums text-caption text-text-muted">
                  {leagueDay.date}
                </span>
                <span
                  className={
                    isPublished
                      ? "rounded-full bg-success-subtle px-2.5 py-0.5 text-caption font-medium text-success-text"
                      : "rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted"
                  }
                >
                  {isPublished ? "Lineup Published" : "Lineup Draft"}
                </span>
                {isCancelled ? (
                  <span className="rounded-full bg-danger-subtle px-2.5 py-0.5 text-caption font-medium text-danger-text">
                    Cancelled
                  </span>
                ) : leagueDay.status === "rescheduled" ? (
                  <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
                    Rescheduled
                    {leagueDay.formattedRescheduledFromDate
                      ? ` (from ${leagueDay.formattedRescheduledFromDate})`
                      : ""}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-callout text-text-muted">
                <span className="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere">
                  <MapPinIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {leagueDay.venue}
                </span>
                {leagueDay.notes ? (
                  <span className="wrap-anywhere">· {leagueDay.notes}</span>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {leagueDay.courtSlots.map((slot, index) => (
                  <span
                    key={`${slot.court}-${slot.startTime}-${index}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-1 text-caption"
                  >
                    <span className="font-medium text-text">{slot.court}</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-text-muted">
                      <ClockIcon className="h-3 w-3" aria-hidden="true" />
                      {slot.formattedTime}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={
                  isCancelled || busyAction !== null || availability.counts.totalRoster === 0
                }
                onClick={handleSendAsk}
              >
                <SendIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {busyAction === "ask" ? "Sending ask..." : "Send ask now"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={
                  isCancelled || busyAction !== null || availability.counts.totalRoster === 0
                }
                onClick={handleRemindNonResponders}
              >
                <BellIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {busyAction === "remind" ? "Reminding..." : "Remind non-responders"}
              </Button>

              {!isPublished ? (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={
                      isCancelled ||
                      busyAction !== null ||
                      availability.counts.yes === 0 ||
                      (league.format === "team" && teamMatches.length === 0)
                    }
                    onClick={handleAutoSuggest}
                  >
                    <SparklesIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {busyAction === "auto_suggest" ? "Suggesting..." : "Auto-suggest"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isCancelled || busyAction !== null || !dirty}
                    onClick={handleSaveDraft}
                  >
                    <SaveIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {busyAction === "save_draft" ? "Saving..." : "Save draft"}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isCancelled || busyAction !== null || scheduledPlayerIds.length === 0}
                    onClick={() => {
                      setErrorMessage(null);
                      setPublishDialogOpen(true);
                    }}
                  >
                    <SendIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Publish Lineup
                  </Button>
                </>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isCancelled || busyAction !== null || !dirty}
                  onClick={() => {
                    setErrorMessage(null);
                    setNotificationScope("affected_matches");
                    setChangeDialogOpen(true);
                  }}
                >
                  <SaveIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Save &amp; Notify Changes
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => {
                  setErrorMessage(null);
                  setRainoutDialogOpen(true);
                }}
              >
                <CloudRainIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {isCancelled ? "Reschedule" : "Rainout / Reschedule"}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-caption text-text-muted">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Ask sent:{" "}
                <span className="font-mono tabular-nums text-text">
                  {formatTimestamp(leagueDay.askSentAt, league.timezone)}
                </span>
              </span>
              <span>
                Reminder sent:{" "}
                <span className="font-mono tabular-nums text-text">
                  {formatTimestamp(leagueDay.reminderSentAt, league.timezone)}
                </span>
              </span>
              <span>
                Lineup published:{" "}
                <span className="font-mono tabular-nums text-text">
                  {formatTimestamp(leagueDay.lineupPublishedAt, league.timezone)}
                </span>
              </span>
            </div>
            <span>
              {isPublished
                ? "Post-publish edits notify only affected Match(es) by default."
                : "Draft changes never notify Players until you click Publish Lineup."}
            </span>
          </div>
        </Card>
      </div>

      {needsSubSlots.length > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-md border border-danger bg-danger-subtle px-4 py-3 text-callout text-danger-text"
        >
          <div className="flex items-center gap-2 font-medium">
            <TriangleAlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {needsSubSlots.length} {needsSubSlots.length === 1 ? "slot needs" : "slots need"} a
              Sub after dropout
            </span>
          </div>
          <ul className="flex flex-col gap-2 text-caption">
            {needsSubSlots.map((alert) => (
              <li key={alert.slotId} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{alert.matchLabel}</strong> (Side {alert.side.toUpperCase()}, Spot{" "}
                  {alert.position})
                  {alert.droppedOutPlayerName
                    ? ` — ${alert.droppedOutPlayerName} switched to No`
                    : ""}
                  {alert.pendingInvite
                    ? ` · Pending invite: ${alert.pendingInvite.candidateName}`
                    : ""}
                </span>
                {!isCancelled ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void openSubDialog({
                        label: `${alert.matchLabel} · Side ${alert.side.toUpperCase()} Spot ${alert.position}`,
                        slotTarget: { kind: "slot_id", slotId: alert.slotId },
                        pendingInvite: alert.pendingInvite,
                        droppedOutPlayerName: alert.droppedOutPlayerName,
                        neededGender: isMixedLeague ? alert.neededGender : null,
                      })
                    }
                  >
                    <UserPlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {alert.pendingInvite ? "Manage Sub invite" : "Find Sub"}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-4 py-3 text-callout text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      {statusNotice ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-success bg-success-subtle px-4 py-3 text-callout text-success-text"
        >
          <span>{statusNotice}</span>
          <Button variant="ghost" size="sm" onClick={() => setStatusNotice(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {/* Left column: Availability alongside Lineup */}
        <section aria-labelledby="availability-heading" className="min-w-0 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 id="availability-heading" className="text-title3 text-text">
              Availability Roster
            </h3>
            <span className="font-mono tabular-nums text-caption text-text-muted">
              {availability.counts.totalRoster} regular Players
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-2">
            <SummaryStatCard label="Yes" count={availability.counts.yes} tone="success" />
            <SummaryStatCard label="Maybe" count={availability.counts.maybe} tone="warning" />
            <SummaryStatCard label="No" count={availability.counts.no} tone="danger" />
            <SummaryStatCard
              label="No reply"
              count={availability.counts.nonResponder}
              tone="neutral"
            />
          </div>

          {availability.counts.totalRoster === 0 ? (
            <Card className="flex flex-col items-start gap-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-bg-subtle text-text-muted">
                <UsersIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-body font-medium text-text">No regular Players enrolled yet</p>
              <p className="text-callout text-text-muted">
                Enroll regular Players in {season.name} before building Lineups or sending asks.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              <div
                aria-label="Notification delivery summary"
                className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-bg-surface px-3 py-2 text-caption text-text-muted"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                  Sent:{" "}
                  <span className="font-mono tabular-nums font-medium text-text">
                    {availability.counts.sent}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
                  Failed:{" "}
                  <span className="font-mono tabular-nums font-medium text-text">
                    {availability.counts.failed}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
                  Opted out / STOP:{" "}
                  <span className="font-mono tabular-nums font-medium text-text">
                    {availability.counts.optedOut}
                  </span>
                </span>
              </div>

              <AvailabilityGroupCard
                title="Yes"
                subtitle="Confirmed available"
                players={availability.groups.yes}
                emptyText="No confirmed Yes responses yet."
                icon={<CheckCircle2Icon className="h-4 w-4 text-success-text" aria-hidden="true" />}
                timeZone={league.timezone}
                placementMap={placementMap}
                showPoolByeAction={league.format === "pool"}
                poolByeIds={poolByeIds}
                onTogglePoolBye={togglePoolBye}
              />
              <AvailabilityGroupCard
                title="Maybe (Unconfirmed)"
                subtitle="Excluded from Auto-suggest; can be placed manually"
                players={availability.groups.maybe}
                emptyText="No Maybe responses."
                icon={<HelpCircleIcon className="h-4 w-4 text-warning-text" aria-hidden="true" />}
                timeZone={league.timezone}
                placementMap={placementMap}
                showPoolByeAction={league.format === "pool"}
                poolByeIds={poolByeIds}
                onTogglePoolBye={togglePoolBye}
              />
              <AvailabilityGroupCard
                title="Non-responders"
                subtitle="Targeted by Remind non-responders"
                players={availability.groups.nonResponder}
                emptyText="Everyone on the roster has responded."
                icon={<BellIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />}
                timeZone={league.timezone}
                placementMap={placementMap}
                showPoolByeAction={false}
                poolByeIds={poolByeIds}
                onTogglePoolBye={togglePoolBye}
              />
              <AvailabilityGroupCard
                title="No"
                subtitle="Unavailable for this League Day"
                players={availability.groups.no}
                emptyText="No No responses."
                icon={<XCircleIcon className="h-4 w-4 text-danger-text" aria-hidden="true" />}
                timeZone={league.timezone}
                placementMap={placementMap}
                showPoolByeAction={false}
                poolByeIds={poolByeIds}
                onTogglePoolBye={togglePoolBye}
              />
            </div>
          )}
        </section>

        {/* Right column: Lineup Builder */}
        <section aria-labelledby="lineup-builder-heading" className="min-w-0 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 id="lineup-builder-heading" className="text-title3 text-text">
                {league.format === "team" ? "Team Match Lineups" : "Court & Time Match Lineups"}
              </h3>
              {dirty ? (
                <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
                  Unsaved changes
                </span>
              ) : null}
            </div>

            {league.format === "pool" ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={isCancelled || busyAction !== null}
                onClick={addPoolCourtMatch}
              >
                <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Add court slot
              </Button>
            ) : null}
          </div>

          {league.format === "team" ? (
            teamMatches.length === 0 && teamByes.length === 0 ? (
              <Card className="flex flex-col items-start gap-3">
                <p className="text-body font-medium text-text">
                  No Team Matches scheduled for this League Day
                </p>
                <p className="text-callout text-text-muted">
                  Generate or add Team Matches in the Season schedule first, then build Lines for
                  each Team Match here.
                </p>
                {scheduleEmptyLink}
              </Card>
            ) : (
              <div className="flex flex-col gap-4">
                {teamMatches.map((tm) => {
                  const tmLines = teamLines.filter((l) => l.teamMatchId === tm.id);
                  const teamAPlayers = availability.players.filter((p) => p.teamId === tm.teamA.id);
                  const teamBPlayers = availability.players.filter((p) => p.teamId === tm.teamB.id);

                  return (
                    <Card key={tm.id} className="flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                        <h4 className="text-title3 text-text">
                          {tm.teamA.name} <span className="text-text-muted font-normal">vs</span>{" "}
                          {tm.teamB.name}
                        </h4>
                        <span className="text-caption text-text-muted">
                          <span className="font-mono tabular-nums">{tmLines.length}</span>{" "}
                          {tmLines.length === 1 ? "Line" : "Lines"}
                        </span>
                      </div>

                      <div className="flex flex-col gap-3">
                        {tmLines.map((line) => (
                          <div
                            key={`${tm.id}-${line.lineNumber}`}
                            className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-callout font-medium text-text">
                                {line.label}
                              </span>
                              <div className="w-full sm:w-60">
                                <Select
                                  items={courtSlotItems}
                                  value={encodeCourtSlot(line.court, line.startTime)}
                                  onValueChange={(val) => {
                                    if (typeof val === "string") {
                                      updateTeamLineCourt(tm.id, line.lineNumber, val);
                                    }
                                  }}
                                  disabled={isCancelled}
                                >
                                  <SelectTrigger
                                    aria-label={`${tm.teamA.name} vs ${tm.teamB.name} ${line.label} court slot`}
                                    className="h-9 text-caption"
                                  >
                                    <SelectValue placeholder="Court & time slot" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {courtSlotItems.map((item) => (
                                      <SelectItem key={item.value} value={item.value}>
                                        {item.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="grid gap-3 md:grid-cols-2">
                              <TeamSideSlots
                                teamName={tm.teamA.name}
                                lineLabel={line.label}
                                side="a"
                                selectedPlayerIds={line.sideAPlayerIds}
                                slotsMeta={line.sideASlotsMeta}
                                candidates={teamAPlayers}
                                placementMap={placementMap}
                                disabled={isCancelled}
                                onChangeSlot={(posIdx, pid) =>
                                  updateTeamLineSlot(tm.id, line.lineNumber, "a", posIdx, pid)
                                }
                                onOpenSub={(posIdx, meta) => {
                                  const slotTarget: SlotTarget = meta?.slotId
                                    ? { kind: "slot_id", slotId: meta.slotId }
                                    : {
                                        kind: "team_line_slot",
                                        teamMatchId: tm.id,
                                        lineNumber: line.lineNumber,
                                        side: "a",
                                        position: posIdx + 1,
                                      };
                                  void openSubDialog({
                                    label: `${tm.teamA.name} vs ${tm.teamB.name} · ${line.label} (${tm.teamA.name} Spot ${posIdx + 1})`,
                                    slotTarget,
                                    pendingInvite: meta?.pendingInvite ?? null,
                                    droppedOutPlayerName: meta?.droppedOutPlayer?.name ?? null,
                                    neededGender: isMixedLeague
                                      ? neededGenderForSub(
                                          line.sideAPlayerIds,
                                          playerGenderById,
                                          posIdx + 1,
                                        )
                                      : null,
                                  });
                                }}
                                onCancelPendingInvite={(inv) =>
                                  void handleCancelPendingSubInvite(inv.inviteId, inv.candidateName)
                                }
                              />
                              <TeamSideSlots
                                teamName={tm.teamB.name}
                                lineLabel={line.label}
                                side="b"
                                selectedPlayerIds={line.sideBPlayerIds}
                                slotsMeta={line.sideBSlotsMeta}
                                candidates={teamBPlayers}
                                placementMap={placementMap}
                                disabled={isCancelled}
                                onChangeSlot={(posIdx, pid) =>
                                  updateTeamLineSlot(tm.id, line.lineNumber, "b", posIdx, pid)
                                }
                                onOpenSub={(posIdx, meta) => {
                                  const slotTarget: SlotTarget = meta?.slotId
                                    ? { kind: "slot_id", slotId: meta.slotId }
                                    : {
                                        kind: "team_line_slot",
                                        teamMatchId: tm.id,
                                        lineNumber: line.lineNumber,
                                        side: "b",
                                        position: posIdx + 1,
                                      };
                                  void openSubDialog({
                                    label: `${tm.teamA.name} vs ${tm.teamB.name} · ${line.label} (${tm.teamB.name} Spot ${posIdx + 1})`,
                                    slotTarget,
                                    pendingInvite: meta?.pendingInvite ?? null,
                                    droppedOutPlayerName: meta?.droppedOutPlayer?.name ?? null,
                                    neededGender: isMixedLeague
                                      ? neededGenderForSub(
                                          line.sideBPlayerIds,
                                          playerGenderById,
                                          posIdx + 1,
                                        )
                                      : null,
                                  });
                                }}
                                onCancelPendingInvite={(inv) =>
                                  void handleCancelPendingSubInvite(inv.inviteId, inv.candidateName)
                                }
                              />
                            </div>

                            <MixedWarningsNotice
                              warnings={
                                mixedWarnings?.byMatch.get(`team:${tm.id}:${line.lineNumber}`) ?? []
                              }
                            />

                            {line.matchId ? (
                              <MatchScoreSummaryBar
                                result={line.result}
                                onOpenScore={() => {
                                  if (!line.matchId) {
                                    return;
                                  }
                                  const sideANames = line.sideASlotsMeta
                                    .map((s) => s.player?.name)
                                    .filter(Boolean)
                                    .join(" & ");
                                  const sideBNames = line.sideBSlotsMeta
                                    .map((s) => s.player?.name)
                                    .filter(Boolean)
                                    .join(" & ");
                                  setScoreDialogTarget({
                                    matchId: line.matchId,
                                    title: `${tm.teamA.name} vs ${tm.teamB.name} · ${line.label}`,
                                    subtitle: leagueDay.formattedDate,
                                    sideALabel: sideANames
                                      ? `${tm.teamA.name} (${sideANames})`
                                      : tm.teamA.name,
                                    sideBLabel: sideBNames
                                      ? `${tm.teamB.name} (${sideBNames})`
                                      : tm.teamB.name,
                                    result: line.result,
                                  });
                                }}
                              />
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </Card>
                  );
                })}

                {teamByes.map((bye) => (
                  <Card key={bye.id} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-callout font-medium text-text">
                        Team Bye: {bye.teamName}
                      </h4>
                      <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption text-text-muted">
                        Not scheduled
                      </span>
                    </div>
                    <p className="text-caption text-text-muted">
                      {bye.players.length > 0
                        ? bye.players.map((p) => p.name).join(", ")
                        : "No active regular Players on this Team."}
                    </p>
                  </Card>
                ))}
              </div>
            )
          ) : (
            <div className="flex flex-col gap-4">
              {poolMatches.length === 0 ? (
                <Card className="flex flex-col items-start gap-2">
                  <p className="text-body font-medium text-text">No court slots configured yet</p>
                  <p className="text-callout text-text-muted">
                    Add a court slot above to start assembling Pool Matches.
                  </p>
                </Card>
              ) : (
                poolMatches.map((pm, idx) => {
                  const formattedTime = `${formatCourtTimeShort(leagueDay.date, pm.startTime, league.timezone)} ${leagueDay.timezoneAbbr}`;
                  return (
                    <Card key={pm.key} className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-title3 text-text">
                            Match <span className="font-mono tabular-nums">{idx + 1}</span>
                          </span>
                          <span className="rounded-md bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text">
                            {pm.court}
                          </span>
                          <span className="font-mono tabular-nums text-caption text-text-muted">
                            {formattedTime}
                          </span>
                        </div>
                        {poolMatches.length > 1 ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${pm.court} Match`}
                            disabled={isCancelled}
                            onClick={() => removePoolCourtMatch(pm.key)}
                          >
                            <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        <TeamSideSlots
                          teamName="Side A"
                          lineLabel={`${pm.court} (${formattedTime})`}
                          side="a"
                          selectedPlayerIds={pm.sideAPlayerIds}
                          slotsMeta={pm.sideASlotsMeta}
                          candidates={availability.players}
                          placementMap={placementMap}
                          disabled={isCancelled}
                          onChangeSlot={(posIdx, pid) =>
                            updatePoolMatchSlot(pm.key, "a", posIdx, pid)
                          }
                          onOpenSub={(posIdx, meta) => {
                            const slotTarget: SlotTarget = meta?.slotId
                              ? { kind: "slot_id", slotId: meta.slotId }
                              : {
                                  kind: "pool_match_slot",
                                  matchId: pm.matchId,
                                  court: pm.court,
                                  startTime: pm.startTime,
                                  sortOrder: idx,
                                  side: "a",
                                  position: posIdx + 1,
                                };
                            void openSubDialog({
                              label: `${pm.court} (${formattedTime}) · Side A Spot ${posIdx + 1}`,
                              slotTarget,
                              pendingInvite: meta?.pendingInvite ?? null,
                              droppedOutPlayerName: meta?.droppedOutPlayer?.name ?? null,
                              neededGender: isMixedLeague
                                ? neededGenderForSub(
                                    pm.sideAPlayerIds,
                                    playerGenderById,
                                    posIdx + 1,
                                  )
                                : null,
                            });
                          }}
                          onCancelPendingInvite={(inv) =>
                            void handleCancelPendingSubInvite(inv.inviteId, inv.candidateName)
                          }
                        />
                        <TeamSideSlots
                          teamName="Side B"
                          lineLabel={`${pm.court} (${formattedTime})`}
                          side="b"
                          selectedPlayerIds={pm.sideBPlayerIds}
                          slotsMeta={pm.sideBSlotsMeta}
                          candidates={availability.players}
                          placementMap={placementMap}
                          disabled={isCancelled}
                          onChangeSlot={(posIdx, pid) =>
                            updatePoolMatchSlot(pm.key, "b", posIdx, pid)
                          }
                          onOpenSub={(posIdx, meta) => {
                            const slotTarget: SlotTarget = meta?.slotId
                              ? { kind: "slot_id", slotId: meta.slotId }
                              : {
                                  kind: "pool_match_slot",
                                  matchId: pm.matchId,
                                  court: pm.court,
                                  startTime: pm.startTime,
                                  sortOrder: idx,
                                  side: "b",
                                  position: posIdx + 1,
                                };
                            void openSubDialog({
                              label: `${pm.court} (${formattedTime}) · Side B Spot ${posIdx + 1}`,
                              slotTarget,
                              pendingInvite: meta?.pendingInvite ?? null,
                              droppedOutPlayerName: meta?.droppedOutPlayer?.name ?? null,
                              neededGender: isMixedLeague
                                ? neededGenderForSub(
                                    pm.sideBPlayerIds,
                                    playerGenderById,
                                    posIdx + 1,
                                  )
                                : null,
                            });
                          }}
                          onCancelPendingInvite={(inv) =>
                            void handleCancelPendingSubInvite(inv.inviteId, inv.candidateName)
                          }
                        />
                      </div>

                      <MixedWarningsNotice
                        warnings={mixedWarnings?.byMatch.get(`pool:${pm.key}`) ?? []}
                      />

                      {pm.matchId ? (
                        <MatchScoreSummaryBar
                          result={pm.result}
                          onOpenScore={() => {
                            if (!pm.matchId) {
                              return;
                            }
                            const sideANames = pm.sideASlotsMeta
                              .map((s) => s.player?.name)
                              .filter(Boolean)
                              .join(" & ");
                            const sideBNames = pm.sideBSlotsMeta
                              .map((s) => s.player?.name)
                              .filter(Boolean)
                              .join(" & ");
                            setScoreDialogTarget({
                              matchId: pm.matchId,
                              title: `Match ${idx + 1} · ${pm.court} (${formattedTime})`,
                              subtitle: leagueDay.formattedDate,
                              sideALabel: sideANames || "Side A",
                              sideBLabel: sideBNames || "Side B",
                              result: pm.result,
                            });
                          }}
                        />
                      ) : null}
                    </Card>
                  );
                })
              )}

              {/* Pool Bye overflow card */}
              <Card className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-title3 text-text">
                      Bye Players (
                      <span className="font-mono tabular-nums">{poolByeIds.length}</span>)
                    </h4>
                    <p className="text-caption text-text-muted">
                      Overflow available Pool Players marked as Bye receive priority on the next
                      League Day.
                    </p>
                  </div>
                </div>

                {poolByeIds.length === 0 ? (
                  <p className="rounded-md border border-border bg-bg px-3 py-2 text-callout text-text-muted">
                    No Players marked as Bye.
                  </p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
                    {poolByeIds.map((pid) => {
                      const p = playerById.get(pid);
                      if (!p) {
                        return null;
                      }
                      return (
                        <li
                          key={pid}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-callout"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="truncate font-medium text-text">{p.name}</span>
                            {p.response ? (
                              <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                                {AVAILABILITY_SHORT[p.response]}
                              </span>
                            ) : null}
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isCancelled}
                            onClick={() => togglePoolBye(pid)}
                          >
                            Remove
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {eligiblePoolByeCandidates.length > 0
                  ? (() => {
                      const byeSelectItems = [
                        { value: UNASSIGNED_VALUE, label: "Mark unscheduled Player as Bye..." },
                        ...eligiblePoolByeCandidates.map((p) => ({
                          value: p.playerId,
                          label: `${p.name}${p.response ? ` (${AVAILABILITY_SHORT[p.response]})` : " (No reply)"}`,
                        })),
                      ];
                      return (
                        <div className="flex items-center gap-2">
                          <div className="flex-1">
                            <Select
                              items={byeSelectItems}
                              value={UNASSIGNED_VALUE}
                              onValueChange={(val) => {
                                if (typeof val === "string" && val !== UNASSIGNED_VALUE) {
                                  togglePoolBye(val);
                                }
                              }}
                              disabled={isCancelled}
                            >
                              <SelectTrigger
                                aria-label="Add Pool Player to Bye"
                                className="h-9 text-callout"
                              >
                                <SelectValue placeholder="Mark unscheduled Player as Bye..." />
                              </SelectTrigger>
                              <SelectContent>
                                {byeSelectItems.map((item) => (
                                  <SelectItem key={item.value} value={item.value}>
                                    {item.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      );
                    })()
                  : null}
              </Card>
            </div>
          )}
        </section>
      </div>

      {/* Publish Confirmation Dialog */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogBackdrop />
        <DialogContent>
          <DialogTitle>Publish Lineup for {leagueDay.formattedDate}</DialogTitle>
          <DialogDescription>
            Notify{" "}
            <strong className="font-mono tabular-nums text-text">
              {scheduledPlayerIds.length}
            </strong>{" "}
            scheduled {scheduledPlayerIds.length === 1 ? "Player" : "Players"} with their court,
            start time ({league.timezone}), partner, and opponents.
          </DialogDescription>

          {placedNoPlayers.length > 0 ? (
            <div
              role="alert"
              className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
            >
              Cannot publish while unavailable (No) Players are assigned:{" "}
              {placedNoPlayers.map((p) => p.name).join(", ")}.
            </div>
          ) : null}

          {placedMaybePlayers.length > 0 ? (
            <div className="rounded-md border border-warning bg-warning-subtle px-3 py-2 text-callout text-warning-text">
              Manual Maybe placement: {placedMaybePlayers.map((p) => p.name).join(", ")} (still
              unconfirmed).
            </div>
          ) : null}

          {mixedWarnings && mixedWarnings.total > 0 ? (
            <div
              role="group"
              aria-label="Mixed pairing warnings"
              className="flex flex-col gap-1 rounded-md border border-warning bg-warning-subtle px-3 py-2 text-callout text-warning-text"
            >
              <span className="inline-flex items-center gap-1 font-medium">
                <TriangleAlertIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Mixed pairing warnings
              </span>
              <ul className="flex flex-col gap-1">
                {Array.from(mixedWarnings.byMatch.values())
                  .flat()
                  .map((w, index) => (
                    <li key={`${w.matchKey}-${w.kind}-${w.side}-${index}`}>
                      {`${w.matchLabel}: ${w.message}`}
                    </li>
                  ))}
                {mixedWarnings.unplaced.map((w, index) => (
                  <li key={`${w.kind}-${index}`}>{w.message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 text-callout text-text cursor-pointer">
            <Checkbox
              checked={notifyByePlayers}
              onCheckedChange={(checked) => setNotifyByePlayers(Boolean(checked))}
              className="mt-0.5"
            >
              <CheckboxIndicator />
            </Checkbox>
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-text">Also notify Players on a Bye</span>
              <span className="text-caption text-text-muted">
                {byeCountForPublish > 0
                  ? `${byeCountForPublish} Bye ${byeCountForPublish === 1 ? "Player" : "Players"} will receive a Bye notice.`
                  : "No Bye Players currently marked for this League Day."}
              </span>
            </span>
          </label>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <DialogClose variant="secondary" disabled={busyAction === "publish"}>
              Cancel
            </DialogClose>
            <Button
              variant="primary"
              disabled={busyAction === "publish" || placedNoPlayers.length > 0}
              onClick={handleConfirmPublish}
            >
              {busyAction === "publish" ? "Publishing..." : "Publish & Notify"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Post-Publish Edit Notification Scope Dialog */}
      <Dialog open={changeDialogOpen} onOpenChange={setChangeDialogOpen}>
        <DialogBackdrop />
        <DialogContent>
          <DialogTitle>Save &amp; Notify Lineup Changes</DialogTitle>
          <DialogDescription>
            Choose who receives a Lineup Changed notification for {leagueDay.formattedDate}.
          </DialogDescription>

          <Field>
            <FieldLabel>Notification recipients</FieldLabel>
            <RadioGroup
              value={notificationScope}
              onValueChange={(val) => {
                if (val === "affected_matches" || val === "team" || val === "league") {
                  setNotificationScope(val);
                }
              }}
            >
              <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 cursor-pointer">
                <Radio value="affected_matches" className="mt-0.5">
                  <RadioIndicator />
                </Radio>
                <span className="flex flex-col gap-0.5">
                  <span className="text-callout font-medium text-text">
                    Affected Match(es) only (default)
                  </span>
                  <span className="text-caption text-text-muted">
                    Only Players in changed Match(es) are notified; unaffected courts are not
                    messaged.
                  </span>
                </span>
              </label>

              {league.format === "team" ? (
                <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 cursor-pointer">
                  <Radio value="team" className="mt-0.5">
                    <RadioIndicator />
                  </Radio>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-callout font-medium text-text">Whole Team(s)</span>
                    <span className="text-caption text-text-muted">
                      Notify all active regular Players on the affected Team(s), plus changed-Line
                      opponents.
                    </span>
                  </span>
                </label>
              ) : null}

              <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 cursor-pointer">
                <Radio value="league" className="mt-0.5">
                  <RadioIndicator />
                </Radio>
                <span className="flex flex-col gap-0.5">
                  <span className="text-callout font-medium text-text">Whole League</span>
                  <span className="text-caption text-text-muted">
                    Notify all active regular Players enrolled in {season.name}.
                  </span>
                </span>
              </label>
            </RadioGroup>
          </Field>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <DialogClose variant="secondary" disabled={busyAction === "update_published"}>
              Cancel
            </DialogClose>
            <Button
              variant="primary"
              disabled={busyAction === "update_published"}
              onClick={handleConfirmPublishedUpdate}
            >
              {busyAction === "update_published" ? "Saving..." : "Save & Send Updates"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <SubWorkflowDialog
        key={
          subDialogSlot
            ? `${subDialogSlot.label}-${subDialogSlot.pendingInvite?.inviteId ?? "none"}`
            : "closed"
        }
        open={subDialogSlot !== null}
        onOpenChange={(next) => {
          if (!next) {
            setSubDialogSlot(null);
          }
        }}
        leagueId={league.id}
        seasonId={season.id}
        leagueDayId={leagueDay.id}
        isPublished={isPublished}
        slotContext={subDialogSlot}
        candidates={detail.subCandidates}
        onSuccess={async (msg) => {
          setStatusNotice(msg);
          await onRefresh();
        }}
      />

      <RainoutLeagueDayDialog
        open={rainoutDialogOpen}
        onOpenChange={setRainoutDialogOpen}
        leagueId={league.id}
        seasonId={season.id}
        timezone={league.timezone}
        leagueDefaults={{
          defaultVenue: league.defaultVenue,
          defaultCourtSlots: league.defaultCourtSlots,
        }}
        day={{
          id: leagueDay.id,
          date: leagueDay.date,
          venue: leagueDay.venue,
          courtSlots: leagueDay.courtSlots.map((slot) => ({
            court: slot.court,
            startTime: slot.startTime,
          })),
          status: leagueDay.status,
          lineupStatus: leagueDay.lineupStatus,
          notes: leagueDay.notes,
        }}
        onCompleted={async (action, result) => {
          setDraftOverride(null);
          setStatusNotice(formatRainoutResultNotice(action, result, league.timezone));
          await onRefresh();
        }}
      />

      <MatchScoreDialog
        open={scoreDialogTarget !== null}
        onOpenChange={(next) => {
          if (!next) {
            setScoreDialogTarget(null);
          }
        }}
        target={scoreDialogTarget}
        mode="organizer"
        organizerContext={{
          leagueId: league.id,
          seasonId: season.id,
          timezone: league.timezone,
        }}
        onSaved={async () => {
          setStatusNotice("Match score updated and Season standings recalculated.");
          await onRefresh();
        }}
      />
    </div>
  );
}

function MixedWarningsNotice({ warnings }: { warnings: ReadonlyArray<MixedWarning> }) {
  if (warnings.length === 0) {
    return null;
  }
  return (
    <div
      role="group"
      aria-label="Mixed pairing"
      className="flex flex-col gap-1 rounded-md border border-warning bg-warning-subtle px-3 py-2 text-callout text-warning-text"
    >
      <span className="inline-flex items-center gap-1 font-medium">
        <TriangleAlertIcon className="h-3.5 w-3.5" aria-hidden="true" />
        Mixed pairing
      </span>
      <ul className="flex flex-col gap-1">
        {warnings.map((w, index) => (
          <li key={`${w.kind}-${w.side}-${index}`}>{w.message}</li>
        ))}
      </ul>
    </div>
  );
}

function TeamSideSlots({
  teamName,
  lineLabel,
  side,
  selectedPlayerIds,
  slotsMeta,
  candidates,
  placementMap,
  disabled,
  onChangeSlot,
  onOpenSub,
  onCancelPendingInvite,
}: {
  teamName: string;
  lineLabel: string;
  side: "a" | "b";
  selectedPlayerIds: Array<string | null>;
  slotsMeta: Array<LineupSlot>;
  candidates: Array<LeagueDayPlayerAvailability>;
  placementMap: ReadonlyMap<string, string>;
  disabled: boolean;
  onChangeSlot: (positionIndex: number, playerId: string | null) => void;
  onOpenSub: (positionIndex: number, meta: LineupSlot | undefined) => void;
  onCancelPendingInvite: (invite: NonNullable<LineupSlot["pendingInvite"]>) => void;
}) {
  return (
    <div className="min-w-0 flex flex-col gap-2 rounded-md border border-border bg-bg-surface p-2.5">
      <span className="text-caption font-medium text-text-muted">{teamName}</span>
      {selectedPlayerIds.map((selectedId, posIdx) => {
        const meta = slotsMeta[posIdx];
        const isNeedsSub = meta?.status === "needs_sub" && !selectedId;
        const selectedPlayer = selectedId
          ? candidates.find((c) => c.playerId === selectedId)
          : undefined;
        const isAssignedSub = Boolean(meta?.isSub && selectedId && meta.player?.id === selectedId);
        const extraSubOption =
          selectedId && !selectedPlayer && meta?.player?.id === selectedId
            ? [{ value: meta.player.id, label: `${meta.player.name} [Sub]` }]
            : [];

        const playerItems = [
          {
            value: UNASSIGNED_VALUE,
            label: isNeedsSub ? "Needs Sub (Open)" : "Unassigned",
          },
          ...extraSubOption,
          ...candidates.map((c) => {
            const avLabel = c.response ? AVAILABILITY_SHORT[c.response] : "No reply";
            const currentPlacement = placementMap.get(c.playerId);
            const suffix =
              currentPlacement && c.playerId !== selectedId ? ` · in ${currentPlacement}` : "";
            return {
              value: c.playerId,
              label: `${c.name} [${avLabel}]${suffix}`,
            };
          }),
        ];

        return (
          <div key={`${side}-${posIdx}`} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <Select
                  items={playerItems}
                  value={selectedId ?? UNASSIGNED_VALUE}
                  onValueChange={(val) => {
                    if (typeof val === "string") {
                      onChangeSlot(posIdx, val === UNASSIGNED_VALUE ? null : val);
                    }
                  }}
                  disabled={disabled}
                >
                  <SelectTrigger
                    aria-label={`${lineLabel} ${teamName} Player ${posIdx + 1}`}
                    className={`h-9 text-callout ${isNeedsSub ? "border-danger" : ""}`}
                  >
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    {playerItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {!selectedId && !disabled ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label={`Sub for ${lineLabel} ${teamName} Player ${posIdx + 1}`}
                  onClick={() => onOpenSub(posIdx, meta)}
                >
                  <UserPlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Sub
                </Button>
              ) : null}
            </div>

            {isAssignedSub ? (
              <span className="inline-flex w-fit items-center gap-1 rounded-full bg-info-subtle px-2 py-0.5 text-caption font-medium text-info-text">
                Sub-filled
              </span>
            ) : null}

            {!selectedId && meta?.pendingInvite ? (
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-sm bg-warning-subtle px-2 py-1 text-caption text-warning-text">
                <span>
                  Pending invite: <strong>{meta.pendingInvite.candidateName}</strong>
                </span>
                {!disabled ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-caption font-medium text-warning-text underline hover:no-underline"
                    onClick={() => {
                      if (meta.pendingInvite) {
                        onCancelPendingInvite(meta.pendingInvite);
                      }
                    }}
                  >
                    Cancel invite
                  </Button>
                ) : null}
              </div>
            ) : null}

            {isNeedsSub ? (
              <span className="inline-flex items-center gap-1 text-caption font-medium text-danger-text">
                <TriangleAlertIcon className="h-3 w-3" aria-hidden="true" />
                Needs Sub
                {meta.droppedOutPlayer ? ` (${meta.droppedOutPlayer.name} dropped out)` : ""}
              </span>
            ) : selectedPlayer?.response === "maybe" ? (
              <span className="text-caption text-warning-text">Maybe (unconfirmed)</span>
            ) : selectedPlayer?.response === "no" ? (
              <span className="text-caption text-danger-text">
                Unavailable (No) — replace before publishing
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function MatchScoreSummaryBar({
  result,
  onOpenScore,
}: {
  result: MatchResultSummary | null;
  onOpenScore: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
      <div className="flex flex-wrap items-center gap-2 text-caption">
        <TrophyIcon className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
        {result ? (
          <>
            <span className="font-mono tabular-nums font-medium text-text">
              {result.formattedScore}
            </span>
            {result.isLocked ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2 py-0.5 text-caption font-medium text-warning-text">
                <LockIcon className="h-3 w-3" aria-hidden="true" />
                Locked
              </span>
            ) : null}
            <span className="text-text-muted">by {result.updatedByName}</span>
          </>
        ) : (
          <span className="text-text-muted">No score recorded yet</span>
        )}
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={onOpenScore}>
        {result ? "Edit score" : "Record score"}
      </Button>
    </div>
  );
}

function SummaryStatCard({
  label,
  count,
  tone,
}: {
  label: string;
  count: number;
  tone: "success" | "warning" | "danger" | "neutral";
}) {
  const valueClass =
    tone === "success"
      ? "text-success-text"
      : tone === "warning"
        ? "text-warning-text"
        : tone === "danger"
          ? "text-danger-text"
          : "text-text";

  return (
    <Card className="p-3.5 flex flex-col gap-0.5">
      <span className="text-caption text-text-muted">{label}</span>
      <span className={`font-mono tabular-nums text-title2 ${valueClass}`}>{count}</span>
    </Card>
  );
}

function AvailabilityGroupCard({
  title,
  subtitle,
  players,
  emptyText,
  icon,
  timeZone,
  placementMap,
  showPoolByeAction,
  poolByeIds,
  onTogglePoolBye,
}: {
  title: string;
  subtitle: string;
  players: Array<LeagueDayPlayerAvailability>;
  emptyText: string;
  icon: ReactNode;
  timeZone: string;
  placementMap: ReadonlyMap<string, string>;
  showPoolByeAction: boolean;
  poolByeIds: ReadonlyArray<string>;
  onTogglePoolBye: (playerId: string) => void;
}) {
  return (
    <Card className="flex flex-col gap-2.5 p-4">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2">
          {icon}
          <h4 className="text-callout font-medium text-text">
            {title} (<span className="font-mono tabular-nums">{players.length}</span>)
          </h4>
        </div>
        <p className="text-caption text-text-muted">{subtitle}</p>
      </div>

      {players.length === 0 ? (
        <p className="rounded-md border border-border bg-bg px-3 py-2 text-caption text-text-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
          {players.map((p) => {
            const placement = placementMap.get(p.playerId);
            const isPoolBye = poolByeIds.includes(p.playerId);

            return (
              <li key={p.playerId} className="flex flex-col gap-1.5 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 wrap-anywhere text-callout font-medium text-text">
                      {p.name}
                    </span>
                    {p.skillLabel ? (
                      <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                        {p.skillLabel}
                      </span>
                    ) : null}
                    {p.teamName ? (
                      <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-medium text-primary-text">
                        {p.teamName}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {placement ? (
                      <span className="rounded-full bg-info-subtle px-2 py-0.5 text-caption font-medium text-info-text">
                        {placement}
                      </span>
                    ) : null}
                    <DeliveryStatusBadges player={p} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-text-muted">
                  <span>
                    {CHANNEL_LABELS[p.preferredChannel]}
                    {p.respondedAt ? ` · Updated ${formatTimestamp(p.respondedAt, timeZone)}` : ""}
                  </span>
                  {showPoolByeAction && !placement ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-caption"
                      onClick={() => onTogglePoolBye(p.playerId)}
                    >
                      <UserPlusIcon className="h-3 w-3" aria-hidden="true" />
                      {isPoolBye ? "Remove Bye" : "Mark Bye"}
                    </Button>
                  ) : null}
                </div>

                {p.channelDeliveries
                  .filter((d) => d.status === "failed" && d.error)
                  .map((d) => (
                    <p key={`${d.channel}-err`} className="text-caption text-danger-text">
                      {d.channel.toUpperCase()} error: {d.error}
                    </p>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function DeliveryStatusBadges({ player }: { player: LeagueDayPlayerAvailability }) {
  const showPerChannel =
    player.channelDeliveries.length > 1 &&
    player.channelDeliveries.some(
      (d) => d.status !== player.channelDeliveries[0]?.status || d.status !== "not_sent",
    );

  if (showPerChannel) {
    return (
      <>
        {player.channelDeliveries.map((d) => (
          <ChannelStatusBadge key={d.channel} delivery={d} showChannelPrefix />
        ))}
      </>
    );
  }

  const primary = player.channelDeliveries[0];
  if (!primary) {
    return (
      <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
        Not sent
      </span>
    );
  }

  return <ChannelStatusBadge delivery={primary} showChannelPrefix={false} />;
}

function ChannelStatusBadge({
  delivery,
  showChannelPrefix,
}: {
  delivery: LeagueDayChannelDelivery;
  showChannelPrefix: boolean;
}) {
  const prefix = showChannelPrefix ? `${delivery.channel === "sms" ? "SMS" : "Email"}: ` : "";
  const ChannelIcon = delivery.channel === "sms" ? MessageSquareIcon : MailIcon;

  if (delivery.status === "sent") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-subtle px-2 py-0.5 text-caption font-medium text-success-text">
        <ChannelIcon className="h-3 w-3" aria-hidden="true" />
        {prefix}Sent
      </span>
    );
  }

  if (delivery.status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-danger-subtle px-2 py-0.5 text-caption font-medium text-danger-text">
        <TriangleAlertIcon className="h-3 w-3" aria-hidden="true" />
        {prefix}Failed
      </span>
    );
  }

  if (delivery.status === "opted_out") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2 py-0.5 text-caption font-medium text-warning-text">
        <ShieldOffIcon className="h-3 w-3" aria-hidden="true" />
        {prefix}Opted out / STOP
      </span>
    );
  }

  return (
    <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
      {prefix}Not sent
    </span>
  );
}
