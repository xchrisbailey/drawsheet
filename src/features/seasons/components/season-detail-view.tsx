import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  CloudRainIcon,
  CopyIcon,
  ExternalLinkIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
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
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "#/components/ui/tabs.tsx";
import { Toggle, ToggleGroup } from "#/components/ui/toggle.tsx";
import { FeeFields } from "#/features/leagues/components/fee-fields.tsx";
import { formatFee, formatSubPerPlayFee } from "#/features/leagues/fees.ts";
import {
  deleteLeagueDayFn,
  deleteSeasonFn,
  generateLeagueDaysFn,
  regenerateSeasonShareLinkFn,
  updateSeasonFn,
} from "#/features/seasons/seasons.functions.ts";
import { seasonsKeys } from "#/features/seasons/seasons.queries.ts";
import {
  formatCourtTimeShort,
  formatLeagueDayDate,
  getIsoDateWeekday,
  getTimezoneShortName,
} from "#/features/seasons/seasons.schema.ts";
import type { SeasonDetail, SeasonLeagueDay } from "#/features/seasons/seasons.server.ts";
import { SeasonStandingsCard } from "#/features/results/components/season-standings-card.tsx";
import { toAppError } from "#/server/errors.ts";
import { LeagueDayDialog } from "./league-day-dialog.tsx";
import { formatRainoutResultNotice, RainoutLeagueDayDialog } from "./rainout-league-day-dialog.tsx";
import { SeasonRosterPanel } from "./season-roster-panel.tsx";
import { TeamSchedulePanel } from "./team-schedule-panel.tsx";

const WEEKDAY_OPTIONS = [
  { value: "0", label: "Sun", fullLabel: "Sunday" },
  { value: "1", label: "Mon", fullLabel: "Monday" },
  { value: "2", label: "Tue", fullLabel: "Tuesday" },
  { value: "3", label: "Wed", fullLabel: "Wednesday" },
  { value: "4", label: "Thu", fullLabel: "Thursday" },
  { value: "5", label: "Fri", fullLabel: "Friday" },
  { value: "6", label: "Sat", fullLabel: "Saturday" },
] as const;

