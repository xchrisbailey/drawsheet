import { useForm } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import {
  CheckIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  UserMinusIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";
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
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import {
  assignPlayerToTeamFn,
  createTeamFn,
  deleteTeamFn,
  enrollPoolPlayersFn,
  enrollSeasonSubPlayersFn,
  removePlayerFromTeamFn,
  removePoolPlayerFn,
  removeSeasonSubPlayerFn,
  rolloverFromSeasonFn,
  updateTeamFn,
} from "#/features/seasons/seasons.functions.ts";
import type {
  RolloverSummary,
  SeasonDetail,
  SeasonRosterPlayer,
  SeasonTeam,
} from "#/features/seasons/seasons.server.ts";
import { toAppError } from "#/server/errors.ts";

export function SeasonRosterPanel({
  detail,
  onRefresh,
}: {
  detail: SeasonDetail;
  onRefresh: () => Promise<void>;
}) {
  const {
    league,
    season,
    teams,
    poolPlayers,
    subListPlayers,
    eligibleRegularPlayers,
    eligibleSubListPlayers,
    priorSeasons,
  } = detail;
  const isTeamFormat = league.format === "team";

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rolloverBanner, setRolloverBanner] = useState<RolloverSummary | null>(null);
  const [rolloverBusy, setRolloverBusy] = useState(false);

  const [selectedSourceSeasonId, setSelectedSourceSeasonId] = useState<string>(
    priorSeasons[0]?.id ?? "",
  );

  // Team management state
  const [renamingTeam, setRenamingTeam] = useState<SeasonTeam | null>(null);
  const [deletingTeam, setDeletingTeam] = useState<SeasonTeam | null>(null);
  const [teamBusyId, setTeamBusyId] = useState<string | null>(null);
  const [assignPickByTeam, setAssignPickByTeam] = useState<Record<string, string>>({});

  const createTeamForm = useForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value }) => {
      const trimmed = value.name.trim();
      if (!trimmed) {
        setErrorMessage("Enter a Team name.");
        return;
      }
      setErrorMessage(null);
      try {
        await createTeamFn({
          data: { leagueId: league.id, seasonId: season.id, name: trimmed },
        });
        createTeamForm.reset();
        await onRefresh();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      }
    },
  });

  const renameTeamForm = useForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value }) => {
      if (!renamingTeam) {
        return;
      }
      const trimmed = value.name.trim();
      if (!trimmed) {
        setErrorMessage("Enter a Team name.");
        return;
      }
      setErrorMessage(null);
      setTeamBusyId(renamingTeam.id);
      try {
        await updateTeamFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            teamId: renamingTeam.id,
            name: trimmed,
          },
        });
        setRenamingTeam(null);
        await onRefresh();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      } finally {
        setTeamBusyId(null);
      }
    },
  });

  // Pool / Sub enrollment state
  const [selectedPoolIds, setSelectedPoolIds] = useState<Set<string>>(() => new Set());
  const [enrollingPool, setEnrollingPool] = useState(false);
  const [removingPoolId, setRemovingPoolId] = useState<string | null>(null);

  const [selectedSubIds, setSelectedSubIds] = useState<Set<string>>(() => new Set());
  const [enrollingSubs, setEnrollingSubs] = useState(false);
  const [removingSubId, setRemovingSubId] = useState<string | null>(null);

  const showRolloverCard =
    priorSeasons.length > 0 && (isTeamFormat ? teams.length === 0 : poolPlayers.length === 0);

  async function handleOneClickRollover() {
    if (!selectedSourceSeasonId) {
      return;
    }
    setErrorMessage(null);
    setRolloverBusy(true);
    try {
      const result = await rolloverFromSeasonFn({
        data: {
          leagueId: league.id,
          seasonId: season.id,
          sourceSeasonId: selectedSourceSeasonId,
        },
      });
      setRolloverBanner(result.summary);
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setRolloverBusy(false);
    }
  }

  async function handleDeleteTeam() {
    if (!deletingTeam) {
      return;
    }
    setErrorMessage(null);
    setTeamBusyId(deletingTeam.id);
    try {
      await deleteTeamFn({
        data: { leagueId: league.id, seasonId: season.id, teamId: deletingTeam.id },
      });
      setDeletingTeam(null);
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setTeamBusyId(null);
    }
  }

  async function handleAssignToTeam(teamId: string) {
    const picked = assignPickByTeam[teamId];
    const playerId =
      picked && eligibleRegularPlayers.some((p) => p.id === picked)
        ? picked
        : eligibleRegularPlayers[0]?.id;
    if (!playerId) {
      return;
    }
    setErrorMessage(null);
    setTeamBusyId(teamId);
    try {
      await assignPlayerToTeamFn({
        data: { leagueId: league.id, seasonId: season.id, teamId, playerId },
      });
      setAssignPickByTeam((prev) => {
        const next = { ...prev };
        delete next[teamId];
        return next;
      });
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setTeamBusyId(null);
    }
  }

  async function handleRemoveFromTeam(teamId: string, playerId: string) {
    setErrorMessage(null);
    setTeamBusyId(teamId);
    try {
      await removePlayerFromTeamFn({
        data: { leagueId: league.id, seasonId: season.id, teamId, playerId },
      });
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setTeamBusyId(null);
    }
  }

  async function handleEnrollPool(playerIds: Array<string>) {
    if (playerIds.length === 0) {
      return;
    }
    setErrorMessage(null);
    setEnrollingPool(true);
    try {
      await enrollPoolPlayersFn({
        data: { leagueId: league.id, seasonId: season.id, playerIds },
      });
      setSelectedPoolIds(new Set());
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setEnrollingPool(false);
    }
  }

  async function handleRemovePoolPlayer(playerId: string) {
    setErrorMessage(null);
    setRemovingPoolId(playerId);
    try {
      await removePoolPlayerFn({
        data: { leagueId: league.id, seasonId: season.id, playerId },
      });
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setRemovingPoolId(null);
    }
  }

  async function handleEnrollSubs(playerIds: Array<string>) {
    if (playerIds.length === 0) {
      return;
    }
    setErrorMessage(null);
    setEnrollingSubs(true);
    try {
      await enrollSeasonSubPlayersFn({
        data: { leagueId: league.id, seasonId: season.id, playerIds },
      });
      setSelectedSubIds(new Set());
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setEnrollingSubs(false);
    }
  }

  async function handleRemoveSubPlayer(playerId: string) {
    setErrorMessage(null);
    setRemovingSubId(playerId);
    try {
      await removeSeasonSubPlayerFn({
        data: { leagueId: league.id, seasonId: season.id, playerId },
      });
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setRemovingSubId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-4 py-3 text-callout text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      {rolloverBanner ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-success bg-success-subtle px-4 py-3 text-callout text-success-text"
        >
          <span>
            Carried over from <strong>{rolloverBanner.sourceSeasonName}</strong>:{" "}
            {isTeamFormat ? `${rolloverBanner.teamsCopied} Teams, ` : ""}
            {rolloverBanner.playersCopied} {isTeamFormat ? "Team Players" : "Player Pool members"},
            and {rolloverBanner.subListCopied} Sub List Players
            {rolloverBanner.skippedInactiveOrMovedCount > 0
              ? ` (${rolloverBanner.skippedInactiveOrMovedCount} inactive or moved skipped)`
              : ""}
            .
          </span>
          <Button variant="ghost" size="sm" onClick={() => setRolloverBanner(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      {showRolloverCard ? (
        <Card className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-title3 text-text">Carry over from a prior Season</h2>
              <p className="text-callout text-text-muted">
                Copy active {isTeamFormat ? "Teams and Team rosters" : "Player Pool enrollments"}{" "}
                plus your active Sub List in one click.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 w-full sm:w-auto sm:min-w-64 flex-1">
              <Select
                items={priorSeasons.map((p) => ({
                  value: p.id,
                  label: `${p.name} (${isTeamFormat ? `${p.teamCount} Teams` : `${p.rosterCount} Pool`}, ${p.subListCount} Sub List)`,
                }))}
                value={selectedSourceSeasonId}
                onValueChange={(next) => {
                  if (typeof next === "string") {
                    setSelectedSourceSeasonId(next);
                  }
                }}
              >
                <SelectTrigger aria-label="Prior Season to roll over">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {priorSeasons.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({isTeamFormat ? `${p.teamCount} Teams` : `${p.rosterCount} Pool`},{" "}
                      {p.subListCount} Sub List)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              variant="primary"
              disabled={!selectedSourceSeasonId || rolloverBusy}
              onClick={handleOneClickRollover}
            >
              <RefreshCwIcon className="h-4 w-4" aria-hidden="true" />
              {rolloverBusy ? "Carrying over..." : "Carry over roster & Sub List"}
            </Button>
          </div>
        </Card>
      ) : null}

      {isTeamFormat ? (
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-title3 text-text">
                  Teams (<span className="font-mono tabular-nums">{teams.length}</span>)
                </h2>
                <p className="text-callout text-text-muted">
                  Create Teams for this Season and assign active regular League Players.
                </p>
              </div>
              <Button
                render={<Link to="/leagues/$leagueId/players" params={{ leagueId: league.id }} />}
                variant="ghost"
                size="sm"
              >
                <UsersIcon className="h-4 w-4" aria-hidden="true" />
                Manage League Players
              </Button>
            </div>

            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void createTeamForm.handleSubmit();
              }}
            >
              <createTeamForm.Field name="name">
                {(field) => (
                  <Field name="teamName" className="min-w-0 w-full sm:w-auto sm:min-w-56 flex-1">
                    <FieldLabel>New Team name</FieldLabel>
                    <Input
                      placeholder="Baseline Aces"
                      maxLength={80}
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next)}
                    />
                  </Field>
                )}
              </createTeamForm.Field>
              <createTeamForm.Subscribe selector={(state) => state.isSubmitting}>
                {(creatingTeam) => (
                  <Button type="submit" variant="primary" disabled={creatingTeam}>
                    <PlusIcon className="h-4 w-4" aria-hidden="true" />
                    {creatingTeam ? "Adding..." : "Add Team"}
                  </Button>
                )}
              </createTeamForm.Subscribe>
            </form>
          </Card>

          {teams.length === 0 ? (
            <Card className="flex flex-col items-start gap-2">
              <p className="text-body font-medium text-text">No Teams in this Season yet</p>
              <p className="text-callout text-text-muted">
                Add your first Team above or carry over Teams from a prior Season.
              </p>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {teams.map((t) => {
                const selectedPlayerId =
                  assignPickByTeam[t.id] &&
                  eligibleRegularPlayers.some((p) => p.id === assignPickByTeam[t.id])
                    ? assignPickByTeam[t.id]
                    : (eligibleRegularPlayers[0]?.id ?? "");

                return (
                  <Card key={t.id} className="flex flex-col gap-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="wrap-anywhere text-title3 text-text">{t.name}</h3>
                        <p className="text-caption text-text-muted">
                          <span className="font-mono tabular-nums">{t.members.length}</span>{" "}
                          {t.members.length === 1 ? "Player" : "Players"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Rename ${t.name}`}
                          onClick={() => {
                            setRenamingTeam(t);
                            renameTeamForm.reset({ name: t.name });
                          }}
                        >
                          <PencilIcon className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${t.name}`}
                          onClick={() => setDeletingTeam(t)}
                        >
                          <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {t.members.length === 0 ? (
                      <p className="rounded-md border border-border bg-bg px-3 py-2.5 text-callout text-text-muted">
                        No Players assigned to {t.name} yet.
                      </p>
                    ) : (
                      <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
                        {t.members.map((member) => (
                          <li
                            key={member.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-callout"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate font-medium text-text">{member.name}</span>
                              {member.skillLabel ? (
                                <span className="shrink-0 rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                                  {member.skillLabel}
                                </span>
                              ) : null}
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={teamBusyId === t.id}
                              aria-label={`Remove ${member.name} from ${t.name}`}
                              onClick={() => handleRemoveFromTeam(t.id, member.id)}
                            >
                              <UserMinusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              Remove
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {eligibleRegularPlayers.length > 0 ? (
                      <div className="flex items-center gap-2 pt-1">
                        <div className="min-w-0 flex-1">
                          <Select
                            items={eligibleRegularPlayers.map((p) => ({
                              value: p.id,
                              label: p.skillLabel ? `${p.name} (${p.skillLabel})` : p.name,
                            }))}
                            value={selectedPlayerId}
                            onValueChange={(next) => {
                              if (typeof next === "string") {
                                setAssignPickByTeam((prev) => ({ ...prev, [t.id]: next }));
                              }
                            }}
                          >
                            <SelectTrigger aria-label={`Select Player to assign to ${t.name}`}>
                              <SelectValue placeholder="Choose Player..." />
                            </SelectTrigger>
                            <SelectContent>
                              {eligibleRegularPlayers.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.skillLabel ? `${p.name} (${p.skillLabel})` : p.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!selectedPlayerId || teamBusyId === t.id}
                          onClick={() => handleAssignToTeam(t.id)}
                        >
                          <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
                          Assign
                        </Button>
                      </div>
                    ) : (
                      <p className="text-caption text-text-muted">
                        All active regular League Players are assigned.
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-title3 text-text">
                  Player Pool (<span className="font-mono tabular-nums">{poolPlayers.length}</span>)
                </h2>
                <p className="text-callout text-text-muted">
                  Players enrolled for this Season&apos;s rotating court pairings.
                </p>
              </div>
            </div>

            {poolPlayers.length === 0 ? (
              <p className="rounded-md border border-border bg-bg px-3 py-3 text-callout text-text-muted">
                No Players enrolled in this Season&apos;s Player Pool yet.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
                {poolPlayers.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-callout"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-text">{p.name}</span>
                      {p.skillLabel ? (
                        <span className="shrink-0 rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                          {p.skillLabel}
                        </span>
                      ) : null}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={removingPoolId === p.id}
                      onClick={() => handleRemovePoolPlayer(p.id)}
                    >
                      <UserMinusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-title3 text-text">Enroll League Players</h2>
                <p className="text-callout text-text-muted">
                  Active regular Players available to add to this Season&apos;s Player Pool.
                </p>
              </div>
              {eligibleRegularPlayers.length > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={enrollingPool}
                  onClick={() => handleEnrollPool(eligibleRegularPlayers.map((p) => p.id))}
                >
                  <CheckIcon className="h-4 w-4" aria-hidden="true" />
                  Enroll all ({eligibleRegularPlayers.length})
                </Button>
              ) : null}
            </div>

            {eligibleRegularPlayers.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-bg p-3">
                <p className="text-callout text-text-muted">
                  All active regular League Players are enrolled in this Season.
                </p>
                <Button
                  render={<Link to="/leagues/$leagueId/players" params={{ leagueId: league.id }} />}
                  variant="secondary"
                  size="sm"
                >
                  Add Players in League roster
                </Button>
              </div>
            ) : (
              <>
                <SelectablePlayerList
                  players={eligibleRegularPlayers}
                  selectedIds={selectedPoolIds}
                  onToggle={(playerId, checked) => {
                    setSelectedPoolIds((prev) => {
                      const next = new Set(prev);
                      if (checked) {
                        next.add(playerId);
                      } else {
                        next.delete(playerId);
                      }
                      return next;
                    });
                  }}
                />
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={selectedPoolIds.size === 0 || enrollingPool}
                    onClick={() => handleEnrollPool(Array.from(selectedPoolIds))}
                  >
                    <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
                    Enroll selected ({selectedPoolIds.size})
                  </Button>
                </div>
              </>
            )}
          </Card>
        </div>
      )}

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-title3 text-text">
              Sub List (<span className="font-mono tabular-nums">{subListPlayers.length}</span>)
            </h2>
            <p className="text-callout text-text-muted">
              Kept separate from regular {isTeamFormat ? "Teams" : "Player Pool"} and excluded from
              routine weekly Availability asks.
            </p>
          </div>
          {eligibleSubListPlayers.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={enrollingSubs}
              onClick={() => handleEnrollSubs(eligibleSubListPlayers.map((p) => p.id))}
            >
              <CheckIcon className="h-4 w-4" aria-hidden="true" />
              Include all League Subs ({eligibleSubListPlayers.length})
            </Button>
          ) : null}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            {subListPlayers.length === 0 ? (
              <p className="rounded-md border border-border bg-bg px-3 py-2.5 text-callout text-text-muted">
                No Sub List Players linked to this Season yet.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
                {subListPlayers.map((sub) => (
                  <li
                    key={sub.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-callout"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-text">{sub.name}</span>
                      {sub.skillLabel ? (
                        <span className="shrink-0 rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                          {sub.skillLabel}
                        </span>
                      ) : null}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={removingSubId === sub.id}
                      onClick={() => handleRemoveSubPlayer(sub.id)}
                    >
                      <UserMinusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {eligibleSubListPlayers.length > 0 ? (
            <div className="flex flex-col gap-3">
              <SelectablePlayerList
                players={eligibleSubListPlayers}
                selectedIds={selectedSubIds}
                onToggle={(playerId, checked) => {
                  setSelectedSubIds((prev) => {
                    const next = new Set(prev);
                    if (checked) {
                      next.add(playerId);
                    } else {
                      next.delete(playerId);
                    }
                    return next;
                  });
                }}
              />
              <div className="flex justify-end">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={selectedSubIds.size === 0 || enrollingSubs}
                  onClick={() => handleEnrollSubs(Array.from(selectedSubIds))}
                >
                  <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
                  Add selected Subs ({selectedSubIds.size})
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      <Dialog
        open={renamingTeam !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRenamingTeam(null);
          }
        }}
      >
        <DialogBackdrop />
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void renameTeamForm.handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <DialogTitle>Rename Team</DialogTitle>
              <DialogDescription>Update the display name for this Team.</DialogDescription>
            </div>
            <renameTeamForm.Field name="name">
              {(field) => (
                <Field name="renameTeam">
                  <FieldLabel>Team name</FieldLabel>
                  <Input
                    maxLength={80}
                    required
                    value={field.state.value}
                    onValueChange={(next) => field.handleChange(next)}
                  />
                  <FieldError />
                </Field>
              )}
            </renameTeamForm.Field>
            <div className="flex justify-end gap-2">
              <DialogClose>Cancel</DialogClose>
              <Button type="submit" variant="primary" disabled={teamBusyId !== null}>
                Save name
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deletingTeam !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingTeam(null);
          }
        }}
      >
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Delete {deletingTeam?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes the Team and its assignments for this Season. The Players themselves stay
            in your League roster.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <Button variant="danger" disabled={teamBusyId !== null} onClick={handleDeleteTeam}>
              Delete Team
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SelectablePlayerList({
  players,
  selectedIds,
  onToggle,
}: {
  players: Array<SeasonRosterPlayer>;
  selectedIds: Set<string>;
  onToggle: (playerId: string, checked: boolean) => void;
}) {
  return (
    <ul className="flex max-h-64 flex-col divide-y divide-border overflow-y-auto rounded-md border border-border bg-bg">
      {players.map((p) => {
        const checked = selectedIds.has(p.id);
        return (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-callout select-none hover:bg-bg-subtle">
              <span className="flex min-w-0 items-center gap-2.5">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) => onToggle(p.id, next === true)}
                >
                  <CheckboxIndicator />
                </Checkbox>
                <span className="truncate font-medium text-text">{p.name}</span>
              </span>
              {p.skillLabel ? (
                <span className="shrink-0 rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                  {p.skillLabel}
                </span>
              ) : null}
            </label>
          </li>
        );
      })}
    </ul>
  );
}
