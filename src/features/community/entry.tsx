import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, ClipboardListIcon, CompassIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { FeeSummary } from "#/features/leagues/components/fee-summary.tsx";
import { toAppError } from "#/server/errors.ts";
import {
  approveApplicationFn,
  rejectApplicationFn,
  requestEntryFn,
  withdrawEntryFn,
} from "./entry.functions.ts";
import { applicationsQueryOptions, discoverListingsQueryOptions } from "./entry.queries.ts";
import type {
  DiscoverAvailabilityFilter,
  DiscoverFilters,
  DiscoverFormatFilter,
} from "./entry.schema.ts";
import type {
  ApplicationStatus,
  ApplicationView,
  DiscoverListing,
  EntryStatus,
} from "./entry.server.ts";
import { SubEnrollment } from "./volunteer.tsx";

const FORMAT_ITEMS: Array<{ value: DiscoverFormatFilter; label: string }> = [
  { value: "all", label: "Any format" },
  { value: "team", label: "Team" },
  { value: "pool", label: "Player Pool" },
];

const AVAILABILITY_ITEMS: Array<{ value: DiscoverAvailabilityFilter; label: string }> = [
  { value: "all", label: "Any availability" },
  { value: "open", label: "Places open" },
  { value: "full", label: "Full / waitlist" },
  { value: "subs", label: "Sub List open" },
];

function isFormatFilter(value: string): value is DiscoverFormatFilter {
  return value === "all" || value === "team" || value === "pool";
}

function isAvailabilityFilter(value: string): value is DiscoverAvailabilityFilter {
  return value === "all" || value === "open" || value === "full" || value === "subs";
}

function statusLabel(status: EntryStatus): string {
  switch (status) {
    case "joined":
      return "Joined";
    case "pending":
      return "Application pending";
    case "waitlisted":
      return "On waitlist";
    case "rejected":
      return "Not selected";
    case "withdrawn":
      return "Withdrawn";
    default:
      return "Not applied";
  }
}

function statusTone(status: EntryStatus): string {
  if (status === "joined") {
    return "bg-success-subtle text-success-text";
  }
  if (status === "pending" || status === "waitlisted") {
    return "bg-info-subtle text-info-text";
  }
  if (status === "rejected") {
    return "bg-danger-subtle text-danger-text";
  }
  return "bg-bg-subtle text-text-muted";
}

