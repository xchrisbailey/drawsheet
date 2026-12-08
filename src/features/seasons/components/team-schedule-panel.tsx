import { useForm } from "@tanstack/react-form";
import {
  ArrowLeftRightIcon,
  CalendarDaysIcon,
  CalendarPlusIcon,
  ClockIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  UserXIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import {
  createTeamMatchFn,
  deleteTeamMatchFn,
  generateTeamScheduleFn,
  setLeagueDayByeFn,
  swapTeamMatchesBetweenDaysFn,
  swapTeamMatchTeamsFn,
  updateTeamMatchFn,
} from "#/features/seasons/seasons.functions.ts";
import {
  formatCourtTimeShort,
  formatLeagueDayDate,
  getTimezoneShortName,
} from "#/features/seasons/seasons.schema.ts";
import type {
  SeasonDetail,
  SeasonLeagueDay,
  SeasonTeamBye,
  SeasonTeamMatch,
} from "#/features/seasons/seasons.server.ts";
import { toAppError } from "#/server/errors.ts";

export function TeamSchedulePanel({
  detail,
  onRefresh,
  onNavigateTab,
}: {
  detail: SeasonDetail;
  onRefresh: () => Promise<void>;
  onNavigateTab?: (tab: "days" | "roster") => void;
}) {
  const { league, season, leagueDays, teams, teamMatches, teamByes } = detail;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [confirmRegenerateOpen, setConfirmRegenerateOpen] = useState(false);

  // Add / Edit / Move Team Match dialog state
  const [matchDialogOpen, setMatchDialogOpen] = useState(false);
  const [editingMatch, setEditingMatch] = useState<SeasonTeamMatch | null>(null);

  // Swap opponents / Bye within a single League Day dialog state
  const [swapDay, setSwapDay] = useState<SeasonLeagueDay | null>(null);

  // Swap Team Match with another League Day's Team Match dialog state
  const [crossSwapSourceMatch, setCrossSwapSourceMatch] = useState<SeasonTeamMatch | null>(null);

  // Set / Change Bye dialog state
  const [byeDay, setByeDay] = useState<SeasonLeagueDay | null>(null);

  // Delete Team Match confirmation
  const [deletingMatch, setDeletingMatch] = useState<SeasonTeamMatch | null>(null);

  const matchForm = useForm({
    defaultValues: {
      leagueDayId: leagueDays[0]?.id ?? "",
      teamAId: teams[0]?.id ?? "",
      teamBId: teams[1]?.id ?? "",
    },
    onSubmit: async ({ value }) => {
      if (!value.leagueDayId || !value.teamAId || !value.teamBId) {
        return;
      }
      setErrorMessage(null);
      setBusy(true);
      try {
        if (editingMatch) {
          await updateTeamMatchFn({
            data: {
              leagueId: league.id,
              seasonId: season.id,
              teamMatchId: editingMatch.id,
              leagueDayId: value.leagueDayId,
              teamAId: value.teamAId,
              teamBId: value.teamBId,
            },
          });
          setStatusNotice("Team Match updated.");
        } else {
          await createTeamMatchFn({
            data: {
              leagueId: league.id,
              seasonId: season.id,
              leagueDayId: value.leagueDayId,
              teamAId: value.teamAId,
              teamBId: value.teamBId,
            },
          });
          setStatusNotice("Team Match added.");
        }
        setMatchDialogOpen(false);
        await onRefresh();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      } finally {
        setBusy(false);
      }
    },
  });

  const swapDayForm = useForm({
    defaultValues: {
      firstTeamId: "",
      secondTeamId: "",
    },
    onSubmit: async ({ value }) => {
      if (!swapDay || !value.firstTeamId || !value.secondTeamId) {
        return;
      }
      setErrorMessage(null);
      setBusy(true);
      try {
        await swapTeamMatchTeamsFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            leagueDayId: swapDay.id,
            firstTeamId: value.firstTeamId,
            secondTeamId: value.secondTeamId,
          },
        });
        setSwapDay(null);
        setStatusNotice(`Updated matchups on ${swapDay.date}.`);
        await onRefresh();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      } finally {
        setBusy(false);
      }
    },
  });

  const crossSwapForm = useForm({
    defaultValues: {
      targetMatchId: "",
    },
    onSubmit: async ({ value }) => {
      if (!crossSwapSourceMatch || !value.targetMatchId) {
        return;
      }
      setErrorMessage(null);
      setBusy(true);
      try {
        await swapTeamMatchesBetweenDaysFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            firstMatchId: crossSwapSourceMatch.id,
            secondMatchId: value.targetMatchId,
          },
        });
        setCrossSwapSourceMatch(null);
        setStatusNotice("Team Matches swapped between League Days.");
        await onRefresh();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      } finally {
        setBusy(false);
      }
    },
  });

  const byeForm = useForm({
    defaultValues: {
      teamPick: "none",
    },
    onSubmit: async ({ value }) => {
      if (!byeDay) {
        return;
      }
      setErrorMessage(null);
      setBusy(true);
      try {
        await setLeagueDayByeFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            leagueDayId: byeDay.id,
            teamId: value.teamPick === "none" ? null : value.teamPick,
          },
        });
        setByeDay(null);
        setStatusNotice(`Updated Bye assignment for ${byeDay.date}.`);
        await onRefresh();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      } finally {
        setBusy(false);
      }
    },
  });

  const matchesByDay = useMemo(() => {
    const map = new Map<string, Array<SeasonTeamMatch>>();
    for (const m of teamMatches) {
      const list = map.get(m.leagueDayId) ?? [];
      list.push(m);
      map.set(m.leagueDayId, list);
    }
    return map;
  }, [teamMatches]);

  const byesByDay = useMemo(() => {
    const map = new Map<string, Array<SeasonTeamBye>>();
    for (const b of teamByes) {
      const list = map.get(b.leagueDayId) ?? [];
      list.push(b);
      map.set(b.leagueDayId, list);
    }
    return map;
  }, [teamByes]);

  const teamStats = useMemo(() => {
    return teams.map((t) => {
      const matchCount = teamMatches.filter(
        (m) => m.teamA.id === t.id || m.teamB.id === t.id,
      ).length;
      const byeCount = teamByes.filter((b) => b.teamId === t.id).length;
      return { id: t.id, name: t.name, matchCount, byeCount };
    });
  }, [teams, teamMatches, teamByes]);

  const dayDateById = useMemo(() => new Map(leagueDays.map((d) => [d.id, d.date])), [leagueDays]);

  const schedulableDaysCount = leagueDays.filter((d) => d.status !== "cancelled").length;
  const hasSchedule = teamMatches.length > 0 || teamByes.length > 0;
  const canGenerate = teams.length >= 2 && schedulableDaysCount > 0;

  async function handleGenerate(replaceExisting: boolean) {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusy(true);
    try {
      await generateTeamScheduleFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          replaceExisting,
        },
      });
      setConfirmRegenerateOpen(false);
      setStatusNotice(
        replaceExisting
          ? "Round-robin Team Match schedule regenerated."
          : "Round-robin Team Match schedule generated.",
      );
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusy(false);
    }
  }

  function openAddMatchDialog(defaultDayId?: string) {
    setEditingMatch(null);
    matchForm.reset({
      leagueDayId: defaultDayId ?? leagueDays[0]?.id ?? "",
      teamAId: teams[0]?.id ?? "",
      teamBId: teams[1]?.id ?? teams[0]?.id ?? "",
    });
    setMatchDialogOpen(true);
  }

  function openEditMatchDialog(match: SeasonTeamMatch) {
    setEditingMatch(match);
    matchForm.reset({
      leagueDayId: match.leagueDayId,
      teamAId: match.teamA.id,
      teamBId: match.teamB.id,
    });
    setMatchDialogOpen(true);
  }

  function openSwapDayDialog(day: SeasonLeagueDay) {
    const dayMatches = matchesByDay.get(day.id) ?? [];
    const dayByes = byesByDay.get(day.id) ?? [];
    const scheduledIds = Array.from(
      new Set([
        ...dayMatches.flatMap((m) => [m.teamA.id, m.teamB.id]),
        ...dayByes.map((b) => b.teamId),
      ]),
    );
    setSwapDay(day);
    swapDayForm.reset({
      firstTeamId: scheduledIds[0] ?? "",
      secondTeamId: scheduledIds[1] ?? scheduledIds[0] ?? "",
    });
  }

  function openCrossDaySwapDialog(match: SeasonTeamMatch) {
    const candidates = teamMatches.filter((m) => m.id !== match.id);
    setCrossSwapSourceMatch(match);
    crossSwapForm.reset({
      targetMatchId: candidates[0]?.id ?? "",
    });
  }

  function openByeDialog(day: SeasonLeagueDay) {
    const existing = (byesByDay.get(day.id) ?? [])[0];
    setByeDay(day);
    byeForm.reset({
      teamPick: existing ? existing.teamId : "none",
    });
  }

  async function handleDeleteMatch() {
    if (!deletingMatch) {
      return;
    }
    setErrorMessage(null);
    setBusy(true);
    try {
      await deleteTeamMatchFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          teamMatchId: deletingMatch.id,
        },
      });
      setDeletingMatch(null);
      setStatusNotice("Team Match removed.");
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusy(false);
    }
  }

  const swapDayScheduledOptions = useMemo(() => {
    if (!swapDay) {
      return [];
    }
    const dayMatches = matchesByDay.get(swapDay.id) ?? [];
    const dayByes = byesByDay.get(swapDay.id) ?? [];
    const options: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    for (const m of dayMatches) {
      if (!seen.has(m.teamA.id)) {
        seen.add(m.teamA.id);
        options.push({
          value: m.teamA.id,
          label: `${m.teamA.name} (playing ${m.teamB.name})`,
        });
      }
      if (!seen.has(m.teamB.id)) {
        seen.add(m.teamB.id);
        options.push({
          value: m.teamB.id,
          label: `${m.teamB.name} (playing ${m.teamA.name})`,
        });
      }
    }
    for (const b of dayByes) {
      if (!seen.has(b.teamId)) {
        seen.add(b.teamId);
        options.push({
          value: b.teamId,
          label: `${b.teamName} (Bye)`,
        });
      }
    }
    return options;
  }, [swapDay, matchesByDay, byesByDay]);

  const crossSwapTargetOptions = useMemo(() => {
    if (!crossSwapSourceMatch) {
      return [];
    }
    return teamMatches
      .filter((m) => m.id !== crossSwapSourceMatch.id)
      .map((m) => {
        const dateStr = dayDateById.get(m.leagueDayId) ?? "";
        return {
          value: m.id,
          label: `${dateStr}: ${m.teamA.name} vs ${m.teamB.name}`,
        };
      });
  }, [crossSwapSourceMatch, teamMatches, dayDateById]);

  const teamItems = useMemo(() => teams.map((t) => ({ value: t.id, label: t.name })), [teams]);
  const dayItems = useMemo(
    () =>
      leagueDays.map((d) => ({
        value: d.id,
        label: `${formatLeagueDayDate(d.date, league.timezone)} (${d.date})`,
      })),
    [leagueDays, league.timezone],
  );

  return (
    <div className="flex flex-col gap-5">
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

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-title3 text-text">Round-Robin Team Match Schedule</h2>
            <p className="text-callout text-text-muted">
              Auto-generate a deterministic round-robin schedule across scheduled League Days (with
              balanced Byes for odd Team counts), then edit, swap, or move Team Matches anytime.
            </p>
          </div>

          {canGenerate ? (
            <div className="flex flex-wrap items-center gap-2">
              {hasSchedule ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirmRegenerateOpen(true)}
                >
                  <RefreshCwIcon className="h-4 w-4" aria-hidden="true" />
                  Regenerate round-robin
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleGenerate(false)}
                >
                  <CalendarDaysIcon className="h-4 w-4" aria-hidden="true" />
                  Generate round-robin
                </Button>
              )}
              <Button
                variant={hasSchedule ? "primary" : "secondary"}
                size="sm"
                disabled={busy}
                onClick={() => openAddMatchDialog()}
              >
                <PlusIcon className="h-4 w-4" aria-hidden="true" />
                Add Team Match
              </Button>
            </div>
          ) : null}
        </div>

        {teams.length < 2 || schedulableDaysCount === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-md border border-border bg-bg p-4">
            <p className="text-callout font-medium text-text">
              {teams.length < 2
                ? "Add at least 2 Teams to build a Team Match schedule."
                : "Add at least one League Day to generate Team Matches."}
            </p>
            <div className="flex flex-wrap gap-2">
              {teams.length < 2 && onNavigateTab ? (
                <Button variant="secondary" size="sm" onClick={() => onNavigateTab("roster")}>
                  Go to Teams &amp; Sub List
                </Button>
              ) : null}
              {schedulableDaysCount === 0 && onNavigateTab ? (
                <Button variant="secondary" size="sm" onClick={() => onNavigateTab("days")}>
                  Go to League Days
                </Button>
              ) : null}
            </div>
          </div>
        ) : hasSchedule ? (
          <div className="flex flex-wrap gap-2">
            {teamStats.map((stat) => (
              <div
                key={stat.id}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-bg px-3 py-1.5 text-callout"
              >
                <span className="font-medium text-text">{stat.name}</span>
                <span className="font-mono tabular-nums text-caption text-text-muted">
                  {stat.matchCount} {stat.matchCount === 1 ? "match" : "matches"}
                  {stat.byeCount > 0 ? ` · ${stat.byeCount} Bye` : ""}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </Card>

      {leagueDays.length > 0 ? (
        <div className="flex flex-col gap-3">
          {leagueDays.map((day) => {
            const dayMatches = matchesByDay.get(day.id) ?? [];
            const dayByes = byesByDay.get(day.id) ?? [];
            const scheduledSlotCount = dayMatches.length * 2 + dayByes.length;
            const hasOtherMatches = teamMatches.some((m) => m.id !== dayMatches[0]?.id);

            return (
              <Card key={day.id} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-title3 text-text">
                        {formatLeagueDayDate(day.date, league.timezone)}
                      </h3>
                      <span className="font-mono tabular-nums text-caption text-text-muted">
                        {day.date}
                      </span>
                      {day.status === "cancelled" ? (
                        <span className="rounded-full bg-danger-subtle px-2.5 py-0.5 text-caption font-medium text-danger-text">
                          Cancelled
                        </span>
                      ) : day.status === "rescheduled" ? (
                        <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
                          Rescheduled
                          {day.rescheduledFromDate
                            ? ` (from ${formatLeagueDayDate(day.rescheduledFromDate, league.timezone)})`
                            : ""}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-callout text-text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPinIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {day.venue}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {day.courtSlots
                          .map(
                            (s) =>
                              `${s.court} ${formatCourtTimeShort(day.date, s.startTime, league.timezone)}`,
                          )
                          .join(" · ")}{" "}
                        ({getTimezoneShortName(day.date, league.timezone)})
                      </span>
                    </div>
                  </div>

                  {teams.length >= 2 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {scheduledSlotCount >= 2 ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => openSwapDayDialog(day)}
                        >
                          <ArrowLeftRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          Swap Teams
                        </Button>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => openByeDialog(day)}
                      >
                        <UserXIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {dayByes.length > 0 ? "Change Bye" : "Assign Bye"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => openAddMatchDialog(day.id)}
                      >
                        <CalendarPlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Add match
                      </Button>
                    </div>
                  ) : null}
                </div>

                {dayMatches.length === 0 && dayByes.length === 0 ? (
                  <p className="rounded-md border border-border bg-bg px-3 py-2.5 text-callout text-text-muted">
                    No Team Matches scheduled on this League Day yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {dayMatches.length > 0 ? (
                      <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
                        {dayMatches.map((match, index) => (
                          <li
                            key={match.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2 text-body">
                              <span className="font-mono tabular-nums text-caption text-text-muted">
                                #{index + 1}
                              </span>
                              <span className="font-medium text-text">{match.teamA.name}</span>
                              <span className="text-callout text-text-muted">vs</span>
                              <span className="font-medium text-text">{match.teamB.name}</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                onClick={() => openEditMatchDialog(match)}
                              >
                                <PencilIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit / Move
                              </Button>
                              {hasOtherMatches && teamMatches.length >= 2 ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => openCrossDaySwapDialog(match)}
                                >
                                  <ArrowLeftRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                  Swap day
                                </Button>
                              ) : null}
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={busy}
                                aria-label={`Delete Team Match ${match.teamA.name} vs ${match.teamB.name}`}
                                onClick={() => setDeletingMatch(match)}
                              >
                                <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    {dayByes.map((bye) => (
                      <div
                        key={bye.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-bg-subtle px-3 py-2 text-callout"
                      >
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-bg-surface px-2.5 py-0.5 text-caption font-medium text-text-muted">
                            Bye
                          </span>
                          <span className="font-medium text-text">{bye.teamName}</span>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => openByeDialog(day)}
                        >
                          Change Bye
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : null}

      {/* Add / Edit / Move Team Match Dialog */}
      <Dialog open={matchDialogOpen} onOpenChange={setMatchDialogOpen}>
        <DialogBackdrop />
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void matchForm.handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <DialogTitle>
                {editingMatch ? "Edit or Move Team Match" : "Add Team Match"}
              </DialogTitle>
              <DialogDescription>
                {editingMatch
                  ? "Change the competing Teams or move this Team Match to another League Day."
                  : "Schedule a manual head-to-head Team Match on a League Day."}
              </DialogDescription>
            </div>

            <matchForm.Field name="leagueDayId">
              {(field) => (
                <Field name="matchLeagueDay">
                  <FieldLabel>League Day</FieldLabel>
                  <Select
                    items={dayItems}
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (typeof next === "string") {
                        field.handleChange(next);
                      }
                    }}
                  >
                    <SelectTrigger aria-label="League Day">
                      <SelectValue placeholder="Choose League Day..." />
                    </SelectTrigger>
                    <SelectContent>
                      {dayItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </matchForm.Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <matchForm.Field name="teamAId">
                {(field) => (
                  <Field name="teamA">
                    <FieldLabel>Team A</FieldLabel>
                    <Select
                      items={teamItems}
                      value={field.state.value}
                      onValueChange={(next) => {
                        if (typeof next === "string") {
                          field.handleChange(next);
                        }
                      }}
                    >
                      <SelectTrigger aria-label="Team A">
                        <SelectValue placeholder="Choose Team A..." />
                      </SelectTrigger>
                      <SelectContent>
                        {teamItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </matchForm.Field>

              <matchForm.Field name="teamBId">
                {(field) => (
                  <Field name="teamB">
                    <FieldLabel>Team B</FieldLabel>
                    <Select
                      items={teamItems}
                      value={field.state.value}
                      onValueChange={(next) => {
                        if (typeof next === "string") {
                          field.handleChange(next);
                        }
                      }}
                    >
                      <SelectTrigger aria-label="Team B">
                        <SelectValue placeholder="Choose Team B..." />
                      </SelectTrigger>
                      <SelectContent>
                        {teamItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </matchForm.Field>
            </div>

            <matchForm.Subscribe selector={(state) => state.values}>
              {(values) => (
                <div className="flex justify-end gap-2 pt-2">
                  <DialogClose disabled={busy}>Cancel</DialogClose>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={busy || !values.leagueDayId || !values.teamAId || !values.teamBId}
                  >
                    {busy ? "Saving..." : editingMatch ? "Save Team Match" : "Add Team Match"}
                  </Button>
                </div>
              )}
            </matchForm.Subscribe>
          </form>
        </DialogContent>
      </Dialog>

      {/* Swap Teams on a League Day Dialog */}
      <Dialog
        open={swapDay !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSwapDay(null);
          }
        }}
      >
        <DialogBackdrop />
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void swapDayForm.handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <DialogTitle>Swap Teams on {swapDay?.date}</DialogTitle>
              <DialogDescription>
                Swap any two scheduled Teams on this League Day to change opponents or swap a Team
                into or out of the Bye.
              </DialogDescription>
            </div>

            <swapDayForm.Field name="firstTeamId">
              {(field) => (
                <Field name="swapFirstTeam">
                  <FieldLabel>First Team</FieldLabel>
                  <Select
                    items={swapDayScheduledOptions}
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (typeof next === "string") {
                        field.handleChange(next);
                      }
                    }}
                  >
                    <SelectTrigger aria-label="First Team">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {swapDayScheduledOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </swapDayForm.Field>

            <swapDayForm.Field name="secondTeamId">
              {(field) => (
                <Field name="swapSecondTeam">
                  <FieldLabel>Second Team</FieldLabel>
                  <Select
                    items={swapDayScheduledOptions}
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (typeof next === "string") {
                        field.handleChange(next);
                      }
                    }}
                  >
                    <SelectTrigger aria-label="Second Team">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {swapDayScheduledOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </swapDayForm.Field>

            <swapDayForm.Subscribe selector={(state) => state.values}>
              {(values) => (
                <div className="flex justify-end gap-2 pt-2">
                  <DialogClose disabled={busy}>Cancel</DialogClose>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={busy || !values.firstTeamId || !values.secondTeamId}
                  >
                    {busy ? "Swapping..." : "Swap Teams"}
                  </Button>
                </div>
              )}
            </swapDayForm.Subscribe>
          </form>
        </DialogContent>
      </Dialog>

      {/* Swap Team Match Between League Days Dialog */}
      <Dialog
        open={crossSwapSourceMatch !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCrossSwapSourceMatch(null);
          }
        }}
      >
        <DialogBackdrop />
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void crossSwapForm.handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <DialogTitle>Swap Team Match Date</DialogTitle>
              <DialogDescription>
                Swap{" "}
                <strong>
                  {crossSwapSourceMatch?.teamA.name} vs {crossSwapSourceMatch?.teamB.name}
                </strong>{" "}
                ({crossSwapSourceMatch ? dayDateById.get(crossSwapSourceMatch.leagueDayId) : ""})
                with another Team Match.
              </DialogDescription>
            </div>

            <crossSwapForm.Field name="targetMatchId">
              {(field) => (
                <Field name="crossSwapTarget">
                  <FieldLabel>Swap with Team Match</FieldLabel>
                  <Select
                    items={crossSwapTargetOptions}
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (typeof next === "string") {
                        field.handleChange(next);
                      }
                    }}
                  >
                    <SelectTrigger aria-label="Target Team Match">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {crossSwapTargetOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </crossSwapForm.Field>

            <crossSwapForm.Subscribe selector={(state) => state.values}>
              {(values) => (
                <div className="flex justify-end gap-2 pt-2">
                  <DialogClose disabled={busy}>Cancel</DialogClose>
                  <Button type="submit" variant="primary" disabled={busy || !values.targetMatchId}>
                    {busy ? "Swapping..." : "Swap League Days"}
                  </Button>
                </div>
              )}
            </crossSwapForm.Subscribe>
          </form>
        </DialogContent>
      </Dialog>

      {/* Set / Change Bye Dialog */}
      <Dialog
        open={byeDay !== null}
        onOpenChange={(open) => {
          if (!open) {
            setByeDay(null);
          }
        }}
      >
        <DialogBackdrop />
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void byeForm.handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <DialogTitle>Bye Assignment · {byeDay?.date}</DialogTitle>
              <DialogDescription>
                Choose which Team has a Bye on this League Day. If another Team already has the Bye,
                it swaps cleanly into the displaced Team&apos;s match slot.
              </DialogDescription>
            </div>

            <byeForm.Field name="teamPick">
              {(field) => (
                <Field name="byeTeam">
                  <FieldLabel>Team on Bye</FieldLabel>
                  <Select
                    items={[{ value: "none", label: "No Bye assigned" }, ...teamItems]}
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (typeof next === "string") {
                        field.handleChange(next);
                      }
                    }}
                  >
                    <SelectTrigger aria-label="Team on Bye">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No Bye assigned</SelectItem>
                      {teamItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </byeForm.Field>

            <div className="flex justify-end gap-2 pt-2">
              <DialogClose disabled={busy}>Cancel</DialogClose>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? "Saving..." : "Save Bye"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Regenerate confirmation */}
      <AlertDialog open={confirmRegenerateOpen} onOpenChange={setConfirmRegenerateOpen}>
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Regenerate round-robin schedule?</AlertDialogTitle>
          <AlertDialogDescription>
            This replaces the current Team Matches and Byes for {season.name} with a fresh
            round-robin schedule. Any manual schedule edits will be overwritten.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <Button variant="danger" disabled={busy} onClick={() => handleGenerate(true)}>
              Regenerate schedule
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Team Match confirmation */}
      <AlertDialog
        open={deletingMatch !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingMatch(null);
          }
        }}
      >
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>
            Delete {deletingMatch?.teamA.name} vs {deletingMatch?.teamB.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This removes the Team Match from this League Day.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <Button variant="danger" disabled={busy} onClick={handleDeleteMatch}>
              Delete Team Match
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