export function SeasonDetailView({ detail }: { detail: SeasonDetail }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const { season, league, leagueDays, teamMatches, teamByes } = detail;

  const [activeTab, setActiveTab] = useState<"days" | "roster" | "schedule" | "standings">("days");
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feeError, setFeeError] = useState<{ field?: string; message: string } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [dayDialogOpen, setDayDialogOpen] = useState(false);
  const [editingDay, setEditingDay] = useState<SeasonLeagueDay | null>(null);
  const [rainoutDay, setRainoutDay] = useState<SeasonLeagueDay | null>(null);
  const [deletingDay, setDeletingDay] = useState<SeasonLeagueDay | null>(null);

  const [generateDialogOpen, setGenerateDialogOpen] = useState(false);
  const [editSeasonOpen, setEditSeasonOpen] = useState(false);

  const [regenConfirmOpen, setRegenConfirmOpen] = useState(false);
  const [deleteSeasonOpen, setDeleteSeasonOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const editSeasonForm = useForm({
    defaultValues: {
      name: season.name,
      startDate: season.startDate,
      endDate: season.endDate,
      useCustomFee: season.fee !== null,
      fee: season.fee ?? league.fee,
    },
    onSubmit: async ({ value }) => {
      setErrorMessage(null);
      setFeeError(null);
      try {
        await updateSeasonFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            name: value.name,
            startDate: value.startDate,
            endDate: value.endDate,
            // Choosing the League default clears any override.
            fee: value.useCustomFee ? value.fee : null,
          },
        });
        setEditSeasonOpen(false);
        await refreshSeason();
      } catch (error) {
        const appError = toAppError(error);
        if (appError.field?.startsWith("fee.")) {
          setFeeError({ field: appError.field, message: appError.message });
        } else {
          setErrorMessage(appError.message);
        }
      }
    },
  });

  const generateDaysForm = useForm({
    defaultValues: {
      weekdays: [String(getIsoDateWeekday(season.startDate))],
      interval: "1" as "1" | "2",
    },
    onSubmit: async ({ value }) => {
      const nums = value.weekdays
        .map((w) => Number.parseInt(w, 10))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      if (nums.length === 0) {
        setErrorMessage("Select at least one weekday.");
        return;
      }
      setErrorMessage(null);
      try {
        const result = await generateLeagueDaysFn({
          data: {
            leagueId: league.id,
            seasonId: season.id,
            weekdays: nums,
            intervalWeeks: value.interval === "2" ? 2 : 1,
          },
        });
        setGenerateDialogOpen(false);
        setStatusNotice(
          `Added ${result.addedDays.length} League ${result.addedDays.length === 1 ? "Day" : "Days"}${
            result.skippedDates.length > 0
              ? ` (${result.skippedDates.length} existing dates skipped)`
              : ""
          }.`,
        );
        await refreshSeason();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      }
    },
  });

  async function refreshSeason() {
    await queryClient.invalidateQueries({ queryKey: seasonsKeys.detail(league.id, season.id) });
    await queryClient.invalidateQueries({ queryKey: seasonsKeys.league(league.id) });
    await router.invalidate();
  }

  async function handleCopyShareLink() {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = origin ? `${origin}${season.sharePath}` : season.shareUrl;
    await navigator.clipboard.writeText(url);
    setCopiedShareLink(true);
    window.setTimeout(() => setCopiedShareLink(false), 2500);
  }

  async function handleRegenerateShareLink() {
    setErrorMessage(null);
    setBusyAction(true);
    try {
      await regenerateSeasonShareLinkFn({ data: { leagueId: league.id, seasonId: season.id } });
      setRegenConfirmOpen(false);
      setStatusNotice(
        "Read-only Season link regenerated. The previous share link no longer works.",
      );
      await refreshSeason();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteSeason() {
    setErrorMessage(null);
    setBusyAction(true);
    try {
      await deleteSeasonFn({ data: { leagueId: league.id, seasonId: season.id } });
      await queryClient.invalidateQueries({ queryKey: seasonsKeys.league(league.id) });
      await navigate({ to: "/leagues/$leagueId/seasons", params: { leagueId: league.id } });
    } catch (error) {
      setErrorMessage(toAppError(error).message);
      setBusyAction(false);
    }
  }

  async function handleDeleteDay() {
    if (!deletingDay) {
      return;
    }
    setErrorMessage(null);
    setBusyAction(true);
    try {
      await deleteLeagueDayFn({
        data: { leagueId: league.id, seasonId: season.id, leagueDayId: deletingDay.id },
      });
      setDeletingDay(null);
      await refreshSeason();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(false);
    }
  }

  const rosterTabLabel =
    league.format === "team"
      ? `Teams & Sub List (${detail.teams.length})`
      : `Player Pool & Sub List (${detail.poolPlayers.length})`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          to="/leagues/$leagueId/seasons"
          params={{ leagueId: league.id }}
          className="inline-flex w-fit items-center gap-1.5 text-callout text-text-muted hover:text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
          All Seasons
        </Link>

        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 flex flex-col gap-1">
              <h2 className="wrap-anywhere text-title2 text-text">{season.name}</h2>
              <p className="font-mono tabular-nums text-callout text-text-muted">
                {season.startDate} to {season.endDate} · {league.timezone}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption text-text-muted">
                  {season.fee === null ? "League default Fee" : "Custom Fee"}
                </span>
                <span className="font-mono tabular-nums text-callout font-medium text-text">
                  {formatFee(season.effectiveFee) ?? "No Fee"}
                </span>
                {formatSubPerPlayFee(season.effectiveFee) ? (
                  <span className="font-mono tabular-nums text-caption text-text-muted">
                    {formatSubPerPlayFee(season.effectiveFee)}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  editSeasonForm.reset({
                    name: season.name,
                    startDate: season.startDate,
                    endDate: season.endDate,
                    useCustomFee: season.fee !== null,
                    fee: season.fee ?? league.fee,
                  });
                  setFeeError(null);
                  setEditSeasonOpen(true);
                }}
              >
                <PencilIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Edit dates
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDeleteSeasonOpen(true)}>
                <Trash2Icon className="h-3.5 w-3.5" aria-hidden="true" />
                Delete Season
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3">
            <div className="min-w-0 flex-1">
              <p className="text-caption font-medium text-text-muted">
                Read-only shareable Season link (safe for group chats · zero PII)
              </p>
              <p className="truncate font-mono text-callout text-text">{season.sharePath}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleCopyShareLink}>
                {copiedShareLink ? (
                  <>
                    <CheckIcon className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                    Copied link
                  </>
                ) : (
                  <>
                    <CopyIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy link
                  </>
                )}
              </Button>
              <Button
                render={<a href={season.sharePath} target="_blank" rel="noopener noreferrer" />}
                variant="secondary"
                size="sm"
              >
                <ExternalLinkIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Open
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setRegenConfirmOpen(true)}>
                <RefreshCwIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Regenerate
              </Button>
            </div>
          </div>
        </Card>
      </div>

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

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          if (next === "days" || next === "roster" || next === "schedule" || next === "standings") {
            setActiveTab(next);
          }
        }}
      >
        <TabsList aria-label="Season sections">
          <TabsTab value="days">League Days ({leagueDays.length})</TabsTab>
          <TabsTab value="standings">Standings</TabsTab>
          {league.format === "team" ? (
            <TabsTab value="schedule">Team Matches ({teamMatches.length})</TabsTab>
          ) : null}
          <TabsTab value="roster">{rosterTabLabel}</TabsTab>
          <TabsIndicator />
        </TabsList>

        <TabsPanel value="days" className="pt-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-callout text-text-muted">
                Each League Day inherits {league.defaultVenue} and default court slots. Edit any day
                independently to override venue, courts, or times.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setGenerateDialogOpen(true)}>
                  <CalendarIcon className="h-4 w-4" aria-hidden="true" />
                  Generate recurring
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditingDay(null);
                    setDayDialogOpen(true);
                  }}
                >
                  <PlusIcon className="h-4 w-4" aria-hidden="true" />
                  Add League Day
                </Button>
              </div>
            </div>

            {leagueDays.length === 0 ? (
              <Card className="flex flex-col items-start gap-3">
                <p className="text-body font-medium text-text">No League Days scheduled yet</p>
                <p className="text-callout text-text-muted">
                  Generate weekly or biweekly League Days across this Season, or add individual
                  dates manually.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" size="sm" onClick={() => setGenerateDialogOpen(true)}>
                    Generate recurring League Days
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditingDay(null);
                      setDayDialogOpen(true);
                    }}
                  >
                    Add single League Day
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="flex flex-col gap-3">
                {leagueDays.map((day) => {
                  const hasOverride = day.isVenueOverridden || day.isCourtSlotsOverridden;
                  return (
                    <Card key={day.id} className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-title3 text-text">
                              {formatLeagueDayDate(day.date, league.timezone)}
                            </span>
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
                            {hasOverride ? (
                              <span className="rounded-full bg-info-subtle px-2.5 py-0.5 text-caption font-medium text-info-text">
                                Custom override
                              </span>
                            ) : null}
                            <span
                              className={
                                day.lineupStatus === "published"
                                  ? "rounded-full bg-success-subtle px-2.5 py-0.5 text-caption font-medium text-success-text"
                                  : "rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted"
                              }
                            >
                              {day.lineupStatus === "published"
                                ? "Lineup Published"
                                : "Lineup Draft"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-callout text-text-muted">
                            <span className="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere">
                              <MapPinIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              {day.venue}
                            </span>
                            {day.notes ? (
                              <span className="wrap-anywhere text-text-muted">· {day.notes}</span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            render={
                              <Link
                                to="/leagues/$leagueId/seasons/$seasonId/days/$leagueDayId"
                                params={{
                                  leagueId: league.id,
                                  seasonId: season.id,
                                  leagueDayId: day.id,
                                }}
                              />
                            }
                            variant="primary"
                            size="sm"
                          >
                            <UsersIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            Lineup &amp; Availability
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setEditingDay(day);
                              setDayDialogOpen(true);
                            }}
                          >
                            <PencilIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit / Override
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => setRainoutDay(day)}>
                            <CloudRainIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            {day.status === "cancelled" ? "Reschedule" : "Rainout / Reschedule"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete League Day ${day.date}`}
                            onClick={() => setDeletingDay(day)}
                          >
                            <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {day.courtSlots.map((slot, idx) => (
                          <div
                            key={`${slot.court}-${slot.startTime}-${idx}`}
                            className="inline-flex items-center gap-2 rounded-md border border-border bg-bg px-3 py-1.5 text-callout"
                          >
                            <span className="font-medium text-text">{slot.court}</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-text-muted">
                              <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              {formatCourtTimeShort(day.date, slot.startTime, league.timezone)}{" "}
                              {getTimezoneShortName(day.date, league.timezone)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {league.format === "team"
                        ? (() => {
                            const dayMatches = teamMatches.filter((m) => m.leagueDayId === day.id);
                            const dayByes = teamByes.filter((b) => b.leagueDayId === day.id);
                            if (dayMatches.length === 0 && dayByes.length === 0) {
                              return null;
                            }
                            return (
                              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5 text-callout">
                                {dayMatches.map((match) => (
                                  <span
                                    key={match.id}
                                    className="rounded-md bg-bg-subtle px-2.5 py-1 text-text"
                                  >
                                    {match.teamA.name} <span className="text-text-muted">vs</span>{" "}
                                    {match.teamB.name}
                                  </span>
                                ))}
                                {dayByes.map((bye) => (
                                  <span
                                    key={bye.id}
                                    className="rounded-full bg-bg-subtle px-2.5 py-1 text-caption font-medium text-text-muted"
                                  >
                                    Bye: {bye.teamName}
                                  </span>
                                ))}
                              </div>
                            );
                          })()
                        : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-caption">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-success-subtle px-2.5 py-0.5 font-mono tabular-nums font-medium text-success-text">
                            Yes: {day.availabilityCounts.yes}
                          </span>
                          <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 font-mono tabular-nums font-medium text-warning-text">
                            Maybe: {day.availabilityCounts.maybe}
                          </span>
                          <span className="rounded-full bg-danger-subtle px-2.5 py-0.5 font-mono tabular-nums font-medium text-danger-text">
                            No: {day.availabilityCounts.no}
                          </span>
                          <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 font-mono tabular-nums text-text-muted">
                            No reply: {day.availabilityCounts.nonResponder}
                          </span>
                        </div>
                        <span className="text-text-muted">
                          {day.askSentAt ? "Ask sent" : "Ask pending"} ·{" "}
                          {day.reminderSentAt ? "Reminder sent" : "No reminder yet"}
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </TabsPanel>

        {league.format === "team" ? (
          <TabsPanel value="schedule" className="pt-4">
            <TeamSchedulePanel
              detail={detail}
              onRefresh={refreshSeason}
              onNavigateTab={setActiveTab}
            />
          </TabsPanel>
        ) : null}

        <TabsPanel value="roster" className="pt-4">
          <SeasonRosterPanel detail={detail} onRefresh={refreshSeason} />
        </TabsPanel>

        <TabsPanel value="standings" className="pt-4">
          {detail.standings ? (
            <SeasonStandingsCard standings={detail.standings} />
          ) : (
            <Card>
              <p className="text-callout text-text-muted">Standings unavailable.</p>
            </Card>
          )}
        </TabsPanel>
      </Tabs>

      <LeagueDayDialog
        open={dayDialogOpen}
        onOpenChange={setDayDialogOpen}
        leagueId={league.id}
        seasonId={season.id}
        leagueDefaults={{
          defaultVenue: league.defaultVenue,
          defaultCourtSlots: league.defaultCourtSlots,
        }}
        editingDay={editingDay}
        onSaved={refreshSeason}
      />

      <RainoutLeagueDayDialog
        open={rainoutDay !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRainoutDay(null);
          }
        }}
        leagueId={league.id}
        seasonId={season.id}
        timezone={league.timezone}
        leagueDefaults={{
          defaultVenue: league.defaultVenue,
          defaultCourtSlots: league.defaultCourtSlots,
        }}
        day={rainoutDay}
        onCompleted={async (action, result) => {
          setStatusNotice(formatRainoutResultNotice(action, result, league.timezone));
          await refreshSeason();
        }}
      />

      <Dialog open={generateDialogOpen} onOpenChange={setGenerateDialogOpen}>
        <DialogBackdrop />
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void generateDaysForm.handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <DialogTitle>Generate League Days</DialogTitle>
              <DialogDescription>
                Add recurring League Days between {season.startDate} and {season.endDate}. Existing
                dates are skipped automatically.
              </DialogDescription>
            </div>

            <generateDaysForm.Field name="weekdays">
              {(field) => (
                <div className="flex flex-col gap-1.5">
                  <span className="text-caption font-medium text-text-muted">Play days</span>
                  <ToggleGroup
                    multiple
                    aria-label="Weekdays to generate"
                    value={field.state.value}
                    onValueChange={(next) => field.handleChange(next)}
                  >
                    {WEEKDAY_OPTIONS.map((opt) => (
                      <Toggle key={opt.value} value={opt.value} aria-label={opt.fullLabel}>
                        {opt.label}
                      </Toggle>
                    ))}
                  </ToggleGroup>
                </div>
              )}
            </generateDaysForm.Field>

            <generateDaysForm.Field name="interval">
              {(field) => (
                <div className="flex flex-col gap-1.5">
                  <span className="text-caption font-medium text-text-muted">Cadence</span>
                  <SegmentedControl
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (next === "1" || next === "2") {
                        field.handleChange(next);
                      }
                    }}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="1">Weekly</SegmentedControlItem>
                    <SegmentedControlItem value="2">Every 2 weeks</SegmentedControlItem>
                  </SegmentedControl>
                </div>
              )}
            </generateDaysForm.Field>

            <generateDaysForm.Subscribe selector={(state) => state.isSubmitting}>
              {(generating) => (
                <div className="flex justify-end gap-2 pt-2">
                  <DialogClose disabled={generating}>Cancel</DialogClose>
                  <Button type="submit" variant="primary" disabled={generating}>
                    {generating ? "Generating..." : "Generate League Days"}
                  </Button>
                </div>
              )}
            </generateDaysForm.Subscribe>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editSeasonOpen} onOpenChange={setEditSeasonOpen}>
        <DialogBackdrop />
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void editSeasonForm.handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1">
              <DialogTitle>Edit Season</DialogTitle>
              <DialogDescription>
                Update the Season name or bounded start and end dates.
              </DialogDescription>
            </div>

            <editSeasonForm.Field name="name">
              {(field) => (
                <Field name="seasonName">
                  <FieldLabel>Season name</FieldLabel>
                  <Input
                    maxLength={100}
                    required
                    value={field.state.value}
                    onValueChange={(next) => field.handleChange(next)}
                  />
                </Field>
              )}
            </editSeasonForm.Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <editSeasonForm.Field name="startDate">
                {(field) => (
                  <Field name="seasonStart">
                    <FieldLabel>Start date</FieldLabel>
                    <Input
                      type="date"
                      required
                      className="font-mono tabular-nums"
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next)}
                    />
                  </Field>
                )}
              </editSeasonForm.Field>
              <editSeasonForm.Field name="endDate">
                {(field) => (
                  <Field name="seasonEnd">
                    <FieldLabel>End date</FieldLabel>
                    <Input
                      type="date"
                      required
                      className="font-mono tabular-nums"
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next)}
                    />
                  </Field>
                )}
              </editSeasonForm.Field>
            </div>

            <editSeasonForm.Subscribe
              selector={(state) => ({
                useCustomFee: state.values.useCustomFee,
                fee: state.values.fee,
              })}
            >
              {({ useCustomFee, fee: feeValue }) => (
                <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3">
                  <Field name="editFeeOverride">
                    <FieldLabel>Fee for this Season</FieldLabel>
                    <SegmentedControl
                      value={useCustomFee ? "custom" : "default"}
                      onValueChange={(next) => {
                        if (next !== "custom" && next !== "default") {
                          return;
                        }
                        editSeasonForm.setFieldValue("useCustomFee", next === "custom");
                        setFeeError(null);
                      }}
                    >
                      <SegmentedControlIndicator />
                      <SegmentedControlItem value="default">
                        Use League default
                      </SegmentedControlItem>
                      <SegmentedControlItem value="custom">Custom Fee</SegmentedControlItem>
                    </SegmentedControl>
                    <FieldDescription>
                      {useCustomFee
                        ? "Overrides the League default for this Season only."
                        : `${formatFee(league.fee) ?? "No Fee"}. This Season follows later changes to the League default.`}
                    </FieldDescription>
                  </Field>

                  {useCustomFee ? (
                    <FeeFields
                      context="season"
                      value={feeValue}
                      onChange={(next) => {
                        editSeasonForm.setFieldValue("fee", next);
                        setFeeError(null);
                      }}
                      error={feeError}
                    />
                  ) : null}
                </div>
              )}
            </editSeasonForm.Subscribe>

            <editSeasonForm.Subscribe selector={(state) => state.isSubmitting}>
              {(savingSeason) => (
                <div className="flex justify-end gap-2 pt-2">
                  <DialogClose disabled={savingSeason}>Cancel</DialogClose>
                  <Button type="submit" variant="primary" disabled={savingSeason}>
                    {savingSeason ? "Saving..." : "Save changes"}
                  </Button>
                </div>
              )}
            </editSeasonForm.Subscribe>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deletingDay !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingDay(null);
          }
        }}
      >
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Delete League Day {deletingDay?.date}?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes the scheduled League Day from this Season.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <Button variant="danger" disabled={busyAction} onClick={handleDeleteDay}>
              Delete League Day
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={regenConfirmOpen} onOpenChange={setRegenConfirmOpen}>
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Regenerate read-only Season link?</AlertDialogTitle>
          <AlertDialogDescription>
            Anyone holding the previous Season share link will lose access immediately.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <Button variant="danger" disabled={busyAction} onClick={handleRegenerateShareLink}>
              Regenerate link
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteSeasonOpen} onOpenChange={setDeleteSeasonOpen}>
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Delete {season.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes this Season, its League Days, and its Season roster
            enrollments. League Players stay intact.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <Button variant="danger" disabled={busyAction} onClick={handleDeleteSeason}>
              Delete Season
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