function StatusPill({ status }: { status: EntryStatus }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-caption font-medium ${statusTone(status)}`}>
      {statusLabel(status)}
    </span>
  );
}

function formatDiscipline(discipline: DiscoverListing["discipline"]): string {
  return discipline === "singles" ? "Singles" : "Doubles";
}

function formatLeagueFormat(format: DiscoverListing["format"]): string {
  return format === "team" ? "Team" : "Player Pool";
}

function entryActionLabel(listing: DiscoverListing): string {
  if (listing.remaining <= 0) {
    return "Join waitlist";
  }
  return listing.entry === "instant" ? "Join league" : "Apply to join";
}

export function DiscoverLeagues() {
  const queryClient = useQueryClient();
  const [location, setLocation] = useState("");
  const [level, setLevel] = useState("");
  const [schedule, setSchedule] = useState("");
  const [format, setFormat] = useState<DiscoverFormatFilter>("all");
  const [availability, setAvailability] = useState<DiscoverAvailabilityFilter>("all");
  const [busySeasonId, setBusySeasonId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filters: DiscoverFilters = { location, level, schedule, format, availability };
  const listingsQuery = useQuery(discoverListingsQueryOptions(filters));

  async function refresh() {
    await Promise.all(
      ["community", "seasons", "recruitment", "players"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }

  async function handleRequest(seasonId: string) {
    setError(null);
    setNotice(null);
    setBusySeasonId(seasonId);
    try {
      await requestEntryFn({ data: { seasonId } });
      await refresh();
      setNotice("Entry request saved. Your status is shown on the listing.");
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusySeasonId(null);
    }
  }

  async function handleWithdraw(seasonId: string) {
    setError(null);
    setNotice(null);
    setBusySeasonId(seasonId);
    try {
      await withdrawEntryFn({ data: { seasonId } });
      await refresh();
      setNotice("You withdrew from this Season.");
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusySeasonId(null);
    }
  }

  const listings = listingsQuery.data ?? [];

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
          <CompassIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-title2 text-text">Discover leagues</h2>
          <p className="text-callout text-text-muted">
            Find Seasons accepting Players and filter by place, level, format, schedule and open
            places.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="location">
          <FieldLabel>Location</FieldLabel>
          <Input
            placeholder="City, club or venue"
            maxLength={200}
            value={location}
            onValueChange={setLocation}
          />
        </Field>
        <Field name="level">
          <FieldLabel>Level</FieldLabel>
          <Input
            placeholder="e.g. 3.5 or 4.0"
            maxLength={120}
            value={level}
            onValueChange={setLevel}
          />
        </Field>
        <Field name="schedule">
          <FieldLabel>Schedule</FieldLabel>
          <Input
            placeholder="e.g. Tuesdays evening"
            maxLength={300}
            value={schedule}
            onValueChange={setSchedule}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field name="format">
            <FieldLabel>Format</FieldLabel>
            <Select
              items={FORMAT_ITEMS}
              value={format}
              onValueChange={(next) => {
                if (typeof next === "string" && isFormatFilter(next)) {
                  setFormat(next);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FORMAT_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="availability">
            <FieldLabel>Availability</FieldLabel>
            <Select
              items={AVAILABILITY_ITEMS}
              value={availability}
              onValueChange={(next) => {
                if (typeof next === "string" && isAvailabilityFilter(next)) {
                  setAvailability(next);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AVAILABILITY_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="rounded-md border border-success bg-success-subtle px-3 py-2 text-callout text-success-text"
        >
          {notice}
        </div>
      ) : null}

      {listingsQuery.isPending ? (
        <p className="text-callout text-text-muted">Loading leagues…</p>
      ) : null}

      {listingsQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(listingsQuery.error).message}
        </div>
      ) : null}

      {!listingsQuery.isPending && !listingsQuery.isError && listings.length === 0 ? (
        <div className="flex flex-col items-start gap-1 rounded-md border border-border bg-bg p-4">
          <p className="text-callout font-medium text-text">No leagues match these filters.</p>
          <p className="text-caption text-text-muted">
            Try a broader location, level or schedule, or check back for newly listed Seasons.
          </p>
        </div>
      ) : null}

      {listings.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {listings.map((listing) => {
            const busy = busySeasonId === listing.seasonId;
            const canRequest =
              listing.status === "none" ||
              listing.status === "rejected" ||
              listing.status === "withdrawn";
            const canWithdraw =
              listing.status === "joined" ||
              listing.status === "pending" ||
              listing.status === "waitlisted";
            return (
              <li key={listing.seasonId} className="flex flex-col gap-3">
                <Card className="flex flex-col gap-4 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex flex-col gap-1">
                      <h3 className="wrap-anywhere text-title3 text-text">{listing.leagueName}</h3>
                      <p className="wrap-anywhere text-callout text-text-muted">
                        {listing.seasonName}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={listing.status} />
                      <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted">
                        {formatDiscipline(listing.discipline)} ·{" "}
                        {formatLeagueFormat(listing.format)}
                      </span>
                      <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted">
                        {listing.entry === "instant" ? "Instant entry" : "Approval required"}
                      </span>
                    </div>
                  </div>

                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1">
                      <dt className="text-caption font-medium text-text-muted">Location</dt>
                      <dd className="wrap-anywhere text-callout text-text">{listing.location}</dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <dt className="text-caption font-medium text-text-muted">Schedule</dt>
                      <dd className="wrap-anywhere text-callout text-text">{listing.schedule}</dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <dt className="text-caption font-medium text-text-muted">Level</dt>
                      <dd className="wrap-anywhere text-callout text-text">{listing.level}</dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <dt className="text-caption font-medium text-text-muted">Fees</dt>
                      <dd>
                        <FeeSummary fee={listing.fee} layout="inline" />
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3">
                    <div className="flex flex-col gap-0.5">
                      <p className="text-caption font-medium text-text-muted">Places</p>
                      <p className="font-mono tabular-nums text-callout text-text">
                        {listing.remaining} remaining of {listing.capacity}
                      </p>
                      {listing.subOpen ? (
                        <p className="text-caption text-text-muted">Sub List open</p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canRequest ? (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleRequest(listing.seasonId)}
                        >
                          {entryActionLabel(listing)}
                        </Button>
                      ) : null}
                      {canWithdraw ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleWithdraw(listing.seasonId)}
                        >
                          {listing.status === "joined" ? "Leave league" : "Withdraw application"}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </Card>
                {listing.subOpen ? <SubEnrollment seasonId={listing.seasonId} /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}

function applicationStatusLabel(status: ApplicationStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "waitlisted":
      return "Waitlisted";
    case "joined":
      return "Joined";
    case "rejected":
      return "Declined";
    default:
      return "Withdrawn";
  }
}

function ApplicationSection({
  title,
  description,
  applications,
  emptyText,
  busy,
  onApprove,
  onReject,
  numbered,
}: {
  title: string;
  description?: string;
  applications: Array<ApplicationView>;
  emptyText: string;
  busy: boolean;
  onApprove?: (application: ApplicationView) => void;
  onReject?: (application: ApplicationView) => void;
  numbered?: boolean;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-title3 text-text">{title}</h3>
        {description ? <p className="text-caption text-text-muted">{description}</p> : null}
      </div>
      {applications.length === 0 ? (
        <p className="text-callout text-text-muted">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {applications.map((application, index) => (
            <li
              key={application.applicationId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="wrap-anywhere text-callout font-medium text-text">
                  {numbered ? (
                    <span className="mr-1.5 font-mono tabular-nums text-text-muted">
                      {index + 1}.
                    </span>
                  ) : null}
                  <span>{application.name}</span>
                </p>
                <p className="text-caption text-text-muted">
                  {applicationStatusLabel(application.status)}
                </p>
              </div>
              {onApprove && onReject ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    aria-label={`Approve ${application.name}`}
                    onClick={() => onApprove(application)}
                  >
                    <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Approve
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    aria-label={`Decline ${application.name}`}
                    onClick={() => onReject(application)}
                  >
                    <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Decline
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ApplicationsPanel({ leagueId, seasonId }: { leagueId: string; seasonId: string }) {
  const queryClient = useQueryClient();
  const applicationsQuery = useQuery(applicationsQueryOptions(leagueId, seasonId));
  const [busyApplicationId, setBusyApplicationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    await Promise.all(
      ["community", "seasons", "recruitment", "players"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }

  async function handleApprove(application: ApplicationView) {
    setError(null);
    setNotice(null);
    setBusyApplicationId(application.applicationId);
    try {
      await approveApplicationFn({
        data: { leagueId, seasonId, applicationId: application.applicationId },
      });
      await refresh();
      setNotice(`${application.name} approved for the regular roster.`);
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyApplicationId(null);
    }
  }

  async function handleReject(application: ApplicationView) {
    setError(null);
    setNotice(null);
    setBusyApplicationId(application.applicationId);
    try {
      await rejectApplicationFn({
        data: { leagueId, seasonId, applicationId: application.applicationId },
      });
      await refresh();
      setNotice(`${application.name}'s application declined.`);
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyApplicationId(null);
    }
  }

  const applications = applicationsQuery.data ?? [];
  const pending = applications.filter((app) => app.status === "pending");
  const waitlisted = applications.filter((app) => app.status === "waitlisted");
  const joined = applications.filter((app) => app.status === "joined");
  const rejected = applications.filter((app) => app.status === "rejected");
  const busy = busyApplicationId !== null;

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary-text">
          <ClipboardListIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="text-title3 text-text">Applications</h3>
          <p className="text-callout text-text-muted">
            Approve pending applications and waitlisted Players when a regular roster place is open.
            Approvals place Team-format Players on the least populated Team.
          </p>
        </div>
      </div>

      {applicationsQuery.isPending ? (
        <p className="text-callout text-text-muted">Loading applications…</p>
      ) : null}

      {applicationsQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(applicationsQuery.error).message}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="rounded-md border border-success bg-success-subtle px-3 py-2 text-callout text-success-text"
        >
          {notice}
        </div>
      ) : null}

      {applicationsQuery.data ? (
        <div className="flex flex-col gap-5">
          <ApplicationSection
            title="Pending approval"
            applications={pending}
            emptyText="No pending applications."
            busy={busy}
            onApprove={(app) => void handleApprove(app)}
            onReject={(app) => void handleReject(app)}
          />
          <ApplicationSection
            title="Waitlist"
            description="Oldest requests first"
            applications={waitlisted}
            emptyText="The waitlist is empty."
            busy={busy}
            onApprove={(app) => void handleApprove(app)}
            onReject={(app) => void handleReject(app)}
            numbered
          />
          {joined.length > 0 ? (
            <ApplicationSection title="Joined" applications={joined} emptyText="" busy={busy} />
          ) : null}
          {rejected.length > 0 ? (
            <ApplicationSection title="Declined" applications={rejected} emptyText="" busy={busy} />
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
